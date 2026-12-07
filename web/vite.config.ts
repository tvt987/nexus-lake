import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

/**
 * Replaces apache-arrow's runtime `new Function(...)` switch generator in
 * `builder/valid.mjs` with a 100% CSP-compliant pure-JS Set closure so strict
 * Content-Security-Policy (without JS 'unsafe-eval') executes cleanly.
 */
function cspSafeApacheArrowPlugin(): Plugin {
  return {
    name: 'csp-safe-apache-arrow',
    enforce: 'pre',
    transform(_code, id) {
      const normalized = id.split('\\').join('/');
      if (normalized.endsWith('apache-arrow/builder/valid.mjs')) {
        return {
          code: `export function createIsValidFunction(nullValues) {
  if (!nullValues || nullValues.length <= 0) {
    return function isValid() { return true; };
  }
  const hasNaN = nullValues.some((v) => v !== v);
  const nullSet = new Set(nullValues.filter((v) => v === v));
  return function isValid(x) {
    if (hasNaN && x !== x) return false;
    return !nullSet.has(x);
  };
}
`,
          map: null,
        };
      }
      return null;
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [cspSafeApacheArrowPlugin(), react(), tailwindcss()],
  optimizeDeps: {
    exclude: ['@duckdb/duckdb-wasm'],
  },
  assetsInclude: ['**/*.wasm'],
  build: {
    target: 'es2022',
    sourcemap: false,
    chunkSizeWarningLimit: 1800,
    modulePreload: {
      resolveDependencies(_filename, deps, context) {
        return deps.filter((dep) => {
          if (
            dep.includes('project-docs') ||
            dep.includes('workbench-deep') ||
            dep.includes('vendor-duckdb') ||
            dep.includes('vendor-arrow') ||
            dep.includes('vendor-table')
          ) {
            return false;
          }
          if (context?.hostType === 'html' && dep.includes('olap-hero')) {
            return false;
          }
          return true;
        });
      },
    },
    rollupOptions: {
      output: {
        manualChunks(id) {
          const normalized = id.split('\\').join('/');
          if (
            normalized.includes('preload-helper') ||
            normalized.includes('commonjsHelpers') ||
            normalized.includes('/src/engine/studioMotion') ||
            normalized.includes('node_modules/react/') ||
            normalized.includes('node_modules/react-dom/') ||
            normalized.includes('node_modules/scheduler/')
          ) {
            return 'react';
          }
          if (normalized.includes('node_modules/lucide-react')) {
            return 'icons';
          }
          if (normalized.includes('node_modules/@duckdb/duckdb-wasm')) {
            return 'vendor-duckdb';
          }
          if (normalized.includes('node_modules/apache-arrow')) {
            return 'vendor-arrow';
          }
          if (normalized.includes('node_modules/@tanstack/')) {
            return 'vendor-table';
          }
          if (
            normalized.includes('/src/components/InteractiveOlapStage') ||
            normalized.includes('/src/engines/olapBrushPipelineEngine') ||
            normalized.includes('/src/engines/parquetIcebergEngine') ||
            normalized.includes('/src/engines/lakehouseLivingWorld') ||
            normalized.includes('/src/engines/lakehouseLivingRenderer') ||
            normalized.includes('/src/engines/lakehouseAudioFoley') ||
            normalized.includes('/src/engine/olapHistogramCompute') ||
            normalized.includes('/src/engine/wgslShaders')
          ) {
            return 'olap-hero';
          }
          if (
            normalized.includes('/src/components/ProjectDocsDrawer') ||
            normalized.includes('/docs/01-project-overview.md') ||
            normalized.includes('/docs/02-user-guide.md') ||
            normalized.includes('/docs/03-tech-architecture.md') ||
            normalized.includes('/docs/04-engineering-skills.md')
          ) {
            return 'project-docs';
          }
          if (
            normalized.includes('node_modules/yjs') ||
            normalized.includes('node_modules/lib0') ||
            normalized.includes('/src/components/WorkbenchDeepDeck') ||
            normalized.includes('/src/components/SidebarCatalog') ||
            normalized.includes('/src/components/NlToSqlBar') ||
            normalized.includes('/src/components/SqlNotebookPanel') ||
            normalized.includes('/src/components/VirtualResultsTable') ||
            normalized.includes('/src/components/AutoChartPanel') ||
            normalized.includes('/src/components/PivotMatrixPanel') ||
            normalized.includes('/src/components/QueryPlanPanel') ||
            normalized.includes('/src/components/CdcLiveStrip') ||
            normalized.includes('/src/components/CommandPalette') ||
            normalized.includes('/src/components/WebGpuAnomalyCanvas') ||
            normalized.includes('/src/components/AguiCopilotDock') ||
            normalized.includes('/src/components/DataQualityContractLab') ||
            normalized.includes('/src/components/SchemaLineageView') ||
            normalized.includes('/src/components/DataIngestStudio') ||
            normalized.includes('/src/components/CohortHeatmapPanel') ||
            normalized.includes('/src/components/CrdtMultiplayerLab') ||
            normalized.includes('/src/components/ArchitectureInspector') ||
            normalized.includes('/src/components/EnterpriseLicenseModal') ||
            (normalized.includes('/src/engine/') && !normalized.includes('studioMotion')) ||
            normalized.includes('/src/engines/')
          ) {
            return 'workbench-deep';
          }
          return undefined;
        },
      },
    },
  },
});
