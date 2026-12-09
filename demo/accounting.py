"""Stage-by-stage accounting schema for the 2x2 filtering x selection experiment.

Explicitly separates:
- Raw CLI stdout chars & UTF-8 bytes
- Filtered CLI stdout chars & UTF-8 bytes (when output filter arm is active)
- Selector stage input/output chars & bytes, calls, provider tokens & cost (never double-counted)
- Downstream context chars & bytes handed to a main coding agent
- Main-model uncached/cached/output tokens and billing cost (strictly null when unmeasured)
- Local timings vs provider-reported compute latency vs retries
"""

from __future__ import annotations

from dataclasses import asdict, dataclass
from typing import Any

ARMS = (
    "plain_none",
    "filter_none",
    "plain_selector",
    "filter_selector",
)


@dataclass(frozen=True)
class StageAccountingRow:
    # Core evaluation metric fields
    case_id: str
    arm: str
    mode: str
    model: str | None
    version: str
    outcome: str
    valid_span: bool | None
    right_evidence: bool | None
    abstained: bool
    correct_abstention: bool | None
    end_to_end_ms: float | None
    tool_calls: int | None
    input_uncached_tokens: int | None
    input_cached_tokens: int | None
    output_tokens: int | None
    selector_tokens: int | None
    measured_cost: float | None

    # Explicit stage-by-stage breakdown (never conflates chars/bytes/tokens/billing)
    tool_kind: str
    filter_impl: str
    filter_is_standin: bool
    raw_stdout_chars: int
    raw_stdout_bytes: int
    filtered_stdout_chars: int | None
    filtered_stdout_bytes: int | None
    filter_local_ms: float | None
    selector_input_chars: int | None
    selector_input_bytes: int | None
    selector_output_chars: int | None
    selector_output_bytes: int | None
    selector_calls: int
    selector_measured_cost: float | None
    provider_latency_ms: float | None
    downstream_context_chars: int
    downstream_context_bytes: int
    retries: int
    submitted_text_digest: str
    receipt_count: int
    notes: str | None = None

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass(frozen=True)
class ArmAggregateSummary:
    arm: str
    mode: str
    filter_impl: str
    uses_selector: bool
    total_cases: int
    expected_answerable: int
    expected_abstain: int
    valid_span_count: int
    cited_case_count: int
    right_evidence_count: int
    correct_abstention_count: int
    false_abstention_count: int
    wrong_evidence_valid_span_count: int
    overfiltered_loss_count: int
    error_or_invalid_count: int
    evidence_recall: float
    abstention_accuracy: float
    answerable_coverage: float
    sum_raw_stdout_chars: int
    sum_selector_input_chars: int
    sum_downstream_context_chars: int
    sum_selector_calls: int
    sum_retries: int
    sum_selector_tokens: int | None
    sum_measured_cost_usd: float | None
    main_model_tokens_measured: bool

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)
