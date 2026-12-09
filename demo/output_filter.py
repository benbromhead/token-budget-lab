"""Deterministic offline CLI output filter (explicit RTK stand-in).

IMPORTANT: Unless an actual pinned `rtk` binary is explicitly installed and passed,
this module serves as a deterministic **stand-in filter** (`rtk_standin_offline_v1`)
that mimics common CLI output compaction patterns for `git status`, `rg`, and `pytest`:
- `git_status`: drops hint lines, compacts staged/unstaged prefixes, caps untracked lists.
- `rg_search`: drops header comments and groups matches by file path (keeps all match lines).
- `pytest`: drops session header, individual PASSED lines, and warnings summary (demonstrating
  both noise reduction on failures and a realistic over-filtering risk on warnings).

All filter outputs are LF-normalized and hashed so downstream span receipts reference the
exact text submitted to the selector stage (with explicit stage provenance).
"""

from __future__ import annotations

import re
import time
from dataclasses import dataclass

from demo.receipts import normalize_text, sha256_digest

STANDIN_FILTER_VERSION = "rtk_standin_offline_v1"


@dataclass(frozen=True)
class FilterResult:
    filter_impl: str
    is_standin: bool
    filtered_text: str
    filtered_digest: str
    raw_chars: int
    raw_bytes: int
    filtered_chars: int
    filtered_bytes: int
    local_ms: float
    transform_notes: str


def apply_standin_filter(raw_text: str, tool_kind: str) -> FilterResult:
    """Apply the deterministic offline RTK stand-in filter for the given CLI tool kind."""
    t0 = time.perf_counter()
    norm_raw = normalize_text(raw_text)

    if tool_kind == "git_status":
        filtered, note = _filter_git_status(norm_raw)
    elif tool_kind == "rg_search":
        filtered, note = _filter_rg_search(norm_raw)
    elif tool_kind == "pytest":
        filtered, note = _filter_pytest(norm_raw)
    else:
        raise ValueError(f"Unsupported tool_kind for stand-in filter: {tool_kind!r}")

    filtered_norm = normalize_text(filtered)
    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 3)
    return FilterResult(
        filter_impl=STANDIN_FILTER_VERSION,
        is_standin=True,
        filtered_text=filtered_norm,
        filtered_digest=sha256_digest(filtered_norm),
        raw_chars=len(norm_raw),
        raw_bytes=len(norm_raw.encode("utf-8")),
        filtered_chars=len(filtered_norm),
        filtered_bytes=len(filtered_norm.encode("utf-8")),
        local_ms=elapsed_ms,
        transform_notes=note,
    )


def _filter_git_status(text: str) -> tuple[str, str]:
    lines = text.split("\n")
    out: list[str] = []
    section = "header"
    untracked: list[str] = []

    for line in lines:
        stripped = line.strip()
        if not stripped:
            continue
        if stripped.startswith("On branch "):
            out.append(stripped)
            continue
        if stripped.startswith("Your branch ") or stripped.startswith("(use \"git "):
            continue
        if stripped == "Changes to be committed:":
            section = "staged"
            out.append("STAGED:")
            continue
        if stripped == "Changes not staged for commit:":
            section = "unstaged"
            out.append("UNSTAGED:")
            continue
        if stripped == "Untracked files:":
            section = "untracked"
            continue

        if section in ("staged", "unstaged"):
            m = re.match(r"^(modified|new file|deleted|renamed):\s+(.+)$", stripped)
            if m:
                code = {"modified": "M", "new file": "A", "deleted": "D", "renamed": "R"}[
                    m.group(1)
                ]
                out.append(f"  {code} {m.group(2)}")
            else:
                out.append(f"  {stripped}")
        elif section == "untracked":
            untracked.append(stripped)

    if untracked:
        preview = untracked[:3]
        out.append("UNTRACKED:")
        for p in preview:
            out.append(f"  ? {p}")
        if len(untracked) > 3:
            out.append(f"  ... (+{len(untracked) - 3} more untracked)")

    return "\n".join(out) + "\n", "stripped git hints, compacted status labels, capped untracked list"


def _filter_rg_search(text: str) -> tuple[str, str]:
    grouped: dict[str, list[tuple[str, str]]] = {}
    order: list[str] = []

    for line in text.split("\n"):
        if not line.strip() or line.startswith("#"):
            continue
        m = re.match(r"^([^:]+):(\d+):(.*)$", line)
        if not m:
            continue
        fpath, lineno, content = m.group(1), m.group(2), m.group(3)
        if fpath not in grouped:
            grouped[fpath] = []
            order.append(fpath)
        grouped[fpath].append((lineno, content.strip()))

    out: list[str] = []
    for fpath in order:
        out.append(f"{fpath}:")
        for lineno, snippet in grouped[fpath]:
            out.append(f"  L{lineno}: {snippet}")

    return "\n".join(out) + "\n", "dropped command header and grouped grep matches by file path"


def _filter_pytest(text: str) -> tuple[str, str]:
    lines = text.split("\n")
    out: list[str] = []
    in_failures = False
    in_short_summary = False
    in_warnings = False

    for line in lines:
        if line.startswith("=") and "FAILURES" in line:
            in_failures = True
            in_short_summary = False
            in_warnings = False
            out.append(line)
            continue
        if line.startswith("=") and "short test summary info" in line:
            in_failures = False
            in_short_summary = True
            in_warnings = False
            out.append(line)
            continue
        if line.startswith("=") and "warnings summary" in line:
            in_failures = False
            in_short_summary = False
            in_warnings = True
            # Lossy stand-in behavior: skips verbose warnings block.
            continue
        if re.match(r"^=+ .*\b(passed|failed|error)\b.* =+$", line):
            in_failures = False
            in_short_summary = False
            in_warnings = False
            out.append(line)
            continue

        if in_warnings:
            continue
        if in_failures or in_short_summary:
            out.append(line)

    return "\n".join(out).strip() + "\n", (
        "stripped pytest header, PASSED lines, and warnings summary; kept FAILURES and final summary"
    )
