"""Optional live Lanius API client (`POST /v1/extract`) using stdlib urllib.

Implements the verified Lanius API contract:
- Endpoint: POST {LANIUS_API_BASE}/v1/extract (default https://api.lanius.ai)
- Auth: Authorization: Bearer $LANIUS_API_KEY
- Request: {model, effort, return_evidence, question, sources: [{source_id, name, text}]}
- Response: {request_id, model, lane, status, spans, diagnostics, billing}

Guardrails:
- Explicit opt-in only (--mode live).
- Missing/empty LANIUS_API_KEY fails cleanly with LiveModeError; never falls back to fixture mode.
- Enforces --max-calls cap before dispatching any HTTP requests.
- Redacts LANIUS_API_KEY from any HTTP/URL error messages so echoed secrets never leak.
- Keeps API errors/malformed responses strictly separate from valid abstentions.
- Re-validates every returned span client-side against the exact submitted text.
"""

from __future__ import annotations

import json
import os
import time
import urllib.error
import urllib.request
from dataclasses import dataclass
from typing import Any, Callable

from demo.receipts import EvidenceReceipt, TranscriptCase, sha256_digest, verify_receipt

DEFAULT_API_BASE = "https://api.lanius.ai"
DEFAULT_MODEL = "osp-gen1"
DEFAULT_EFFORT = "auto"
DEFAULT_MAX_CALLS = 15
DEFAULT_TIMEOUT_SECONDS = 60.0


class LiveModeError(RuntimeError):
    """Raised when live mode cannot safely run (missing key, cap exceeded, API/network failure)."""


@dataclass(frozen=True)
class SelectorCaseOutput:
    status: str  # "answered" | "abstained" | "invalid_span" | "error"
    receipts: tuple[EvidenceReceipt, ...]
    model: str | None
    request_id: str | None
    lane: str | None
    end_to_end_ms: float
    provider_latency_ms: float | None
    selector_tokens: int | None
    selector_measured_cost: float | None
    selector_calls: int
    retries: int
    error_detail: str | None = None
    evidence_receipts: tuple[EvidenceReceipt, ...] = ()
    api_status: str | None = None
    diagnostics_note: str | None = None


def _redact_secret(text: str, secret: str) -> str:
    if secret and secret in text:
        return text.replace(secret, "[REDACTED]")
    return text


def _format_safe_error_envelope(status_code: int, raw_body: bytes) -> str:
    try:
        payload = json.loads(raw_body.decode("utf-8", errors="replace"))
        req_id = payload.get("request_id")
        err = payload.get("error") if isinstance(payload.get("error"), dict) else {}
        err_code = err.get("code", "unknown_error")
        err_msg = err.get("message", "request rejected")
        req_part = f" (request_id={req_id})" if req_id else ""
        return f"Live Lanius API HTTP {status_code} [{err_code}]: {err_msg}{req_part}"
    except (ValueError, TypeError):
        return f"Live Lanius API HTTP {status_code}: request failed"


def _default_http_post(
    url: str,
    headers: dict[str, str],
    body: bytes,
    timeout: float,
) -> tuple[int, bytes]:
    req = urllib.request.Request(url=url, data=body, headers=headers, method="POST")
    auth_header = headers.get("Authorization", "")
    secret = auth_header.removeprefix("Bearer ").strip() if auth_header else ""
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return int(resp.status), resp.read()
    except urllib.error.HTTPError as exc:
        err_body = exc.read()
        detail = _redact_secret(_format_safe_error_envelope(int(exc.code), err_body), secret)
        raise LiveModeError(detail) from None
    except urllib.error.URLError as exc:
        reason = _redact_secret(str(exc.reason), secret)
        raise LiveModeError(
            f"Live Lanius API network error (no fallback to fixture mode): {reason}"
        ) from None


def validate_live_preflight(required_calls: int, max_calls: int) -> str:
    """Validate LANIUS_API_KEY and --max-calls before any HTTP request is dispatched."""
    api_key = os.environ.get("LANIUS_API_KEY", "").strip()
    if not api_key:
        raise LiveModeError(
            "LANIUS_API_KEY environment variable is not set. "
            "Export LANIUS_API_KEY to opt into --mode live, or run --mode fixture for offline replay. "
            "Live mode never falls back to fixture mode."
        )
    if max_calls < 1:
        raise LiveModeError(f"--max-calls must be >= 1, got {max_calls}")
    if required_calls > max_calls:
        raise LiveModeError(
            f"Requested {required_calls} live API calls (2 selector arms x {required_calls // 2} cases), "
            f"which exceeds --max-calls={max_calls}. Raise --max-calls explicitly to proceed."
        )
    return api_key


def extract_live_span(
    case: TranscriptCase,
    submitted_text: str,
    submitted_stage: str,
    *,
    api_key: str,
    model: str = DEFAULT_MODEL,
    effort: str = DEFAULT_EFFORT,
    timeout_seconds: float = DEFAULT_TIMEOUT_SECONDS,
    api_base: str | None = None,
    http_post: Callable[[str, dict[str, str], bytes, float], tuple[int, bytes]] | None = None,
) -> SelectorCaseOutput:
    """Call POST /v1/extract for one (arm, case) and client-verify every returned span."""
    resolved_base = (api_base or os.environ.get("LANIUS_API_BASE") or DEFAULT_API_BASE).rstrip("/")
    endpoint = f"{resolved_base}/v1/extract"
    poster = http_post or _default_http_post
    expected_digest = sha256_digest(submitted_text)

    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
        "Accept": "application/json",
    }
    payload = {
        "model": model,
        "effort": effort,
        "return_evidence": True,
        "question": case.question,
        "sources": [
            {
                "source_id": case.source_id,
                "name": f"{case.path}#{submitted_stage}",
                "text": submitted_text,
            }
        ],
    }
    body_bytes = json.dumps(payload, ensure_ascii=False).encode("utf-8")

    t0 = time.perf_counter()
    status_code, resp_bytes = poster(endpoint, headers, body_bytes, timeout_seconds)
    network_ms = round((time.perf_counter() - t0) * 1000.0, 2)

    if status_code != 200:
        raise LiveModeError(
            _redact_secret(_format_safe_error_envelope(status_code, resp_bytes), api_key)
        )

    try:
        resp = json.loads(resp_bytes.decode("utf-8"))
    except ValueError as exc:
        raise LiveModeError(f"Invalid JSON from Lanius API: {exc}") from None

    billing = resp.get("billing") if isinstance(resp.get("billing"), dict) else {}
    raw_tokens = billing.get("input_tokens")
    selector_tokens = int(raw_tokens) if isinstance(raw_tokens, int) else None
    raw_nano = billing.get("amount_nano_usd")
    selector_cost = float(raw_nano) / 1e9 if isinstance(raw_nano, (int, float)) else None

    diag = resp.get("diagnostics") if isinstance(resp.get("diagnostics"), dict) else {}
    raw_lat = diag.get("latency_ms")
    provider_ms = round(float(raw_lat), 2) if isinstance(raw_lat, (int, float)) else None

    api_status = str(resp.get("status", "error"))
    raw_spans_field = resp.get("spans")
    raw_spans = (
        [sp for sp in raw_spans_field if isinstance(sp, dict)]
        if isinstance(raw_spans_field, list)
        else []
    )
    raw_evidence_field = resp.get("evidence")
    raw_evidence = (
        [sp for sp in raw_evidence_field if isinstance(sp, dict)]
        if isinstance(raw_evidence_field, list)
        else []
    )

    if api_status in ("empty", "insufficient"):
        diag_note = (
            f"api_status={api_status}; ignored {len(raw_spans)} low-confidence span(s)"
            if raw_spans
            else f"api_status={api_status}"
        )
        return SelectorCaseOutput(
            status="abstained",
            receipts=(),
            evidence_receipts=(),
            model=resp.get("model") or model,
            request_id=resp.get("request_id"),
            lane=resp.get("lane"),
            end_to_end_ms=network_ms,
            provider_latency_ms=provider_ms,
            selector_tokens=selector_tokens,
            selector_measured_cost=selector_cost,
            selector_calls=1,
            retries=0,
            api_status=api_status,
            diagnostics_note=diag_note,
        )

    if api_status not in ("answered", "partial"):
        return SelectorCaseOutput(
            status="error",
            receipts=(),
            evidence_receipts=(),
            model=resp.get("model") or model,
            request_id=resp.get("request_id"),
            lane=resp.get("lane"),
            end_to_end_ms=network_ms,
            provider_latency_ms=provider_ms,
            selector_tokens=selector_tokens,
            selector_measured_cost=selector_cost,
            selector_calls=1,
            retries=0,
            error_detail=f"unexpected_api_status:{api_status}",
            api_status=api_status,
            diagnostics_note=f"api_status={api_status}",
        )

    if not raw_spans:
        return SelectorCaseOutput(
            status="error",
            receipts=(),
            evidence_receipts=(),
            model=resp.get("model") or model,
            request_id=resp.get("request_id"),
            lane=resp.get("lane"),
            end_to_end_ms=network_ms,
            provider_latency_ms=provider_ms,
            selector_tokens=selector_tokens,
            selector_measured_cost=selector_cost,
            selector_calls=1,
            retries=0,
            error_detail=f"missing_spans_for_status:{api_status}",
            api_status=api_status,
            diagnostics_note=f"api_status={api_status}",
        )

    verified_list: list[EvidenceReceipt] = []
    any_invalid = False
    for sp in raw_spans:
        candidate = EvidenceReceipt(
            source_id=str(sp.get("source_id", case.source_id)),
            repo=case.repo,
            commit=case.commit,
            path=case.path,
            submitted_stage=submitted_stage,
            submitted_text_digest=expected_digest,
            char_start=sp.get("start"),
            char_end=sp.get("end"),
            quoted_text=str(sp.get("text", "")),
            status="verified",
        )
        v = verify_receipt(submitted_text, expected_digest, candidate)
        if not v.is_valid_slice or v.source_id != case.source_id:
            any_invalid = True
        verified_list.append(v)

    verified_evidence: list[EvidenceReceipt] = []
    dropped_evidence = 0
    for ev in raw_evidence:
        ev_candidate = EvidenceReceipt(
            source_id=str(ev.get("source_id", case.source_id)),
            repo=case.repo,
            commit=case.commit,
            path=case.path,
            submitted_stage=submitted_stage,
            submitted_text_digest=expected_digest,
            char_start=ev.get("start"),
            char_end=ev.get("end"),
            quoted_text=str(ev.get("text", "")),
            status="verified",
        )
        ev_v = verify_receipt(submitted_text, expected_digest, ev_candidate)
        if ev_v.is_valid_slice and ev_v.source_id == case.source_id:
            verified_evidence.append(ev_v)
        else:
            dropped_evidence += 1

    diag_parts: list[str] = []
    if api_status != "answered":
        diag_parts.append(f"api_status={api_status}")
    if dropped_evidence:
        diag_parts.append(f"dropped {dropped_evidence} invalid evidence span(s)")

    return SelectorCaseOutput(
        status="invalid_span" if any_invalid else "answered",
        receipts=tuple(verified_list),
        evidence_receipts=tuple(verified_evidence),
        model=resp.get("model") or model,
        request_id=resp.get("request_id"),
        lane=resp.get("lane"),
        end_to_end_ms=network_ms,
        provider_latency_ms=provider_ms,
        selector_tokens=selector_tokens,
        selector_measured_cost=selector_cost,
        selector_calls=1,
        retries=0,
        error_detail="invalid_span_from_live_api" if any_invalid else None,
        api_status=api_status,
        diagnostics_note="; ".join(diag_parts) if diag_parts else None,
    )
