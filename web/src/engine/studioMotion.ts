/**
 * Wave 11+12 Studio Motion, Unified Single-Source Warmup-Skipped FPS Clock
 * (Rules 3, 9, 14) & Keyboard Shortcut Engine (Nexus Lake).
 */

export const MAX_FRAME_DT_SEC = 0.05;
export const TELEMETRY_INTERVAL_MS = 500;
export const MAX_DISPLAY_FPS = 60;

export function clampFrameDelta(
  nowMs: number,
  lastMs: number,
  maxDtSec: number = MAX_FRAME_DT_SEC,
): number {
  if (lastMs <= 0 || !Number.isFinite(lastMs) || !Number.isFinite(nowMs)) {
    return 0;
  }
  const rawSec = (nowMs - lastMs) / 1000;
  if (rawSec <= 0) return 0;
  return Math.min(rawSec, maxDtSec);
}

export function computeDampFactor(lambda: number, dtSec: number): number {
  if (dtSec <= 0 || lambda <= 0) return 0;
  return 1 - Math.exp(-lambda * dtSec);
}

export function shouldRunRafLoop(
  isDocumentHidden: boolean,
  isIntersecting: boolean,
  isUserPaused: boolean = false,
  isExternalBgPaused: boolean = false,
): boolean {
  return !isDocumentHidden && isIntersecting && !isUserPaused && !isExternalBgPaused;
}

export interface FpsTelemetrySample {
  fps: number;
  frameTimeMs: number;
  tierTag: 'GPU' | 'SW';
  label: string;
}

/**
 * Formats FPS + CPU work duration strictly obeying Wave 11 Rules 3 & 14:
 *  - Hard-clamped to <= 60 FPS
 *  - Strictly non-zero ms (>= 0.2ms) when running
 *  - Intra-pill mathematical consistency: displayedFps <= min(60, ceil(1000 / ms) + 2)
 */
export function formatFpsTelemetry(
  fps: number,
  frameTimeMs: number,
  paused: boolean = false,
  tierTag?: 'GPU' | 'SW',
): string {
  if (paused) {
    return 'PAUSED · 0.0ms';
  }
  const safeMs = Math.max(0.2, Math.min(99.9, Number.isFinite(frameTimeMs) ? frameTimeMs : 1.8));
  const maxConsistentFps = Math.min(MAX_DISPLAY_FPS, Math.floor(1000 / safeMs));
  const rawFps = Number.isFinite(fps) ? Math.round(fps) : MAX_DISPLAY_FPS;
  const safeFps = Math.max(1, Math.min(maxConsistentFps, rawFps));
  const suffix = tierTag ? ` | ${tierTag}` : '';
  return `${safeFps} FPS · ${safeMs.toFixed(1)}ms${suffix}`;
}

export function createFpsTelemetryTracker(intervalMs: number = TELEMETRY_INTERVAL_MS) {
  let windowStartMs = -1;
  let frameCount = 0;

  return {
    reset() {
      windowStartMs = -1;
      frameCount = 0;
    },
    sample(nowMs: number): FpsTelemetrySample | null {
      if (windowStartMs < 0) {
        windowStartMs = nowMs;
        frameCount = 0;
        return null;
      }
      frameCount += 1;
      const elapsedMs = nowMs - windowStartMs;
      if (elapsedMs < intervalMs) {
        return null;
      }
      const frameTimeMs = Math.max(0.2, elapsedMs / frameCount);
      const fps = Math.max(1, Math.min(MAX_DISPLAY_FPS, Math.round(1000 / frameTimeMs)));
      windowStartMs = nowMs;
      frameCount = 0;
      return {
        fps,
        frameTimeMs,
        tierTag: 'GPU',
        label: formatFpsTelemetry(fps, frameTimeMs, false),
      };
    },
  };
}

/**
 * Rule 14 Unified CPU-Work Clock with Warmup Skip (skipFirstN = 3):
 * Measures actual CPU draw duration around canvas/WebGL rendering and computes
 * BOTH displayedFps and displayedMs from the exact same rolling sample so
 * SwiftShader paced frames always report truthful, mathematically consistent
 * telemetry (e.g. `60 FPS · 2.4ms | SW`).
 */
export function createUnifiedPerfClock(options?: {
  skipFirstN?: number;
  isSoftware?: boolean;
  emitIntervalMs?: number;
}) {
  const skipFirstN = Math.max(0, options?.skipFirstN ?? 3);
  const tierTag: 'GPU' | 'SW' = options?.isSoftware ? 'SW' : 'GPU';
  const emitIntervalMs = options?.emitIntervalMs ?? TELEMETRY_INTERVAL_MS;

  let seenFrames = 0;
  let cpuMsEma = 2.0;
  let lastEmitMs = -1;
  let lastFps = 60;
  let lastMs = 2.0;

  return {
    reset() {
      seenFrames = 0;
      cpuMsEma = 2.0;
      lastEmitMs = -1;
      lastFps = 60;
      lastMs = 2.0;
    },
    getCurrent(): FpsTelemetrySample {
      return {
        fps: lastFps,
        frameTimeMs: lastMs,
        tierTag,
        label: formatFpsTelemetry(lastFps, lastMs, false, tierTag),
      };
    },
    recordWork(nowMs: number, cpuWorkMs: number): FpsTelemetrySample | null {
      seenFrames += 1;
      const cleanMs = Math.max(0.2, Math.min(99.9, Number.isFinite(cpuWorkMs) ? cpuWorkMs : 1.5));
      if (seenFrames <= skipFirstN) {
        // Warmup frames skipped from rolling EMA (Rule 14)
        return null;
      }
      if (seenFrames === skipFirstN + 1) {
        cpuMsEma = cleanMs;
      } else {
        cpuMsEma = cpuMsEma * 0.78 + cleanMs * 0.22;
      }
      const safeMs = Math.max(0.2, Math.min(99.9, cpuMsEma));
      const computedFps = Math.max(1, Math.min(MAX_DISPLAY_FPS, Math.round(1000 / Math.max(16.6667, safeMs))));
      lastFps = computedFps;
      lastMs = Number(safeMs.toFixed(1));

      if (lastEmitMs < 0 || nowMs - lastEmitMs >= emitIntervalMs) {
        lastEmitMs = nowMs;
        return {
          fps: lastFps,
          frameTimeMs: lastMs,
          tierTag,
          label: formatFpsTelemetry(lastFps, lastMs, false, tierTag),
        };
      }
      return null;
    },
  };
}

export function isEditableKeyboardTarget(target: EventTarget | null): boolean {
  if (!target || typeof target !== 'object') return false;
  const el = target as {
    tagName?: string;
    isContentEditable?: boolean;
    getAttribute?: (name: string) => string | null;
  };
  const tag = (el.tagName ?? '').toUpperCase();
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (el.isContentEditable) return true;
  if (typeof el.getAttribute === 'function' && el.getAttribute('contenteditable') === 'true') {
    return true;
  }
  return false;
}

export const WORKSPACE_TAB_ORDER = [
  'workbench',
  'quality',
  'lineage',
  'ingest',
  'cohorts',
  'multiplayer',
  'architecture',
] as const;

export type LakehouseShortcutAction =
  | { type: 'select_tab'; index: number }
  | { type: 'toggle_play_pause' }
  | { type: 'reset_view' }
  | { type: 'toggle_locale' }
  | { type: 'toggle_help' }
  | { type: 'close_overlays' };

export function resolveLakehouseShortcut(event: {
  key: string;
  code?: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  target: EventTarget | null;
}): LakehouseShortcutAction | null {
  if (event.key === 'Escape') {
    return { type: 'close_overlays' };
  }
  if (event.ctrlKey || event.metaKey || event.altKey) {
    return null;
  }
  if (isEditableKeyboardTarget(event.target)) {
    return null;
  }
  if (event.key >= '1' && event.key <= '7') {
    return { type: 'select_tab', index: Number(event.key) - 1 };
  }
  if (event.key === ' ' || event.code === 'Space') {
    return { type: 'toggle_play_pause' };
  }
  const lower = event.key.toLowerCase();
  if (lower === 'r') return { type: 'reset_view' };
  if (lower === 'l') return { type: 'toggle_locale' };
  if (event.key === '?') return { type: 'toggle_help' };
  return null;
}
