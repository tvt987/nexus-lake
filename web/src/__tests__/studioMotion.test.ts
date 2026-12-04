import { describe, expect, it } from 'vitest';
import {
  MAX_FRAME_DT_SEC,
  TELEMETRY_INTERVAL_MS,
  WORKSPACE_TAB_ORDER,
  clampFrameDelta,
  computeDampFactor,
  createFpsTelemetryTracker,
  formatFpsTelemetry,
  isEditableKeyboardTarget,
  resolveLakehouseShortcut,
  shouldRunRafLoop,
} from '../engine/studioMotion';

describe('Wave 9 Studio Motion & rAF Lifecycle (nexus-lake)', () => {
  it('clamps frame delta to <= 0.05s and resets cleanly after resume', () => {
    expect(clampFrameDelta(1500, 0)).toBe(0);
    expect(clampFrameDelta(1508.33, 1500)).toBeCloseTo(0.00833, 4);
    expect(clampFrameDelta(6500, 1500)).toBe(MAX_FRAME_DT_SEC);
  });

  it('keeps camera damping frame-rate independent across 60Hz and 120Hz', () => {
    const step60 = 1 - computeDampFactor(6.5, 1 / 60);
    const twoSteps120 = Math.pow(1 - computeDampFactor(6.5, 1 / 120), 2);
    expect(twoSteps120).toBeCloseTo(step60, 8);
  });

  it('enforces visibilitychange + IntersectionObserver + manual pause gating', () => {
    expect(shouldRunRafLoop(false, true, false)).toBe(true);
    expect(shouldRunRafLoop(true, true, false)).toBe(false);
    expect(shouldRunRafLoop(false, false, false)).toBe(false);
    expect(shouldRunRafLoop(false, true, true)).toBe(false);
  });

  it('throttles FPS telemetry to >= 500ms intervals without 60Hz React re-renders', () => {
    const tracker = createFpsTelemetryTracker(TELEMETRY_INTERVAL_MS);
    expect(tracker.sample(0)).toBeNull();
    let sample = null;
    for (let i = 1; i <= 29; i += 1) {
      sample = tracker.sample(i * 16.67);
    }
    expect(sample).toBeNull();
    const emitted = tracker.sample(31 * 16.67);
    expect(emitted).not.toBeNull();
    expect(emitted!.label).toMatch(/^\d+ FPS · \d+\.\dms$/);
    expect(formatFpsTelemetry(0, 0, true)).toBe('PAUSED · 0.0ms');
  });

  it('maps 1-7 tabs, Space, R, L, ? shortcuts and ignores form inputs / Cmd+K', () => {
    expect(WORKSPACE_TAB_ORDER).toHaveLength(7);
    const body = { tagName: 'BODY', isContentEditable: false } as unknown as EventTarget;
    expect(resolveLakehouseShortcut({ key: '1', target: body })).toEqual({ type: 'select_tab', index: 0 });
    expect(resolveLakehouseShortcut({ key: '7', target: body })).toEqual({ type: 'select_tab', index: 6 });
    expect(resolveLakehouseShortcut({ key: ' ', code: 'Space', target: body })).toEqual({ type: 'toggle_play_pause' });
    expect(resolveLakehouseShortcut({ key: 'r', target: body })).toEqual({ type: 'reset_view' });
    expect(resolveLakehouseShortcut({ key: 'L', target: body })).toEqual({ type: 'toggle_locale' });
    expect(resolveLakehouseShortcut({ key: '?', target: body })).toEqual({ type: 'toggle_help' });

    const input = { tagName: 'INPUT', isContentEditable: false } as unknown as EventTarget;
    expect(isEditableKeyboardTarget(input)).toBe(true);
    expect(resolveLakehouseShortcut({ key: ' ', target: input })).toBeNull();
    expect(resolveLakehouseShortcut({ key: 'k', ctrlKey: true, target: body })).toBeNull();
    expect(resolveLakehouseShortcut({ key: 'r', metaKey: true, target: body })).toBeNull();
  });
});
