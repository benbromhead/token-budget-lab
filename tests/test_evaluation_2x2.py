"""Tests for the 2x2 evaluation rubric separating valid slice, right evidence, and abstention."""

from __future__ import annotations

from demo.evaluate import grade_selector_case
from demo.receipts import EvidenceReceipt, load_gold_labels, load_manifest, verify_receipt
from demo.runner import execute_filter_ablation


def test_2x2_fixture_outcomes_and_failure_condition() -> None:
    result = execute_filter_ablation(mode="fixture")
    summaries = {s["arm"]: s for s in result["arm_summaries"]}

    # plain_none: 5/5 answerable context contains evidence (cheaper baseline wins on tiny c04)
    assert summaries["plain_none"]["right_evidence_count"] == 5
    assert summaries["plain_none"]["overfiltered_loss_count"] == 0

    # filter_none: loses c06 due to over-filtering warnings summary
    assert summaries["filter_none"]["right_evidence_count"] == 4
    assert summaries["filter_none"]["overfiltered_loss_count"] == 1

    # plain_selector: 5/5 right evidence, 1/1 abstention, 5/5 valid spans
    assert summaries["plain_selector"]["right_evidence_count"] == 5
    assert summaries["plain_selector"]["correct_abstention_count"] == 1
    assert summaries["plain_selector"]["valid_span_count"] == 5
    assert summaries["plain_selector"]["wrong_evidence_valid_span_count"] == 0

    # filter_selector: 4/5 right evidence, 1/1 abstention, 5/5 valid spans, 1 valid-but-wrong on c06
    assert summaries["filter_selector"]["right_evidence_count"] == 4
    assert summaries["filter_selector"]["correct_abstention_count"] == 1
    assert summaries["filter_selector"]["valid_span_count"] == 5
    assert summaries["filter_selector"]["wrong_evidence_valid_span_count"] == 1

    # Verify the specific c06 failure condition row explicitly separates valid_span vs right_evidence
    c06_fs = next(
        r
        for r in result["case_rows"]
        if r["case_id"] == "c06_pytest_warning_overfiltered" and r["arm"] == "filter_selector"
    )
    assert c06_fs["valid_span"] is True
    assert c06_fs["right_evidence"] is False
    assert c06_fs["outcome"] == "wrong_evidence_valid_span"


def test_valid_slice_citing_legacy_decoy_fails_right_evidence() -> None:
    _, cases = load_manifest()
    gold = load_gold_labels()
    c03 = next(c for c in cases if c.case_id == "c03_search_auth_timeout_needle")
    decoy = "legacy/gateway_v1.py:12:LEGACY_RETRY_TIMEOUT_S = 45.0  # retired in v2.0"
    start = c03.raw_text.index(decoy)
    end = start + len(decoy)

    verified = verify_receipt(
        c03.raw_text,
        c03.sha256_digest,
        EvidenceReceipt(
            source_id=c03.source_id,
            repo=c03.repo,
            commit=c03.commit,
            path=c03.path,
            submitted_stage="raw_stdout",
            submitted_text_digest=c03.sha256_digest,
            char_start=start,
            char_end=end,
            quoted_text=decoy,
            status="verified",
        ),
    )
    assert verified.is_valid_slice is True
    outcome, valid_span, right_ev, abst, _ = grade_selector_case(
        "answered", (verified,), gold["c03_search_auth_timeout_needle"]
    )
    assert valid_span is True
    assert right_ev is False
    assert abst is False
    assert outcome == "wrong_evidence_valid_span"


def test_always_abstain_never_scores_as_success() -> None:
    gold = load_gold_labels()
    false_abstentions = 0
    correct_abstentions = 0
    for cid, label in gold.items():
        outcome, _, right_ev, abst, c_abst = grade_selector_case("abstained", (), label)
        assert abst is True
        if label["expected_status"] == "answerable":
            assert outcome == "false_abstention"
            assert right_ev is False
            assert c_abst is False
            false_abstentions += 1
        else:
            assert outcome == "correct_abstention"
            assert c_abst is True
            correct_abstentions += 1

    assert false_abstentions == 5
    assert correct_abstentions == 1
