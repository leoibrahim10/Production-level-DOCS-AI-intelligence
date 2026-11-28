import React, { useState } from 'react';
import {
  ArrowUpRight,
  FileText,
  Search,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { api } from '../services/api';
import { useToast } from '../context/ToastContext';
import { ConfidenceBadge, ProcessingStatusBadge, ReviewBadge } from '../components/StatusBadge';

export default function DocumentsPage({ documents, onRefresh, onOpenUpload, onOpenDocument }) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const { addToast } = useToast();

  const filtered = (documents || []).filter((doc) => {
    const matchSearch = !search || doc.original_filename.toLowerCase().includes(search.toLowerCase());
    const matchStatus = !statusFilter || doc.status === statusFilter;
    return matchSearch && matchStatus;
  });

  const handleDelete = async (e, doc) => {
    e.stopPropagation();
    if (!window.confirm(`Delete "${doc.original_filename}" and its FAISS index?`)) return;
    try {
      await api.deleteDocument(doc.id);
      addToast(`Deleted ${doc.original_filename}`, 'success');
      onRefresh();
    } catch (err) {
      addToast(err.message || 'Delete failed', 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">My Documents</h1>
          <p className="text-sm text-slate-500">
            Manage uploaded PDFs, DOCX, and TXT files with real-time indexing status
          </p>
        </div>
        <button
          onClick={onOpenUpload}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#0F172A] hover:bg-slate-800 text-white text-sm font-semibold shadow-xs"
        >
          <UploadCloud className="w-4 h-4" />
          Upload Documents
        </button>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by filename..."
            className="w-full pl-10 pr-4 py-2 text-sm rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3.5 py-2 text-sm rounded-xl border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
        >
          <option value="">All Statuses</option>
          <option value="Completed">Completed</option>
          <option value="Uploading">Uploading</option>
          <option value="Extracting">Extracting</option>
          <option value="Indexing">Indexing</option>
          <option value="Failed">Failed</option>
        </select>
      </div>

      {/* Document Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-3.5 px-5">Document</th>
                <th className="py-3.5 px-4">Processing</th>
                <th className="py-3.5 px-4">Review</th>
                <th className="py-3.5 px-4">Pages / Chunks</th>
                <th className="py-3.5 px-4">Confidence</th>
                <th className="py-3.5 px-4">Uploaded</th>
                <th className="py-3.5 px-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-400 text-sm">
                    No matching documents found.
                  </td>
                </tr>
              ) : (
                filtered.map((doc) => (
                  <tr
                    key={doc.id}
                    onClick={() => onOpenDocument(doc.id)}
                    className="hover:bg-blue-50/30 cursor-pointer transition-colors"
                  >
                    <td className="py-3.5 px-5">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-lg bg-slate-100 text-[#0F172A] flex items-center justify-center font-bold text-[11px] uppercase shrink-0">
                          {doc.file_type}
                        </div>
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900 truncate max-w-[240px]">
                            {doc.original_filename}
                          </p>
                          <p className="text-xs text-slate-400">
                            {(doc.file_size / 1024).toFixed(1)} KB
                            {doc.ocr_used ? ' • OCR' : ''}
                          </p>
                          {doc.error_message && (
                            <p className="text-xs text-rose-600 mt-0.5 truncate max-w-xs">
                              {doc.error_message}
                            </p>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <ProcessingStatusBadge status={doc.status} progress={doc.progress} />
                    </td>
                    <td className="py-3.5 px-4">
                      <ReviewBadge reviewStatus={doc.review_status} />
                    </td>
                    <td className="py-3.5 px-4 text-slate-600 tabular-nums text-xs">
                      {doc.page_count} pages / {doc.chunk_count} chunks
                    </td>
                    <td className="py-3.5 px-4">
                      {doc.overall_confidence > 0 ? (
                        <ConfidenceBadge confidence={doc.overall_confidence} />
                      ) : (
                        <span className="text-xs text-slate-400">—</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-500">
                      {new Date(doc.created_at).toLocaleDateString()}
                    </td>
                    <td className="py-3.5 px-5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenDocument(doc.id);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-100 hover:bg-blue-600 hover:text-white text-slate-700 transition-colors"
                        >
                          Open <ArrowUpRight className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={(e) => handleDelete(e, doc)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                          title="Delete document"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
