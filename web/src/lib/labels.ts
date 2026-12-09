import type { ArmId } from '../types';

export const APPROACH_LABELS: Record<ArmId, string> = {
  plain_none: 'Raw CLI output',
  filter_none: 'Filtered CLI output',
  plain_selector: 'Raw output + osp-gen1',
  filter_selector: 'Filtered output + osp-gen1',
};

export const APPROACH_SHORT_LABELS: Record<ArmId, string> = {
  plain_none: 'Raw CLI',
  filter_none: 'Filtered CLI',
  plain_selector: 'Raw + osp-gen1',
  filter_selector: 'Filtered + osp-gen1',
};

export const APPROACH_DESCRIPTIONS: Record<ArmId, string> = {
  plain_none:
    'Passes full terminal output unchanged — wins when output is already tiny.',
  filter_none:
    'Strips boilerplate locally first — smaller, but drops a critical deprecation warning on c06.',
  plain_selector:
    'Lets osp-gen1 pull just the relevant lines from raw output — 6/6 right.',
  filter_selector:
    "Filters locally first, then runs osp-gen1 — cheapest osp-gen1 input, honestly says 'Not found' when the filter deleted c06's warning.",
};

export const CASE_PLAIN_LABELS: Record<string, string> = {
  c01_git_status_dirty_files: 'c01 · git status (dirty files)',
  c02_git_status_untracked_absence: 'c02 · git status (no migrations)',
  c03_search_auth_timeout_needle: 'c03 · rg search (timeout config)',
  c04_search_tiny_exact_hit: 'c04 · rg search (tiny output)',
  c05_pytest_failure_root_cause: 'c05 · pytest (failing test)',
  c06_pytest_warning_overfiltered: 'c06 · pytest (deprecation warning)',
};
