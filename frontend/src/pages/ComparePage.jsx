import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Download,
  FileJson,
  GitCompare,
  Loader2,
  MinusCircle,
  PlusCircle,
  Repeat,
} from 'lucide-react';
import { api, downloadProtectedFile } from '../services/api';
import { useToast } from '../context/ToastContext';

export default function ComparePage({ documents }) {
  const completedDocs = (documents || []).filter((d) => d.status === 'Completed');
  const [docAId, setDocAId] = useState('');
  const [docBId, setDocBId] = useState('');
  const [comparing, setComparing] = useState(false);
  const [result, setResult] = useState(null);
  const [history, setHistory] = useState([]);
  const [showDiff, setShowDiff] = useState(false);
  const { addToast } = useToast();

  useEffect(() => {
    if (completedDocs.length >= 2 && !docAId && !docBId) {
      setDocAId(completedDocs[0].id);
      setDocBId(completedDocs[1].id);
    }
  }, [completedDocs.length]);

  useEffect(() => {
    api.listComparisons().then(setHistory).catch(() => {});
  }, []);

  const handleCompare = async (e) => {
    e.preventDefault();
    if (!docAId || !docBId || docAId === docBId) {
      addToast('Please select two different completed documents.', 'error');
      return;
    }
    setComparing(true);
    try {
      const res = await api.compareDocuments(docAId, docBId);
      setResult(res);
      setHistory((prev) => [res, ...prev]);
      addToast('Document comparison completed.', 'success');
    } catch (err) {
      addToast(err.message || 'Comparison failed', 'error');
    } finally {
      setComparing(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Compare Documents</h1>
        <p className="text-sm text-slate-500">
          Side-by-side comparison across clauses, entities, dates, monetary values, and wording vs. meaning changes
        </p>
      </div>

      {/* Selector Bar */}
      <form
        onSubmit={handleCompare}
        className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs grid grid-cols-1 md:grid-cols-12 gap-4 items-end"
      >
        <div className="md:col-span-5">
          <label className="block text-xs font-semibold text-slate-600 mb-1.5">
            Baseline Document (Document A)
          </label>
          <select
            value={docAId}
            onChange={(e) => setDocAId(e.target.value)}
            className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="">Select baseline document...</option>
            {completedDocs.map((d) => (
              <option key={d.id} value={d.id}>
                {d.original_filename} ({d.page_count}p)
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-5">
          <label className="block text-xs font-semibold text-slate-600 mb-1.5">
            Target Document (Document B)
          </label>
          <select
            value={docBId}
            onChange={(e) => setDocBId(e.target.value)}
            className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="">Select comparison document...</option>
            {completedDocs.map((d) => (
              <option key={d.id} value={d.id}>
                {d.original_filename} ({d.page_count}p)
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-2">
          <button
            type="submit"
            disabled={comparing || completedDocs.length < 2}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#0F172A] hover:bg-slate-800 text-white text-sm font-semibold disabled:opacity-50"
          >
            {comparing ? <Loader2 className="w-4 h-4 animate-spin" /> : <GitCompare className="w-4 h-4" />}
            Compare
          </button>
        </div>
      </form>

      {completedDocs.length < 2 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-xs text-amber-800">
          Upload and complete processing for at least two documents to run a side-by-side comparison.
        </div>
      )}

      {result && (
        <div className="space-y-5">
          {/* Disclaimer + Export Header */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  {result.doc_a?.filename} <span className="text-slate-400 font-normal">vs.</span>{' '}
                  {result.doc_b?.filename}
                </h2>
                <p className="text-sm text-slate-600 mt-1">{result.executive_summary}</p>
              </div>
              {result.id && (
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={() =>
                      downloadProtectedFile(
                        `/api/reports/comparison/${result.id}?format=json`,
                        `comparison_${result.id.slice(0, 8)}.json`
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold hover:bg-slate-50"
                  >
                    <FileJson className="w-3.5 h-3.5" /> JSON
                  </button>
                  <button
                    onClick={() =>
                      downloadProtectedFile(
                        `/api/reports/comparison/${result.id}?format=pdf`,
                        `comparison_${result.id.slice(0, 8)}.pdf`
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#0F172A] text-white text-xs font-semibold hover:bg-slate-800"
                  >
                    <Download className="w-3.5 h-3.5" /> Export PDF
                  </button>
                </div>
              )}
            </div>

            <div className="flex items-start gap-2.5 bg-amber-50 border border-amber-200 rounded-xl px-4 py-2.5 text-xs text-amber-900">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>{result.disclaimer}</span>
            </div>
          </div>

          {/* Added / Removed / Common Cards */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="bg-white rounded-2xl border border-emerald-200 p-5">
              <div className="flex items-center gap-2 text-emerald-700 font-semibold text-sm mb-3">
                <PlusCircle className="w-4 h-4" /> Added in Document B ({result.added_information?.length || 0})
              </div>
              <div className="space-y-2.5">
                {(result.added_information || []).length === 0 ? (
                  <p className="text-xs text-slate-400">No newly introduced items.</p>
                ) : (
                  result.added_information.map((item, i) => (
                    <div key={i} className="p-3 rounded-xl bg-emerald-50/60 border border-emerald-100 text-xs">
                      <p className="font-semibold text-emerald-900">{item.category}</p>
                      <p className="text-slate-700 mt-0.5">{item.detail}</p>
                      {item.doc_b_page && (
                        <span className="inline-block mt-1 text-[11px] font-medium text-emerald-700">
                          Doc B p.{item.doc_b_page}
                        </span>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-rose-200 p-5">
              <div className="flex items-center gap-2 text-rose-700 font-semibold text-sm mb-3">
                <MinusCircle className="w-4 h-4" /> Removed from Document A ({result.removed_information?.length || 0})
              </div>
              <div className="space-y-2.5">
                {(result.removed_information || []).length === 0 ? (
                  <p className="text-xs text-slate-400">No removed items.</p>
                ) : (
                  result.removed_information.map((item, i) => (
                    <div key={i} className="p-3 rounded-xl bg-rose-50/60 border border-rose-100 text-xs">
                      <p className="font-semibold text-rose-900">{item.category}</p>
                      <p className="text-slate-700 mt-0.5">{item.detail}</p>
                      {item.doc_a_page && (
                        <span className="inline-block mt-1 text-[11px] font-medium text-rose-700">
                          Doc A p.{item.doc_a_page}
                        </span>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-5">
              <div className="flex items-center gap-2 text-slate-800 font-semibold text-sm mb-3">
                <Repeat className="w-4 h-4 text-blue-600" /> Common Information ({result.common_information?.length || 0})
              </div>
              <div className="space-y-2.5">
                {(result.common_information || []).length === 0 ? (
                  <p className="text-xs text-slate-400">No overlapping topics identified.</p>
                ) : (
                  result.common_information.map((item, i) => (
                    <div key={i} className="p-3 rounded-xl bg-slate-50 border border-slate-100 text-xs">
                      <p className="font-semibold text-slate-900">{item.topic}</p>
                      <p className="text-slate-600 mt-0.5">{item.detail}</p>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Side-by-Side Modified Clauses */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Side-by-Side Modified Clauses & Wording vs. Meaning
                </h3>
                <p className="text-xs text-slate-500">
                  Distinguishes purely textual rephrasing from substantive value or meaning changes
                </p>
              </div>
              <button
                onClick={() => setShowDiff((s) => !s)}
                className="text-xs font-semibold text-blue-600 hover:underline"
              >
                {showDiff ? 'Hide Line Diff' : 'Show Raw Text Diff'}
              </button>
            </div>

            <div className="divide-y divide-slate-100">
              {(result.modified_clauses || []).length === 0 ? (
                <p className="p-6 text-sm text-slate-400 text-center">No modified clauses detected.</p>
              ) : (
                result.modified_clauses.map((m, idx) => (
                  <div key={idx} className="p-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-bold text-slate-900">{m.topic}</span>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                          m.difference_type === 'wording_only'
                            ? 'bg-slate-100 text-slate-700 border-slate-200'
                            : 'bg-amber-50 text-amber-800 border-amber-200'
                        }`}
                      >
                        {m.difference_type === 'wording_only'
                          ? 'Textual Wording Difference'
                          : m.difference_type === 'numeric_or_date_changed'
                            ? 'Value / Date Modified'
                            : 'Meaning / Obligation Changed'}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                      <div className="p-3.5 rounded-xl bg-rose-50/40 border border-rose-200/70">
                        <p className="font-semibold text-rose-800 mb-1">
                          Document A {m.doc_a_page ? `(p.${m.doc_a_page})` : ''}
                        </p>
                        <p className="text-slate-700 leading-relaxed">{m.doc_a_text}</p>
                      </div>
                      <div className="p-3.5 rounded-xl bg-emerald-50/40 border border-emerald-200/70">
                        <p className="font-semibold text-emerald-800 mb-1">
                          Document B {m.doc_b_page ? `(p.${m.doc_b_page})` : ''}
                        </p>
                        <p className="text-slate-700 leading-relaxed">{m.doc_b_text}</p>
                      </div>
                    </div>

                    <p className="text-xs text-slate-600 bg-slate-50 rounded-lg px-3 py-2">
                      <strong>Objective Analysis:</strong> {m.analysis}
                    </p>
                  </div>
                ))
              )}
            </div>

            {showDiff && result.textual_diff?.length > 0 && (
              <div className="p-5 bg-[#0F172A] text-slate-200 font-mono text-xs overflow-x-auto max-h-80">
                {result.textual_diff.map((line, i) => (
                  <div
                    key={i}
                    className={
                      line.type === 'added'
                        ? 'text-emerald-400'
                        : line.type === 'removed'
                          ? 'text-rose-400'
                          : line.type === 'meta'
                            ? 'text-blue-400'
                            : 'text-slate-400'
                    }
                  >
                    {line.type === 'added' ? '+ ' : line.type === 'removed' ? '- ' : '  '}
                    {line.text}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {history.length > 0 && !result && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <h3 className="text-sm font-semibold text-slate-900 mb-3">Previous Comparisons</h3>
          <div className="space-y-2">
            {history.map((h) => (
              <div
                key={h.id}
                onClick={() => setResult(h)}
                className="p-3 rounded-xl border border-slate-100 hover:bg-slate-50 cursor-pointer flex items-center justify-between text-xs"
              >
                <span className="font-medium text-slate-800">
                  {h.doc_a?.filename} vs {h.doc_b?.filename}
                </span>
                <span className="text-slate-400">{new Date(h.created_at).toLocaleString()}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
