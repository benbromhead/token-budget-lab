"""Evaluation rubric for the 2x2 filtering x selection experiment.

Separates:
- valid_span (exact code-point slice + digest check for selector arms; None for non-selector arms)
- right_evidence (downstream context or verified span contains all required gold cues and no forbidden decoys)
- correct_abstention (selector explicitly abstains on unanswerable cases; non-selector arms do not abstain)
- overfiltered_evidence_lost (lossy filter dropped evidence before reaching agent or selector)
- error / invalid_span (distinct failure outcomes)

Preserves answerable recall and coverage so abstaining on everything yields 0.0 recall.
"""

from __future__ import annotations

from typing import Any

from demo.accounting import ArmAggregateSummary, StageAccountingRow
from demo.receipts import EvidenceReceipt


def grade_non_selector_case(
    downstream_text: str,
    gold: dict[str, Any],
    *,
    is_filtered: bool,
) -> tuple[str, bool | None, bool | None, bool, bool | None]:
    """Grade `plain_none` or `filter_none` context preservation against gold truth.

    Returns (outcome, valid_span, right_evidence, abstained, correct_abstention).
    """
    exp_status = gold["expected_status"]
    if exp_status == "abstain":
        # Non-selector pass-through arms do not emit abstention decisions; they pass context through.
        forbidden = gold.get("forbidden_substrings", [])
        clean = all(f not in downstream_text for f in forbidden)
        return (
            "context_preserves_absence" if clean else "context_contains_forbidden_cue",
            None,
            None,
            False,
            None,
        )

    required = gold.get("required_substrings", [])
    has_all = all(req in downstream_text for req in required)
    if has_all:
        return ("context_contains_evidence", None, True, False, None)
    if is_filtered:
        return ("overfiltered_evidence_lost", None, False, False, None)
    return ("missing_evidence_in_raw", None, False, False, None)


def _matches_acceptable_line_spans(
    receipts: tuple[EvidenceReceipt, ...],
    gold: dict[str, Any],
    submitted_text: str | None,
    forbidden: list[str],
) -> bool:
    rules = gold.get("acceptable_line_spans") or []
    if not rules or submitted_text is None:
        return False

    lines = submitted_text.split("\n")
    for rule in rules:
        line_contains = str(rule.get("line_contains", ""))
        rule_required = [str(s) for s in rule.get("required_substrings", [])]
        if not line_contains or not rule_required:
            continue
        for r in receipts:
            if not r.is_valid_slice or r.line_start is None or r.line_end is None:
                continue
            if r.line_start < 1 or r.line_end > len(lines) or r.line_start > r.line_end:
                continue
            covered_lines = "\n".join(lines[r.line_start - 1 : r.line_end])
            if line_contains not in covered_lines:
                continue
            if any(bad in covered_lines for bad in forbidden):
                continue
            if all(req in r.quoted_text for req in rule_required):
                return True
    return False


def grade_selector_case(
    selector_status: str,
    receipts: tuple[EvidenceReceipt, ...],
    gold: dict[str, Any],
    *,
    evidence_receipts: tuple[EvidenceReceipt, ...] = (),
    submitted_text: str | None = None,
) -> tuple[str, bool | None, bool | None, bool, bool | None]:
    """Grade `plain_selector` or `filter_selector` separating valid_span, right_evidence, and abstention.

    Returns (outcome, valid_span, right_evidence, abstained, correct_abstention).
    """
    exp_status = gold["expected_status"]
    abstained = selector_status == "abstained" and len(receipts) == 0

    if selector_status in ("error", "invalid_span"):
        valid_span = False if receipts else None
        return (selector_status, valid_span, False, False, False if exp_status == "abstain" else None)

    valid_span = (
        all(r.is_valid_slice for r in receipts) if receipts else None
    )

    if exp_status == "abstain":
        if abstained:
            return ("correct_abstention", None, None, True, True)
        return ("false_positive_on_absent", valid_span, False, False, False)

    # Expected answerable
    if abstained:
        return ("false_abstention", None, False, True, False)

    if valid_span is not True:
        return ("invalid_span", False, False, False, None)

    combined_quotes = "\n".join(r.quoted_text for r in receipts)
    required = gold.get("required_substrings", [])
    forbidden = gold.get("forbidden_substrings", [])
    has_forbidden = any(bad in combined_quotes for bad in forbidden)
    if has_forbidden:
        return ("wrong_evidence_valid_span", True, False, False, None)

    has_all = all(req in combined_quotes for req in required)
    if not has_all and evidence_receipts:
        clean_evidence_quotes = [
            ev.quoted_text
            for ev in evidence_receipts
            if ev.is_valid_slice and not any(bad in ev.quoted_text for bad in forbidden)
        ]
        if clean_evidence_quotes:
            combined_with_ev = "\n".join([combined_quotes, *clean_evidence_quotes])
            has_all = all(req in combined_with_ev for req in required)

    if not has_all:
        has_all = _matches_acceptable_line_spans(receipts, gold, submitted_text, forbidden)

    if has_all:
        return ("correct_evidence", True, True, False, None)
    return ("wrong_evidence_valid_span", True, False, False, None)


def summarize_arm(
    rows: list[StageAccountingRow],
    gold_labels: dict[str, dict[str, Any]],
) -> ArmAggregateSummary:
    """Aggregate stage accounting and evaluation metrics for one arm in the 2x2 matrix."""
    if not rows:
        raise ValueError("Cannot summarize empty arm rows")

    arm = rows[0].arm
    mode = rows[0].mode
    filter_impl = rows[0].filter_impl
    uses_selector = arm in ("plain_selector", "filter_selector")

    expected_answerable = sum(
        1 for r in rows if gold_labels[r.case_id]["expected_status"] == "answerable"
    )
    expected_abstain = sum(
        1 for r in rows if gold_labels[r.case_id]["expected_status"] == "abstain"
    )
    valid_span_count = sum(1 for r in rows if r.valid_span is True)
    cited_case_count = sum(1 for r in rows if r.receipt_count > 0)
    right_evidence_count = sum(
        1
        for r in rows
        if gold_labels[r.case_id]["expected_status"] == "answerable" and r.right_evidence is True
    )
    correct_abstention_count = sum(1 for r in rows if r.correct_abstention is True)
    false_abstention_count = sum(1 for r in rows if r.outcome == "false_abstention")
    wrong_evidence_valid_span_count = sum(
        1 for r in rows if r.outcome == "wrong_evidence_valid_span"
    )
    overfiltered_loss_count = sum(1 for r in rows if r.outcome == "overfiltered_evidence_lost")
    error_or_invalid_count = sum(1 for r in rows if r.outcome in ("error", "invalid_span"))

    answerable_non_abstain = sum(
        1
        for r in rows
        if gold_labels[r.case_id]["expected_status"] == "answerable"
        and not r.abstained
        and r.outcome not in ("error", "invalid_span", "overfiltered_evidence_lost")
    )

    token_vals = [r.selector_tokens for r in rows if r.selector_tokens is not None]
    cost_vals = [r.measured_cost for r in rows if r.measured_cost is not None]

    return ArmAggregateSummary(
        arm=arm,
        mode=mode,
        filter_impl=filter_impl,
        uses_selector=uses_selector,
        total_cases=len(rows),
        expected_answerable=expected_answerable,
        expected_abstain=expected_abstain,
        valid_span_count=valid_span_count,
        cited_case_count=cited_case_count,
        right_evidence_count=right_evidence_count,
        correct_abstention_count=correct_abstention_count,
        false_abstention_count=false_abstention_count,
        wrong_evidence_valid_span_count=wrong_evidence_valid_span_count,
        overfiltered_loss_count=overfiltered_loss_count,
        error_or_invalid_count=error_or_invalid_count,
        evidence_recall=round(
            right_evidence_count / expected_answerable if expected_answerable else 0.0, 4
        ),
        abstention_accuracy=round(
            correct_abstention_count / expected_abstain if expected_abstain else 0.0, 4
        ),
        answerable_coverage=round(
            answerable_non_abstain / expected_answerable if expected_answerable else 0.0, 4
        ),
        sum_raw_stdout_chars=sum(r.raw_stdout_chars for r in rows),
        sum_selector_input_chars=sum(r.selector_input_chars or 0 for r in rows),
        sum_downstream_context_chars=sum(r.downstream_context_chars for r in rows),
        sum_selector_calls=sum(r.selector_calls for r in rows),
        sum_retries=sum(r.retries for r in rows),
        sum_selector_tokens=sum(token_vals) if token_vals else None,
        sum_measured_cost_usd=round(sum(cost_vals), 9) if cost_vals else None,
        main_model_tokens_measured=False,
    )
