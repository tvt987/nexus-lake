import { describe, expect, it } from 'vitest';
import {
  createLivingWorldState,
  getLivingPhaseSpec,
  getNextLivingPhase,
  LIVING_ACTIVITY_PHASES,
  LIVING_PHASE_ORDER,
  resolveExternalBgPauseEvent,
  setLivingWorldPhase,
  stepLivingWorld,
  toggleLivingWorldAutoCycle,
} from '../engines/lakehouseLivingWorld';
import { hitTestControlDeckStation } from '../engines/lakehouseLivingRenderer';
import { shouldRunRafLoop } from '../engine/studioMotion';

describe('Wave 18 Living Data Lakehouse Command World & Choreography Director', () => {
  it('defines 4 distinct bilingual (EN/VI) choreography phases with zero UI emojis', () => {
    expect(LIVING_ACTIVITY_PHASES).toHaveLength(4);
    expect(LIVING_PHASE_ORDER).toEqual([
      'stream_ingest',
      'zorder_compact',
      'anomaly_spike',
      'subms_query',
    ]);

    const emojiRe = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
    for (const spec of LIVING_ACTIVITY_PHASES) {
      expect(spec.labelEn.length).toBeGreaterThan(3);
      expect(spec.labelVi.length).toBeGreaterThan(3);
      expect(spec.architectCalloutEn.length).toBeGreaterThan(3);
      expect(spec.analystCalloutVi.length).toBeGreaterThan(3);
      expect(emojiRe.test(spec.labelEn + spec.labelVi + spec.telemetryEn + spec.telemetryVi)).toBe(
        false,
      );
    }
  });

  it('cycles deterministically through all 4 phases under Auto-Cycle and loops back cleanly', () => {
    expect(getNextLivingPhase('stream_ingest')).toBe('zorder_compact');
    expect(getNextLivingPhase('zorder_compact')).toBe('anomaly_spike');
    expect(getNextLivingPhase('anomaly_spike')).toBe('subms_query');
    expect(getNextLivingPhase('subms_query')).toBe('stream_ingest');

    const world = createLivingWorldState('stream_ingest', true);
    const seen: string[] = [world.phase];
    // Step in clamped 0.05s increments across ~32 simulated seconds -> full 4-phase loop
    for (let i = 0; i < 650; i += 1) {
      const changed = stepLivingWorld(world, 0.05);
      if (changed) {
        seen.push(world.phase);
      }
    }
    expect(seen.slice(0, 5)).toEqual([
      'stream_ingest',
      'zorder_compact',
      'anomaly_spike',
      'subms_query',
      'stream_ingest',
    ]);
  });

  it('locks onto manually chosen phase (disabling Auto-Cycle) and re-enables cleanly on toggle', () => {
    const world = createLivingWorldState('stream_ingest', true);
    setLivingWorldPhase(world, 'anomaly_spike', true);
    expect(world.phase).toBe('anomaly_spike');
    expect(world.autoCycle).toBe(false);

    // Stepping well beyond dwellSec must NOT switch away while autoCycle is false
    for (let i = 0; i < 300; i += 1) {
      const changed = stepLivingWorld(world, 0.05);
      expect(changed).toBe(false);
    }
    expect(world.phase).toBe('anomaly_spike');

    const reEnabled = toggleLivingWorldAutoCycle(world);
    expect(reEnabled).toBe(true);
    expect(world.autoCycle).toBe(true);
  });

  it('drives distinct actor poses, laser pointer lock, drone formations, and ripples per phase', () => {
    const world = createLivingWorldState('stream_ingest', false);

    // Phase 1: Stream Ingest — shuttle #1 actively dives and Architect types smoothly
    for (let i = 0; i < 30; i += 1) stepLivingWorld(world, 0.03);
    expect(world.shuttles).toHaveLength(3);
    expect(world.shuttles[1].diveActive).toBe(true);
    expect(world.drones[0].mode).toBe('patrol');
    expect(world.architect.expression).toBe('calm');

    // Phase 2: Z-Order Compact — drones enter compaction mode near Pad & Parquet Grid
    setLivingWorldPhase(world, 'zorder_compact', true);
    for (let i = 0; i < 40; i += 1) stepLivingWorld(world, 0.03);
    expect(world.drones[0].mode).toBe('compact');
    expect(world.drones[1].mode).toBe('compact');
    expect(world.drones[0].beamIntensity).toBeGreaterThan(0.75);
    expect(world.architect.expression).toBe('focused');

    // Phase 3: Anomaly Spike — Analyst activates laser pointer toward Whale cluster & drones enter sentinel orbit
    setLivingWorldPhase(world, 'anomaly_spike', true);
    for (let i = 0; i < 40; i += 1) stepLivingWorld(world, 0.03);
    expect(world.drones[0].mode).toBe('sentinel');
    expect(world.analyst.expression).toBe('alert');
    expect(world.analyst.laserIntensity).toBeGreaterThan(0.85);
    expect(world.analyst.browLift).toBeGreaterThan(0.65);

    // Phase 4: Sub-ms Query — SIMD scan advances and both actors beam delighted verification smiles
    setLivingWorldPhase(world, 'subms_query', true);
    const scanStart = world.simdScanProgress;
    for (let i = 0; i < 40; i += 1) stepLivingWorld(world, 0.03);
    expect(world.simdScanProgress).not.toBe(scanStart);
    expect(world.drones[0].mode).toBe('verify');
    expect(world.architect.expression).toBe('delighted');
    expect(world.analyst.expression).toBe('delighted');
    expect(world.architect.smileAmount).toBeGreaterThan(0.85);
    expect(world.analyst.smileAmount).toBeGreaterThan(0.85);
  });

  it('clamps extreme frame deltas and respects prefers-reduced-motion cleanly', () => {
    const world = createLivingWorldState('stream_ingest', true);
    const tBefore = world.worldTimeSec;
    stepLivingWorld(world, 12.5); // huge tab-sleep spike must clamp to <= 0.05s
    expect(world.worldTimeSec - tBefore).toBeLessThanOrEqual(0.0501);

    // Under reducedMotion, autoCycle never jumps unexpectedly and eyes remain cleanly open
    const reduced = createLivingWorldState('stream_ingest', true);
    for (let i = 0; i < 250; i += 1) {
      expect(stepLivingWorld(reduced, 0.05, { reducedMotion: true })).toBe(false);
    }
    expect(reduced.phase).toBe('stream_ingest');
    expect(reduced.architect.blinkOpen).toBe(1);
    expect(reduced.analyst.blinkOpen).toBe(1);
  });

  it('parses tvt:pause-bg-webgl event details and gates shouldRunRafLoop cleanly', () => {
    expect(resolveExternalBgPauseEvent(true)).toBe(true);
    expect(resolveExternalBgPauseEvent(false)).toBe(false);
    expect(resolveExternalBgPauseEvent({ paused: true })).toBe(true);
    expect(resolveExternalBgPauseEvent({ pause: true })).toBe(true);
    expect(resolveExternalBgPauseEvent({ paused: false })).toBe(false);
    expect(resolveExternalBgPauseEvent(null)).toBe(false);

    expect(shouldRunRafLoop(false, true, false, false)).toBe(true);
    expect(shouldRunRafLoop(false, true, false, true)).toBe(false);
  });

  it('hit-tests Control Deck actor stations accurately and leaves scatter plot free for Lasso', () => {
    const w = 1360;
    const h = 550;
    // Scatter plot area above Control Deck returns null (so Lasso drag works unobstructed)
    expect(hitTestControlDeckStation(320, 210, w, h, false, true)).toBeNull();
    // Clicking right analytics deck returns null
    expect(hitTestControlDeckStation(1120, 480, w, h, false, true)).toBeNull();
    // Clicking Architect (left), Compaction Pad (center), Analyst (right) inside deck
    expect(hitTestControlDeckStation(220, 470, w, h, false, true)).toBe('stream_ingest');
    expect(hitTestControlDeckStation(490, 470, w, h, false, true)).toBe('zorder_compact');
    expect(hitTestControlDeckStation(780, 470, w, h, false, true)).toBe('anomaly_spike');

    // Phase lookup falls back safely
    expect(getLivingPhaseSpec('subms_query').order).toBe(4);
  });
});
