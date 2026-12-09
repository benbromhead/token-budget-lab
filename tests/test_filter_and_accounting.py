"""Tests for the deterministic RTK stand-in filter and stage-by-stage accounting invariants."""

from __future__ import annotations

from demo.output_filter import STANDIN_FILTER_VERSION, apply_standin_filter
from demo.receipts import load_manifest
from demo.runner import execute_filter_ablation


def test_standin_filter_labels_itself_and_behaves_per_tool_kind() -> None:
    _, cases = load_manifest()
    by_id = {c.case_id: c for c in cases}

    # git_status trims hints/untracked while preserving Unicode filename
    git_f = apply_standin_filter(by_id["c01_git_status_dirty_files"].raw_text, "git_status")
    assert git_f.is_standin is True
    assert git_f.filter_impl == STANDIN_FILTER_VERSION
    assert git_f.filtered_chars < git_f.raw_chars
    assert "src/ledger/export_café.py" in git_f.filtered_text
    assert "(use \"git add" not in git_f.filtered_text

    # rg_search groups by file path but keeps decoys intact
    rg_f = apply_standin_filter(by_id["c03_search_auth_timeout_needle"].raw_text, "rg_search")
    assert rg_f.filtered_chars < rg_f.raw_chars
    assert "LEGACY_RETRY_TIMEOUT_S = 45.0" in rg_f.filtered_text
    assert "ACTIVE_RETRY_TIMEOUT_S = 12.5" in rg_f.filtered_text

    # pytest strips PASSED lines while keeping failure traceback on c05
    py_fail = apply_standin_filter(by_id["c05_pytest_failure_root_cause"].raw_text, "pytest")
    assert py_fail.filtered_chars < py_fail.raw_chars
    assert "PASSED" not in py_fail.filtered_text
    assert "test_eur_split_remainder" in py_fail.filtered_text

    # pytest drops warnings summary on c06 (intentional realistic failure condition)
    py_warn = apply_standin_filter(by_id["c06_pytest_warning_overfiltered"].raw_text, "pytest")
    assert "DeprecationWarning" not in py_warn.filtered_text
    assert "8 passed, 1 warning" in py_warn.filtered_text


def test_stage_accounting_separates_stages_and_keeps_unmeasured_fields_null() -> None:
    result = execute_filter_ablation(mode="fixture")
    rows = result["case_rows"]
    assert len(rows) == 24  # 4 arms x 6 cases

    required_keys = {
        "case_id",
        "arm",
        "mode",
        "model",
        "version",
        "outcome",
        "valid_span",
        "right_evidence",
        "abstained",
        "end_to_end_ms",
        "tool_calls",
        "input_uncached_tokens",
        "input_cached_tokens",
        "output_tokens",
        "selector_tokens",
        "measured_cost",
        "raw_stdout_chars",
        "raw_stdout_bytes",
        "filtered_stdout_chars",
        "selector_input_chars",
        "selector_output_chars",
        "downstream_context_chars",
        "retries",
    }

    for row in rows:
        assert required_keys.issubset(row.keys())
        # Unmeasured live provider/main-model tokens & cost must stay strictly None in fixture replay.
        assert row["input_uncached_tokens"] is None
        assert row["input_cached_tokens"] is None
        assert row["output_tokens"] is None
        assert row["selector_tokens"] is None
        assert row["measured_cost"] is None
        assert row["provider_latency_ms"] is None

        # Verify stage accounting consistency without hiding selector input overhead.
        if row["arm"] == "plain_none":
            assert row["filtered_stdout_chars"] is None
            assert row["selector_input_chars"] is None
            assert row["downstream_context_chars"] == row["raw_stdout_chars"]
        elif row["arm"] == "filter_none":
            assert row["filter_is_standin"] is True
            assert row["selector_input_chars"] is None
            assert row["downstream_context_chars"] == row["filtered_stdout_chars"]
        elif row["arm"] == "plain_selector":
            assert row["filtered_stdout_chars"] is None
            assert row["selector_input_chars"] == row["raw_stdout_chars"]
            assert row["downstream_context_chars"] == row["selector_output_chars"]
        elif row["arm"] == "filter_selector":
            assert row["filter_is_standin"] is True
            assert row["selector_input_chars"] == row["filtered_stdout_chars"]
            assert row["downstream_context_chars"] == row["selector_output_chars"]
