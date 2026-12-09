import React, { useMemo } from 'react';
import { ArrowRight, CheckCircle2, Cpu, Terminal } from 'lucide-react';
import { LIVE_REPORT, LIVE_RUN_DATE } from '../data/fixtures';

export const OspExplainerCard: React.FC = () => {
  const metrics = useMemo(() => {
    const liveRows = LIVE_REPORT.case_rows.filter((r) => r.mode === 'live_selector');
    const plain = LIVE_REPORT.arm_summaries.find((a) => a.arm === 'plain_selector');
    const filtered = LIVE_REPORT.arm_summaries.find((a) => a.arm === 'filter_selector');

    const totalCalls = liveRows.length;
    const validSpans = (plain?.valid_span_count ?? 0) + (filtered?.valid_span_count ?? 0);
    const citedCases = (plain?.cited_case_count ?? 0) + (filtered?.cited_case_count ?? 0);
    const totalTokens =
      (plain?.sum_selector_tokens ?? 0) + (filtered?.sum_selector_tokens ?? 0);
    const totalCost =
      (plain?.sum_measured_cost_usd ?? 0) + (filtered?.sum_measured_cost_usd ?? 0);

    const provVals = liveRows
      .map((r) => r.provider_latency_ms)
      .filter((v): v is number => typeof v === 'number');
    const e2eVals = liveRows
      .map((r) => r.end_to_end_ms)
      .filter((v): v is number => typeof v === 'number');
    const avgProvMs =
      provVals.length > 0 ? provVals.reduce((a, b) => a + b, 0) / provVals.length : 0;
    const avgE2eSec =
      e2eVals.length > 0 ? e2eVals.reduce((a, b) => a + b, 0) / e2eVals.length / 1000 : 0;

    const rawChars = plain?.sum_raw_stdout_chars ?? 0;
    const plainDownChars = plain?.sum_downstream_context_chars ?? 0;
    const plainCharReductionPct =
      rawChars > 0 ? ((rawChars - plainDownChars) / rawChars) * 100 : 0;

    return {
      totalCalls,
      validSpans,
      citedCases,
      totalTokens,
      totalCost,
      avgProvMs,
      avgE2eSec,
      rawChars,
      plainDownChars,
      plainCharReductionPct,
      plainRight: plain?.right_evidence_count ?? 0,
      plainExpected: plain?.expected_answerable ?? 0,
      plainAbstain: plain?.correct_abstention_count ?? 0,
      plainExpectedAbstain: plain?.expected_abstain ?? 0,
      filteredRight: filtered?.right_evidence_count ?? 0,
      filteredExpected: filtered?.expected_answerable ?? 0,
      filteredAbstain: filtered?.correct_abstention_count ?? 0,
      filteredExpectedAbstain: filtered?.expected_abstain ?? 0,
    };
  }, []);

  return (
    <section
      aria-label="How osp-gen1 is used and measured performance"
      className="rounded-xl border border-slate-200/90 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
    >
      {/* Header row */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold tracking-tight text-slate-950">
            How <code className="font-mono text-emerald-800">osp-gen1</code> is used
          </h2>
          <p className="text-xs text-slate-600">
            Extracts only the relevant error, status, or config lines from noisy CLI output before feeding context to an AI coding assistant — keeping context small without losing warnings.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px] text-slate-700">
            POST /v1/extract · return_evidence=true
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald-800">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" />
            Measured {LIVE_RUN_DATE}
          </span>
        </div>
      </div>

      {/* 3-step plain-English flow */}
      <div className="mt-3 grid grid-cols-1 gap-2.5 md:grid-cols-3">
        <div className="rounded-lg border border-slate-200/80 bg-slate-50/70 p-3">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900">
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-slate-900 font-mono text-[10px] font-bold text-white">
                1
              </span>
              Input
            </span>
            <Terminal className="h-3.5 w-3.5 text-slate-400" />
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
            Send the developer question plus raw <code className="font-mono text-[11px] text-slate-800">git</code> /{' '}
            <code className="font-mono text-[11px] text-slate-800">rg</code> /{' '}
            <code className="font-mono text-[11px] text-slate-800">pytest</code> output (or pre-filtered logs) to{' '}
            <code className="font-mono text-[11px] text-slate-800">POST /v1/extract</code>.
          </p>
        </div>

        <div className="rounded-lg border border-emerald-200/90 bg-emerald-50/40 p-3">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-950">
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-700 font-mono text-[10px] font-bold text-white">
                2
              </span>
              <code className="font-mono">osp-gen1</code>
            </span>
            <Cpu className="h-3.5 w-3.5 text-emerald-600" />
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-700">
            Extracts only the relevant lines needed to answer the question — or says &ldquo;not found&rdquo; (abstains) when the answer isn&apos;t there or was accidentally stripped by an upstream log filter.
          </p>
        </div>

        <div className="rounded-lg border border-slate-200/80 bg-slate-50/70 p-3">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900">
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-slate-900 font-mono text-[10px] font-bold text-white">
                3
              </span>
              Clean Context Handoff
            </span>
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
            Confirms every extracted line matches the CLI output verbatim and tracks raw, filtered, and final context sizes separately so warnings aren&apos;t silently lost.
          </p>
        </div>
      </div>

      {/* Measured performance metrics strip */}
      <div className="mt-3 border-t border-slate-100 pt-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <span className="inline-flex items-center gap-1.5 font-semibold uppercase tracking-wider text-slate-500">
            <ArrowRight className="h-3 w-3 text-emerald-600" />
            osp-gen1 Performance Metrics (Live Run · {LIVE_RUN_DATE})
          </span>
          <span className="text-slate-500">
            Main coding-agent LLM not run · chars ≠ downstream LLM tokens (no downstream token-savings claim)
          </span>
        </div>

        <div className="mt-2 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
          <div className="rounded-lg border border-slate-200/80 bg-slate-50/70 px-3 py-2">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              Endpoint &amp; Calls
            </div>
            <div className="mt-0.5 font-mono text-sm font-bold text-slate-950 tabular-nums">
              {metrics.totalCalls} calls
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500 truncate">
              /v1/extract · osp-gen1
            </div>
          </div>

          <div className="rounded-lg border border-slate-200/80 bg-slate-50/70 px-3 py-2">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              Verbatim Quotes
            </div>
            <div className="mt-0.5 font-mono text-sm font-bold text-emerald-700 tabular-nums">
              {metrics.validSpans}/{metrics.citedCases} (100%)
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500 truncate">
              Exact matching lines
            </div>
          </div>

          <div className="rounded-lg border border-slate-200/80 bg-slate-50/70 px-3 py-2">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              Input Tokens &amp; Cost
            </div>
            <div className="mt-0.5 font-mono text-sm font-bold text-slate-950 tabular-nums">
              {metrics.totalTokens.toLocaleString()} tok
            </div>
            <div className="mt-0.5 font-mono text-[11px] text-emerald-700 tabular-nums">
              ${metrics.totalCost.toFixed(6)} USD
            </div>
          </div>

          <div className="rounded-lg border border-slate-200/80 bg-slate-50/70 px-3 py-2">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              Compute vs E2E
            </div>
            <div className="mt-0.5 font-mono text-sm font-bold text-slate-950 tabular-nums">
              {metrics.avgProvMs.toFixed(1)} ms / {metrics.avgE2eSec.toFixed(2)} s
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500 truncate">
              Avg provider vs client
            </div>
          </div>

          <div className="rounded-lg border border-slate-200/80 bg-slate-50/70 px-3 py-2">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              Context Chars
            </div>
            <div className="mt-0.5 font-mono text-sm font-bold text-slate-950 tabular-nums">
              {metrics.rawChars.toLocaleString()} → {metrics.plainDownChars}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500 truncate">
              -{metrics.plainCharReductionPct.toFixed(1)}% plain chars
            </div>
          </div>

          <div className="rounded-lg border border-emerald-200/80 bg-emerald-50/40 px-3 py-2">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-emerald-800">
              Live Highlight
            </div>
            <div className="mt-0.5 font-mono text-sm font-bold text-emerald-900 tabular-nums">
              {metrics.plainRight}/{metrics.plainExpected}+{metrics.plainAbstain}/{metrics.plainExpectedAbstain} vs {metrics.filteredRight}/{metrics.filteredExpected}+{metrics.filteredAbstain}/{metrics.filteredExpectedAbstain}
            </div>
            <div className="mt-0.5 text-[11px] text-emerald-900/80 truncate">
              Plain vs filtered (c06 lost)
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
