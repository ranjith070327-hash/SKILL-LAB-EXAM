import { useCallback, useEffect, useState } from 'react';
import {
  LayoutDashboard,
  Upload,
  History,
  FileStack,
  BarChart3,
  Settings,
  Sun,
  Moon,
  Menu,
  X,
  FileCheck2,
} from 'lucide-react';
import type { AnalyticsSummary, InvoiceRecord, SampleInvoiceMeta } from './types/invoice';
import { fetchAnalytics, fetchInvoices, fetchSamples } from './lib/api';
import { ToastContainer, type ToastItem } from './components/Toast';
import { DashboardView } from './components/DashboardView';
import { UploadView } from './components/UploadView';
import { ReviewView } from './components/ReviewView';
import { HistoryView } from './components/HistoryView';
import { SamplesView } from './components/SamplesView';
import { AnalyticsView } from './components/AnalyticsView';
import { SettingsView } from './components/SettingsView';

type NavPage = 'dashboard' | 'upload' | 'history' | 'samples' | 'analytics' | 'settings';

const NAV_ITEMS: Array<{ id: NavPage; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'upload', label: 'Upload Invoice', icon: Upload },
  { id: 'history', label: 'Invoice History', icon: History },
  { id: 'samples', label: 'Sample Invoices', icon: FileStack },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'settings', label: 'Settings', icon: Settings },
];

const PAGE_TITLES: Record<NavPage, string> = {
  dashboard: 'Dashboard',
  upload: 'Upload Invoice',
  history: 'Invoice History',
  samples: 'Sample Invoices',
  analytics: 'Analytics & Accuracy',
  settings: 'Settings',
};

export default function App() {
  const [page, setPage] = useState<NavPage>('dashboard');
  const [selectedInvoice, setSelectedInvoice] = useState<InvoiceRecord | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [isDark, setIsDark] = useState<boolean>(() => {
    const saved = localStorage.getItem('invoiceiq_theme');
    return saved === 'dark';
  });

  const [invoices, setInvoices] = useState<InvoiceRecord[]>([]);
  const [analytics, setAnalytics] = useState<AnalyticsSummary | null>(null);
  const [samples, setSamples] = useState<SampleInvoiceMeta[]>([]);
  const [loadingData, setLoadingData] = useState(true);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
      localStorage.setItem('invoiceiq_theme', 'dark');
    } else {
      root.classList.remove('dark');
      localStorage.setItem('invoiceiq_theme', 'light');
    }
  }, [isDark]);

  const pushToast = useCallback(
    (type: 'success' | 'warning' | 'error', title: string, description?: string) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev, { id, type, title, description }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4500);
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const refreshAll = useCallback(async () => {
    setLoadingData(true);
    try {
      const [invRes, anaRes, smpRes] = await Promise.all([
        fetchInvoices(),
        fetchAnalytics(),
        fetchSamples(),
      ]);
      setInvoices(invRes.invoices);
      setAnalytics(anaRes);
      setSamples(smpRes);
    } catch (err: unknown) {
      pushToast(
        'error',
        'Failed to Load Workspace Data',
        err instanceof Error ? err.message : 'Check backend connection in Settings.'
      );
    } finally {
      setLoadingData(false);
    }
  }, [pushToast]);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  function navigateTo(next: NavPage) {
    setSelectedInvoice(null);
    setPage(next);
    setMobileMenuOpen(false);
  }

  function handleExtracted(record: InvoiceRecord) {
    setSelectedInvoice(record);
    refreshAll();
  }

  function handleRecordUpdated(updated: InvoiceRecord) {
    setSelectedInvoice(updated);
    refreshAll();
  }

  function handleDeleted(id: string) {
    if (selectedInvoice?.id === id) {
      setSelectedInvoice(null);
    }
    refreshAll();
  }

  const activeBreadcrumb = selectedInvoice
    ? `${PAGE_TITLES[page]} / Review ${selectedInvoice.invoice_data.invoice_number || selectedInvoice.id.slice(0, 8)}`
    : PAGE_TITLES[page];

  return (
    <div className="min-h-screen flex bg-[#F8F9FC] dark:bg-[#0B0F1A] text-[#171923] dark:text-[#F1F5F9]">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          onClick={() => setMobileMenuOpen(false)}
          className="fixed inset-0 z-30 bg-black/40 lg:hidden"
        />
      )}

      {/* Sidebar Navigation */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-40 h-screen w-60 shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] flex flex-col transition-transform duration-200 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={() => navigateTo('dashboard')}
            className="flex items-center gap-2.5 text-left cursor-pointer"
          >
            <div className="w-8 h-8 rounded-lg bg-[#5145E5] text-white flex items-center justify-center shrink-0">
              <FileCheck2 className="w-4 h-4" />
            </div>
            <span className="font-display text-base font-bold tracking-tight text-[#171923] dark:text-white whitespace-nowrap">
              InvoiceIQ
            </span>
          </button>
          <button
            type="button"
            aria-label="Close navigation"
            onClick={() => setMobileMenuOpen(false)}
            className="lg:hidden p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label="Primary navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = !selectedInvoice && page === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateTo(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[#5145E5]/10 text-[#5145E5] dark:bg-[#5145E5]/20 dark:text-indigo-300'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100/80 dark:hover:bg-slate-800/60 hover:text-[#171923] dark:hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Processed Records</span>
            <span className="font-mono tabular-nums font-semibold text-[#171923] dark:text-slate-200">
              {invoices.length}
            </span>
          </div>
          <div className="mt-1.5 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Sample Benchmark</span>
            <span className="font-mono tabular-nums font-semibold text-[#171923] dark:text-slate-200">
              {samples.length} PDFs
            </span>
          </div>
        </div>
      </aside>

      {/* Main Content Viewport */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract: Contextual Breadcrumb on Left, Theme Toggle + 1 Primary CTA on Right */}
        <header className="sticky top-0 z-20 h-16 px-5 lg:px-8 border-b border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-[#0F172A]/90 backdrop-blur-md flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open navigation"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="text-sm sm:text-base font-semibold text-[#171923] dark:text-white truncate">
              {activeBreadcrumb}
            </h1>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              onClick={() => setIsDark((d) => !d)}
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => navigateTo('upload')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#5145E5] hover:bg-[#4338CA] text-white text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5" />
              Upload Invoice
            </button>
          </div>
        </header>

        <main className="flex-1 p-5 lg:p-8 max-w-[1440px] w-full mx-auto">
          {selectedInvoice ? (
            <ReviewView
              record={selectedInvoice}
              onBack={() => setSelectedInvoice(null)}
              onRecordUpdated={handleRecordUpdated}
              onToast={pushToast}
            />
          ) : page === 'dashboard' ? (
            <DashboardView
              analytics={analytics}
              recentInvoices={invoices}
              loading={loadingData}
              isDark={isDark}
              onNavigate={(target) => navigateTo(target)}
              onSelectInvoice={(rec) => setSelectedInvoice(rec)}
            />
          ) : page === 'upload' ? (
            <UploadView onExtracted={handleExtracted} onToast={pushToast} />
          ) : page === 'history' ? (
            <HistoryView
              invoices={invoices}
              loading={loadingData}
              onSelectInvoice={(rec) => setSelectedInvoice(rec)}
              onDeleted={handleDeleted}
              onNavigateUpload={() => navigateTo('upload')}
              onToast={pushToast}
            />
          ) : page === 'samples' ? (
            <SamplesView
              samples={samples}
              loading={loadingData}
              onExtracted={handleExtracted}
              onToast={pushToast}
            />
          ) : page === 'analytics' ? (
            <AnalyticsView
              analytics={analytics}
              loading={loadingData}
              isDark={isDark}
              onNavigateSamples={() => navigateTo('samples')}
            />
          ) : (
            <SettingsView
              isDark={isDark}
              onToggleTheme={(dark) => setIsDark(dark)}
              onSettingsChanged={refreshAll}
              onToast={pushToast}
            />
          )}
        </main>
      </div>

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
