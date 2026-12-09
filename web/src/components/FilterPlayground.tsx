import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, FlaskConical, ShieldAlert, XCircle } from 'lucide-react';
import type { CaseBundle, ToolKind } from '../types';
import { applyStandinFilter } from '../lib/outputFilter';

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
    <section
      aria-label="Try It Yourself: Output Filter Playground"
      className="rounded-xl border border-indigo-200/90 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] overflow-hidden"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-indigo-100 bg-indigo-50/50 px-5 py-3.5">
        <div className="flex items-start gap-2.5">
          <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-indigo-700 text-white">
            <FlaskConical className="h-3.5 w-3.5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center rounded-full bg-indigo-100 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-800">
                Interactive Sandbox · Browser Filter
              </span>
              <h2 className="text-sm font-semibold text-slate-900 tracking-tight">
                Try It Yourself: Output Filter Playground
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-slate-600">
              Load any transcript or paste custom <code className="font-mono">git status</code> /{' '}
              <code className="font-mono">rg</code> / <code className="font-mono">pytest</code>{' '}
              output to test how much boilerplate the local filter strips — and whether your key warning survives. This runs locally in your browser and does not change the measured results above.
            </p>
          </div>
        </div>
      </div>

      <div className="p-5 space-y-3.5">
        {/* Preset & Controls Bar */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-medium text-slate-500">Load transcript:</span>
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
              Terminal Tool Rules
            </span>
            <select
              value={toolKind}
              onChange={(e) => setToolKind(e.target.value as ToolKind)}
              className="mt-1 block w-full rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs text-slate-900"
            >
              <option value="git_status">git status</option>
              <option value="rg_search">rg search</option>
              <option value="pytest">pytest</option>
            </select>
          </label>

          <label className="md:col-span-5 block">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Key Line or Warning to Check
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
                Enter text to check if it survives
              </span>
            ) : inRaw && inFiltered ? (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800">
                <CheckCircle2 className="h-4 w-4" />
                <span>Key line survived filter</span>
              </span>
            ) : inRaw && !inFiltered ? (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-800">
                <XCircle className="h-4 w-4" />
                <span>Deleted by filter!</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900">
                <ShieldAlert className="h-4 w-4" />
                <span>Not in raw output</span>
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
            <div className="text-[10px] uppercase text-slate-500">Characters</div>
            <div className="mt-0.5 font-bold text-slate-900 tabular-nums">
              {result.raw_chars.toLocaleString()} → {result.filtered_chars.toLocaleString()}{' '}
              <span className="text-indigo-700 font-semibold">(-{charDropPct}%)</span>
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2">
            <div className="text-[10px] uppercase text-slate-500">Chars Removed</div>
            <div className="mt-0.5 font-bold text-slate-900 tabular-nums">
              {(result.raw_chars - result.filtered_chars).toLocaleString()} ch
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2">
            <div className="text-[10px] uppercase text-slate-500">Filter Mode</div>
            <div className="mt-0.5 font-semibold text-slate-800 truncate">{toolKind}</div>
          </div>
        </div>

        {/* Editable Raw Input vs Live Filtered Output */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
          <div>
            <div className="mb-1 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <span>Editable Raw Terminal Output</span>
              <span className="font-mono font-normal normal-case text-slate-400">
                Runs locally in browser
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
              <span>Filtered Output Preview</span>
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
