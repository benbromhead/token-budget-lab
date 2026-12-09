/**
 * Pure TypeScript port of `demo/output_filter.py` (`rtk_standin_offline_v1`).
 *
 * IMPORTANT: This is an explicit deterministic stand-in filter (not a pinned `rtk` binary).
 * Mirrors the exact line-filtering rules for `git_status`, `rg_search`, and `pytest`
 * so SHA-256 digests and filtered char/byte counts match Python byte-for-byte.
 */

import type { FilterResult, ToolKind } from '../types';
import { codePointLength, normalizeText, utf8ByteLength } from './receipts';
import { sha256SyncDigest } from './sha256';

export const STANDIN_FILTER_VERSION = 'rtk_standin_offline_v1';

function filterGitStatus(text: string): {
  filtered: string;
  keptIndices: Set<number>;
  note: string;
} {
  const lines = text.split('\n');
  const out: string[] = [];
  const keptIndices = new Set<number>();
  let section: 'header' | 'staged' | 'unstaged' | 'untracked' = 'header';
  const untracked: Array<{ path: string; rawIdx: number }> = [];

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const stripped = line.trim();
    if (!stripped) continue;

    if (stripped.startsWith('On branch ')) {
      out.push(stripped);
      keptIndices.add(i);
      continue;
    }
    if (stripped.startsWith('Your branch ') || stripped.startsWith('(use "git ')) {
      continue;
    }
    if (stripped === 'Changes to be committed:') {
      section = 'staged';
      out.push('STAGED:');
      keptIndices.add(i);
      continue;
    }
    if (stripped === 'Changes not staged for commit:') {
      section = 'unstaged';
      out.push('UNSTAGED:');
      keptIndices.add(i);
      continue;
    }
    if (stripped === 'Untracked files:') {
      section = 'untracked';
      continue;
    }

    if (section === 'staged' || section === 'unstaged') {
      const m = /^(modified|new file|deleted|renamed):\s+(.+)$/.exec(stripped);
      if (m) {
        const codeMap: Record<string, string> = {
          modified: 'M',
          'new file': 'A',
          deleted: 'D',
          renamed: 'R',
        };
        out.push(`  ${codeMap[m[1]]} ${m[2]}`);
      } else {
        out.push(`  ${stripped}`);
      }
      keptIndices.add(i);
    } else if (section === 'untracked') {
      untracked.push({ path: stripped, rawIdx: i });
    }
  }

  if (untracked.length > 0) {
    const preview = untracked.slice(0, 3);
    out.push('UNTRACKED:');
    for (const item of preview) {
      out.push(`  ? ${item.path}`);
      keptIndices.add(item.rawIdx);
    }
    if (untracked.length > 3) {
      out.push(`  ... (+${untracked.length - 3} more untracked)`);
    }
  }

  return {
    filtered: `${out.join('\n')}\n`,
    keptIndices,
    note: 'stripped git hints, compacted status labels, capped untracked list',
  };
}

function filterRgSearch(text: string): {
  filtered: string;
  keptIndices: Set<number>;
  note: string;
} {
  const lines = text.split('\n');
  const grouped = new Map<string, Array<[string, string]>>();
  const order: string[] = [];
  const keptIndices = new Set<number>();

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (!line.trim() || line.startsWith('#')) continue;
    const m = /^([^:]+):(\d+):(.*)$/.exec(line);
    if (!m) continue;
    const [, fpath, lineno, content] = m;
    if (!grouped.has(fpath)) {
      grouped.set(fpath, []);
      order.push(fpath);
    }
    grouped.get(fpath)!.push([lineno, content.trim()]);
    keptIndices.add(i);
  }

  const out: string[] = [];
  for (const fpath of order) {
    out.push(`${fpath}:`);
    for (const [lineno, snippet] of grouped.get(fpath)!) {
      out.push(`  L${lineno}: ${snippet}`);
    }
  }

  return {
    filtered: `${out.join('\n')}\n`,
    keptIndices,
    note: 'dropped command header and grouped grep matches by file path',
  };
}

function filterPytest(text: string): {
  filtered: string;
  keptIndices: Set<number>;
  note: string;
} {
  const lines = text.split('\n');
  const out: string[] = [];
  const keptIndices = new Set<number>();
  let inFailures = false;
  let inShortSummary = false;
  let inWarnings = false;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (line.startsWith('=') && line.includes('FAILURES')) {
      inFailures = true;
      inShortSummary = false;
      inWarnings = false;
      out.push(line);
      keptIndices.add(i);
      continue;
    }
    if (line.startsWith('=') && line.includes('short test summary info')) {
      inFailures = false;
      inShortSummary = true;
      inWarnings = false;
      out.push(line);
      keptIndices.add(i);
      continue;
    }
    if (line.startsWith('=') && line.includes('warnings summary')) {
      inFailures = false;
      inShortSummary = false;
      inWarnings = true;
      // Lossy stand-in behavior: skips verbose warnings block
      continue;
    }
    if (/^=+ .*\b(passed|failed|error)\b.* =+$/.test(line)) {
      inFailures = false;
      inShortSummary = false;
      inWarnings = false;
      out.push(line);
      keptIndices.add(i);
      continue;
    }

    if (inWarnings) {
      continue;
    }
    if (inFailures || inShortSummary) {
      out.push(line);
      keptIndices.add(i);
    }
  }

  return {
    filtered: `${out.join('\n').trim()}\n`,
    keptIndices,
    note: 'stripped pytest header, PASSED lines, and warnings summary; kept FAILURES and final summary',
  };
}

export function applyStandinFilter(rawText: string, toolKind: ToolKind): FilterResult {
  const normRaw = normalizeText(rawText);
  let res: { filtered: string; keptIndices: Set<number>; note: string };

  if (toolKind === 'git_status') {
    res = filterGitStatus(normRaw);
  } else if (toolKind === 'rg_search') {
    res = filterRgSearch(normRaw);
  } else {
    res = filterPytest(normRaw);
  }

  const filteredNorm = normalizeText(res.filtered);
  const rawLines = normRaw.split('\n');
  const filteredLines = filteredNorm.split('\n');

  return {
    filter_impl: STANDIN_FILTER_VERSION,
    is_standin: true,
    filtered_text: filteredNorm,
    filtered_digest: sha256SyncDigest(filteredNorm),
    raw_chars: codePointLength(normRaw),
    raw_bytes: utf8ByteLength(normRaw),
    filtered_chars: codePointLength(filteredNorm),
    filtered_bytes: utf8ByteLength(filteredNorm),
    raw_line_count: rawLines[rawLines.length - 1] === '' ? rawLines.length - 1 : rawLines.length,
    filtered_line_count:
      filteredLines[filteredLines.length - 1] === ''
        ? filteredLines.length - 1
        : filteredLines.length,
    kept_raw_line_indices: res.keptIndices,
    transform_notes: res.note,
  };
}
