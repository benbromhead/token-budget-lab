import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertOctagon,
  ArrowRight,
  CheckCircle2,
  FlaskConical,
  ShieldCheck,
  Terminal,
} from 'lucide-react';
import type { CaseBundle, EvidenceReceipt } from '../types';
import { REGIME_LABELS } from '../data/fixtures';
import { sha256AsyncDigest } from '../lib/sha256';

interface TranscriptDiffViewerProps {
  cases: CaseBundle[];
  selectedCase: CaseBundle;
  onSelectCase: (caseId: string) => void;
  onLoadIntoPlayground: (bundle: CaseBundle) => void;
}

interface HighlightedLine {
  lineNumber: number;
  isRemoved: boolean;
  segments: Array<{
    text: string;
    highlightKind: 'valid_right' | 'valid_wrong' | null;
  }>;
}

function buildStageLines(
  text: string,
  receipts: EvidenceReceipt[],
  isWrongEvidence: boolean,
  keptIndices?: Set<number>,
): HighlightedLine[] {
  const cps = Array.from(text);
  const lines: HighlightedLine[] = [];
  let lineNum = 1;
  let lineStart = 0;

  const pushLine = (startCp: number, endCp: number, zeroIdx: number) => {
    const active = receipts
      .filter((r) => r.char_end > startCp && r.char_start < endCp)
      .sort((a, b) => a.char_start - b.char_start);

    const segments: HighlightedLine['segments'] = [];
    let cursor = startCp;

    for (const sp of active) {
      const s = Math.max(startCp, sp.char_start);
      const e = Math.min(endCp, sp.char_end);
      if (s > cursor) {
        segments.push({ text: cps.slice(cursor, s).join(''), highlightKind: null });
      }
      if (e > s) {
        segments.push({
          text: cps.slice(s, e).join(''),
          highlightKind: isWrongEvidence ? 'valid_wrong' : 'valid_right',
        });
        cursor = Math.max(cursor, e);
      }
    }
    if (cursor < endCp) {
      segments.push({ text: cps.slice(cursor, endCp).join(''), highlightKind: null });
    }

    const lineText = cps.slice(startCp, endCp).join('');
    const isRemoved =
      keptIndices !== undefined && lineText.trim().length > 0 && !keptIndices.has(zeroIdx);

    lines.push({
      lineNumber: lineNum,
      isRemoved,
      segments,
    });
  };

  let zeroIdx = 0;
  for (let i = 0; i < cps.length; i += 1) {
    if (cps[i] === '\n') {
      pushLine(lineStart, i, zeroIdx);
      lineNum += 1;
      zeroIdx += 1;
      lineStart = i + 1;
    }
  }
  if (lineStart < cps.length) {
    pushLine(lineStart, cps.length, zeroIdx);
  }
  return lines;
}

export const TranscriptDiffViewer: React.FC<TranscriptDiffViewerProps> = ({
  cases,
  selectedCase,
  onSelectCase,
  onLoadIntoPlayground,
}) => {
  const { transcript, gold, filterResult, armRows } = selectedCase;
  const plainSel = armRows.plain_selector;
  const filterSel = armRows.filter_selector;
  const filterNone = armRows.filter_none;

  const [digestsVerified, setDigestsVerified] = useState<{
    rawOk: boolean;
    filteredOk: boolean;
    engine: string;
  } | null>(null);
  const rawScrollRef = useRef<HTMLDivElement | null>(null);
  const filteredScrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    for (const ref of [rawScrollRef, filteredScrollRef]) {
      const el = ref.current;
      if (!el) continue;
      const mark = el.querySelector('mark') as HTMLElement | null;
      if (mark) {
        el.scrollTop = Math.max(0, mark.offsetTop - el.clientHeight * 0.4);
      } else {
        el.scrollTop = 0;
      }
    }
  }, [transcript.case_id]);

  useEffect(() => {
    let active = true;
    Promise.all([
      sha256AsyncDigest(transcript.raw_text),
      sha256AsyncDigest(filterResult.filtered_text),
    ]).then(([rawRes, filtRes]) => {
      if (active) {
        setDigestsVerified({
          rawOk: rawRes.digest === transcript.sha256_digest,
          filteredOk: filtRes.digest === filterResult.filtered_digest,
          engine: rawRes.engine,
        });
      }
    });
    return () => {
      active = false;
    };
  }, [transcript, filterResult]);

  const rawLines = useMemo(
    () =>
      buildStageLines(
        transcript.raw_text,
        plainSel.receipts,
        plainSel.outcome === 'wrong_evidence_valid_span',
        filterResult.kept_raw_line_indices,
      ),
    [transcript.raw_text, plainSel.receipts, plainSel.outcome, filterResult.kept_raw_line_indices],
  );

  const filteredLines = useMemo(
    () =>
      buildStageLines(
        filterResult.filtered_text,
        filterSel.receipts,
        filterSel.outcome === 'wrong_evidence_valid_span',
      ),
    [filterResult.filtered_text, filterSel.receipts, filterSel.outcome],
  );

  const regime = REGIME_LABELS[gold.stacking_regime];
  const filterReductionPct = Math.round(
    ((filterResult.raw_chars - filterResult.filtered_chars) / filterResult.raw_chars) * 100,
  );

  return (
    <section className="rounded-xl border border-slate-200/90 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] overflow-hidden">
      {/* Top Case Selector Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 bg-slate-50/70 px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 mr-1">
            <Terminal className="h-4 w-4 text-slate-700" />
            <h2 className="text-sm font-semibold text-slate-900 tracking-tight">
              Raw vs Stand-In Filtered Transcript Diff
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-1">
            {cases.map((c) => {
              const active = c.transcript.case_id === transcript.case_id;
              const isFailure = c.gold.stacking_regime === 'failure_condition_overfiltering';
              return (
                <button
                  key={c.transcript.case_id}
                  type="button"
                  onClick={() => onSelectCase(c.transcript.case_id)}
                  className={`rounded-md px-2 py-1 font-mono text-[11px] font-medium border transition-colors ${
                    active
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : isFailure
                        ? 'border-rose-200 bg-rose-50 text-rose-800 hover:bg-rose-100'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {c.transcript.case_id.slice(0, 3)}
                </button>
              );
            })}
          </div>
        </div>

        <button
          type="button"
          onClick={() => onLoadIntoPlayground(selectedCase)}
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-slate-300 hover:text-slate-950 transition-colors"
        >
          <FlaskConical className="h-3.5 w-3.5 text-indigo-600" />
          <span>Load in Filter Playground</span>
        </button>
      </div>

      {/* Case Metadata & Stage Accounting Ribbon */}
      <div className="border-b border-slate-200/80 px-4 py-3 bg-white space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs font-bold text-indigo-800 bg-indigo-50 px-2 py-0.5 rounded">
              {transcript.case_id}
            </span>
            <code className="font-mono text-[11px] text-slate-600 bg-slate-100 px-2 py-0.5 rounded">
              $ {transcript.command_label}
            </code>
          </div>
          <span className="text-[11px] font-semibold text-slate-600">
            Regime: <span className="text-slate-900">{regime.label}</span>
          </span>
        </div>

        <p className="text-xs text-slate-700">
          <strong className="font-semibold text-slate-900">Question:</strong> {transcript.question}
        </p>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg bg-slate-50 border border-slate-200/80 px-3 py-2 text-[11px] font-mono">
          <span className="text-slate-700">
            raw_stdout: <strong>{filterResult.raw_chars.toLocaleString()} ch</strong> (
            {filterResult.raw_bytes.toLocaleString()} B)
          </span>
          <ArrowRight className="h-3 w-3 text-slate-400" />
          <span className="text-slate-700">
            filtered_stdout (stand-in):{' '}
            <strong>{filterResult.filtered_chars.toLocaleString()} ch</strong> (
            {filterResult.filtered_bytes.toLocaleString()} B,{' '}
            <span className="text-indigo-700 font-semibold">-{filterReductionPct}%</span>)
          </span>
          <ArrowRight className="h-3 w-3 text-slate-400" />
          <span className="text-emerald-800">
            plain_sel down: <strong>{plainSel.downstream_context_chars} ch</strong>
          </span>
          <span className="text-amber-900">
            filter_sel down: <strong>{filterSel.downstream_context_chars} ch</strong>
          </span>
          <span className="ml-auto text-slate-500">
            {plainSel.selector_tokens !== null || filterSel.selector_tokens !== null ? (
              <>
                selector tok:{' '}
                <strong className="text-emerald-800">
                  {plainSel.selector_tokens ?? '—'} / {filterSel.selector_tokens ?? '—'}
                </strong>{' '}
                (cost:{' '}
                <strong className="text-emerald-800">
                  ${((plainSel.measured_cost ?? 0) + (filterSel.measured_cost ?? 0)).toFixed(6)}
                </strong>
                )
              </>
            ) : (
              'provider tokens/cost: null'
            )}
          </span>
        </div>

        {filterNone.outcome === 'overfiltered_evidence_lost' && (
          <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50/80 px-3 py-2 text-xs text-rose-900">
            <AlertOctagon className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
            <div>
              <strong className="font-semibold">Failure Condition Spotlight (Over-Filtering):</strong>{' '}
              Stand-in filter <code className="font-mono font-semibold">rtk_standin_offline_v1</code>{' '}
              stripped the pytest <code className="font-mono">warnings summary</code> block.{' '}
              <code className="font-mono font-semibold">filter_none</code> suffers{' '}
              <code className="font-mono font-semibold">overfiltered_evidence_lost</code>, and{' '}
              {filterSel.outcome === 'false_abstention' ? (
                <>
                  <code className="font-mono font-semibold">filter_selector</code> honestly abstains
                  because the warning was stripped upstream (
                  <code className="font-mono font-semibold">false_abstention</code>,{' '}
                  <code className="font-mono">right_evidence=False</code>).
                </>
              ) : (
                <>
                  <code className="font-mono font-semibold">filter_selector</code> cites{' '}
                  <code className="font-mono">&quot;8 passed, 1 warning in 0.19s&quot;</code> (
                  <code className="font-mono">valid_span=True</code>,{' '}
                  <code className="font-mono font-semibold">right_evidence=False</code> →{' '}
                  <code className="font-mono font-semibold">wrong_evidence_valid_span</code>).
                </>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Side-by-Side Diff Panes */}
      <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        {/* Left: Raw Stdout + plain_selector span */}
        <div className="flex flex-col min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/50 px-3.5 py-2 text-[11px]">
            <div className="flex items-center gap-2">
              <span className="font-mono font-semibold text-slate-800">
                stage: raw_stdout
              </span>
              <span className="text-slate-500">({filterResult.raw_line_count} lines)</span>
            </div>
            <div className="flex items-center gap-2">
              {plainSel.receipts[0] ? (
                <span className="inline-flex items-center gap-1 rounded bg-emerald-50 px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-emerald-800 ring-1 ring-inset ring-emerald-600/20">
                  <CheckCircle2 className="h-3 w-3" />
                  <span>
                    L{plainSel.receipts[0].line_start} [{plainSel.receipts[0].char_start}:
                    {plainSel.receipts[0].char_end}]
                  </span>
                </span>
              ) : (
                <span className="rounded bg-indigo-50 px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-indigo-800">
                  abstained (0 spans)
                </span>
              )}
              <span
                className="inline-flex items-center gap-0.5 font-mono text-[10px] text-emerald-700"
                title={`Verified via ${digestsVerified?.engine ?? 'webcrypto'}: ${transcript.sha256_digest}`}
              >
                <ShieldCheck className="h-3 w-3" />
                <span>{digestsVerified?.rawOk ? 'SHA-256 OK' : '…'}</span>
              </span>
            </div>
          </div>

          <div
            ref={rawScrollRef}
            className="relative overflow-auto thin-scroll max-h-[310px] bg-[#fcfcfd] p-2.5 font-mono text-[11px] leading-relaxed"
          >
            {rawLines.map((line) => (
              <div
                key={line.lineNumber}
                className={`flex items-baseline gap-2 px-1.5 py-0.5 rounded ${
                  line.isRemoved ? 'bg-rose-50/70 text-slate-400' : 'text-slate-800'
                }`}
              >
                <span className="w-6 shrink-0 select-none text-right text-[10px] text-slate-400 tabular-nums">
                  {line.lineNumber}
                </span>
                <span
                  className={`w-3 shrink-0 select-none text-center text-[10px] font-bold ${
                    line.isRemoved ? 'text-rose-500' : 'text-slate-300'
                  }`}
                >
                  {line.isRemoved ? '-' : ' '}
                </span>
                <div className="min-w-0 flex-1 whitespace-pre-wrap break-words">
                  {line.segments.length === 0 ? (
                    <span>&nbsp;</span>
                  ) : (
                    line.segments.map((seg, idx) =>
                      seg.highlightKind === 'valid_right' ? (
                        <mark
                          key={idx}
                          className="rounded bg-emerald-100 px-0.5 py-0.5 text-slate-950 font-semibold ring-1 ring-emerald-500"
                        >
                          {seg.text}
                        </mark>
                      ) : seg.highlightKind === 'valid_wrong' ? (
                        <mark
                          key={idx}
                          className="rounded bg-amber-100 px-0.5 py-0.5 text-amber-950 font-semibold ring-1 ring-amber-500"
                        >
                          {seg.text}
                        </mark>
                      ) : (
                        <React.Fragment key={idx}>{seg.text}</React.Fragment>
                      ),
                    )
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Right: Stand-In Filtered Stdout + filter_selector span */}
        <div className="flex flex-col min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/50 px-3.5 py-2 text-[11px]">
            <div className="flex items-center gap-2">
              <span className="font-mono font-semibold text-slate-800">
                stage: filtered_stdout
              </span>
              <span className="rounded bg-amber-100/80 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-900">
                rtk_standin_offline_v1
              </span>
            </div>
            <div className="flex items-center gap-2">
              {filterSel.receipts[0] ? (
                <span
                  className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[10.5px] font-semibold ring-1 ring-inset ${
                    filterSel.outcome === 'wrong_evidence_valid_span'
                      ? 'bg-amber-50 text-amber-900 ring-amber-600/30'
                      : 'bg-emerald-50 text-emerald-800 ring-emerald-600/20'
                  }`}
                >
                  <span>
                    L{filterSel.receipts[0].line_start} [{filterSel.receipts[0].char_start}:
                    {filterSel.receipts[0].char_end}]
                    {filterSel.outcome === 'wrong_evidence_valid_span' ? ' · valid≠right' : ''}
                  </span>
                </span>
              ) : (
                <span className="rounded bg-indigo-50 px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-indigo-800">
                  abstained (0 spans)
                </span>
              )}
              <span
                className="inline-flex items-center gap-0.5 font-mono text-[10px] text-emerald-700"
                title={`Verified via ${digestsVerified?.engine ?? 'webcrypto'}: ${filterResult.filtered_digest}`}
              >
                <ShieldCheck className="h-3 w-3" />
                <span>{digestsVerified?.filteredOk ? 'SHA-256 OK' : '…'}</span>
              </span>
            </div>
          </div>

          <div
            ref={filteredScrollRef}
            className="relative overflow-auto thin-scroll max-h-[310px] bg-[#fcfcfd] p-2.5 font-mono text-[11px] leading-relaxed"
          >
            {filteredLines.map((line) => (
              <div key={line.lineNumber} className="flex items-baseline gap-2 px-1.5 py-0.5 text-slate-800">
                <span className="w-6 shrink-0 select-none text-right text-[10px] text-slate-400 tabular-nums">
                  {line.lineNumber}
                </span>
                <div className="min-w-0 flex-1 whitespace-pre-wrap break-words">
                  {line.segments.length === 0 ? (
                    <span>&nbsp;</span>
                  ) : (
                    line.segments.map((seg, idx) =>
                      seg.highlightKind === 'valid_right' ? (
                        <mark
                          key={idx}
                          className="rounded bg-emerald-100 px-0.5 py-0.5 text-slate-950 font-semibold ring-1 ring-emerald-500"
                        >
                          {seg.text}
                        </mark>
                      ) : seg.highlightKind === 'valid_wrong' ? (
                        <mark
                          key={idx}
                          className="rounded bg-amber-100 px-0.5 py-0.5 text-amber-950 font-semibold ring-1 ring-amber-500"
                        >
                          {seg.text}
                        </mark>
                      ) : (
                        <React.Fragment key={idx}>{seg.text}</React.Fragment>
                      ),
                    )
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="mt-auto border-t border-slate-100 bg-slate-50/40 px-3.5 py-1.5 text-[10.5px] text-slate-500">
            <strong className="font-semibold text-slate-700">Transform:</strong>{' '}
            {filterResult.transform_notes} (explicit stand-in; real <code className="font-mono">rtk</code> binary not installed).
          </div>
        </div>
      </div>
    </section>
  );
};
