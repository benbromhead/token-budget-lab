import manifestJson from '../../../fixtures/manifest.json';
import goldLabelsJson from '../../../fixtures/gold_labels.json';
import replayJson from '../../../fixtures/synthetic_selector_replay.json';
import liveReportJson from '../../../examples/live_osp_gen1_report.json';

import gitDirtyRaw from '../../../fixtures/transcripts/git_status_dirty.txt?raw';
import gitNoMigrationsRaw from '../../../fixtures/transcripts/git_status_no_migrations.txt?raw';
import rgTimeoutRaw from '../../../fixtures/transcripts/rg_timeout_search.txt?raw';
import rgTinyRaw from '../../../fixtures/transcripts/rg_tiny_currency.txt?raw';
import pytestFailureRaw from '../../../fixtures/transcripts/pytest_failure_run.txt?raw';
import pytestWarningRaw from '../../../fixtures/transcripts/pytest_warning_run.txt?raw';

import type {
  GoldLabel,
  StackingRegime,
  SubmittedStage,
  ToolKind,
  TranscriptCase,
} from '../types';
import { codePointLength, normalizeText, utf8ByteLength } from '../lib/receipts';

const RAW_TRANSCRIPTS: Record<string, string> = {
  git_status_dirty: gitDirtyRaw,
  git_status_no_migrations: gitNoMigrationsRaw,
  rg_timeout_search: rgTimeoutRaw,
  rg_tiny_currency: rgTinyRaw,
  pytest_failure_run: pytestFailureRaw,
  pytest_warning_run: pytestWarningRaw,
};

export const FIXTURE_META = {
  fixture_id: manifestJson.fixture_id,
  schema_version: manifestJson.schema_version,
  repo: manifestJson.repo,
  commit: manifestJson.commit,
  replay_type: replayJson.replay_type,
  notice: replayJson.notice,
  model: replayJson.model as string | null,
  version: replayJson.version,
};

export const REGIME_LABELS: Record<StackingRegime, { label: string; short: string; tone: 'emerald' | 'amber' | 'rose' | 'indigo' | 'slate' }> = {
  overlapping_noise_filter_suffices: {
    label: 'Boilerplate noise (local filter helps)',
    short: 'Boilerplate noise',
    tone: 'slate',
  },
  abstention_check: {
    label: "Not-found check (answer isn't in output)",
    short: 'Not-found check',
    tone: 'indigo',
  },
  distinct_work_complementary: {
    label: 'Decoy matches (filter + osp-gen1 stack)',
    short: 'Filter + osp-gen1 stack',
    tone: 'emerald',
  },
  cheaper_baseline_wins: {
    label: 'Already tiny (171 chars — raw output wins)',
    short: 'Raw output wins',
    tone: 'indigo',
  },
  mostly_overlapping_noise: {
    label: 'Verbose traceback (both trim boilerplate)',
    short: 'Verbose traceback',
    tone: 'slate',
  },
  failure_condition_overfiltering: {
    label: 'Over-filtering deletes needed warning',
    short: 'Warning deleted!',
    tone: 'rose',
  },
};

export interface RawSelectorReplayEntry {
  status: 'answered' | 'abstained' | 'error' | 'invalid_span';
  spans: Array<{
    source_id: string;
    submitted_stage: SubmittedStage;
    submitted_text_digest: string;
    char_start: number;
    char_end: number;
    quoted_text: string;
  }>;
}

export function loadTranscriptCases(): TranscriptCase[] {
  return manifestJson.cases.map((c) => {
    const norm = normalizeText(RAW_TRANSCRIPTS[c.source_id]);
    return {
      case_id: c.case_id,
      source_id: c.source_id,
      repo: c.repo,
      commit: c.commit,
      path: c.path,
      tool_kind: c.tool_kind as ToolKind,
      command_label: c.command_label,
      question: c.question,
      sha256_digest: c.sha256_digest,
      char_len: codePointLength(norm),
      utf8_byte_len: utf8ByteLength(norm),
      raw_text: norm,
    };
  });
}

export function loadGoldLabels(): Record<string, GoldLabel> {
  return goldLabelsJson.labels as Record<string, GoldLabel>;
}

export const LIVE_RUN_DATE = '2026-12-09';
export const LIVE_REPORT = liveReportJson;

export function loadSelectorReplay(): Record<'plain_selector' | 'filter_selector', Record<string, RawSelectorReplayEntry>> {
  return replayJson.arms as Record<'plain_selector' | 'filter_selector', Record<string, RawSelectorReplayEntry>>;
}
