import React, { useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, FileText, Loader2, UploadCloud, X } from 'lucide-react';
import { uploadDocumentsWithProgress } from '../services/api';
import { useToast } from '../context/ToastContext';

const ALLOWED_EXT = ['.pdf', '.docx', '.txt'];
const MAX_MB = 25;

export default function UploadModal({ isOpen, onClose, onUploaded }) {
  const [selectedFiles, setSelectedFiles] = useState([]);
  const [dragActive, setDragActive] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadPct, setUploadPct] = useState(0);
  const [errorMsg, setErrorMsg] = useState('');
  const fileInputRef = useRef(null);
  const { addToast } = useToast();

  if (!isOpen) return null;

  const validateAndAddFiles = (fileList) => {
    setErrorMsg('');
    const incoming = Array.from(fileList || []);
    const valid = [];
    for (const file of incoming) {
      const name = file.name.toLowerCase();
      const extOk = ALLOWED_EXT.some((ext) => name.endsWith(ext));
      if (!extOk) {
        setErrorMsg(`"${file.name}" is not supported. Upload PDF, DOCX, or TXT files only.`);
        continue;
      }
      if (file.size === 0) {
        setErrorMsg(`"${file.name}" is empty.`);
        continue;
      }
      if (file.size > MAX_MB * 1024 * 1024) {
        setErrorMsg(`"${file.name}" exceeds the ${MAX_MB} MB limit.`);
        continue;
      }
      valid.push(file);
    }
    setSelectedFiles((prev) => [...prev, ...valid]);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDragActive(false);
    validateAndAddFiles(e.dataTransfer.files);
  };

  const handleUpload = async () => {
    if (!selectedFiles.length) return;
    setUploading(true);
    setErrorMsg('');
    setUploadPct(5);
    try {
      const created = await uploadDocumentsWithProgress(selectedFiles, (pct) => setUploadPct(pct));
      addToast(`Uploaded ${created.length} document(s). Extraction and FAISS indexing started.`, 'success');
      setSelectedFiles([]);
      setUploadPct(0);
      if (onUploaded) onUploaded(created);
      onClose();
    } catch (err) {
      setErrorMsg(err.message || 'Upload failed.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Upload Documents</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Supported formats: PDF (with OCR fallback), DOCX, TXT — Max {MAX_MB} MB each
            </p>
          </div>
          <button
            onClick={onClose}
            disabled={uploading}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            className={`border-2 border-dashed rounded-xl p-8 text-center cursor-pointer transition-colors ${
              dragActive
                ? 'border-blue-500 bg-blue-50/70'
                : 'border-slate-300 hover:border-blue-400 hover:bg-slate-50'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".pdf,.docx,.txt"
              className="hidden"
              onChange={(e) => validateAndAddFiles(e.target.files)}
            />
            <div className="w-12 h-12 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center mx-auto mb-3">
              <UploadCloud className="w-6 h-6" />
            </div>
            <p className="text-sm font-medium text-slate-800">
              Drag & drop files here, or <span className="text-blue-600">browse your computer</span>
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Multiple contracts, invoices, policies, or reports can be queued together
            </p>
          </div>

          {errorMsg && (
            <div className="flex items-start gap-2 text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {selectedFiles.length > 0 && (
            <div className="space-y-2 max-h-44 overflow-y-auto pr-1">
              {selectedFiles.map((file, idx) => (
                <div
                  key={`${file.name}-${idx}`}
                  className="flex items-center justify-between px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <FileText className="w-4 h-4 text-blue-600 shrink-0" />
                    <span className="truncate font-medium text-slate-800">{file.name}</span>
                    <span className="text-xs text-slate-400 shrink-0">
                      {(file.size / 1024).toFixed(1)} KB
                    </span>
                  </div>
                  {!uploading && (
                    <button
                      onClick={() => setSelectedFiles((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-slate-400 hover:text-rose-600 ml-2"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          {uploading && (
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs font-medium text-slate-700">
                <span className="flex items-center gap-1.5">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
                  Uploading to DocuMind pipeline...
                </span>
                <span>{uploadPct}%</span>
              </div>
              <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-blue-600 transition-all duration-200"
                  style={{ width: `${uploadPct}%` }}
                />
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2.5 px-6 py-4 bg-slate-50 border-t border-slate-100">
          <button
            onClick={onClose}
            disabled={uploading}
            className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            onClick={handleUpload}
            disabled={uploading || selectedFiles.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#0F172A] hover:bg-slate-800 rounded-lg disabled:opacity-50"
          >
            {uploading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <CheckCircle2 className="w-4 h-4" />
            )}
            Upload & Process ({selectedFiles.length})
          </button>
        </div>
      </div>
    </div>
  );
}
