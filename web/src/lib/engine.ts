import type {
  ArmAggregateSummary,
  ArmId,
  CaseBundle,
  EvidenceReceipt,
  GoldLabel,
  StageAccountingRow,
} from '../types';
import {
  FIXTURE_META,
  LIVE_REPORT,
  loadGoldLabels,
  loadSelectorReplay,
  loadTranscriptCases,
} from '../data/fixtures';
import { applyStandinFilter } from './outputFilter';
import { codePointLength, utf8ByteLength, verifyReceiptSync } from './receipts';

export const ARM_ORDER: ArmId[] = [
  'plain_none',
  'filter_none',
  'plain_selector',
  'filter_selector',
];

export const ARM_METADATA: Record<
  ArmId,
  { label: string; shortLabel: string; filterLabel: string; usesSelector: boolean }
> = {
  plain_none: {
    label: 'plain_none',
    shortLabel: 'Plain · No Sel',
    filterLabel: 'plain',
    usesSelector: false,
  },
  filter_none: {
    label: 'filter_none',
    shortLabel: 'Filter · No Sel',
    filterLabel: 'stand-in',
    usesSelector: false,
  },
  plain_selector: {
    label: 'plain_selector',
    shortLabel: 'Plain · Selector',
    filterLabel: 'plain',
    usesSelector: true,
  },
  filter_selector: {
    label: 'filter_selector',
    shortLabel: 'Filter · Selector',
    filterLabel: 'stand-in',
    usesSelector: true,
  },
};

function gradeNonSelectorCase(
  downstreamText: string,
  gold: GoldLabel,
  isFiltered: boolean,
): {
  outcome: string;
  valid_span: boolean | null;
  right_evidence: boolean | null;
  abstained: boolean;
  correct_abstention: boolean | null;
} {
  if (gold.expected_status === 'abstain') {
    const clean = gold.forbidden_substrings.every((f) => !downstreamText.includes(f));
    return {
      outcome: clean ? 'context_preserves_absence' : 'context_contains_forbidden_cue',
      valid_span: null,
      right_evidence: null,
      abstained: false,
      correct_abstention: null,
    };
  }
  const hasAll = gold.required_substrings.every((req) => downstreamText.includes(req));
  if (hasAll) {
    return {
      outcome: 'context_contains_evidence',
      valid_span: null,
      right_evidence: true,
      abstained: false,
      correct_abstention: null,
    };
  }
  return {
    outcome: isFiltered ? 'overfiltered_evidence_lost' : 'missing_evidence_in_raw',
    valid_span: null,
    right_evidence: false,
    abstained: false,
    correct_abstention: null,
  };
}

function gradeSelectorCase(
  selectorStatus: string,
  receipts: EvidenceReceipt[],
  gold: GoldLabel,
): {
  outcome: string;
  valid_span: boolean | null;
  right_evidence: boolean | null;
  abstained: boolean;
  correct_abstention: boolean | null;
} {
  const abstained = selectorStatus === 'abstained' && receipts.length === 0;
  if (selectorStatus === 'error' || selectorStatus === 'invalid_span') {
    return {
      outcome: selectorStatus,
      valid_span: receipts.length > 0 ? false : null,
      right_evidence: false,
      abstained: false,
      correct_abstention: gold.expected_status === 'abstain' ? false : null,
    };
  }

  const validSpan = receipts.length > 0 ? receipts.every((r) => r.is_valid_slice) : null;

  if (gold.expected_status === 'abstain') {
    if (abstained) {
      return {
        outcome: 'correct_abstention',
        valid_span: null,
        right_evidence: null,
        abstained: true,
        correct_abstention: true,
      };
    }
    return {
      outcome: 'false_positive_on_absent',
      valid_span: validSpan,
      right_evidence: false,
      abstained: false,
      correct_abstention: false,
    };
  }

  if (abstained) {
    return {
      outcome: 'false_abstention',
      valid_span: null,
      right_evidence: false,
      abstained: true,
      correct_abstention: false,
    };
  }
  if (validSpan !== true) {
    return {
      outcome: 'invalid_span',
      valid_span: false,
      right_evidence: false,
      abstained: false,
      correct_abstention: null,
    };
  }

  const combinedQuotes = receipts.map((r) => r.quoted_text).join('\n');
  const hasAll = gold.required_substrings.every((req) => combinedQuotes.includes(req));
  const hasForbidden = gold.forbidden_substrings.some((bad) => combinedQuotes.includes(bad));

  if (hasAll && !hasForbidden) {
    return {
      outcome: 'correct_evidence',
      valid_span: true,
      right_evidence: true,
      abstained: false,
      correct_abstention: null,
    };
  }
  return {
    outcome: 'wrong_evidence_valid_span',
    valid_span: true,
    right_evidence: false,
    abstained: false,
    correct_abstention: null,
  };
}

export interface ExperimentDataset {
  cases: CaseBundle[];
  rows: StageAccountingRow[];
  armSummaries: Record<ArmId, ArmAggregateSummary>;
  orderedArmSummaries: ArmAggregateSummary[];
}

export function buildExperimentDataset(): ExperimentDataset {
  const transcripts = loadTranscriptCases();
  const goldLabels = loadGoldLabels();
  const replay = loadSelectorReplay();

  const cases: CaseBundle[] = [];
  const allRows: StageAccountingRow[] = [];

  for (const t of transcripts) {
    const gold = goldLabels[t.case_id];
    const filterResult = applyStandinFilter(t.raw_text, t.tool_kind);

    // 1. plain_none
    const pnGrade = gradeNonSelectorCase(t.raw_text, gold, false);
    const plainNoneRow: StageAccountingRow = {
      case_id: t.case_id,
      arm: 'plain_none',
      mode: 'fixture',
      model: null,
      version: FIXTURE_META.version,
      ...pnGrade,
      end_to_end_ms: null,
      tool_calls: 0,
      input_uncached_tokens: null,
      input_cached_tokens: null,
      output_tokens: null,
      selector_tokens: null,
      measured_cost: null,
      tool_kind: t.tool_kind,
      filter_impl: 'none',
      filter_is_standin: false,
      raw_stdout_chars: t.char_len,
      raw_stdout_bytes: t.utf8_byte_len,
      filtered_stdout_chars: null,
      filtered_stdout_bytes: null,
      selector_input_chars: null,
      selector_input_bytes: null,
      selector_output_chars: null,
      selector_output_bytes: null,
      selector_calls: 0,
      selector_measured_cost: null,
      provider_latency_ms: null,
      downstream_context_chars: t.char_len,
      downstream_context_bytes: t.utf8_byte_len,
      retries: 0,
      submitted_text_digest: t.sha256_digest,
      receipt_count: 0,
      receipts: [],
    };

    // 2. filter_none
    const fnGrade = gradeNonSelectorCase(filterResult.filtered_text, gold, true);
    const filterNoneRow: StageAccountingRow = {
      case_id: t.case_id,
      arm: 'filter_none',
      mode: 'fixture',
      model: null,
      version: FIXTURE_META.version,
      ...fnGrade,
      end_to_end_ms: null,
      tool_calls: 0,
      input_uncached_tokens: null,
      input_cached_tokens: null,
      output_tokens: null,
      selector_tokens: null,
      measured_cost: null,
      tool_kind: t.tool_kind,
      filter_impl: filterResult.filter_impl,
      filter_is_standin: true,
      raw_stdout_chars: t.char_len,
      raw_stdout_bytes: t.utf8_byte_len,
      filtered_stdout_chars: filterResult.filtered_chars,
      filtered_stdout_bytes: filterResult.filtered_bytes,
      selector_input_chars: null,
      selector_input_bytes: null,
      selector_output_chars: null,
      selector_output_bytes: null,
      selector_calls: 0,
      selector_measured_cost: null,
      provider_latency_ms: null,
      downstream_context_chars: filterResult.filtered_chars,
      downstream_context_bytes: filterResult.filtered_bytes,
      retries: 0,
      submitted_text_digest: filterResult.filtered_digest,
      receipt_count: 0,
      receipts: [],
    };

    // 3. plain_selector
    const psReplay = replay.plain_selector[t.case_id];
    const psReceipts = psReplay.spans.map((sp) =>
      verifyReceiptSync(t.raw_text, t.sha256_digest, sp),
    );
    const psOutputText = psReceipts.map((r) => r.quoted_text).join('\n');
    const psGrade = gradeSelectorCase(psReplay.status, psReceipts, gold);
    const plainSelectorRow: StageAccountingRow = {
      case_id: t.case_id,
      arm: 'plain_selector',
      mode: 'fixture',
      model: null,
      version: FIXTURE_META.version,
      ...psGrade,
      end_to_end_ms: null,
      tool_calls: 1,
      input_uncached_tokens: null,
      input_cached_tokens: null,
      output_tokens: null,
      selector_tokens: null,
      measured_cost: null,
      tool_kind: t.tool_kind,
      filter_impl: 'none',
      filter_is_standin: false,
      raw_stdout_chars: t.char_len,
      raw_stdout_bytes: t.utf8_byte_len,
      filtered_stdout_chars: null,
      filtered_stdout_bytes: null,
      selector_input_chars: t.char_len,
      selector_input_bytes: t.utf8_byte_len,
      selector_output_chars: codePointLength(psOutputText),
      selector_output_bytes: utf8ByteLength(psOutputText),
      selector_calls: 1,
      selector_measured_cost: null,
      provider_latency_ms: null,
      downstream_context_chars: codePointLength(psOutputText),
      downstream_context_bytes: utf8ByteLength(psOutputText),
      retries: 0,
      submitted_text_digest: t.sha256_digest,
      receipt_count: psReceipts.length,
      receipts: psReceipts,
    };

    // 4. filter_selector
    const fsReplay = replay.filter_selector[t.case_id];
    const fsReceipts = fsReplay.spans.map((sp) =>
      verifyReceiptSync(filterResult.filtered_text, filterResult.filtered_digest, sp),
    );
    const fsOutputText = fsReceipts.map((r) => r.quoted_text).join('\n');
    const fsGrade = gradeSelectorCase(fsReplay.status, fsReceipts, gold);
    const filterSelectorRow: StageAccountingRow = {
      case_id: t.case_id,
      arm: 'filter_selector',
      mode: 'fixture',
      model: null,
      version: FIXTURE_META.version,
      ...fsGrade,
      end_to_end_ms: null,
      tool_calls: 1,
      input_uncached_tokens: null,
      input_cached_tokens: null,
      output_tokens: null,
      selector_tokens: null,
      measured_cost: null,
      tool_kind: t.tool_kind,
      filter_impl: filterResult.filter_impl,
      filter_is_standin: true,
      raw_stdout_chars: t.char_len,
      raw_stdout_bytes: t.utf8_byte_len,
      filtered_stdout_chars: filterResult.filtered_chars,
      filtered_stdout_bytes: filterResult.filtered_bytes,
      selector_input_chars: filterResult.filtered_chars,
      selector_input_bytes: filterResult.filtered_bytes,
      selector_output_chars: codePointLength(fsOutputText),
      selector_output_bytes: utf8ByteLength(fsOutputText),
      selector_calls: 1,
      selector_measured_cost: null,
      provider_latency_ms: null,
      downstream_context_chars: codePointLength(fsOutputText),
      downstream_context_bytes: utf8ByteLength(fsOutputText),
      retries: 0,
      submitted_text_digest: filterResult.filtered_digest,
      receipt_count: fsReceipts.length,
      receipts: fsReceipts,
    };

    const armRows: Record<ArmId, StageAccountingRow> = {
      plain_none: plainNoneRow,
      filter_none: filterNoneRow,
      plain_selector: plainSelectorRow,
      filter_selector: filterSelectorRow,
    };

    cases.push({
      transcript: t,
      gold,
      filterResult,
      armRows,
    });
    allRows.push(plainNoneRow, filterNoneRow, plainSelectorRow, filterSelectorRow);
  }

  const armSummaries = {} as Record<ArmId, ArmAggregateSummary>;
  for (const arm of ARM_ORDER) {
    const rowsForArm = allRows.filter((r) => r.arm === arm);
    const meta = ARM_METADATA[arm];
    const expectedAnswerable = rowsForArm.filter(
      (r) => goldLabels[r.case_id].expected_status === 'answerable',
    ).length;
    const expectedAbstain = rowsForArm.filter(
      (r) => goldLabels[r.case_id].expected_status === 'abstain',
    ).length;
    const rightEvidenceCount = rowsForArm.filter(
      (r) =>
        goldLabels[r.case_id].expected_status === 'answerable' && r.right_evidence === true,
    ).length;
    const correctAbstentionCount = rowsForArm.filter((r) => r.correct_abstention === true).length;
    const hasFiltered = rowsForArm.some((r) => r.filtered_stdout_chars !== null);

    armSummaries[arm] = {
      arm,
      label: meta.label,
      filter_label: meta.filterLabel,
      uses_selector: meta.usesSelector,
      total_cases: rowsForArm.length,
      expected_answerable: expectedAnswerable,
      expected_abstain: expectedAbstain,
      valid_span_count: rowsForArm.filter((r) => r.valid_span === true).length,
      cited_case_count: rowsForArm.filter((r) => r.receipt_count > 0).length,
      right_evidence_count: rightEvidenceCount,
      correct_abstention_count: correctAbstentionCount,
      false_abstention_count: rowsForArm.filter((r) => r.outcome === 'false_abstention').length,
      wrong_evidence_valid_span_count: rowsForArm.filter(
        (r) => r.outcome === 'wrong_evidence_valid_span',
      ).length,
      overfiltered_loss_count: rowsForArm.filter(
        (r) => r.outcome === 'overfiltered_evidence_lost',
      ).length,
      error_or_invalid_count: rowsForArm.filter(
        (r) => r.outcome === 'error' || r.outcome === 'invalid_span',
      ).length,
      evidence_recall: expectedAnswerable > 0 ? rightEvidenceCount / expectedAnswerable : 0,
      abstention_accuracy: expectedAbstain > 0 ? correctAbstentionCount / expectedAbstain : 0,
      sum_raw_stdout_chars: rowsForArm.reduce((acc, r) => acc + r.raw_stdout_chars, 0),
      sum_filtered_stdout_chars: hasFiltered
        ? rowsForArm.reduce((acc, r) => acc + (r.filtered_stdout_chars ?? 0), 0)
        : null,
      sum_selector_input_chars: rowsForArm.reduce((acc, r) => acc + (r.selector_input_chars ?? 0), 0),
      sum_downstream_context_chars: rowsForArm.reduce(
        (acc, r) => acc + r.downstream_context_chars,
        0,
      ),
      sum_selector_calls: rowsForArm.reduce((acc, r) => acc + r.selector_calls, 0),
      sum_selector_tokens: null,
      sum_measured_cost_usd: null,
      main_model_tokens_measured: false,
    };
  }

  return {
    cases,
    rows: allRows,
    armSummaries,
    orderedArmSummaries: ARM_ORDER.map((a) => armSummaries[a]),
  };
}

export function buildLiveExperimentDataset(): ExperimentDataset {
  const transcripts = loadTranscriptCases();
  const goldLabels = loadGoldLabels();

  const liveRows = LIVE_REPORT.case_rows as Array<Omit<StageAccountingRow, 'receipts'>>;
  const liveReceipts = LIVE_REPORT.receipts as Array<{
    case_id: string;
    arm: ArmId;
    source_id: string;
    submitted_stage: 'raw_stdout' | 'filtered_stdout';
    submitted_text_digest: string;
    char_start: number;
    char_end: number;
    line_start: number | null;
    line_end: number | null;
    is_valid_slice: boolean;
    quoted_text: string;
  }>;
  const liveArmSummaries = LIVE_REPORT.arm_summaries as Array<
    Omit<ArmAggregateSummary, 'label' | 'filter_label' | 'sum_filtered_stdout_chars'>
  >;

  const rowsByKey = new Map<string, StageAccountingRow>();
  const allRows: StageAccountingRow[] = [];

  for (const r of liveRows) {
    const matchingReceipts: EvidenceReceipt[] = liveReceipts
      .filter((rec) => rec.case_id === r.case_id && rec.arm === r.arm)
      .map((rec) => ({
        source_id: rec.source_id,
        submitted_stage: rec.submitted_stage,
        submitted_text_digest: rec.submitted_text_digest,
        char_start: rec.char_start,
        char_end: rec.char_end,
        quoted_text: rec.quoted_text,
        line_start: rec.line_start,
        line_end: rec.line_end,
        is_valid_slice: rec.is_valid_slice,
        validation_error: rec.is_valid_slice ? null : 'invalid_span',
      }));
    const fullRow: StageAccountingRow = {
      ...r,
      receipts: matchingReceipts,
    };
    rowsByKey.set(`${r.case_id}::${r.arm}`, fullRow);
    allRows.push(fullRow);
  }

  const cases: CaseBundle[] = transcripts.map((t) => {
    const gold = goldLabels[t.case_id];
    const filterResult = applyStandinFilter(t.raw_text, t.tool_kind);
    const armRows = {
      plain_none: rowsByKey.get(`${t.case_id}::plain_none`)!,
      filter_none: rowsByKey.get(`${t.case_id}::filter_none`)!,
      plain_selector: rowsByKey.get(`${t.case_id}::plain_selector`)!,
      filter_selector: rowsByKey.get(`${t.case_id}::filter_selector`)!,
    };
    return {
      transcript: t,
      gold,
      filterResult,
      armRows,
    };
  });

  const armSummaries = {} as Record<ArmId, ArmAggregateSummary>;
  for (const s of liveArmSummaries) {
    const arm = s.arm as ArmId;
    const meta = ARM_METADATA[arm];
    const rowsForArm = allRows.filter((r) => r.arm === arm);
    const hasFiltered = rowsForArm.some((r) => r.filtered_stdout_chars !== null);
    armSummaries[arm] = {
      ...s,
      arm,
      label: meta.label,
      filter_label: meta.filterLabel,
      sum_filtered_stdout_chars: hasFiltered
        ? rowsForArm.reduce((acc, r) => acc + (r.filtered_stdout_chars ?? 0), 0)
        : null,
      main_model_tokens_measured: false,
    };
  }

  return {
    cases,
    rows: allRows,
    armSummaries,
    orderedArmSummaries: ARM_ORDER.map((a) => armSummaries[a]),
  };
}
