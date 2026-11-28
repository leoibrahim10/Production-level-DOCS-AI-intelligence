import React from 'react';
import {
  Activity,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  FileCheck2,
  FileText,
  GitCompare,
  MessageSquare,
  UploadCloud,
} from 'lucide-react';
import { ConfidenceBadge, ProcessingStatusBadge, ReviewBadge } from '../components/StatusBadge';

export default function DashboardPage({ stats, user, onOpenUpload, onOpenDocument, onNavigate }) {
  const cards = [
    {
      label: 'Total Documents',
      value: stats?.total_documents ?? 0,
      sub: `${stats?.needs_review_count ?? 0} awaiting review`,
      icon: FileText,
      accent: 'bg-blue-50 text-blue-600',
    },
    {
      label: 'Successfully Processed',
      value: stats?.processed_documents ?? 0,
      sub: `${stats?.processing_documents ?? 0} in progress`,
      icon: FileCheck2,
      accent: 'bg-emerald-50 text-emerald-600',
    },
    {
      label: 'Questions Answered',
      value: stats?.total_questions_asked ?? 0,
      sub: 'Grounded RAG citations',
      icon: MessageSquare,
      accent: 'bg-indigo-50 text-indigo-600',
    },
    {
      label: 'Comparisons Run',
      value: stats?.total_comparisons ?? 0,
      sub: 'Side-by-side audits',
      icon: GitCompare,
      accent: 'bg-amber-50 text-amber-600',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Welcome Banner */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xs">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-blue-600">
            {user?.organization || 'DocuMind Workspace'}
          </p>
          <h1 className="text-2xl font-bold text-slate-900 mt-1">
            Welcome back, {user?.full_name?.split(' ')[0] || 'Analyst'}
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Upload PDF, DOCX, or TXT documents to extract traceable fields, summaries, and grounded answers.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={() => onNavigate('compare')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-sm font-medium transition-colors"
          >
            <GitCompare className="w-4 h-4" />
            Compare Docs
          </button>
          <button
            onClick={onOpenUpload}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#0F172A] hover:bg-slate-800 text-white text-sm font-semibold shadow-sm transition-colors"
          >
            <UploadCloud className="w-4 h-4" />
            Upload Document
          </button>
        </div>
      </div>

      {/* Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs hover:border-slate-300 transition-colors"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500">{card.label}</span>
                <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${card.accent}`}>
                  <Icon className="w-4 h-4" />
                </div>
              </div>
              <div className="mt-3 text-3xl font-bold text-slate-900 tabular-nums">{card.value}</div>
              <p className="mt-1 text-xs text-slate-500">{card.sub}</p>
            </div>
          );
        })}
      </div>

      {/* Recent Documents + Activity Split */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2 bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Recent Documents</h2>
              <p className="text-xs text-slate-500">Click any completed document to open the traceable workspace</p>
            </div>
            <button
              onClick={() => onNavigate('documents')}
              className="text-xs font-semibold text-blue-600 hover:text-blue-700 inline-flex items-center gap-1"
            >
              View all <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {!stats?.recent_documents?.length ? (
            <div className="p-10 text-center">
              <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto mb-3">
                <UploadCloud className="w-6 h-6" />
              </div>
              <p className="text-sm font-medium text-slate-800">No documents uploaded yet</p>
              <p className="text-xs text-slate-500 mt-1">
                Upload a PDF, DOCX, or TXT file to start extracting intelligence.
              </p>
              <button
                onClick={onOpenUpload}
                className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
              >
                Upload your first document
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {stats.recent_documents.map((doc) => (
                <div
                  key={doc.id}
                  onClick={() => onOpenDocument(doc.id)}
                  className="px-6 py-3.5 hover:bg-slate-50/80 cursor-pointer transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-slate-100 text-[#0F172A] flex items-center justify-center shrink-0 font-bold text-[11px] uppercase">
                      {doc.file_type}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate">{doc.original_filename}</p>
                      <p className="text-xs text-slate-500">
                        {doc.page_count || 0} pages &bull; {new Date(doc.created_at).toLocaleDateString()}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <ProcessingStatusBadge status={doc.status} progress={doc.progress} />
                    {doc.status === 'Completed' && (
                      <>
                        <ReviewBadge reviewStatus={doc.review_status} />
                        {doc.overall_confidence > 0 && <ConfidenceBadge confidence={doc.overall_confidence} />}
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Recent Activity Feed */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
            <h2 className="text-base font-semibold text-slate-900">Recent Activity</h2>
            <Activity className="w-4 h-4 text-slate-400" />
          </div>
          <div className="p-5 space-y-4 max-h-[420px] overflow-y-auto">
            {!stats?.recent_activity?.length ? (
              <p className="text-xs text-slate-400 text-center py-8">No activity recorded yet.</p>
            ) : (
              stats.recent_activity.map((act) => (
                <div key={act.id} className="flex items-start gap-3">
                  <div className="w-7 h-7 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center shrink-0 mt-0.5">
                    {act.action.includes('COMPLETED') || act.action.includes('INDEXED') ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Clock className="w-3.5 h-3.5" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-slate-800">
                      {act.action.replaceAll('_', ' ')}
                    </p>
                    <p className="text-xs text-slate-500 break-words mt-0.5">{act.detail}</p>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      {new Date(act.created_at).toLocaleTimeString()}
                    </p>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
