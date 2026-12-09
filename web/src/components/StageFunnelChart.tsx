import React, { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Info } from 'lucide-react';
import type { ArmAggregateSummary, CaseBundle } from '../types';

interface StageFunnelChartProps {
  armSummaries: ArmAggregateSummary[];
  cases: CaseBundle[];
}

export const StageFunnelChart: React.FC<StageFunnelChartProps> = ({ armSummaries, cases }) => {
  const [chartMode, setChartMode] = useState<'funnel' | 'per_case'>('funnel');

  const funnelData = armSummaries.map((s) => ({
    arm:
      s.arm === 'plain_none'
        ? 'plain_none'
        : s.arm === 'filter_none'
          ? 'filter_none'
          : s.arm === 'plain_selector'
            ? 'plain_sel'
            : 'filter_sel',
    fullArm: s.arm,
    rawChars: s.sum_raw_stdout_chars,
    selectorInChars: s.sum_selector_input_chars,
    downstreamChars: s.sum_downstream_context_chars,
  }));

  const perCaseData = cases.map((c) => ({
    caseShort: c.transcript.case_id.slice(0, 3),
    fullCase: c.transcript.case_id,
    plain_none: c.armRows.plain_none.downstream_context_chars,
    filter_none: c.armRows.filter_none.downstream_context_chars,
    plain_selector: c.armRows.plain_selector.downstream_context_chars,
    filter_selector: c.armRows.filter_selector.downstream_context_chars,
  }));

  return (
    <section className="flex flex-col rounded-xl border border-slate-200/90 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] h-full">
      <div className="flex items-start justify-between gap-2 mb-3">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-slate-900 tracking-tight">
            Context Size Across Stages (Characters)
          </h2>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {chartMode === 'funnel'
              ? 'Raw CLI output vs text sent to osp-gen1 vs final assistant context'
              : 'Final context chars per CLI run across all 4 strategies'}
          </p>
        </div>

        <div className="inline-flex rounded-md border border-slate-200 bg-slate-100 p-0.5 text-[11px] shrink-0">
          <button
            type="button"
            onClick={() => setChartMode('funnel')}
            className={`rounded px-2 py-0.5 font-medium ${
              chartMode === 'funnel'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            By Arm
          </button>
          <button
            type="button"
            onClick={() => setChartMode('per_case')}
            className={`rounded px-2 py-0.5 font-medium ${
              chartMode === 'per_case'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Per Case
          </button>
        </div>
      </div>

      <div className="h-[255px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          {chartMode === 'funnel' ? (
            <BarChart data={funnelData} margin={{ top: 10, right: 12, left: 2, bottom: 4 }} barGap={3}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
              <XAxis
                dataKey="arm"
                tick={{ fontSize: 11, fill: '#334155', fontFamily: 'ui-monospace, monospace' }}
                axisLine={{ stroke: '#cbd5e1' }}
                tickLine={false}
              />
              <YAxis
                tick={{ fontSize: 11, fill: '#64748b' }}
                axisLine={false}
                tickLine={false}
                width={46}
                domain={[0, 9000]}
                ticks={[0, 3000, 6000, 9000]}
                tickFormatter={(v: number) => (v === 0 ? '0' : `${v / 1000}k`)}
              />
              <Tooltip
                cursor={{ fill: '#f8fafc' }}
                contentStyle={{
                  fontSize: '11.5px',
                  borderRadius: '8px',
                  borderColor: '#e2e8f0',
                  boxShadow: '0 4px 12px rgba(15,23,42,0.08)',
                }}
                labelFormatter={(_, payload) => {
                  const first = payload?.[0]?.payload as { fullArm?: string } | undefined;
                  return first?.fullArm ?? '';
                }}
                formatter={(val: number, name: string) => [`${val.toLocaleString()} chars`, name]}
              />
              <Legend iconType="square" wrapperStyle={{ fontSize: '11px', paddingTop: '4px' }} />
              <Bar
                dataKey="rawChars"
                name="Raw CLI output"
                fill="#94a3b8"
                radius={[4, 4, 0, 0]}
                isAnimationActive={false}
              />
              <Bar
                dataKey="selectorInChars"
                name="Sent to osp-gen1"
                fill="#d97706"
                radius={[4, 4, 0, 0]}
                isAnimationActive={false}
              />
              <Bar
                dataKey="downstreamChars"
                name="Final context"
                fill="#059669"
                radius={[4, 4, 0, 0]}
                isAnimationActive={false}
              />
            </BarChart>
          ) : (
            <BarChart data={perCaseData} margin={{ top: 10, right: 12, left: 2, bottom: 4 }} barGap={2}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
              <XAxis
                dataKey="caseShort"
                tick={{ fontSize: 11, fill: '#334155', fontFamily: 'ui-monospace, monospace' }}
                axisLine={{ stroke: '#cbd5e1' }}
                tickLine={false}
              />
              <YAxis
                tick={{ fontSize: 11, fill: '#64748b' }}
                axisLine={false}
                tickLine={false}
                width={46}
                domain={[0, 3000]}
                ticks={[0, 1000, 2000, 3000]}
                tickFormatter={(v: number) => (v === 0 ? '0' : `${v / 1000}k`)}
              />
              <Tooltip
                cursor={{ fill: '#f8fafc' }}
                contentStyle={{
                  fontSize: '11.5px',
                  borderRadius: '8px',
                  borderColor: '#e2e8f0',
                }}
                labelFormatter={(_, payload) => {
                  const first = payload?.[0]?.payload as { fullCase?: string } | undefined;
                  return first?.fullCase ?? '';
                }}
                formatter={(val: number, name: string) => [`${val.toLocaleString()} chars`, name]}
              />
              <Legend iconType="square" wrapperStyle={{ fontSize: '10.5px', paddingTop: '4px' }} />
              <Bar
                dataKey="plain_none"
                name="plain_none"
                fill="#94a3b8"
                radius={[3, 3, 0, 0]}
                isAnimationActive={false}
              />
              <Bar
                dataKey="filter_none"
                name="filter_none"
                fill="#64748b"
                radius={[3, 3, 0, 0]}
                isAnimationActive={false}
              />
              <Bar
                dataKey="plain_selector"
                name="plain_sel"
                fill="#059669"
                radius={[3, 3, 0, 0]}
                isAnimationActive={false}
              />
              <Bar
                dataKey="filter_selector"
                name="filter_sel"
                fill="#d97706"
                radius={[3, 3, 0, 0]}
                isAnimationActive={false}
              />
            </BarChart>
          )}
        </ResponsiveContainer>
      </div>

      <div className="mt-2 pt-2.5 border-t border-slate-100 flex items-start gap-1.5 text-[11px] text-slate-600">
        <Info className="h-3.5 w-3.5 text-slate-400 shrink-0 mt-0.5" />
        <span>
          <strong className="font-semibold text-slate-800">Chars ≠ provider tokens:</strong>{' '}
          Text sent to <code className="font-mono">osp-gen1</code> is tracked separately from final assistant context.{' '}
          {armSummaries.some((s) => s.sum_selector_tokens !== null) ? (
            <>
              Live <code className="font-mono font-semibold text-emerald-800">osp-gen1</code>{' '}
              tokens &amp; USD cost are shown per arm above; main-model tokens remain{' '}
              <code className="font-mono font-semibold text-slate-800">null</code>.
            </>
          ) : (
            <>
              Live provider tokens &amp; cost are{' '}
              <code className="font-mono font-semibold text-slate-800">null</code> (live not run).
            </>
          )}
        </span>
      </div>
    </section>
  );
};
