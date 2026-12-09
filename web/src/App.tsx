import React, { useMemo, useRef, useState } from 'react';
import { CheckCircle2, Layers, ShieldAlert, AlertTriangle } from 'lucide-react';
import { buildExperimentDataset, buildLiveExperimentDataset } from './lib/engine';
import { FIXTURE_META, LIVE_RUN_DATE } from './data/fixtures';
import { STANDIN_FILTER_VERSION } from './lib/outputFilter';
import type { CaseBundle, DatasetMode } from './types';
import { StageFunnelChart } from './components/StageFunnelChart';
import { OutcomeMatrix } from './components/OutcomeMatrix';
import { TranscriptDiffViewer } from './components/TranscriptDiffViewer';
import { FilterPlayground } from './components/FilterPlayground';
import { OspExplainerCard } from './components/OspExplainerCard';

export const App: React.FC = () => {
  const [datasetMode, setDatasetMode] = useState<DatasetMode>('live');
  const isLive = datasetMode === 'live';

  const dataset = useMemo(
    () => (isLive ? buildLiveExperimentDataset() : buildExperimentDataset()),
    [isLive],
  );

  const liveStats = useMemo(() => {
    const selRows = dataset.rows.filter(
      (r) => r.arm === 'plain_selector' || r.arm === 'filter_selector',
    );
    const totalTokens = selRows.reduce((acc, r) => acc + (r.selector_tokens ?? 0), 0);
    const totalCost = selRows.reduce((acc, r) => acc + (r.measured_cost ?? 0), 0);
    const provVals = selRows
      .map((r) => r.provider_latency_ms)
      .filter((v): v is number => v !== null);
    const e2eVals = selRows
      .map((r) => r.end_to_end_ms)
      .filter((v): v is number => v !== null);
    const avgProvMs =
      provVals.length > 0 ? provVals.reduce((a, b) => a + b, 0) / provVals.length : null;
    const avgE2eMs =
      e2eVals.length > 0 ? e2eVals.reduce((a, b) => a + b, 0) / e2eVals.length : null;
    return { totalTokens, totalCost, avgProvMs, avgE2eMs };
  }, [dataset]);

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
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200/90 bg-white/95 backdrop-blur">
        <div className="mx-auto max-w-[1400px] px-5 py-3 flex flex-wrap items-center justify-between gap-3">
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
                  Trimming Noisy CLI Output Without Losing Warnings
                </span>
              </div>
              <p className="text-xs text-slate-500">
                Comparing log filtering and <code className="font-mono text-slate-700">osp-gen1</code> across{' '}
                <code className="font-mono text-slate-700">git status</code>,{' '}
                <code className="font-mono text-slate-700">rg</code>, and{' '}
                <code className="font-mono text-slate-700">pytest</code>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Dataset Toggle: Live osp-gen1 run | Offline sample data */}
            <div
              role="group"
              aria-label="Dataset mode"
              className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-100/90 p-0.5 text-xs font-medium"
            >
              <button
                type="button"
                onClick={() => setDatasetMode('live')}
                className={`rounded-md px-2.5 py-1 transition ${
                  isLive
                    ? 'bg-emerald-700 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Live osp-gen1 run
              </button>
              <button
                type="button"
                onClick={() => setDatasetMode('fixture')}
                className={`rounded-md px-2.5 py-1 transition ${
                  !isLive
                    ? 'bg-amber-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Offline sample data
              </button>
            </div>

            {isLive ? (
              <div
                className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300/90 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-950"
                role="status"
              >
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                <span>Measured {LIVE_RUN_DATE}</span>
              </div>
            ) : (
              <div
                className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/90 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-950"
                role="status"
              >
                <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                <span>Offline sample · Live API not run</span>
              </div>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1400px] px-5 py-5 space-y-5">
        {/* Top Plain-English Narrative + 4 Setup Comparison Cards */}
        <OspExplainerCard
          armSummaries={dataset.orderedArmSummaries}
          datasetMode={datasetMode}
          totalTokens={liveStats.totalTokens}
          totalCost={liveStats.totalCost}
          avgProvMs={liveStats.avgProvMs}
        />

        {/* Measured Results Section */}
        <section aria-label="Measured results" className="space-y-3">
          <div>
            <h2 className="text-sm font-bold tracking-tight text-slate-900">
              {isLive
                ? 'Measured Results (osp-gen1 Live Run)'
                : 'Measured Results (Offline Sample Data)'}
            </h2>
            <p className="text-xs text-slate-500">
              {isLive
                ? `Real outputs recorded on ${LIVE_RUN_DATE} across 12 live osp-gen1 calls paired with local log filtering.`
                : 'Deterministic offline sample replay (live API not run; measured tokens and cost are null).'}
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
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
          </div>
        </section>

        {/* Side-by-Side Raw vs Filtered Transcript Viewer */}
        <TranscriptDiffViewer
          cases={dataset.cases}
          selectedCase={selectedCase}
          onSelectCase={setSelectedCaseId}
          onLoadIntoPlayground={handleLoadIntoPlayground}
        />

        {/* Clearly Separated Interactive Sandbox */}
        <div ref={playgroundRef}>
          <FilterPlayground cases={dataset.cases} externalCase={playgroundCase} />
        </div>

        {/* Honest Provenance Footer */}
        <footer className="rounded-xl border border-slate-200/80 bg-white px-4 py-3 text-[11.5px] text-slate-500 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldAlert
              className={`h-4 w-4 shrink-0 ${isLive ? 'text-emerald-600' : 'text-amber-600'}`}
            />
            {isLive ? (
              <span>
                <strong className="font-semibold text-emerald-800">
                  Live osp-gen1 run ({LIVE_RUN_DATE}):
                </strong>{' '}
                12 live <code className="font-mono text-slate-700">osp-gen1</code> calls paired with stand-in log filter{' '}
                <code className="font-mono text-slate-700">{STANDIN_FILTER_VERSION}</code>. Downstream coding-agent LLM tokens remain{' '}
                <strong>null</strong> (not run); character counts are not billed LLM tokens.
              </span>
            ) : (
              <span>
                <strong className="font-semibold text-slate-700">Offline sample data:</strong>{' '}
                Bundled from <code className="font-mono text-slate-700">{FIXTURE_META.fixture_id}</code>{' '}
                (CC0 1.0) using stand-in filter{' '}
                <code className="font-mono text-slate-700">{STANDIN_FILTER_VERSION}</code>. Live API was{' '}
                <strong>not run</strong>; no token-savings claim is made.
              </span>
            )}
          </div>
          <div className="font-mono text-[11px] text-slate-500 flex flex-wrap items-center gap-x-3 gap-y-1">
            {isLive ? (
              <>
                <span>osp-gen1 tokens: {liveStats.totalTokens.toLocaleString()}</span>
                <span>cost: ${liveStats.totalCost.toFixed(6)}</span>
                <span>
                  avg: {liveStats.avgProvMs?.toFixed(1)} ms provider /{' '}
                  {liveStats.avgE2eMs ? (liveStats.avgE2eMs / 1000).toFixed(2) : '—'} s e2e
                </span>
              </>
            ) : (
              <>
                <span>tokens: null</span>
                <span>cost: N/A</span>
              </>
            )}
          </div>
        </footer>
      </main>
    </div>
  );
};

export default App;
