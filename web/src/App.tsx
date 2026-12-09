import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Layers,
  ShieldAlert,
} from 'lucide-react';
import { buildExperimentDataset } from './lib/engine';
import { FIXTURE_META } from './data/fixtures';
import { STANDIN_FILTER_VERSION } from './lib/outputFilter';
import type { CaseBundle } from './types';
import { StageFunnelChart } from './components/StageFunnelChart';
import { OutcomeMatrix } from './components/OutcomeMatrix';
import { TranscriptDiffViewer } from './components/TranscriptDiffViewer';
import { FilterPlayground } from './components/FilterPlayground';

export const App: React.FC = () => {
  const dataset = useMemo(() => buildExperimentDataset(), []);

  // Default to c06_pytest_warning_overfiltered to spotlight lossy filtering + valid_slice != right_evidence
  const [selectedCaseId, setSelectedCaseId] = useState<string>('c06_pytest_warning_overfiltered');
  const [playgroundCase, setPlaygroundCase] = useState<CaseBundle | null>(null);
  const playgroundRef = useRef<HTMLDivElement | null>(null);

  const selectedCase = useMemo(
    () =>
      dataset.cases.find((c) => c.transcript.case_id === selectedCaseId) ?? dataset.cases[0],
    [dataset.cases, selectedCaseId],
  );

  const handleLoadIntoPlayground = (bundle: CaseBundle) => {
    setPlaygroundCase(bundle);
    playgroundRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="min-h-screen bg-[#f7f8fa] text-slate-900">
      {/* Editorial Header */}
      <header className="border-b border-slate-200/90 bg-white">
        <div className="mx-auto max-w-[1400px] px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-900 text-white shadow-sm">
              <Layers className="h-4.5 w-4.5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-bold tracking-tight text-slate-950 font-mono">
                  token-budget-lab
                </h1>
                <span className="hidden sm:inline-block text-slate-300">/</span>
                <span className="hidden sm:inline-block text-xs font-medium text-slate-600">
                  2×2 Stage-Accounting &amp; Output-Filter Workbench
                </span>
              </div>
              <p className="text-[11.5px] text-slate-500">
                6 CLI transcripts × 4 arms = 24 rows · stand-in:{' '}
                <code className="font-mono text-slate-700">{STANDIN_FILTER_VERSION}</code> (real{' '}
                <code className="font-mono text-slate-700">rtk</code> not installed)
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              className="inline-flex items-center gap-2 rounded-full border border-amber-300/90 bg-amber-50 px-3 py-1 text-[11px] font-bold tracking-wide text-amber-950 shadow-[0_1px_1px_rgba(180,83,9,0.08)]"
              role="status"
            >
              <span className="h-2 w-2 rounded-full bg-amber-500" />
              <span>SYNTHETIC FIXTURE REPLAY · LIVE NOT RUN</span>
            </div>
            <span className="hidden xl:inline-flex items-center rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-[11px] text-slate-600">
              tokens/cost: null · no savings claim
            </span>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1400px] px-5 py-4 space-y-4">
        {/* Top 2×2 Matrix Arm Summary Cards */}
        <section
          aria-label="2x2 experiment arm summaries"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5"
        >
          {dataset.orderedArmSummaries.map((arm) => {
            const hasLoss =
              arm.overfiltered_loss_count > 0 || arm.wrong_evidence_valid_span_count > 0;
            return (
              <div
                key={arm.arm}
                className={`rounded-xl border bg-white px-4 py-3 shadow-[0_1px_2px_rgba(15,23,42,0.04)] ${
                  hasLoss ? 'border-amber-200/90' : 'border-slate-200/90'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-bold text-slate-900">{arm.arm}</span>
                  {hasLoss ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2 py-0.5 text-[10.5px] font-semibold text-rose-800">
                      <AlertTriangle className="h-3 w-3" />
                      <span>
                        {arm.right_evidence_count}/{arm.expected_answerable} right ev
                      </span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10.5px] font-semibold text-emerald-800">
                      <CheckCircle2 className="h-3 w-3" />
                      <span>
                        {arm.right_evidence_count}/{arm.expected_answerable} right ev
                      </span>
                    </span>
                  )}
                </div>

                <div className="mt-2 flex items-baseline justify-between gap-2">
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-slate-500">
                      Downstream Chars
                    </div>
                    <div className="font-mono text-lg font-bold text-slate-950 tabular-nums">
                      {arm.sum_downstream_context_chars.toLocaleString()}{' '}
                      <span className="text-xs font-normal text-slate-500">ch</span>
                    </div>
                  </div>
                  <div className="text-right font-mono text-[11px] text-slate-600 tabular-nums">
                    <div>raw: {arm.sum_raw_stdout_chars.toLocaleString()}</div>
                    <div>sel_in: {arm.sum_selector_input_chars.toLocaleString()}</div>
                  </div>
                </div>

                <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between gap-2 text-[10.5px] text-slate-500 font-mono whitespace-nowrap">
                  <span>
                    {arm.filter_label} · {arm.uses_selector ? 'sel: yes' : 'sel: no'}
                  </span>
                  <span>tok/cost: null</span>
                </div>
              </div>
            );
          })}
        </section>

        {/* Stage-Funnel Chart + Interactive 2×2 Per-Case Outcome Matrix */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
          <div className="lg:col-span-5">
            <StageFunnelChart
              armSummaries={dataset.orderedArmSummaries}
              cases={dataset.cases}
            />
          </div>
          <div className="lg:col-span-7">
            <OutcomeMatrix
              cases={dataset.cases}
              selectedCaseId={selectedCase.transcript.case_id}
              onSelectCase={setSelectedCaseId}
            />
          </div>
        </section>

        {/* Side-by-Side Raw vs Stand-In Filtered Transcript Diff Viewer */}
        <TranscriptDiffViewer
          cases={dataset.cases}
          selectedCase={selectedCase}
          onSelectCase={setSelectedCaseId}
          onLoadIntoPlayground={handleLoadIntoPlayground}
        />

        {/* Interactive Client-Side Output Filter Playground */}
        <div ref={playgroundRef}>
          <FilterPlayground cases={dataset.cases} externalCase={playgroundCase} />
        </div>

        {/* Honest Provenance Footer */}
        <footer className="rounded-xl border border-slate-200/80 bg-white px-4 py-3 text-[11.5px] text-slate-500 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-amber-600 shrink-0" />
            <span>
              <strong className="font-semibold text-slate-700">Offline Synthetic Fixture Replay:</strong>{' '}
              Bundled from <code className="font-mono text-slate-700">{FIXTURE_META.fixture_id}</code>{' '}
              (CC0 1.0) using explicit stand-in filter{' '}
              <code className="font-mono text-slate-700">{STANDIN_FILTER_VERSION}</code>. Live API was{' '}
              <strong>not run</strong>; no token-savings claim is made.
            </span>
          </div>
          <div className="font-mono text-[11px] text-slate-500 flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>model: null</span>
            <span>selector_tokens: null</span>
            <span>measured_cost: N/A</span>
            <span>static bundle · 0 CDN</span>
          </div>
        </footer>
      </main>
    </div>
  );
};

export default App;
