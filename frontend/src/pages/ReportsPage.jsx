import React, { useEffect, useState } from 'react';
import { BarChart3, CheckCircle2, Clock, Download, FileJson, FileText, RefreshCw } from 'lucide-react';
import { api, downloadProtectedFile } from '../services/api';
import { useToast } from '../context/ToastContext';

export default function ReportsPage({ documents }) {
  const [metrics, setMetrics] = useState(null);
  const [loading, setLoading] = useState(true);
  const { addToast } = useToast();

  const loadMetrics = () => {
    setLoading(true);
    api
      .getEvaluationMetrics()
      .then(setMetrics)
      .catch((err) => addToast(err.message || 'Failed to load evaluation metrics', 'error'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadMetrics();
  }, []);

  const completed = (documents || []).filter((d) => d.status === 'Completed');
  const m = metrics?.metrics || {};
  const s = metrics?.sample_sizes || {};

  const fmtPct = (v) => (v === null || v === undefined ? 'No data yet' : `${v}%`);
  const fmtMs = (v) => (v === null || v === undefined ? 'No data yet' : `${v} ms`);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Reports & Real-Time Evaluation</h1>
          <p className="text-sm text-slate-500">
            Export PDF/JSON intelligence reports and inspect live evaluation metrics computed from actual runs
          </p>
        </div>
        <button
          onClick={loadMetrics}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh Metrics
        </button>
      </div>

      {/* Real Evaluation Metrics Dashboard */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
            <span>Extraction Citation Rate</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="text-2xl font-bold text-slate-900 mt-2">{fmtPct(m.extraction_citation_rate)}</p>
          <p className="text-xs text-slate-400 mt-1">
            Calculated from {s.extracted_fields_count || 0} extracted fields
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
            <span>Answer Grounding Rate</span>
            <BarChart3 className="w-4 h-4 text-blue-600" />
          </div>
          <p className="text-2xl font-bold text-slate-900 mt-2">{fmtPct(m.answer_grounding_rate)}</p>
          <p className="text-xs text-slate-400 mt-1">
            {s.grounded_answers || 0} cited + {s.unanswerable_refusals || 0} safe refusals
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
            <span>Citation Correctness</span>
            <FileText className="w-4 h-4 text-indigo-600" />
          </div>
          <p className="text-2xl font-bold text-slate-900 mt-2">{fmtPct(m.citation_correctness_rate)}</p>
          <p className="text-xs text-slate-400 mt-1">
            Across {s.total_qa_responses || 0} assistant responses
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
            <span>Avg Processing / RAG Time</span>
            <Clock className="w-4 h-4 text-amber-600" />
          </div>
          <p className="text-2xl font-bold text-slate-900 mt-2">{fmtMs(m.avg_processing_ms)}</p>
          <p className="text-xs text-slate-400 mt-1">
            Avg Q&A latency: {fmtMs(m.avg_rag_latency_ms)}
          </p>
        </div>
      </div>

      {/* Document Export Center */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100">
          <h2 className="text-base font-semibold text-slate-900">Export Document Reports</h2>
          <p className="text-xs text-slate-500">
            Includes executive summary, extracted entities & clauses, and complete Q&A citation history
          </p>
        </div>
        <div className="divide-y divide-slate-100">
          {completed.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-400">
              No completed documents available for export yet.
            </div>
          ) : (
            completed.map((doc) => (
              <div
                key={doc.id}
                className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div>
                  <p className="text-sm font-semibold text-slate-900">{doc.original_filename}</p>
                  <p className="text-xs text-slate-500">
                    {doc.page_count} pages &bull; {doc.chunk_count} FAISS chunks &bull; Processed in{' '}
                    {doc.processing_time_ms} ms
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() =>
                      downloadProtectedFile(
                        `/api/reports/${doc.id}?format=json`,
                        `${doc.original_filename.split('.')[0]}_report.json`
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700"
                  >
                    <FileJson className="w-3.5 h-3.5" /> JSON
                  </button>
                  <button
                    onClick={() =>
                      downloadProtectedFile(
                        `/api/reports/${doc.id}?format=pdf`,
                        `${doc.original_filename.split('.')[0]}_report.pdf`
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0F172A] hover:bg-slate-800 text-white text-xs font-semibold"
                  >
                    <Download className="w-3.5 h-3.5" /> PDF Report
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
