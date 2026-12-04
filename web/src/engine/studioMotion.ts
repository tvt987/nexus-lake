/**
 * Wave 9 Studio Motion, 60/120Hz rAF Lifecycle & Keyboard Shortcut Engine (Nexus Lake).
 */

export const MAX_FRAME_DT_SEC = 0.05;
export const TELEMETRY_INTERVAL_MS = 500;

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
): boolean {
  return !isDocumentHidden && isIntersecting && !isUserPaused;
}

export interface FpsTelemetrySample {
  fps: number;
  frameTimeMs: number;
  label: string;
}

export function formatFpsTelemetry(
  fps: number,
  frameTimeMs: number,
  paused: boolean = false,
): string {
  if (paused) {
    return 'PAUSED · 0.0ms';
  }
  const safeFps = Math.max(1, Math.min(240, Math.round(fps)));
  const safeMs = Math.max(0.1, Math.min(99.9, frameTimeMs));
  return `${safeFps} FPS · ${safeMs.toFixed(1)}ms`;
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
      const fps = Math.max(1, Math.min(240, Math.round((frameCount * 1000) / elapsedMs)));
      const frameTimeMs = elapsedMs / frameCount;
      windowStartMs = nowMs;
      frameCount = 0;
      return {
        fps,
        frameTimeMs,
        label: formatFpsTelemetry(fps, frameTimeMs, false),
      };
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
