import React from 'react';
import { CheckCircle2, Clock, Loader2, ShieldCheck, XCircle } from 'lucide-react';

export function ProcessingStatusBadge({ status, progress }) {
  const styles = {
    Completed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    Uploading: 'bg-blue-50 text-blue-700 border-blue-200',
    Extracting: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    Indexing: 'bg-violet-50 text-violet-700 border-violet-200',
    Failed: 'bg-rose-50 text-rose-700 border-rose-200',
  };

  const cls = styles[status] || 'bg-slate-100 text-slate-700 border-slate-200';
  const isSpinning = ['Uploading', 'Extracting', 'Indexing'].includes(status);

  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium border ${cls}`}>
      {status === 'Completed' && <CheckCircle2 className="w-3.5 h-3.5" />}
      {status === 'Failed' && <XCircle className="w-3.5 h-3.5" />}
      {isSpinning && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
      <span>{status}</span>
      {isSpinning && typeof progress === 'number' && <span className="opacity-75">{progress}%</span>}
    </span>
  );
}

export function ReviewBadge({ reviewStatus }) {
  if (reviewStatus === 'Approved') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
        <ShieldCheck className="w-3.5 h-3.5" />
        Approved
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-medium bg-amber-50 text-amber-800 border border-amber-200">
      <Clock className="w-3 h-3" />
      Needs review
    </span>
  );
}

export function ConfidenceBadge({ confidence }) {
  const pct = confidence > 1 ? Math.round(confidence) : Math.round((confidence || 0) * 100);
  const color =
    pct >= 90
      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
      : pct >= 75
        ? 'bg-amber-50 text-amber-800 border-amber-200'
        : 'bg-rose-50 text-rose-700 border-rose-200';
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold border ${color}`}>
      {pct}% confidence
    </span>
  );
}
