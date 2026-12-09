"""Tests for CLI offline fixture mode and strict --mode live guardrails."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

from demo.__main__ import main
from demo.live_client import LiveModeError, extract_live_span
from demo.receipts import load_manifest


def test_cli_fixture_mode_offline_and_writes_json(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    out_json = tmp_path / "report.json"
    code = main(["filter-ablation", "--mode", "fixture", "--json-out", str(out_json)])
    captured = capsys.readouterr()

    assert code == 0
    assert "SYNTHETIC FIXTURE REPLAY" in captured.out
    assert "live not run" in captured.out
    assert "stand-in" in captured.out
    assert "No token-savings claim" in captured.out

    payload = json.loads(out_json.read_text(encoding="utf-8"))
    assert payload["live_run_executed"] is False
    assert len(payload["arm_summaries"]) == 4
    assert len(payload["case_rows"]) == 24


def test_cli_live_mode_fails_cleanly_without_api_key_and_never_falls_back(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    monkeypatch.delenv("LANIUS_API_KEY", raising=False)
    code = main(["filter-ablation", "--mode", "live"])
    captured = capsys.readouterr()

    assert code == 2
    assert captured.out == ""
    assert "LANIUS_API_KEY" in captured.err
    assert "never falls back" in captured.err.lower()


def test_cli_live_mode_enforces_max_calls_cap_without_leaking_key(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    secret = "lanius_sk_test_cap_guard_999"
    monkeypatch.setenv("LANIUS_API_KEY", secret)
    code = main(["filter-ablation", "--mode", "live", "--max-calls", "5"])
    captured = capsys.readouterr()

    assert code == 2
    assert captured.out == ""
    assert "exceeds --max-calls=5" in captured.err
    assert secret not in captured.err
    assert secret not in captured.out


def test_live_extract_validates_spans_billing_and_separates_errors_from_abstentions() -> None:
    _, cases = load_manifest()
    c03 = next(c for c in cases if c.case_id == "c03_search_auth_timeout_needle")
    quote = "src/gateway/client.py:14:ACTIVE_RETRY_TIMEOUT_S = 12.5  # §3.2 — active Zürich gateway retry timeout"
    start = c03.raw_text.index(quote)
    end = start + len(quote)
    secret = "lanius_sk_live_mock_key_007"

    # 1. Valid response with billing
    def fake_ok(
        url: str, headers: dict[str, str], body: bytes, timeout: float
    ) -> tuple[int, bytes]:
        assert url == "https://api.lanius.ai/v1/extract"
        assert headers["Authorization"] == f"Bearer {secret}"
        req = json.loads(body.decode("utf-8"))
        assert req["sources"][0]["source_id"] == c03.source_id
        resp = {
            "request_id": "req_ok_1",
            "model": "osp-gen1",
            "lane": "short",
            "status": "answered",
            "spans": [
                {"source_id": c03.source_id, "start": start, "end": end, "text": quote, "score": 0.98}
            ],
            "diagnostics": {"latency_ms": 51.3},
            "billing": {
                "input_tokens": 620,
                "nano_usd_per_token": 30,
                "amount_nano_usd": 18600,
                "price_version": "osp-gen1-v1",
                "status": "settled",
            },
        }
        return 200, json.dumps(resp).encode("utf-8")

    ok = extract_live_span(c03, c03.raw_text, "raw_stdout", api_key=secret, http_post=fake_ok)
    assert ok.status == "answered"
    assert len(ok.receipts) == 1
    assert ok.receipts[0].is_valid_slice is True
    assert ok.selector_tokens == 620
    assert ok.selector_measured_cost == pytest.approx(18600 / 1e9)
    assert ok.provider_latency_ms == 51.3

    # 2. Corrupted offset caught client-side
    def fake_bad_span(
        url: str, headers: dict[str, str], body: bytes, timeout: float
    ) -> tuple[int, bytes]:
        return 200, json.dumps(
            {
                "request_id": "req_bad_span",
                "model": "osp-gen1",
                "lane": "short",
                "status": "answered",
                "spans": [{"source_id": c03.source_id, "start": 0, "end": 5, "text": "WRONG"}],
            }
        ).encode("utf-8")

    bad = extract_live_span(c03, c03.raw_text, "raw_stdout", api_key=secret, http_post=fake_bad_span)
    assert bad.status == "invalid_span"
    assert bad.receipts[0].is_valid_slice is False

    # 3. Malformed `status=answered` with `spans=[]` -> error, NOT abstained
    def fake_answered_empty(
        url: str, headers: dict[str, str], body: bytes, timeout: float
    ) -> tuple[int, bytes]:
        return 200, json.dumps(
            {"request_id": "req_malformed", "model": "osp-gen1", "status": "answered", "spans": []}
        ).encode("utf-8")

    mal = extract_live_span(
        c03, c03.raw_text, "raw_stdout", api_key=secret, http_post=fake_answered_empty
    )
    assert mal.status == "error"
    assert mal.error_detail == "missing_spans_for_status:answered"

    # 4. Explicit `status=error` -> error, NOT abstained
    def fake_status_err(
        url: str, headers: dict[str, str], body: bytes, timeout: float
    ) -> tuple[int, bytes]:
        return 200, json.dumps(
            {"request_id": "req_err", "model": "osp-gen1", "status": "error", "spans": []}
        ).encode("utf-8")

    err_item = extract_live_span(
        c03, c03.raw_text, "raw_stdout", api_key=secret, http_post=fake_status_err
    )
    assert err_item.status == "error"
    assert err_item.error_detail == "unexpected_api_status:error"

    # 5. Legitimate `status=empty` with `spans=[]` -> abstained
    def fake_abstain(
        url: str, headers: dict[str, str], body: bytes, timeout: float
    ) -> tuple[int, bytes]:
        return 200, json.dumps(
            {"request_id": "req_empty", "model": "osp-gen1", "status": "empty", "spans": []}
        ).encode("utf-8")

    abst = extract_live_span(
        c03, c03.raw_text, "raw_stdout", api_key=secret, http_post=fake_abstain
    )
    assert abst.status == "abstained"
    assert abst.receipts == ()


def test_live_extract_redacts_echoed_api_key_in_http_error() -> None:
    _, cases = load_manifest()
    c03 = next(c for c in cases if c.case_id == "c03_search_auth_timeout_needle")
    secret = "lanius_sk_echoed_secret_12345"

    def fake_401(
        url: str, headers: dict[str, str], body: bytes, timeout: float
    ) -> tuple[int, bytes]:
        return 401, json.dumps(
            {
                "request_id": "req_401_echo",
                "error": {"code": "unauthorized", "message": f"Bad key {secret}"},
            }
        ).encode("utf-8")

    with pytest.raises(LiveModeError) as exc_info:
        extract_live_span(c03, c03.raw_text, "raw_stdout", api_key=secret, http_post=fake_401)

    msg = str(exc_info.value)
    assert "401" in msg
    assert "[REDACTED]" in msg
    assert secret not in msg
