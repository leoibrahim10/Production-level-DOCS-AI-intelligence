import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Bot,
  Check,
  CheckCircle2,
  Download,
  FileJson,
  FileText,
  Info,
  Loader2,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { api, downloadProtectedFile, streamChatAnswer } from '../services/api';
import { useToast } from '../context/ToastContext';
import DocumentViewer from '../components/DocumentViewer';
import { ConfidenceBadge, ProcessingStatusBadge, ReviewBadge } from '../components/StatusBadge';

const CATEGORY_LABELS = {
  organization_names: 'ORGANIZATIONS & PARTIES',
  person_names: 'PERSON NAMES',
  dates: 'DATES',
  monetary_amounts: 'MONETARY AMOUNTS',
  deadlines: 'DEADLINES',
  important_clauses: 'IMPORTANT CLAUSES',
  obligations: 'OBLIGATIONS',
  important_conditions: 'IMPORTANT CONDITIONS',
};

export default function DocumentWorkspacePage({
  documentId,
  initialTab = 'extracted',
  onBack,
  onDocumentUpdated,
}) {
  const [doc, setDoc] = useState(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState(initialTab);
  const [currentPage, setCurrentPage] = useState(1);
  const [highlightedCitation, setHighlightedCitation] = useState(null);

  const [extracting, setExtracting] = useState(false);
  const [summarizing, setSummarizing] = useState(false);
  const [approving, setApproving] = useState(false);

  // RAG Chat State
  const [messages, setMessages] = useState([]);
  const [sessionId, setSessionId] = useState(null);
  const [question, setQuestion] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [streamingText, setStreamingText] = useState('');
  const chatEndRef = useRef(null);

  const { addToast } = useToast();

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const loadWorkspace = async () => {
    if (!documentId) return;
    setLoading(true);
    try {
      const [detail, chatHistory] = await Promise.all([
        api.getDocument(documentId),
        api.getChatHistory(documentId),
      ]);
      setDoc(detail);
      setMessages(chatHistory.messages || []);
      setSessionId(chatHistory.session_id || null);
      setCurrentPage(1);
      setHighlightedCitation(null);
    } catch (err) {
      addToast(err.message || 'Failed to load document workspace', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadWorkspace();
  }, [documentId]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streamingText]);

  const handleHighlightSource = (pageNumber, excerpt, label = '') => {
    if (!pageNumber) return;
    setCurrentPage(pageNumber);
    setHighlightedCitation({ page_number: pageNumber, excerpt, label });
  };

  const handleExtract = async () => {
    setExtracting(true);
    try {
      const items = await api.extractDocument(doc.id);
      setDoc((prev) => ({
        ...prev,
        extracted_items: items,
      }));
      const refreshed = await api.getDocument(doc.id);
      setDoc(refreshed);
      if (onDocumentUpdated) onDocumentUpdated();
      addToast('Information extraction completed with page citations.', 'success');
    } catch (err) {
      addToast(err.message || 'Extraction failed', 'error');
    } finally {
      setExtracting(false);
    }
  };

  const handleSummarize = async () => {
    setSummarizing(true);
    try {
      const summary = await api.summarizeDocument(doc.id);
      setDoc((prev) => ({ ...prev, latest_summary: summary }));
      addToast('Structured summary generated.', 'success');
    } catch (err) {
      addToast(err.message || 'Summarization failed', 'error');
    } finally {
      setSummarizing(false);
    }
  };

  const handleToggleApprove = async () => {
    setApproving(true);
    const nextStatus = doc.review_status === 'Approved' ? 'Needs review' : 'Approved';
    try {
      await api.updateReviewStatus(doc.id, nextStatus);
      setDoc((prev) => ({ ...prev, review_status: nextStatus }));
      if (onDocumentUpdated) onDocumentUpdated();
      addToast(`Document marked as ${nextStatus}.`, 'success');
    } catch (err) {
      addToast(err.message || 'Could not update review status', 'error');
    } finally {
      setApproving(false);
    }
  };

  const handleSendQuestion = async (e) => {
    e.preventDefault();
    const q = question.trim();
    if (!q || streaming) return;

    const tempUserMsg = {
      id: `local-${Date.now()}`,
      role: 'user',
      content: q,
      citations: [],
      grounded: true,
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, tempUserMsg]);
    setQuestion('');
    setStreaming(true);
    setStreamingText('');

    try {
      await streamChatAnswer({
        documentId: doc.id,
        question: q,
        sessionId,
        onToken: (tok) => setStreamingText((prev) => prev + tok),
        onDone: (payload) => {
          setSessionId(payload.session_id);
          setMessages((prev) => [...prev, payload.assistant_message]);
          setStreamingText('');
          setStreaming(false);
          if (onDocumentUpdated) onDocumentUpdated();
        },
        onError: (err) => {
          addToast(err.message || 'Assistant failed', 'error');
          setStreaming(false);
          setStreamingText('');
        },
      });
    } catch (err) {
      addToast(err.message || 'Failed to get response', 'error');
      setStreaming(false);
      setStreamingText('');
    }
  };

  const handleClearChat = async () => {
    try {
      await api.clearChatHistory(doc.id);
      setMessages([]);
      setSessionId(null);
      addToast('Conversation cleared.', 'info');
    } catch (err) {
      addToast(err.message, 'error');
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-96">
        <Loader2 className="w-7 h-7 animate-spin text-blue-600" />
      </div>
    );
  }

  if (!doc) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center">
        <p className="text-slate-600">Select a document to inspect.</p>
        <button onClick={onBack} className="mt-4 px-4 py-2 rounded-xl bg-[#0F172A] text-white text-sm">
          Back to Documents
        </button>
      </div>
    );
  }

  // Group extracted items by category
  const groupedItems = {};
  for (const item of doc.extracted_items || []) {
    if (!groupedItems[item.category]) groupedItems[item.category] = [];
    groupedItems[item.category].push(item);
  }

  return (
    <div className="space-y-4">
      {/* Top Breadcrumb + Action Bar matching InvoiceOps screenshot */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <button
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 hover:text-blue-700 mb-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to documents
          </button>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 break-all">
              {doc.original_filename}
            </h1>
            <ProcessingStatusBadge status={doc.status} progress={doc.progress} />
            <ReviewBadge reviewStatus={doc.review_status} />
            {doc.overall_confidence > 0 && <ConfidenceBadge confidence={doc.overall_confidence} />}
            {doc.status === 'Completed' && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
                <Check className="w-3.5 h-3.5" /> Trusted
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() =>
              downloadProtectedFile(
                `/api/reports/${doc.id}?format=json`,
                `${doc.original_filename.split('.')[0]}_report.json`
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold"
          >
            <FileJson className="w-3.5 h-3.5" />
            Export JSON
          </button>
          <button
            onClick={() =>
              downloadProtectedFile(
                `/api/reports/${doc.id}?format=pdf`,
                `${doc.original_filename.split('.')[0]}_report.pdf`
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold"
          >
            <Download className="w-3.5 h-3.5" />
            Export PDF
          </button>
          <button
            onClick={handleToggleApprove}
            disabled={approving}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold transition-colors shadow-xs ${
              doc.review_status === 'Approved'
                ? 'bg-slate-200 text-slate-800 hover:bg-slate-300'
                : 'bg-emerald-600 hover:bg-emerald-700 text-white'
            }`}
          >
            <ShieldCheck className="w-4 h-4" />
            {doc.review_status === 'Approved' ? 'Approved' : 'Approve'}
          </button>
        </div>
      </div>

      {doc.status !== 'Completed' ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center">
          {doc.status === 'Failed' ? (
            <div className="max-w-md mx-auto text-rose-700">
              <AlertCircle className="w-10 h-10 mx-auto mb-2" />
              <p className="font-semibold">Document processing failed</p>
              <p className="text-xs mt-1">{doc.error_message || 'Unknown error'}</p>
            </div>
          ) : (
            <div className="max-w-md mx-auto">
              <Loader2 className="w-8 h-8 animate-spin text-blue-600 mx-auto mb-3" />
              <p className="font-semibold text-slate-900">Processing: {doc.status} ({doc.progress}%)</p>
              <p className="text-xs text-slate-500 mt-1">
                Extracting page text, creating chunks, and indexing embeddings in FAISS...
              </p>
            </div>
          )}
        </div>
      ) : (
        /* Split-screen Document Workspace */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:h-[calc(100vh-12.5rem)] min-h-[640px]">
          {/* Left Panel: PDF / Document Viewer */}
          <div className="lg:col-span-6 h-[520px] lg:h-full">
            <DocumentViewer
              document={doc}
              currentPage={currentPage}
              onPageChange={setCurrentPage}
              highlightedCitation={highlightedCitation}
            />
          </div>

          {/* Right Panel: Tabbed Intelligence Pane */}
          <div className="lg:col-span-6 bg-white rounded-2xl border border-slate-200 shadow-xs flex flex-col overflow-hidden h-[640px] lg:h-full">
            {/* Tabs */}
            <div className="flex items-center justify-between border-b border-slate-200 px-5 pt-2 overflow-x-auto">
              <div className="flex items-center gap-6">
                {[
                  { id: 'extracted', label: 'Extracted fields', count: doc.extracted_items?.filter((i) => i.value !== 'Not found in document').length || 0 },
                  { id: 'summary', label: 'AI Summary' },
                  { id: 'assistant', label: 'AI Assistant', count: messages.length },
                  { id: 'confidence', label: 'Confidence' },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    onClick={() => setActiveTab(tab.id)}
                    className={`pb-3 pt-2 text-sm font-medium border-b-2 transition-colors whitespace-nowrap flex items-center gap-1.5 ${
                      activeTab === tab.id
                        ? 'border-blue-600 text-slate-900'
                        : 'border-transparent text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    <span>{tab.label}</span>
                    {typeof tab.count === 'number' && tab.count > 0 && (
                      <span className="px-1.5 py-0.2 rounded-md text-[11px] bg-slate-100 text-slate-600 font-semibold">
                        {tab.count}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </div>

            {/* Tab Body */}
            <div className="flex-1 overflow-y-auto p-5">
              {/* TAB 1: EXTRACTED FIELDS (InvoiceOps Style) */}
              {activeTab === 'extracted' && (
                <div className="space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-emerald-50/80 border border-emerald-200 rounded-xl px-4 py-3">
                    <div className="flex items-start gap-2.5 text-xs text-emerald-800">
                      <Info className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
                      <span>
                        <strong>All values are traceable to the source document.</strong> Click any field
                        row to jump to its page and highlight where it was found.
                      </span>
                    </div>
                    <button
                      onClick={handleExtract}
                      disabled={extracting}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0F172A] hover:bg-slate-800 text-white text-xs font-semibold shrink-0 disabled:opacity-50"
                    >
                      {extracting ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5" />
                      )}
                      {doc.extracted_items?.length ? 'Re-extract' : 'Run AI Extraction'}
                    </button>
                  </div>

                  {!doc.extracted_items?.length ? (
                    <div className="text-center py-14 border border-dashed border-slate-200 rounded-xl">
                      <Sparkles className="w-8 h-8 text-blue-600 mx-auto mb-2" />
                      <p className="text-sm font-semibold text-slate-800">No fields extracted yet</p>
                      <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
                        Run AI Extraction to identify people, organizations, dates, monetary amounts,
                        clauses, obligations, and deadlines with page citations.
                      </p>
                      <button
                        onClick={handleExtract}
                        disabled={extracting}
                        className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
                      >
                        {extracting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                        Extract Information
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-5">
                      {Object.entries(groupedItems).map(([category, items]) => (
                        <div key={category} className="border border-slate-200 rounded-xl overflow-hidden">
                          <div className="px-4 py-2 bg-slate-50 border-b border-slate-200 text-[11px] font-bold tracking-wider text-slate-500 uppercase">
                            {CATEGORY_LABELS[category] || category}
                          </div>
                          <div className="divide-y divide-slate-100">
                            {items.map((item) => {
                              const missing = item.value === 'Not found in document';
                              const confPct = Math.round((item.confidence || 0) * 100);
                              return (
                                <div
                                  key={item.id}
                                  onClick={() =>
                                    !missing &&
                                    handleHighlightSource(item.source_page, item.supporting_text, item.label)
                                  }
                                  className={`px-4 py-3 flex items-start justify-between gap-3 text-sm transition-colors ${
                                    missing
                                      ? 'bg-white text-slate-400'
                                      : 'hover:bg-blue-50/60 cursor-pointer'
                                  }`}
                                >
                                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 flex-1 min-w-0">
                                    <span className="sm:col-span-4 text-xs font-medium text-slate-500">
                                      {item.label}
                                    </span>
                                    <div className="sm:col-span-8 min-w-0">
                                      <p className={`text-sm font-medium break-words ${missing ? 'italic text-slate-400' : 'text-slate-900'}`}>
                                        {item.value}
                                      </p>
                                      {!missing && item.supporting_text && (
                                        <p className="text-[11px] text-slate-400 mt-0.5 line-clamp-2">
                                          “{item.supporting_text}”
                                        </p>
                                      )}
                                    </div>
                                  </div>

                                  {!missing && (
                                    <div className="flex items-center gap-2 shrink-0">
                                      {item.source_page && (
                                        <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 text-[11px] font-semibold">
                                          p.{item.source_page}
                                        </span>
                                      )}
                                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 tabular-nums">
                                        {confPct}%
                                        <CheckCircle2 className="w-3.5 h-3.5" />
                                      </span>
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* TAB 2: AI SUMMARY */}
              {activeTab === 'summary' && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">Structured Document Summary</h3>
                      <p className="text-xs text-slate-500">Generated strictly from uploaded document content</p>
                    </div>
                    <button
                      onClick={handleSummarize}
                      disabled={summarizing}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0F172A] hover:bg-slate-800 text-white text-xs font-semibold disabled:opacity-50"
                    >
                      {summarizing ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <RefreshCw className="w-3.5 h-3.5" />
                      )}
                      {doc.latest_summary ? 'Regenerate' : 'Generate Summary'}
                    </button>
                  </div>

                  {!doc.latest_summary ? (
                    <div className="text-center py-14 border border-dashed border-slate-200 rounded-xl">
                      <FileText className="w-8 h-8 text-blue-600 mx-auto mb-2" />
                      <p className="text-sm font-semibold text-slate-800">No summary generated yet</p>
                      <button
                        onClick={handleSummarize}
                        disabled={summarizing}
                        className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
                      >
                        {summarizing && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                        Generate Executive Summary
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                          Document Overview
                        </p>
                        <p className="text-sm text-slate-800 leading-relaxed">{doc.latest_summary.overview}</p>
                      </div>

                      <div className="p-4 rounded-xl bg-blue-50/60 border border-blue-200">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-blue-700 mb-1">
                          Main Objective
                        </p>
                        <p className="text-sm text-slate-800 leading-relaxed">{doc.latest_summary.main_objective}</p>
                      </div>

                      {[
                        { title: 'Important Points', items: doc.latest_summary.important_points },
                        { title: 'Key Findings', items: doc.latest_summary.key_findings },
                        { title: 'Important Dates & Amounts', items: doc.latest_summary.important_dates_and_amounts },
                        { title: 'Important Clauses & Conditions', items: doc.latest_summary.important_clauses_or_conditions },
                      ].map((sec) => (
                        <div key={sec.title} className="p-4 rounded-xl border border-slate-200">
                          <p className="text-xs font-bold text-slate-800 mb-2">{sec.title}</p>
                          <ul className="space-y-1.5 text-sm text-slate-700 list-disc pl-5">
                            {(sec.items || []).map((pt, idx) => (
                              <li key={idx}>{pt}</li>
                            ))}
                          </ul>
                        </div>
                      ))}

                      <div className="p-4 rounded-xl bg-emerald-50/70 border border-emerald-200">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 mb-1">
                          Final Conclusion
                        </p>
                        <p className="text-sm text-slate-800 leading-relaxed">{doc.latest_summary.final_conclusion}</p>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* TAB 3: AI DOCUMENT ASSISTANT (GROUNDED RAG WITH STREAMING & PAGE CITATIONS) */}
              {activeTab === 'assistant' && (
                <div className="flex flex-col h-full">
                  <div className="flex items-center justify-between pb-3 mb-3 border-b border-slate-100">
                    <div className="flex items-center gap-2 text-xs text-slate-600">
                      <Bot className="w-4 h-4 text-blue-600" />
                      <span>Answers strictly grounded in retrieved FAISS passages</span>
                    </div>
                    {messages.length > 0 && (
                      <button
                        onClick={handleClearChat}
                        className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-rose-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Clear
                      </button>
                    )}
                  </div>

                  <div className="flex-1 overflow-y-auto space-y-4 pr-1">
                    {messages.length === 0 && !streaming && (
                      <div className="py-8 text-center space-y-3">
                        <div className="w-11 h-11 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center mx-auto">
                          <Bot className="w-6 h-6" />
                        </div>
                        <p className="text-sm font-semibold text-slate-800">
                          Ask anything about {doc.original_filename}
                        </p>
                        <p className="text-xs text-slate-500 max-w-sm mx-auto">
                          Try asking about payment terms, obligations, deadlines, or test missing info
                          (e.g., “What is the CEO’s home phone number?”).
                        </p>
                        <div className="flex flex-wrap justify-center gap-2 pt-2">
                          {[
                            'What are the key obligations and deadlines?',
                            'What monetary amounts are mentioned?',
                            'What are the termination conditions?',
                          ].map((preset) => (
                            <button
                              key={preset}
                              onClick={() => setQuestion(preset)}
                              className="text-xs px-3 py-1.5 rounded-full border border-slate-200 hover:border-blue-400 hover:bg-blue-50 text-slate-700"
                            >
                              {preset}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {messages.map((msg) => (
                      <div
                        key={msg.id}
                        className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
                      >
                        <div
                          className={`max-w-[92%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                            msg.role === 'user'
                              ? 'bg-[#0F172A] text-white'
                              : msg.grounded === false
                                ? 'bg-amber-50 border border-amber-200 text-amber-900'
                                : 'bg-slate-50 border border-slate-200 text-slate-800'
                          }`}
                        >
                          <p className="whitespace-pre-wrap">{msg.content}</p>

                          {/* Clickable Source Citations */}
                          {msg.role === 'assistant' && msg.citations?.length > 0 && (
                            <div className="mt-3 pt-2.5 border-t border-slate-200/80 space-y-2">
                              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                                Supporting Sources (click to inspect page)
                              </p>
                              <div className="flex flex-wrap gap-1.5">
                                {msg.citations.map((cit, i) => (
                                  <button
                                    key={i}
                                    onClick={() =>
                                      handleHighlightSource(
                                        cit.page_number,
                                        cit.excerpt,
                                        `RAG Citation (p.${cit.page_number})`
                                      )
                                    }
                                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-xs font-semibold transition-colors"
                                  >
                                    Page {cit.page_number}
                                    <span className="text-[10px] opacity-75">
                                      ({Math.round((cit.score || 0) * 100)}%)
                                    </span>
                                  </button>
                                ))}
                              </div>
                              <div className="space-y-1.5">
                                {msg.citations.slice(0, 2).map((cit, i) => (
                                  <div
                                    key={i}
                                    onClick={() =>
                                      handleHighlightSource(cit.page_number, cit.excerpt, `Excerpt p.${cit.page_number}`)
                                    }
                                    className="p-2 rounded-lg bg-white border border-slate-200 text-xs text-slate-600 cursor-pointer hover:border-blue-300"
                                  >
                                    <span className="font-semibold text-blue-600">p.{cit.page_number}: </span>
                                    “{cit.excerpt}”
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    ))}

                    {streaming && (
                      <div className="flex flex-col items-start">
                        <div className="max-w-[92%] rounded-2xl px-4 py-3 text-sm bg-slate-50 border border-slate-200 text-slate-800">
                          <p className="whitespace-pre-wrap">
                            {streamingText || (
                              <span className="inline-flex items-center gap-2 text-slate-500">
                                <Loader2 className="w-3.5 h-3.5 animate-spin" /> Retrieving passages & streaming...
                              </span>
                            )}
                          </p>
                        </div>
                      </div>
                    )}
                    <div ref={chatEndRef} />
                  </div>

                  <form onSubmit={handleSendQuestion} className="mt-3 pt-3 border-t border-slate-100 flex gap-2">
                    <input
                      type="text"
                      value={question}
                      onChange={(e) => setQuestion(e.target.value)}
                      placeholder="Ask a question grounded in this document..."
                      disabled={streaming}
                      className="flex-1 px-4 py-2.5 text-sm rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                    <button
                      type="submit"
                      disabled={streaming || !question.trim()}
                      className="inline-flex items-center justify-center px-4 py-2.5 rounded-xl bg-[#0F172A] hover:bg-slate-800 text-white text-sm font-semibold disabled:opacity-50"
                    >
                      <Send className="w-4 h-4" />
                    </button>
                  </form>
                </div>
              )}

              {/* TAB 4: CONFIDENCE & METADATA */}
              {activeTab === 'confidence' && (
                <div className="space-y-4">
                  <div className="p-5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
                    <div>
                      <p className="text-xs font-semibold text-slate-500 uppercase">Overall Confidence</p>
                      <p className="text-3xl font-bold text-slate-900 mt-1">{doc.overall_confidence}%</p>
                    </div>
                    <ConfidenceBadge confidence={doc.overall_confidence} />
                  </div>

                  <div className="grid grid-cols-2 gap-3 text-sm">
                    <div className="p-4 rounded-xl border border-slate-200">
                      <p className="text-xs text-slate-500">Pages Extracted</p>
                      <p className="text-lg font-bold text-slate-900 mt-0.5">{doc.page_count}</p>
                    </div>
                    <div className="p-4 rounded-xl border border-slate-200">
                      <p className="text-xs text-slate-500">FAISS Vector Chunks</p>
                      <p className="text-lg font-bold text-slate-900 mt-0.5">{doc.chunk_count}</p>
                    </div>
                    <div className="p-4 rounded-xl border border-slate-200">
                      <p className="text-xs text-slate-500">Word Count</p>
                      <p className="text-lg font-bold text-slate-900 mt-0.5">{doc.word_count}</p>
                    </div>
                    <div className="p-4 rounded-xl border border-slate-200">
                      <p className="text-xs text-slate-500">Indexing Time</p>
                      <p className="text-lg font-bold text-slate-900 mt-0.5">{doc.processing_time_ms} ms</p>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
