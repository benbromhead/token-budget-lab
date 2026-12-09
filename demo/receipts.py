"""Normalization, SHA-256 digests, Unicode code-point span receipts, and manifest loading."""

from __future__ import annotations

import hashlib
import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any


def normalize_text(raw: str) -> str:
    """Normalize CRLF and lone CR line endings to LF (\\n) before hashing or indexing.

    All offsets are half-open Python Unicode code-point indices [start, end)
    computed against the exact LF-normalized text submitted to the selector
    (never UTF-8 bytes or UTF-16 code units).
    """
    return raw.replace("\r\n", "\n").replace("\r", "\n")


def sha256_digest(normalized_text: str) -> str:
    """Return prefixed SHA-256 hex digest of UTF-8 encoded normalized text."""
    return "sha256:" + hashlib.sha256(normalized_text.encode("utf-8")).hexdigest()


def derive_line_range(normalized_text: str, start: int, end: int) -> tuple[int, int]:
    """Derive 1-based inclusive (line_start, line_end) from half-open code-point offsets."""
    if isinstance(start, bool) or isinstance(end, bool) or not (
        isinstance(start, int) and isinstance(end, int)
    ):
        raise ValueError("start and end must be integers")
    if not (0 <= start < end <= len(normalized_text)):
        raise ValueError(
            f"Invalid half-open span [{start}, {end}) for text length {len(normalized_text)}"
        )
    line_start = normalized_text[:start].count("\n") + 1
    line_end = normalized_text[: end - 1].count("\n") + 1
    return line_start, line_end


@dataclass(frozen=True)
class TranscriptCase:
    case_id: str
    source_id: str
    repo: str
    commit: str
    path: str
    tool_kind: str  # "git_status" | "rg_search" | "pytest"
    command_label: str
    question: str
    sha256_digest: str
    char_len: int
    raw_text: str


@dataclass(frozen=True)
class EvidenceReceipt:
    source_id: str
    repo: str
    commit: str
    path: str
    submitted_stage: str  # "raw_stdout" | "filtered_stdout"
    submitted_text_digest: str
    char_start: int
    char_end: int
    quoted_text: str
    status: str  # "verified" | "invalid_span"
    line_start: int | None = None
    line_end: int | None = None
    is_valid_slice: bool = False
    validation_error: str | None = None


def verify_receipt(
    submitted_text: str,
    expected_digest: str,
    receipt: EvidenceReceipt,
) -> EvidenceReceipt:
    """Validate digest, code-point bounds, exact slice equality, and 1-based line range."""
    if receipt.submitted_text_digest != expected_digest:
        return EvidenceReceipt(
            source_id=receipt.source_id,
            repo=receipt.repo,
            commit=receipt.commit,
            path=receipt.path,
            submitted_stage=receipt.submitted_stage,
            submitted_text_digest=receipt.submitted_text_digest,
            char_start=receipt.char_start,
            char_end=receipt.char_end,
            quoted_text=receipt.quoted_text,
            status="invalid_span",
            line_start=None,
            line_end=None,
            is_valid_slice=False,
            validation_error="digest_mismatch",
        )

    if (
        isinstance(receipt.char_start, bool)
        or isinstance(receipt.char_end, bool)
        or not isinstance(receipt.char_start, int)
        or not isinstance(receipt.char_end, int)
        or not (0 <= receipt.char_start < receipt.char_end <= len(submitted_text))
    ):
        return EvidenceReceipt(
            source_id=receipt.source_id,
            repo=receipt.repo,
            commit=receipt.commit,
            path=receipt.path,
            submitted_stage=receipt.submitted_stage,
            submitted_text_digest=receipt.submitted_text_digest,
            char_start=receipt.char_start,
            char_end=receipt.char_end,
            quoted_text=receipt.quoted_text,
            status="invalid_span",
            line_start=None,
            line_end=None,
            is_valid_slice=False,
            validation_error="offsets_out_of_bounds",
        )

    actual = submitted_text[receipt.char_start : receipt.char_end]
    if actual != receipt.quoted_text:
        return EvidenceReceipt(
            source_id=receipt.source_id,
            repo=receipt.repo,
            commit=receipt.commit,
            path=receipt.path,
            submitted_stage=receipt.submitted_stage,
            submitted_text_digest=receipt.submitted_text_digest,
            char_start=receipt.char_start,
            char_end=receipt.char_end,
            quoted_text=receipt.quoted_text,
            status="invalid_span",
            line_start=None,
            line_end=None,
            is_valid_slice=False,
            validation_error="slice_text_mismatch",
        )

    line_start, line_end = derive_line_range(submitted_text, receipt.char_start, receipt.char_end)
    return EvidenceReceipt(
        source_id=receipt.source_id,
        repo=receipt.repo,
        commit=receipt.commit,
        path=receipt.path,
        submitted_stage=receipt.submitted_stage,
        submitted_text_digest=receipt.submitted_text_digest,
        char_start=receipt.char_start,
        char_end=receipt.char_end,
        quoted_text=receipt.quoted_text,
        status="verified",
        line_start=line_start,
        line_end=line_end,
        is_valid_slice=True,
        validation_error=None,
    )


def default_repo_root() -> Path:
    """Locate the repository root containing fixtures/ (works for editable and wheel installs)."""
    package_parent = Path(__file__).resolve().parent.parent
    if (package_parent / "fixtures").is_dir():
        return package_parent
    cwd = Path.cwd()
    if (cwd / "fixtures").is_dir():
        return cwd
    for parent in cwd.parents:
        if (parent / "fixtures").is_dir():
            return parent
    return package_parent


def load_manifest(
    repo_root: Path | None = None,
) -> tuple[dict[str, Any], list[TranscriptCase]]:
    """Load fixtures/manifest.json and verify immutable SHA-256 digests and lengths."""
    root = repo_root or default_repo_root()
    manifest = json.loads((root / "fixtures" / "manifest.json").read_text(encoding="utf-8"))

    cases: list[TranscriptCase] = []
    for item in manifest["cases"]:
        file_path = root / item["path"]
        norm = normalize_text(file_path.read_text(encoding="utf-8"))
        digest = sha256_digest(norm)
        if digest != item["sha256_digest"]:
            raise ValueError(
                f"Digest mismatch for {item['case_id']}: expected {item['sha256_digest']}, got {digest}"
            )
        if len(norm) != item["char_len"]:
            raise ValueError(
                f"char_len mismatch for {item['case_id']}: expected {item['char_len']}, got {len(norm)}"
            )
        cases.append(
            TranscriptCase(
                case_id=item["case_id"],
                source_id=item["source_id"],
                repo=item["repo"],
                commit=item["commit"],
                path=item["path"],
                tool_kind=item["tool_kind"],
                command_label=item["command_label"],
                question=item["question"],
                sha256_digest=digest,
                char_len=len(norm),
                raw_text=norm,
            )
        )
    return manifest, cases


def load_gold_labels(repo_root: Path | None = None) -> dict[str, dict[str, Any]]:
    """Load hand-labelled ground truth (kept strictly separate from model inputs)."""
    root = repo_root or default_repo_root()
    data = json.loads((root / "fixtures" / "gold_labels.json").read_text(encoding="utf-8"))
    return dict(data["labels"])
