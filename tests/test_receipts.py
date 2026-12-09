"""Tests for normalization, SHA-256 digests, Unicode code-point offsets, and manifest separation."""

from __future__ import annotations

import json

import pytest

from demo.receipts import (
    EvidenceReceipt,
    default_repo_root,
    derive_line_range,
    load_manifest,
    normalize_text,
    sha256_digest,
    verify_receipt,
)


def test_normalize_text_crlf_and_cr() -> None:
    assert normalize_text("a\r\nb\rc\n") == "a\nb\nc\n"


def test_unicode_code_point_offsets_reject_utf8_byte_offsets() -> None:
    text = "Zürich — €12.50 📊\nACTIVE_RETRY_TIMEOUT_S = 12.5\n"
    digest = sha256_digest(text)
    quote = "ACTIVE_RETRY_TIMEOUT_S = 12.5"

    cp_start = text.index(quote)
    cp_end = cp_start + len(quote)
    byte_start = len(text[:cp_start].encode("utf-8"))
    byte_end = byte_start + len(quote.encode("utf-8"))
    assert byte_start != cp_start

    valid = verify_receipt(
        text,
        digest,
        EvidenceReceipt(
            source_id="s1",
            repo="synthetic/payments-kit",
            commit="rev-test",
            path="p.txt",
            submitted_stage="raw_stdout",
            submitted_text_digest=digest,
            char_start=cp_start,
            char_end=cp_end,
            quoted_text=quote,
            status="verified",
        ),
    )
    assert valid.is_valid_slice is True
    assert (valid.line_start, valid.line_end) == (2, 2)

    wrong = verify_receipt(
        text,
        digest,
        EvidenceReceipt(
            source_id="s1",
            repo="synthetic/payments-kit",
            commit="rev-test",
            path="p.txt",
            submitted_stage="raw_stdout",
            submitted_text_digest=digest,
            char_start=byte_start,
            char_end=byte_end,
            quoted_text=quote,
            status="verified",
        ),
    )
    assert wrong.is_valid_slice is False
    assert wrong.validation_error in ("offsets_out_of_bounds", "slice_text_mismatch")


def test_verify_receipt_rejects_bad_bounds_digest_and_mismatch() -> None:
    text = "line1\nline2\nline3"
    digest = sha256_digest(text)

    multi = verify_receipt(
        text,
        digest,
        EvidenceReceipt("s", "r", "c", "p", "raw_stdout", digest, 0, 11, "line1\nline2", "verified"),
    )
    assert multi.is_valid_slice is True
    assert (multi.line_start, multi.line_end) == (1, 2)

    empty = verify_receipt(
        text,
        digest,
        EvidenceReceipt("s", "r", "c", "p", "raw_stdout", digest, 3, 3, "", "verified"),
    )
    assert empty.is_valid_slice is False
    assert empty.validation_error == "offsets_out_of_bounds"

    bad_digest = verify_receipt(
        text,
        digest,
        EvidenceReceipt("s", "r", "c", "p", "raw_stdout", "sha256:000", 0, 5, "line1", "verified"),
    )
    assert bad_digest.is_valid_slice is False
    assert bad_digest.validation_error == "digest_mismatch"

    with pytest.raises(ValueError):
        derive_line_range("abc", 0, 4)


def test_manifest_verified_and_separated_from_gold_labels() -> None:
    root = default_repo_root()
    manifest, cases = load_manifest(root)
    assert manifest["fixture_id"] == "cli-transcripts-2x2-v1"
    assert len(cases) == 6

    raw_manifest = json.loads((root / "fixtures" / "manifest.json").read_text(encoding="utf-8"))
    for case in raw_manifest["cases"]:
        assert "expected_status" not in case
        assert "required_substrings" not in case
