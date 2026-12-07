import React, { Suspense, lazy, startTransition, useCallback, useEffect, useState } from 'react';
import {
  BookMarked,
  Database,
  FileUp,
  PanelLeftOpen,
  Radio,
  Search,
} from 'lucide-react';
import { COPY } from './i18n';
import {
  WORKSPACE_TAB_ORDER,
  resolveLakehouseShortcut,
} from './engine/studioMotion';
import type {
  CdcTelemetryState,
  EngineBackend,
  Locale,
  ThemeMode,
  WorkspaceTab,
} from './types/lakehouse';
import { TopBar } from './components/TopBar';
import type { PendingBrushDispatch } from './components/WorkbenchDeepDeck';

const InteractiveOlapStage = lazy(() =>
  import('./components/InteractiveOlapStage').then((m) => ({ default: m.InteractiveOlapStage })),
);

const WorkbenchDeepDeck = lazy(() =>
  import('./components/WorkbenchDeepDeck').then((m) => ({ default: m.WorkbenchDeepDeck })),
);

const ProjectDocsDrawer = lazy(() =>
  import('./components/ProjectDocsDrawer').then((m) => ({ default: m.ProjectDocsDrawer })),
);

const INITIAL_ROWS = 100_000;

const INITIAL_CDC_META: CdcTelemetryState = {
  isStreaming: false,
  topicName: 'kafka://retail.pos.transactions.v2',
  currentRateTxSec: 0,
  totalIngestedRows: 0,
  totalBurstAnomalies: 0,
  batchCount: 0,
  lastIngestMs: 0,
  lastBatchAnomalies: 0,
  burstAlertActive: false,
  rateHistory: [0, 0, 0, 0, 0, 0, 0, 0],
};

export function App() {
  const [theme, setTheme] = useState<ThemeMode>('light');
  const [locale, setLocale] = useState<Locale>('en');
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('workbench');
  const [rowScale, setRowScale] = useState<number>(INITIAL_ROWS);
  const [sidebarExpanded, setSidebarExpanded] = useState<boolean>(false);
  const [cmdOpen, setCmdOpen] = useState<boolean>(false);
  const [licenseOpen, setLicenseOpen] = useState<boolean>(false);
  const [docsOpen, setDocsOpen] = useState<boolean>(false);
  const [stagePaused, setStagePaused] = useState<boolean>(false);
  const [stageResetTick, setStageResetTick] = useState<number>(0);
  const [shortcutsOpen, setShortcutsOpen] = useState<boolean>(false);
  const [cdcToggleSignal, setCdcToggleSignal] = useState<number>(0);
  const [pendingBrushDispatch, setPendingBrushDispatch] = useState<PendingBrushDispatch | null>(null);

  // Rule 5: Defer below-the-fold workbench-deep chunk by +220ms so T=0 loads <= 4 chunks!
  const [deepReady, setDeepReady] = useState<boolean>(false);

  const [engineBackend, setEngineBackend] = useState<EngineBackend>('DUCKDB-WASM');
  const [isLoadingScale, setIsLoadingScale] = useState<boolean>(false);
  const [cdcTelemetry, setCdcTelemetry] = useState<CdcTelemetryState>(INITIAL_CDC_META);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      startTransition(() => setDeepReady(true));
    }, 220);
    return () => window.clearTimeout(timer);
  }, []);

  // Ensure workbench-deep mounts immediately if user opens sidebar/cmd/license before +220ms
  const ensureDeep = useCallback(() => {
    startTransition(() => setDeepReady(true));
  }, []);

  const handleMetaSync = useCallback(
    (meta: {
      engineBackend: EngineBackend;
      isLoadingScale: boolean;
      cdcTelemetry: CdcTelemetryState;
    }) => {
      setEngineBackend(meta.engineBackend);
      setIsLoadingScale(meta.isLoadingScale);
      setCdcTelemetry(meta.cdcTelemetry);
    },
    [],
  );

  // Global CMD+K / Ctrl+K + Studio Keyboard Shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setDeepReady(true);
        setCmdOpen((prev) => !prev);
        return;
      }

      const action = resolveLakehouseShortcut(e);
      if (!action) return;

      switch (action.type) {
        case 'select_tab': {
          const nextTab = WORKSPACE_TAB_ORDER[action.index];
          if (nextTab) {
            e.preventDefault();
            startTransition(() => {
              setDeepReady(true);
              setActiveTab(nextTab);
            });
          }
          break;
        }
        case 'toggle_play_pause':
          e.preventDefault();
          setStagePaused((p) => !p);
          break;
        case 'reset_view':
          e.preventDefault();
          startTransition(() => setStageResetTick((n) => n + 1));
          break;
        case 'toggle_locale':
          e.preventDefault();
          startTransition(() => setLocale((l) => (l === 'en' ? 'vi' : 'en')));
          break;
        case 'toggle_help':
          e.preventDefault();
          setShortcutsOpen((v) => !v);
          break;
        case 'close_overlays':
          setShortcutsOpen(false);
          setSidebarExpanded(false);
          if (docsOpen) setDocsOpen(false);
          if (licenseOpen) setLicenseOpen(false);
          if (cmdOpen) setCmdOpen(false);
          break;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [cmdOpen, docsOpen, licenseOpen]);

  // Instant 0ms theme switcher (Daylight Paper <-> Obsidian Lakehouse) — zero ViewTransition compositor stall!
  const handleToggleTheme = useCallback(
    (_e: React.MouseEvent<HTMLButtonElement>) => {
      const nextTheme: ThemeMode = theme === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', nextTheme);
      setTheme(nextTheme);
    },
    [theme],
  );

  const copy = COPY[locale];

  return (
    <div className="min-h-screen flex flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)] overflow-x-clip">
      <TopBar
        copy={copy}
        activeTab={activeTab}
        onTabChange={(tab) => {
          startTransition(() => {
            setDeepReady(true);
            setActiveTab(tab);
          });
        }}
        engine={engineBackend}
        rowScale={rowScale}
        isLoadingScale={isLoadingScale}
        onRowScaleChange={(r) => {
          startTransition(() => {
            setDeepReady(true);
            setRowScale(r);
          });
        }}
        cdcTelemetry={cdcTelemetry}
        onToggleCdcStream={() => {
          startTransition(() => {
            setDeepReady(true);
            setCdcToggleSignal((n) => n + 1);
          });
        }}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        locale={locale}
        onToggleLocale={() => startTransition(() => setLocale((l) => (l === 'en' ? 'vi' : 'en')))}
        onOpenCommandPalette={() => {
          ensureDeep();
          setCmdOpen(true);
        }}
        onOpenEnterpriseLicense={() => {
          ensureDeep();
          setLicenseOpen(true);
        }}
        onOpenDocs={() => setDocsOpen(true)}
        docsOpen={docsOpen}
        onToggleShortcutsHelp={() => setShortcutsOpen((v) => !v)}
        shortcutsOpen={shortcutsOpen}
      />

      <div className="flex-1 flex flex-col lg:flex-row min-w-0">
        {/* 44px Collapsed Left Catalog Icon Rail on Hero Arrival (1-Click Expand -> 272px Drawer) */}
        <aside
          aria-label="Lakehouse catalog rail"
          data-testid="collapsed-catalog-rail"
          className="hidden lg:flex w-[44px] shrink-0 flex-col items-center py-2.5 gap-2 nexus-hairline-r bg-[var(--bg-surface)]"
        >
          <button
            type="button"
            data-testid="sidebar-expand-toggle"
            aria-label={locale === 'vi' ? 'Mở Danh Mục Lakehouse' : 'Expand Lakehouse Catalog'}
            title={locale === 'vi' ? 'Mở Danh Mục Lakehouse' : 'Expand Lakehouse Catalog'}
            onClick={() => {
              ensureDeep();
              setSidebarExpanded(true);
            }}
            className="w-8 h-8 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-inset)] hover:border-[var(--accent-signal)] hover:text-[var(--accent-signal)] text-[var(--text-secondary)] flex items-center justify-center transition-colors cursor-pointer"
          >
            <PanelLeftOpen className="w-4 h-4" />
          </button>

          <button
            type="button"
            aria-label="Semantic vector search"
            title="128-D Vector Catalog Search"
            onClick={() => {
              ensureDeep();
              setSidebarExpanded(true);
            }}
            className="w-8 h-8 rounded-md hover:bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:text-[var(--accent-cyan)] flex items-center justify-center transition-colors cursor-pointer"
          >
            <Search className="w-4 h-4" />
          </button>

          <button
            type="button"
            aria-label="Tables catalog"
            title="Lakehouse Tables & Parquet Schemas"
            onClick={() => {
              ensureDeep();
              setSidebarExpanded(true);
            }}
            className="w-8 h-8 rounded-md hover:bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:text-[var(--accent-signal)] flex items-center justify-center transition-colors cursor-pointer"
          >
            <Database className="w-4 h-4" />
          </button>

          <button
            type="button"
            aria-label="Ingest CSV or JSON"
            title="Ingest CSV / JSON into DuckDB-WASM"
            onClick={() => {
              ensureDeep();
              setActiveTab('ingest');
            }}
            className="w-8 h-8 rounded-md hover:bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:text-[var(--accent-emerald)] flex items-center justify-center transition-colors cursor-pointer"
          >
            <FileUp className="w-4 h-4" />
          </button>

          <button
            type="button"
            aria-label="Toggle Kafka CDC Stream"
            title="Kafka CDC Stream (+5K/s)"
            onClick={() => {
              ensureDeep();
              setCdcToggleSignal((n) => n + 1);
            }}
            className={`w-8 h-8 rounded-md flex items-center justify-center transition-colors cursor-pointer ${
              cdcTelemetry.isStreaming
                ? 'bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald)]'
                : 'hover:bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:text-[var(--accent-emerald)]'
            }`}
          >
            <Radio className="w-4 h-4" />
          </button>

          <button
            type="button"
            aria-label="Saved local notebooks"
            title="Saved IndexedDB Notebooks"
            onClick={() => {
              ensureDeep();
              setSidebarExpanded(true);
            }}
            className="w-8 h-8 rounded-md hover:bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:text-[var(--accent-cyan)] flex items-center justify-center transition-colors cursor-pointer"
          >
            <BookMarked className="w-4 h-4" />
          </button>
        </aside>

        {/* Native Document-Scrolling Main Canvas Deck (Rule 12: NO overflow-y-auto trap!) */}
        <main className="flex-1 min-w-0 p-2.5 sm:p-3 lg:p-3.5 nexus-grid-bg space-y-4">
          {/* Permanently Mounted Hero Stage across ALL Tabs (Zero Canvas Unmount!) */}
          <Suspense
            fallback={
              <div className="nexus-panel rounded-lg h-[590px] bg-[#070C18] flex items-center justify-center font-mono-tech text-xs text-slate-400">
                Booting WebGL2-Hybrid 500K-Row OLAP &amp; Parquet Z-Order Stage...
              </div>
            }
          >
            <InteractiveOlapStage
              locale={locale}
              theme={theme}
              rowScale={rowScale}
              isPaused={stagePaused}
              onTogglePause={() => setStagePaused((p) => !p)}
              resetSignal={stageResetTick}
              onRunSqlInNotebook={(brushSql, title) => {
                startTransition(() => {
                  setDeepReady(true);
                  setActiveTab('workbench');
                  setPendingBrushDispatch({ id: Date.now(), sql: brushSql, title });
                });
              }}
            />
          </Suspense>

          {/* Deferred (+220ms) Below-the-Fold Unified workbench-deep Chunk */}
          {deepReady && (
            <Suspense
              fallback={
                <div className="nexus-panel rounded-md p-6 flex items-center justify-center font-mono-tech text-xs text-[var(--text-muted)]">
                  Loading DuckDB-WASM SQL Notebook &amp; Lakehouse Labs...
                </div>
              }
            >
              <WorkbenchDeepDeck
                copy={copy}
                locale={locale}
                theme={theme}
                activeTab={activeTab}
                onTabChange={setActiveTab}
                rowScale={rowScale}
                onRowScaleChange={setRowScale}
                cdcToggleSignal={cdcToggleSignal}
                pendingBrushDispatch={pendingBrushDispatch}
                cmdOpen={cmdOpen}
                onCloseCmd={() => setCmdOpen(false)}
                licenseOpen={licenseOpen}
                onOpenLicense={() => setLicenseOpen(true)}
                onCloseLicense={() => setLicenseOpen(false)}
                sidebarExpanded={sidebarExpanded}
                onCloseSidebar={() => setSidebarExpanded(false)}
                onMetaSync={handleMetaSync}
              />
            </Suspense>
          )}
        </main>
      </div>

      {shortcutsOpen && (
        <aside
          role="dialog"
          aria-label={locale === 'vi' ? 'Phím tắt Nexus Lake' : 'Nexus Lake Studio Shortcuts'}
          data-testid="studio-shortcut-legend"
          className="fixed bottom-4 right-4 z-50 w-[300px] max-w-[calc(100vw-2rem)] rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xl p-3.5"
        >
          <div className="flex items-center justify-between gap-2 pb-2 mb-2 nexus-hairline-b">
            <span className="font-mono-tech text-[11px] font-bold uppercase tracking-wider text-[var(--accent-signal)]">
              {locale === 'vi' ? 'Phím tắt Studio' : 'Studio Shortcuts'}
            </span>
            <button
              type="button"
              onClick={() => setShortcutsOpen(false)}
              aria-label="Close shortcuts legend"
              className="font-mono-tech text-xs px-1.5 py-0.5 rounded hover:bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              ESC
            </button>
          </div>
          <div className="space-y-1.5 text-xs">
            {[
              ['1 - 7', locale === 'vi' ? 'Chuyển tab làm việc' : 'Switch Workspace Tabs'],
              ['Space', locale === 'vi' ? 'Tạm dừng / Chạy OLAP' : 'Pause / Resume Stage'],
              ['R', locale === 'vi' ? 'Đặt lại 3D & Lasso' : 'Reset Cube & Lasso'],
              ['L', locale === 'vi' ? 'Đổi EN / VI' : 'Toggle EN / VI'],
              ['Ctrl+K', locale === 'vi' ? 'Bảng lệnh nhanh' : 'Command Palette'],
              ['?', locale === 'vi' ? 'Hiện / Ẩn phím tắt' : 'Toggle Shortcuts'],
            ].map(([k, desc]) => (
              <div key={k} className="flex items-center justify-between gap-2">
                <span className="text-[var(--text-secondary)]">{desc}</span>
                <kbd className="font-mono-tech text-[10px] font-semibold px-1.5 py-0.5 rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--accent-cyan)] shrink-0">
                  {k}
                </kbd>
              </div>
            ))}
          </div>
        </aside>
      )}
      {docsOpen && (
        <Suspense fallback={null}>
          <ProjectDocsDrawer
            open={docsOpen}
            onClose={() => setDocsOpen(false)}
            locale={locale}
            theme={theme}
          />
        </Suspense>
      )}
    </div>
  );
}

export default App;
