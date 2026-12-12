import { useEffect, useState } from 'react';
import { Sun, Moon, RefreshCw, CheckCircle2, AlertCircle, ShieldCheck } from 'lucide-react';
import {
  fetchHealth,
  getApiBaseUrl,
  getRoundingTolerance,
  setApiBaseUrl,
  setRoundingTolerance,
  type HealthResponse,
} from '../lib/api';

interface SettingsViewProps {
  isDark: boolean;
  onToggleTheme: (dark: boolean) => void;
  onSettingsChanged: () => void;
  onToast: (type: 'success' | 'warning' | 'error', title: string, description?: string) => void;
}

export function SettingsView({
  isDark,
  onToggleTheme,
  onSettingsChanged,
  onToast,
}: SettingsViewProps) {
  const [apiBase, setApiBase] = useState(getApiBaseUrl);
  const [tolerance, setTolerance] = useState(String(getRoundingTolerance()));
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  async function checkBackend() {
    setChecking(true);
    setHealthError(null);
    try {
      const h = await fetchHealth();
      setHealth(h);
    } catch (err: unknown) {
      setHealth(null);
      setHealthError(err instanceof Error ? err.message : 'Unable to reach backend /api/health.');
    } finally {
      setChecking(false);
    }
  }

  useEffect(() => {
    checkBackend();
  }, []);

  function handleSaveConfig() {
    const numTol = Number(tolerance);
    if (!Number.isFinite(numTol) || numTol < 0 || numTol > 5) {
      onToast('error', 'Invalid Tolerance', 'Rounding tolerance must be between 0.00 and 5.00.');
      return;
    }
    setApiBaseUrl(apiBase);
    setRoundingTolerance(numTol);
    onSettingsChanged();
    checkBackend();
    onToast('success', 'Settings Saved', 'Backend URL and validation tolerance updated.');
  }

  return (
    <div className="max-w-3xl space-y-6">
      {/* Appearance */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6">
        <h2 className="text-sm font-semibold text-[#171923] dark:text-white">
          Interface Appearance
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
          Switch between light and dark themes across all dashboard, review, and chart views.
        </p>

        <div className="mt-4 inline-flex items-center p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700">
          <button
            type="button"
            onClick={() => onToggleTheme(false)}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-md text-xs font-medium transition-colors cursor-pointer ${
              !isDark
                ? 'bg-white text-[#171923] shadow-xs'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Sun className="w-3.5 h-3.5" />
            Light Mode
          </button>
          <button
            type="button"
            onClick={() => onToggleTheme(true)}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-md text-xs font-medium transition-colors cursor-pointer ${
              isDark
                ? 'bg-[#111827] text-white shadow-xs'
                : 'text-slate-600 hover:text-[#171923]'
            }`}
          >
            <Moon className="w-3.5 h-3.5" />
            Dark Mode
          </button>
        </div>
      </div>

      {/* Backend Connection & Validation Tolerance */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-[#171923] dark:text-white">
              Backend API & Validation Engine
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Leave API Base URL blank to use the built-in live runtime, or point to your deployed FastAPI + Pydantic backend (e.g., <span className="font-mono">http://localhost:8000</span> or Render URL).
            </p>
          </div>
          <button
            type="button"
            disabled={checking}
            onClick={checkBackend}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
            Test Connection
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              API Base URL (Optional External FastAPI Service)
            </label>
            <input
              type="url"
              value={apiBase}
              onChange={(e) => setApiBase(e.target.value)}
              placeholder="Same-origin built-in runtime (default)"
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 px-3 py-2 text-sm font-mono text-[#171923] dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#5145E5]/30 focus:border-[#5145E5]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              Rounding Tolerance
            </label>
            <input
              type="number"
              step="0.01"
              min="0"
              max="5"
              value={tolerance}
              onChange={(e) => setTolerance(e.target.value)}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 px-3 py-2 text-sm font-mono tabular-nums text-[#171923] dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#5145E5]/30 focus:border-[#5145E5]"
            />
          </div>
        </div>

        <div className="flex items-center justify-between pt-2">
          <button
            type="button"
            onClick={() => {
              setApiBase('');
              setTolerance('0.01');
              setApiBaseUrl('');
              setRoundingTolerance(0.01);
              onSettingsChanged();
              checkBackend();
              onToast('success', 'Defaults Restored');
            }}
            className="text-xs font-medium text-slate-500 hover:text-[#171923] dark:hover:text-white cursor-pointer"
          >
            Reset to Defaults
          </button>
          <button
            type="button"
            onClick={handleSaveConfig}
            className="px-4 py-2 rounded-lg bg-[#5145E5] hover:bg-[#4338CA] text-white text-xs font-medium cursor-pointer"
          >
            Save Configuration
          </button>
        </div>

        {/* Live Health Response */}
        {health && (
          <div className="rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/60 dark:bg-emerald-950/25 px-4 py-3 text-xs space-y-1">
            <div className="flex items-center gap-2 font-semibold text-emerald-800 dark:text-emerald-300">
              <CheckCircle2 className="w-4 h-4" />
              Connected to {health.service}
            </div>
            <p className="text-emerald-700 dark:text-emerald-400 font-mono">
              Database: {health.database} · Gemini Key Configured: {health.gemini_configured ? 'Yes' : 'No'} · Max Upload: {health.max_upload_mb} MB
            </p>
          </div>
        )}

        {healthError && (
          <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50/60 dark:bg-red-950/25 px-4 py-3 text-xs flex items-start gap-2 text-red-700 dark:text-red-300">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Backend Connection Error</p>
              <p className="mt-0.5">{healthError}</p>
            </div>
          </div>
        )}
      </div>

      {/* Security Safeguards Summary */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 space-y-3">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-[#14B8A6]" />
          <h2 className="text-sm font-semibold text-[#171923] dark:text-white">
            Security & Secret Management Policy
          </h2>
        </div>
        <ul className="text-xs text-slate-600 dark:text-slate-400 space-y-2 leading-relaxed">
          <li>• Gemini API credentials are stored strictly in server-side environment variables and never exposed to browser JavaScript.</li>
          <li>• Uploaded invoices are checked for extension, MIME type, file size (max 10 MB), and binary magic bytes before storage.</li>
          <li>• All SQLite persistence queries use parameterized bindings, and CSV exports neutralize leading spreadsheet formula characters.</li>
          <li>• Complete deployable Python FastAPI + Pydantic v2 + PyMuPDF + Pandas source code lives in <span className="font-mono">/backend</span>.</li>
        </ul>
      </div>
    </div>
  );
}
