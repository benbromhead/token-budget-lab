export type ArmId = 'plain_none' | 'filter_none' | 'plain_selector' | 'filter_selector';
export type DatasetMode = 'live' | 'fixture';

export type ToolKind = 'git_status' | 'rg_search' | 'pytest';

export type SubmittedStage = 'raw_stdout' | 'filtered_stdout';

export type StackingRegime =
  | 'overlapping_noise_filter_suffices'
  | 'abstention_check'
  | 'distinct_work_complementary'
  | 'cheaper_baseline_wins'
  | 'mostly_overlapping_noise'
  | 'failure_condition_overfiltering';

export interface TranscriptCase {
  case_id: string;
  source_id: string;
  repo: string;
  commit: string;
  path: string;
  tool_kind: ToolKind;
  command_label: string;
  question: string;
  sha256_digest: string;
  char_len: number;
  utf8_byte_len: number;
  raw_text: string;
}

export interface GoldLabel {
  expected_status: 'answerable' | 'abstain';
  required_substrings: string[];
  forbidden_substrings: string[];
  stacking_regime: StackingRegime;
  note: string;
}

export interface FilterResult {
  filter_impl: string;
  is_standin: boolean;
  filtered_text: string;
  filtered_digest: string;
  raw_chars: number;
  raw_bytes: number;
  filtered_chars: number;
  filtered_bytes: number;
  raw_line_count: number;
  filtered_line_count: number;
  kept_raw_line_indices: Set<number>;
  transform_notes: string;
}

export interface EvidenceReceipt {
  source_id: string;
  submitted_stage: SubmittedStage;
  submitted_text_digest: string;
  char_start: number;
  char_end: number;
  quoted_text: string;
  line_start: number | null;
  line_end: number | null;
  is_valid_slice: boolean;
  validation_error: string | null;
}

export interface StageAccountingRow {
  case_id: string;
  arm: ArmId;
  mode: string;
  model: string | null;
  version: string;
  outcome: string;
  valid_span: boolean | null;
  right_evidence: boolean | null;
  abstained: boolean;
  correct_abstention: boolean | null;
  end_to_end_ms: number | null;
  tool_calls: number | null;
  input_uncached_tokens: number | null;
  input_cached_tokens: number | null;
  output_tokens: number | null;
  selector_tokens: number | null;
  measured_cost: number | null;

  tool_kind: ToolKind;
  filter_impl: string;
  filter_is_standin: boolean;
  raw_stdout_chars: number;
  raw_stdout_bytes: number;
  filtered_stdout_chars: number | null;
  filtered_stdout_bytes: number | null;
  selector_input_chars: number | null;
  selector_input_bytes: number | null;
  selector_output_chars: number | null;
  selector_output_bytes: number | null;
  selector_calls: number;
  selector_measured_cost: number | null;
  provider_latency_ms: number | null;
  downstream_context_chars: number;
  downstream_context_bytes: number;
  retries: number;
  submitted_text_digest: string;
  receipt_count: number;
  receipts: EvidenceReceipt[];
}

export interface ArmAggregateSummary {
  arm: ArmId;
  label: string;
  filter_label: string;
  uses_selector: boolean;
  total_cases: number;
  expected_answerable: number;
  expected_abstain: number;
  valid_span_count: number;
  cited_case_count: number;
  right_evidence_count: number;
  correct_abstention_count: number;
  false_abstention_count: number;
  wrong_evidence_valid_span_count: number;
  overfiltered_loss_count: number;
  error_or_invalid_count: number;
  evidence_recall: number;
  abstention_accuracy: number;
  sum_raw_stdout_chars: number;
  sum_filtered_stdout_chars: number | null;
  sum_selector_input_chars: number;
  sum_downstream_context_chars: number;
  sum_selector_calls: number;
  sum_selector_tokens: number | null;
  sum_measured_cost_usd: number | null;
  main_model_tokens_measured: false;
}

export interface CaseBundle {
  transcript: TranscriptCase;
  gold: GoldLabel;
  filterResult: FilterResult;
  armRows: Record<ArmId, StageAccountingRow>;
}
