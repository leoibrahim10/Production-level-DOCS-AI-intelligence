import React, { useCallback, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ToastProvider, useToast } from './context/ToastContext';
import { api, getEventStreamUrl } from './services/api';
import AppLayout from './layouts/AppLayout';
import UploadModal from './components/UploadModal';
import LoginPage from './pages/LoginPage';
import DashboardPage from './pages/DashboardPage';
import DocumentsPage from './pages/DocumentsPage';
import DocumentWorkspacePage from './pages/DocumentWorkspacePage';
import ComparePage from './pages/ComparePage';
import ReportsPage from './pages/ReportsPage';
import SettingsPage from './pages/SettingsPage';

function DocuMindApp() {
  const { user, loading, logout } = useAuth();
  const { addToast } = useToast();

  const [activeNav, setActiveNav] = useState('dashboard');
  const [selectedDocId, setSelectedDocId] = useState(null);
  const [workspaceTab, setWorkspaceTab] = useState('extracted');

  const [stats, setStats] = useState(null);
  const [documents, setDocuments] = useState([]);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [sseConnected, setSseConnected] = useState(false);

  const refreshData = useCallback(async () => {
    if (!user) return;
    try {
      const [s, docs] = await Promise.all([api.getDashboardStats(), api.listDocuments()]);
      setStats(s);
      setDocuments(docs);
    } catch {
      // handled silently or by auth interceptor
    }
  }, [user]);

  useEffect(() => {
    if (!user) return;
    refreshData();
  }, [user, refreshData]);

  // Real-time SSE listener for live extraction/indexing progress
  useEffect(() => {
    if (!user) return;
    const url = getEventStreamUrl();
    const evtSource = new EventSource(url);

    evtSource.addEventListener('connected', () => setSseConnected(true));
    evtSource.addEventListener('document_status', (event) => {
      try {
        const data = JSON.parse(event.data);
        setDocuments((prev) =>
          prev.map((d) =>
            d.id === data.document_id
              ? {
                  ...d,
                  status: data.status,
                  progress: data.progress ?? d.progress,
                  page_count: data.page_count ?? d.page_count,
                  chunk_count: data.chunk_count ?? d.chunk_count,
                  error_message: data.error ?? d.error_message,
                }
              : d
          )
        );
        if (data.status === 'Completed') {
          addToast(`"${data.filename}" is indexed and ready.`, 'success');
          refreshData();
        } else if (data.status === 'Failed') {
          addToast(`Processing failed for "${data.filename}": ${data.error}`, 'error');
          refreshData();
        }
      } catch {
        // ignore parse issues
      }
    });

    evtSource.onerror = () => {
      setSseConnected(false);
    };

    return () => {
      evtSource.close();
      setSseConnected(false);
    };
  }, [user, addToast, refreshData]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC]">
        <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
      </div>
    );
  }

  if (!user) {
    return <LoginPage />;
  }

  const openDocument = (docId, tab = 'extracted') => {
    setSelectedDocId(docId);
    setWorkspaceTab(tab);
    setActiveNav('workspace');
  };

  const handleNavChange = (nav) => {
    if (nav === 'assistant' || nav === 'extract') {
      const targetTab = nav === 'assistant' ? 'assistant' : 'extracted';
      const firstReady = documents.find((d) => d.status === 'Completed');
      if (selectedDocId) {
        setWorkspaceTab(targetTab);
        setActiveNav('workspace');
        return;
      }
      if (firstReady) {
        openDocument(firstReady.id, targetTab);
        return;
      }
      addToast('Upload and process a document first to use this workspace.', 'info');
      setActiveNav('documents');
      return;
    }
    setActiveNav(nav);
  };

  return (
    <AppLayout
      user={user}
      activeNav={activeNav === 'workspace' ? 'documents' : activeNav}
      onNavigate={handleNavChange}
      onOpenUpload={() => setUploadOpen(true)}
      onLogout={logout}
      needsReviewCount={stats?.needs_review_count || 0}
      sseConnected={sseConnected}
    >
      {activeNav === 'dashboard' && (
        <DashboardPage
          stats={stats}
          user={user}
          onOpenUpload={() => setUploadOpen(true)}
          onOpenDocument={(id) => openDocument(id, 'extracted')}
          onNavigate={handleNavChange}
        />
      )}

      {activeNav === 'documents' && (
        <DocumentsPage
          documents={documents}
          onRefresh={refreshData}
          onOpenUpload={() => setUploadOpen(true)}
          onOpenDocument={(id) => openDocument(id, 'extracted')}
        />
      )}

      {activeNav === 'workspace' && (
        <DocumentWorkspacePage
          documentId={selectedDocId}
          initialTab={workspaceTab}
          onBack={() => setActiveNav('documents')}
          onDocumentUpdated={refreshData}
        />
      )}

      {activeNav === 'compare' && <ComparePage documents={documents} />}

      {activeNav === 'reports' && <ReportsPage documents={documents} />}

      {activeNav === 'settings' && <SettingsPage />}

      <UploadModal
        isOpen={uploadOpen}
        onClose={() => setUploadOpen(false)}
        onUploaded={(created) => {
          refreshData();
          if (created?.length === 1) {
            openDocument(created[0].id, 'extracted');
          } else {
            setActiveNav('documents');
          }
        }}
      />
    </AppLayout>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <DocuMindApp />
      </AuthProvider>
    </ToastProvider>
  );
}
