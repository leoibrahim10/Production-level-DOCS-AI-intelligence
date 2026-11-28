import React, { useEffect, useState } from 'react';
import { CheckCircle2, Cpu, Database, Key, Loader2, ShieldCheck } from 'lucide-react';
import { api } from '../services/api';
import { useToast } from '../context/ToastContext';

export default function SettingsPage() {
  const [status, setStatus] = useState(null);
  const [aiProvider, setAiProvider] = useState('gemini');
  const [geminiKey, setGeminiKey] = useState('');
  const [geminiModel, setGeminiModel] = useState('gemini-2.5-flash');
  const [openaiKey, setOpenaiKey] = useState('');
  const [openaiBaseUrl, setOpenaiBaseUrl] = useState('https://api.openai.com/v1');
  const [openaiModel, setOpenaiModel] = useState('gpt-4o-mini');
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState(null);
  const { addToast } = useToast();

  const loadSettings = () => {
    api
      .getAiSettings()
      .then((res) => {
        setStatus(res);
        setAiProvider(res.active_provider || 'gemini');
        setGeminiModel(res.gemini_model || 'gemini-2.5-flash');
        setOpenaiBaseUrl(res.openai_base_url || 'https://api.openai.com/v1');
        setOpenaiModel(res.openai_model || 'gpt-4o-mini');
      })
      .catch((err) => addToast(err.message, 'error'));
  };

  useEffect(() => {
    loadSettings();
  }, []);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await api.saveAiSettings({
        ai_provider: aiProvider,
        gemini_api_key: geminiKey || undefined,
        gemini_model: geminiModel,
        openai_api_key: openaiKey || undefined,
        openai_base_url: openaiBaseUrl,
        openai_model: openaiModel,
        persist_to_env: true,
      });
      setStatus(res.status);
      setGeminiKey('');
      setOpenaiKey('');
      addToast('AI provider configuration saved on server.', 'success');
    } catch (err) {
      addToast(err.message || 'Failed to save settings', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await api.testAiConnection();
      setTestResult({ ok: true, message: `Connected to ${res.provider} (${res.model}): ${res.response}` });
      addToast('LLM connection verified.', 'success');
    } catch (err) {
      setTestResult({ ok: false, message: err.message });
      addToast(err.message, 'error');
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Settings & Modular AI Provider</h1>
        <p className="text-sm text-slate-500">
          Configure Gemini or any OpenAI-compatible provider securely on the backend. API keys are never exposed to the browser.
        </p>
      </div>

      {/* System Diagnostics */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="flex items-center gap-2 text-xs text-slate-500 font-medium">
            <Cpu className="w-4 h-4 text-blue-600" /> Active AI Provider
          </div>
          <p className="text-sm font-bold text-slate-900 mt-1.5 uppercase">
            {status?.active_provider || 'gemini'}
          </p>
          <p className="text-xs text-emerald-600 mt-0.5">
            {status?.gemini_configured || status?.openai_configured ? 'Credentials configured' : 'API key required'}
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="flex items-center gap-2 text-xs text-slate-500 font-medium">
            <Database className="w-4 h-4 text-indigo-600" /> Database Engine
          </div>
          <p className="text-sm font-bold text-slate-900 mt-1.5 uppercase">
            {status?.database_backend || 'sqlite'}
          </p>
          <p className="text-xs text-slate-400 mt-0.5">SQLAlchemy ORM (PostgreSQL-ready)</p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="flex items-center gap-2 text-xs text-slate-500 font-medium">
            <ShieldCheck className="w-4 h-4 text-emerald-600" /> Embeddings + Vector DB
          </div>
          <p className="text-sm font-bold text-slate-900 mt-1.5">{status?.embedding_model || 'all-MiniLM-L6-v2'}</p>
          <p className="text-xs text-slate-400 mt-0.5">FAISS IndexFlatIP</p>
        </div>
      </div>

      {/* Provider Form */}
      <form onSubmit={handleSave} className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-5">
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">LLM Provider Layer</label>
          <select
            value={aiProvider}
            onChange={(e) => setAiProvider(e.target.value)}
            className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="gemini">Google Gemini API (Default)</option>
            <option value="openai_compatible">OpenAI-Compatible (OpenAI / Groq / Ollama)</option>
          </select>
        </div>

        {aiProvider === 'gemini' ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Gemini API Key {status?.gemini_configured && <span className="text-emerald-600">(Configured)</span>}
              </label>
              <div className="relative">
                <input
                  type="password"
                  value={geminiKey}
                  onChange={(e) => setGeminiKey(e.target.value)}
                  placeholder={status?.gemini_configured ? '•••••••••••• (leave blank to keep)' : 'AIza...'}
                  className="w-full pl-9 pr-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <Key className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Gemini Model</label>
              <input
                type="text"
                value={geminiModel}
                onChange={(e) => setGeminiModel(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">API Key</label>
                <input
                  type="password"
                  value={openaiKey}
                  onChange={(e) => setOpenaiKey(e.target.value)}
                  placeholder={status?.openai_configured ? '••••••••••••' : 'sk-...'}
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Model Name</label>
                <input
                  type="text"
                  value={openaiModel}
                  onChange={(e) => setOpenaiModel(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Base URL</label>
              <input
                type="text"
                value={openaiBaseUrl}
                onChange={(e) => setOpenaiBaseUrl(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>
        )}

        {testResult && (
          <div
            className={`px-4 py-3 rounded-xl border text-xs ${
              testResult.ok
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
          >
            {testResult.message}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
          <button
            type="button"
            onClick={handleTest}
            disabled={testing}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700"
          >
            {testing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
            Test Connection
          </button>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#0F172A] hover:bg-slate-800 text-white text-xs font-semibold"
          >
            {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            Save Configuration
          </button>
        </div>
      </form>
    </div>
  );
}
