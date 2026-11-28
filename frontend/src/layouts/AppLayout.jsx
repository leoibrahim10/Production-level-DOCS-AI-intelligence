import React, { useState } from 'react';
import {
  BarChart3,
  Bell,
  Bot,
  FileSearch,
  FileText,
  GitCompare,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  Sparkles,
  UploadCloud,
  X,
} from 'lucide-react';

export default function AppLayout({
  user,
  activeNav,
  onNavigate,
  onOpenUpload,
  onLogout,
  needsReviewCount = 0,
  sseConnected = false,
  children,
}) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const navItems = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'documents', label: 'My Documents', icon: FileText, badge: needsReviewCount || null },
    { id: 'assistant', label: 'Document Assistant', icon: Bot },
    { id: 'extract', label: 'Extract Information', icon: Sparkles },
    { id: 'compare', label: 'Compare Documents', icon: GitCompare },
    { id: 'reports', label: 'Reports', icon: BarChart3 },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  const initials = (user?.full_name || 'DM')
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const SidebarContent = () => (
    <div className="flex flex-col h-full bg-white border-r border-slate-200 w-64">
      {/* Brand Logo matching InvoiceOps top-left */}
      <div className="h-16 px-5 flex items-center justify-between border-b border-slate-100">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-[#0F172A] flex items-center justify-center text-white shadow-xs">
            <FileSearch className="w-4 h-4 text-blue-400" />
          </div>
          <span className="font-bold text-base tracking-tight text-[#0F172A]">DocuMind AI</span>
        </div>
        <button
          onClick={() => setMobileOpen(false)}
          className="lg:hidden p-1 text-slate-400 hover:text-slate-600"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeNav === item.id;
          return (
            <button
              key={item.id}
              onClick={() => {
                onNavigate(item.id);
                setMobileOpen(false);
              }}
              className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                active
                  ? 'bg-blue-50 text-blue-700'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              <span className="flex items-center gap-3">
                <Icon className={`w-4 h-4 ${active ? 'text-blue-600' : 'text-slate-400'}`} />
                <span>{item.label}</span>
              </span>
              {item.badge ? (
                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-blue-600 text-white">
                  {item.badge}
                </span>
              ) : null}
            </button>
          );
        })}
      </nav>

      {/* Sidebar Upload CTA + User */}
      <div className="p-3 border-t border-slate-100 space-y-2">
        <button
          onClick={() => {
            onOpenUpload();
            setMobileOpen(false);
          }}
          className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl bg-[#0F172A] hover:bg-slate-800 text-white text-xs font-semibold transition-colors"
        >
          <UploadCloud className="w-4 h-4" />
          Upload Document
        </button>
        <button
          onClick={onLogout}
          className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs font-medium text-slate-500 hover:text-rose-600 hover:bg-rose-50 transition-colors"
        >
          <LogOut className="w-3.5 h-3.5" />
          Sign out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block shrink-0 sticky top-0 h-screen">
        <SidebarContent />
      </aside>

      {/* Mobile / Tablet Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-900/40" onClick={() => setMobileOpen(false)} />
          <div className="relative z-10 h-full">
            <SidebarContent />
          </div>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar matching InvoiceOps header */}
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between sticky top-0 z-30">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="hidden sm:flex items-center gap-2 text-xs text-slate-500">
              <span
                className={`w-2 h-2 rounded-full ${sseConnected ? 'bg-emerald-500' : 'bg-amber-400'}`}
              />
              <span>{sseConnected ? 'Real-time pipeline connected' : 'Connecting stream...'}</span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={onOpenUpload}
              className="sm:hidden p-2 rounded-lg bg-[#0F172A] text-white"
              aria-label="Upload"
            >
              <UploadCloud className="w-4 h-4" />
            </button>
            <button
              onClick={() => onNavigate('documents')}
              className="relative p-2 rounded-full text-slate-500 hover:bg-slate-100"
              title="Notifications"
            >
              <Bell className="w-4 h-4" />
              {needsReviewCount > 0 && (
                <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-blue-600" />
              )}
            </button>
            <div className="flex items-center gap-2.5 pl-2 border-l border-slate-200">
              <div className="w-8 h-8 rounded-full bg-[#0F172A] text-white text-xs font-bold flex items-center justify-center">
                {initials}
              </div>
              <div className="hidden sm:block text-left">
                <p className="text-xs font-semibold text-slate-800 leading-none">
                  {user?.organization || 'DocuMind'}
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5">{user?.full_name}</p>
              </div>
            </div>
          </div>
        </header>

        {/* Page Body */}
        <main className="flex-1 p-4 sm:p-6 max-w-[1600px] w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
