import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, FlaskConical, ShieldAlert, XCircle } from 'lucide-react';
import type { CaseBundle, ToolKind } from '../types';
import { applyStandinFilter, STANDIN_FILTER_VERSION } from '../lib/outputFilter';

interface FilterPlaygroundProps {
  cases: CaseBundle[];
  externalCase: CaseBundle | null;
}

export const FilterPlayground: React.FC<FilterPlaygroundProps> = ({ cases, externalCase }) => {
  const defaultCase = cases[5] ?? cases[0]; // c06_pytest_warning_overfiltered
  const [toolKind, setToolKind] = useState<ToolKind>(defaultCase.transcript.tool_kind);
  const [rawInput, setRawInput] = useState<string>(defaultCase.transcript.raw_text);
  const [targetCue, setTargetCue] = useState<string>(
    defaultCase.gold.required_substrings[0] ?? 'convert_eur_legacy()',
  );

  useEffect(() => {
    if (externalCase) {
      setToolKind(externalCase.transcript.tool_kind);
      setRawInput(externalCase.transcript.raw_text);
      setTargetCue(externalCase.gold.required_substrings[0] ?? '');
    }
  }, [externalCase]);

  const result = useMemo(() => applyStandinFilter(rawInput, toolKind), [rawInput, toolKind]);

  const trimmedCue = targetCue.trim();
  const inRaw = trimmedCue.length > 0 ? rawInput.includes(trimmedCue) : null;
  const inFiltered = trimmedCue.length > 0 ? result.filtered_text.includes(trimmedCue) : null;

  const charDropPct =
    result.raw_chars > 0
      ? Math.round(((result.raw_chars - result.filtered_chars) / result.raw_chars) * 100)
      : 0;
  const lineDropPct =
    result.raw_line_count > 0
      ? Math.round(
          ((result.raw_line_count - result.filtered_line_count) / result.raw_line_count) * 100,
        )
      : 0;

  return (
    <section className="rounded-xl border border-slate-200/90 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 bg-slate-50/70 px-4 py-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-900 text-white">
            <FlaskConical className="h-3.5 w-3.5" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-slate-900 tracking-tight">
              Interactive Client-Side Output Filter Playground ({STANDIN_FILTER_VERSION})
            </h2>
            <p className="text-xs text-slate-500">
              Load any fixture or paste custom <code className="font-mono">git status</code> /{' '}
              <code className="font-mono">rg</code> / <code className="font-mono">pytest</code>{' '}
              output to test live line compaction, char/byte delta, and evidence survival in TypeScript.
            </p>
          </div>
        </div>

        <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-800">
          <span>INTERACTIVE PLAYGROUND · STAND-IN PORT</span>
        </span>
      </div>

      <div className="p-4 space-y-3.5">
        {/* Preset & Controls Bar */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-medium text-slate-500">Load fixture:</span>
          {cases.map((c) => (
            <button
              key={c.transcript.case_id}
              type="button"
              onClick={() => {
                setToolKind(c.transcript.tool_kind);
                setRawInput(c.transcript.raw_text);
                setTargetCue(c.gold.required_substrings[0] ?? '');
              }}
              className="rounded-md border border-slate-200 bg-white px-2 py-1 font-mono text-[11px] text-slate-700 hover:bg-slate-50"
            >
              {c.transcript.case_id.slice(0, 3)} ({c.transcript.tool_kind})
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <label className="md:col-span-3 block">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Filter Rule Mode
            </span>
            <select
              value={toolKind}
              onChange={(e) => setToolKind(e.target.value as ToolKind)}
              className="mt-1 block w-full rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs text-slate-900"
            >
              <option value="git_status">git_status</option>
              <option value="rg_search">rg_search</option>
              <option value="pytest">pytest</option>
            </select>
          </label>

          <label className="md:col-span-5 block">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Target Evidence Substring (Survival Check)
            </span>
            <input
              type="text"
              value={targetCue}
              onChange={(e) => setTargetCue(e.target.value)}
              placeholder="e.g. convert_eur_legacy() or ACTIVE_RETRY_TIMEOUT_S = 12.5"
              className="mt-1 block w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900"
            />
          </label>

          <div className="md:col-span-4 flex items-center justify-end">
            {trimmedCue.length === 0 ? (
              <span className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-500">
                Enter a target substring to check survival
              </span>
            ) : inRaw && inFiltered ? (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800">
                <CheckCircle2 className="h-4 w-4" />
                <span>EVIDENCE SURVIVED FILTER</span>
              </span>
            ) : inRaw && !inFiltered ? (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-800">
                <XCircle className="h-4 w-4" />
                <span>OVER-FILTERED · EVIDENCE LOST</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900">
                <ShieldAlert className="h-4 w-4" />
                <span>ABSENT IN RAW INPUT</span>
              </span>
            )}
          </div>
        </div>

        {/* Live Telemetry Bar */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 font-mono text-xs">
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2">
            <div className="text-[10px] uppercase text-slate-500">Lines</div>
            <div className="mt-0.5 font-bold text-slate-900 tabular-nums">
              {result.raw_line_count} → {result.filtered_line_count}{' '}
              <span className="text-indigo-700 font-semibold">(-{lineDropPct}%)</span>
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2">
            <div className="text-[10px] uppercase text-slate-500">Code-Point Chars</div>
            <div className="mt-0.5 font-bold text-slate-900 tabular-nums">
              {result.raw_chars.toLocaleString()} → {result.filtered_chars.toLocaleString()}{' '}
              <span className="text-indigo-700 font-semibold">(-{charDropPct}%)</span>
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2">
            <div className="text-[10px] uppercase text-slate-500">UTF-8 Bytes</div>
            <div className="mt-0.5 font-bold text-slate-900 tabular-nums">
              {result.raw_bytes.toLocaleString()} → {result.filtered_bytes.toLocaleString()} B
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2">
            <div className="text-[10px] uppercase text-slate-500">Filtered SHA-256</div>
            <div className="mt-0.5 font-semibold text-emerald-800 truncate" title={result.filtered_digest}>
              {result.filtered_digest.slice(0, 22)}…
            </div>
          </div>
        </div>

        {/* Editable Raw Input vs Live Filtered Output */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
          <div>
            <div className="mb-1 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <span>Editable Raw CLI Input</span>
              <span className="font-mono font-normal normal-case text-slate-400">
                LF-normalized before filtering
              </span>
            </div>
            <textarea
              rows={8}
              value={rawInput}
              onChange={(e) => setRawInput(e.target.value)}
              spellCheck={false}
              className="w-full rounded-lg border border-slate-200 bg-white p-2.5 font-mono text-[11px] leading-relaxed text-slate-800 focus:border-slate-400 focus:outline-none thin-scroll"
            />
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <span>Live Filtered Output ({STANDIN_FILTER_VERSION})</span>
              <span className="font-mono font-normal normal-case text-slate-400">
                Deterministic stand-in rules
              </span>
            </div>
            <pre className="h-[192px] overflow-auto thin-scroll rounded-lg border border-slate-200 bg-slate-950 p-2.5 font-mono text-[11px] leading-relaxed text-slate-100 whitespace-pre-wrap break-words">
              {result.filtered_text || '(empty output)'}
            </pre>
          </div>
        </div>
      </div>
    </section>
  );
};
