import React from 'react';
import { AlertTriangle, CheckCircle2, MinusCircle, XCircle } from 'lucide-react';
import type { ArmId, CaseBundle, StageAccountingRow } from '../types';
import { ARM_ORDER } from '../lib/engine';
import { APPROACH_SHORT_LABELS, CASE_PLAIN_LABELS } from '../lib/labels';
import { REGIME_LABELS } from '../data/fixtures';

interface OutcomeMatrixProps {
  cases: CaseBundle[];
  selectedCaseId: string;
  onSelectCase: (caseId: string) => void;
}

function renderCellStatus(row: StageAccountingRow) {
  if (row.outcome === 'overfiltered_evidence_lost') {
    return (
      <span className="inline-flex items-center gap-1 rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-semibold text-rose-800 whitespace-nowrap">
        <XCircle className="h-3 w-3 shrink-0" />
        <span>Warning deleted</span>
      </span>
    );
  }
  if (row.outcome === 'wrong_evidence_valid_span') {
    return (
      <span className="inline-flex items-center gap-1 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900 whitespace-nowrap">
        <AlertTriangle className="h-3 w-3 shrink-0" />
        <span>Real quote, wrong line</span>
      </span>
    );
  }
  if (row.outcome === 'false_abstention') {
    return (
      <span className="inline-flex items-center gap-1 rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-semibold text-rose-800 whitespace-nowrap">
        <XCircle className="h-3 w-3 shrink-0" />
        <span>Missed (&apos;Not found&apos;)</span>
      </span>
    );
  }
  if (row.outcome === 'correct_abstention') {
    return (
      <span className="inline-flex items-center gap-1 rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-800 ring-1 ring-inset ring-indigo-600/20 whitespace-nowrap">
        <MinusCircle className="h-3 w-3 shrink-0" />
        <span>Correct &apos;Not found&apos;</span>
      </span>
    );
  }
  if (row.outcome === 'context_preserves_absence') {
    return (
      <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 whitespace-nowrap">
        <span>Passed through</span>
      </span>
    );
  }
  if (row.outcome === 'correct_evidence') {
    return (
      <span className="inline-flex items-center gap-1 rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800 ring-1 ring-inset ring-emerald-600/20 whitespace-nowrap">
        <CheckCircle2 className="h-3 w-3 shrink-0" />
        <span>Exact quote</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-700 whitespace-nowrap">
      <span>Answer kept</span>
    </span>
  );
}

const REGIME_TONE_CLASSES: Record<'emerald' | 'amber' | 'rose' | 'indigo' | 'slate', string> = {
  emerald: 'bg-emerald-50 text-emerald-800 ring-emerald-600/20',
  amber: 'bg-amber-50 text-amber-800 ring-amber-600/25',
  rose: 'bg-rose-50 text-rose-800 ring-rose-600/25',
  indigo: 'bg-indigo-50 text-indigo-800 ring-indigo-600/20',
  slate: 'bg-slate-100 text-slate-700 ring-slate-300',
};

export const OutcomeMatrix: React.FC<OutcomeMatrixProps> = ({
  cases,
  selectedCaseId,
  onSelectCase,
}) => {
  return (
    <section className="flex flex-col rounded-xl border border-slate-200/90 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] overflow-hidden h-full">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 bg-slate-50/60 px-4 py-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 tracking-tight">
            Measured Results per Transcript (Text Passed to LLM &amp; Outcome)
          </h3>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Click any transcript to compare raw vs filtered logs and inspect the lines{' '}
            <code className="font-mono">osp-gen1</code> extracted below.
          </p>
        </div>
        <span className="rounded-md bg-slate-200/70 px-2 py-0.5 text-[11px] font-medium text-slate-700">
          6 transcripts × 4 setups
        </span>
      </div>

      <div className="overflow-x-auto thin-scroll flex-1">
        <table className="w-full border-collapse text-left text-xs">
          <thead className="bg-slate-50 border-b border-slate-200 text-[10.5px] font-semibold text-slate-600">
            <tr>
              <th className="py-2.5 pl-4 pr-2">Transcript &amp; Scenario</th>
              {ARM_ORDER.map((armId) => (
                <th
                  key={armId}
                  className={`py-2.5 ${armId === 'filter_selector' ? 'pl-2 pr-4' : 'px-2'} text-right`}
                >
                  {APPROACH_SHORT_LABELS[armId]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {cases.map((c) => {
              const isSelected = c.transcript.case_id === selectedCaseId;
              const regime = REGIME_LABELS[c.gold.stacking_regime];
              return (
                <tr
                  key={c.transcript.case_id}
                  onClick={() => onSelectCase(c.transcript.case_id)}
                  className={`cursor-pointer transition-colors ${
                    isSelected
                      ? 'bg-indigo-50/75 hover:bg-indigo-50'
                      : c.gold.stacking_regime === 'failure_condition_overfiltering'
                        ? 'bg-rose-50/30 hover:bg-rose-50/60'
                        : 'hover:bg-slate-50'
                  }`}
                >
                  <td className="py-2.5 pl-4 pr-2">
                    <div className="flex items-center gap-1.5">
                      {isSelected && (
                        <span className="h-2 w-2 rounded-full bg-indigo-600 shrink-0" />
                      )}
                      <span className="text-xs font-semibold text-slate-900">
                        {CASE_PLAIN_LABELS[c.transcript.case_id] ?? c.transcript.case_id}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ring-inset ${
                          REGIME_TONE_CLASSES[regime.tone]
                        }`}
                      >
                        {regime.short}
                      </span>
                    </div>
                  </td>

                  {ARM_ORDER.map((armId: ArmId) => {
                    const row = c.armRows[armId];
                    const isLast = armId === 'filter_selector';
                    return (
                      <td
                        key={armId}
                        className={`py-2.5 ${isLast ? 'pl-2 pr-4' : 'px-2'} text-right align-middle`}
                      >
                        <div className="flex flex-col items-end gap-1">
                          <span className="font-mono text-[11.5px] font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                            {row.downstream_context_chars.toLocaleString()} ch
                          </span>
                          {renderCellStatus(row)}
                        </div>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
};
