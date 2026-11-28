import React, { useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  FileText,
  Highlighter,
  Menu,
  Minus,
  Plus,
  Sparkles,
} from 'lucide-react';
import { downloadProtectedFile, fetchProtectedBlobUrl } from '../services/api';

function highlightSnippet(text, snippet) {
  if (!snippet || !text) return text;
  const clean = snippet.replace(/\.\.\.$/, '').trim();
  const probe = clean.length > 48 ? clean.slice(0, 48) : clean;
  const idx = text.toLowerCase().indexOf(probe.toLowerCase());
  if (idx === -1) return text;
  const end = Math.min(text.length, idx + clean.length);
  return (
    <>
      {text.slice(0, idx)}
      <mark className="bg-blue-100 text-slate-900 ring-2 ring-blue-500 rounded-xs px-0.5 font-medium">
        {text.slice(idx, end)}
      </mark>
      {text.slice(end)}
    </>
  );
}

export default function DocumentViewer({
  document,
  currentPage,
  onPageChange,
  highlightedCitation,
}) {
  const [zoom, setZoom] = useState(100);
  const [viewMode, setViewMode] = useState(document?.file_type === 'pdf' ? 'rendered' : 'text');
  const [pageImageUrl, setPageImageUrl] = useState(null);
  const [imgError, setImgError] = useState(false);

  const totalPages = Math.max(1, document?.page_count || document?.pages?.length || 1);
  const activePageData = document?.pages?.find((p) => p.page_number === currentPage) || document?.pages?.[0];

  useEffect(() => {
    if (document?.file_type !== 'pdf' || viewMode !== 'rendered') {
      return;
    }
    let active = true;
    let objectUrl = null;
    setImgError(false);

    fetchProtectedBlobUrl(`/api/documents/${document.id}/page/${currentPage}/render`)
      .then((url) => {
        if (active) {
          objectUrl = url;
          setPageImageUrl(url);
        } else {
          URL.revokeObjectURL(url);
        }
      })
      .catch(() => {
        if (active) setImgError(true);
      });

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [document?.id, document?.file_type, currentPage, viewMode]);

  // Auto-switch to traceable text view when user clicks a citation highlight so exact text lights up
  useEffect(() => {
    if (highlightedCitation?.excerpt) {
      setViewMode('text');
    }
  }, [highlightedCitation]);

  return (
    <div className="flex flex-col h-full bg-[#0F172A] rounded-2xl overflow-hidden border border-slate-800 shadow-sm">
      {/* Dark Navy Viewer Toolbar matching reference screenshot */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 bg-[#0F172A] text-slate-200 border-b border-slate-800 text-xs">
        <div className="flex items-center gap-2">
          <Menu className="w-4 h-4 text-slate-400 hidden sm:block" />
          <div className="flex items-center gap-1 bg-slate-800/80 rounded-lg px-2 py-1">
            <button
              onClick={() => onPageChange(Math.max(1, currentPage - 1))}
              disabled={currentPage <= 1}
              className="p-0.5 hover:text-white disabled:opacity-40"
              aria-label="Previous page"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <span className="font-medium tabular-nums px-1">
              {currentPage} / {totalPages}
            </span>
            <button
              onClick={() => onPageChange(Math.min(totalPages, currentPage + 1))}
              disabled={currentPage >= totalPages}
              className="p-0.5 hover:text-white disabled:opacity-40"
              aria-label="Next page"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Zoom Controls */}
        <div className="flex items-center gap-1.5 bg-slate-800/80 rounded-lg px-2 py-1">
          <button
            onClick={() => setZoom((z) => Math.max(70, z - 10))}
            className="hover:text-white"
            aria-label="Zoom out"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <span className="w-10 text-center font-medium tabular-nums">{zoom}%</span>
          <button
            onClick={() => setZoom((z) => Math.min(150, z + 10))}
            className="hover:text-white"
            aria-label="Zoom in"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Mode toggle + Download */}
        <div className="flex items-center gap-1.5">
          {document?.file_type === 'pdf' && (
            <button
              onClick={() => setViewMode((m) => (m === 'rendered' ? 'text' : 'rendered'))}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors"
              title="Switch between visual PDF page and traceable extracted text"
            >
              {viewMode === 'rendered' ? <Highlighter className="w-3.5 h-3.5 text-blue-400" /> : <Eye className="w-3.5 h-3.5 text-emerald-400" />}
              <span className="hidden sm:inline">{viewMode === 'rendered' ? 'Trace Text' : 'PDF Page'}</span>
            </button>
          )}
          <button
            onClick={() =>
              downloadProtectedFile(`/api/documents/${document.id}/file?download=true`, document.original_filename)
            }
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200"
            title="Download original file"
          >
            <Download className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Active Traceable Citation Banner */}
      {highlightedCitation && (
        <div className="bg-blue-600/95 text-white px-4 py-2 text-xs flex items-center justify-between gap-2 border-b border-blue-500">
          <div className="flex items-center gap-2 min-w-0">
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">
              Highlighting source on <strong>Page {highlightedCitation.page_number}</strong>
              {highlightedCitation.label ? ` — ${highlightedCitation.label}` : ''}
            </span>
          </div>
          <span className="px-2 py-0.5 rounded bg-white/15 font-medium shrink-0">Traceable</span>
        </div>
      )}

      {/* Document Page Canvas */}
      <div className="flex-1 overflow-auto p-4 sm:p-6 bg-[#1E293B] flex justify-center items-start">
        {document?.file_type === 'pdf' && viewMode === 'rendered' && !imgError && pageImageUrl ? (
          <div
            className="bg-white rounded-md shadow-2xl overflow-hidden transition-transform origin-top"
            style={{ width: `${zoom}%`, maxWidth: '820px', minWidth: '280px' }}
          >
            <img
              src={pageImageUrl}
              alt={`Page ${currentPage} of ${document.original_filename}`}
              className="w-full h-auto block"
            />
          </div>
        ) : (
          <div
            className="bg-white rounded-lg shadow-2xl p-6 sm:p-8 text-slate-800 w-full transition-all"
            style={{ maxWidth: `${Math.round((720 * zoom) / 100)}px` }}
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 mb-4">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                <FileText className="w-4 h-4 text-blue-600" />
                <span>{document?.original_filename}</span>
              </div>
              <span className="text-xs font-medium text-slate-500">
                Page {currentPage} of {totalPages}
              </span>
            </div>

            {activePageData?.heading && (
              <h3 className="text-sm font-bold text-[#0F172A] mb-3 pb-1 border-b border-slate-100">
                {activePageData.heading}
              </h3>
            )}

            <div className="text-[13.5px] leading-relaxed whitespace-pre-wrap font-normal text-slate-700">
              {activePageData?.text_content ? (
                highlightSnippet(activePageData.text_content, highlightedCitation?.excerpt)
              ) : (
                <span className="text-slate-400 italic">No text extracted for this page.</span>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
