/**
 * NEXUS LAKE v7.0 — Wave 19H Opt-In Procedural Web Audio Lakehouse OLAP Foley
 *
 * 100% procedural Web Audio API synthesizer ($0, zero external audio assets or CDN URLs,
 * strict CSP-safe). Muted by default with ZERO AudioContext creation until explicit user opt-in.
 *
 * Acoustic palette:
 *  1. Quiet Datacenter Rack Bed (soft bandpass-filtered procedural airflow + warm low hum)
 *  2. Crisp SIMD Vectorized-Scan Ticks (high-Q micro-transients on sweeps / brush / RG filters)
 *  3. Anomaly-Spike Alert Pulse (refined dual-tone radar pulse on Z>2.5 / dbt Quarantine)
 *  4. Resonant Query-Commit Harmonic Chime (crystalline verification chord on phase transitions / SQL run)
 *
 * Auto-silences & suspends immediately on `tvt:pause-bg-webgl`, `document.hidden`,
 * Docs drawer open, stage pause, or unmount (`dispose()`), with safe no-op fallback
 * whenever Web Audio is absent.
 */

import {
  resolveExternalBgPauseEvent,
  type LivingActivityPhaseId,
} from './lakehouseLivingWorld';

export type AudioPauseReason = 'hidden' | 'externalBg' | 'stagePaused';

export interface LakehouseAudioState {
  readonly enabled: boolean;
  readonly supported: boolean;
  readonly contextCreated: boolean;
  readonly silenced: boolean;
  readonly disposed: boolean;
  readonly activePhase: LivingActivityPhaseId;
  readonly pauseReasons: {
    readonly hidden: boolean;
    readonly externalBg: boolean;
    readonly stagePaused: boolean;
  };
}

export interface LakehouseAudioFoleyController {
  getState: () => LakehouseAudioState;
  isEnabled: () => boolean;
  enable: () => boolean;
  disable: () => void;
  toggle: () => boolean;
  setPauseReason: (reason: AudioPauseReason, paused: boolean) => void;
  playPhaseTransition: (phase: LivingActivityPhaseId) => void;
  playSimdScanTick: (intensity?: number) => void;
  playAnomalyPulse: (severity?: 'watch' | 'critical') => void;
  playQueryCommit: () => void;
  dispose: () => void;
}

export interface LakehouseAudioFoleyOptions {
  /** Inject custom AudioContext constructor (e.g. deterministic unit tests). */
  audioContextCtor?: (new () => AudioContext) | null;
  /** Bind `visibilitychange` + `tvt:pause-bg-webgl` auto-silence listeners automatically. */
  bindWindowListeners?: boolean;
  /** Initial living world phase for rack-bed tuning. */
  initialPhase?: LivingActivityPhaseId;
}

export interface SoundPillCopy {
  label: string;
  ariaLabel: string;
  title: string;
}

export function getSoundPillCopy(locale: 'en' | 'vi', enabled: boolean): SoundPillCopy {
  if (locale === 'vi') {
    return {
      label: enabled ? 'Âm Thanh: BẬT' : 'Âm Thanh: TẮT',
      ariaLabel: enabled
        ? 'Tắt âm thanh tổng hợp Lakehouse OLAP'
        : 'Bật âm thanh tổng hợp Lakehouse OLAP',
      title: enabled
        ? 'Đang bật Web Audio tổng hợp (Rack + SIMD + Cảnh báo) — Nhấn để tắt'
        : 'Mặc định tắt — Nhấn để bật âm thanh tổng hợp Web Audio OLAP',
    };
  }
  return {
    label: enabled ? 'Sound: ON' : 'Sound: OFF',
    ariaLabel: enabled
      ? 'Mute procedural Lakehouse OLAP audio foley'
      : 'Enable procedural Lakehouse OLAP audio foley',
    title: enabled
      ? 'Procedural Web Audio OLAP foley active — click to mute'
      : 'Muted by default — click to enable procedural Web Audio OLAP foley',
  };
}

function resolveNativeAudioContextCtor(): (new () => AudioContext) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    AudioContext?: new () => AudioContext;
    webkitAudioContext?: new () => AudioContext;
  };
  const ctor = w.AudioContext ?? w.webkitAudioContext;
  return typeof ctor === 'function' ? ctor : null;
}

const PHASE_BED_FREQ_HZ: Record<LivingActivityPhaseId, number> = {
  stream_ingest: 220,
  zorder_compact: 280,
  anomaly_spike: 340,
  subms_query: 255,
};

export function createLakehouseAudioFoley(
  options?: LakehouseAudioFoleyOptions,
): LakehouseAudioFoleyController {
  const ctor =
    options && 'audioContextCtor' in options
      ? (options.audioContextCtor ?? null)
      : resolveNativeAudioContextCtor();
  const bindWindowListeners = options?.bindWindowListeners ?? true;

  let enabled = false;
  let disposed = false;
  let activePhase: LivingActivityPhaseId = options?.initialPhase ?? 'stream_ingest';
  const pauseReasons = {
    hidden: typeof document !== 'undefined' ? Boolean(document.hidden) : false,
    externalBg: false,
    stagePaused: false,
  };

  let ctx: AudioContext | null = null;
  let masterGain: GainNode | null = null;
  let bedGain: GainNode | null = null;
  let bedFilter: BiquadFilterNode | null = null;
  let bedNoiseSource: AudioBufferSourceNode | null = null;
  let bedHumOsc: OscillatorNode | null = null;
  let bedHumSubOsc: OscillatorNode | null = null;
  let lastTickMs = -1000;
  let lastPulseMs = -1000;

  const isSilenced = (): boolean =>
    disposed ||
    !enabled ||
    pauseReasons.hidden ||
    pauseReasons.externalBg ||
    pauseReasons.stagePaused;

  const safeNowMs = (): number =>
    typeof performance !== 'undefined' && typeof performance.now === 'function'
      ? performance.now()
      : Date.now();

  const applyGainAndPowerState = () => {
    if (!ctx || !masterGain) return;
    const now = ctx.currentTime;
    const silent = isSilenced();
    try {
      masterGain.gain.cancelScheduledValues(now);
      if (silent) {
        masterGain.gain.setTargetAtTime(0, now, 0.015);
        if (typeof ctx.suspend === 'function' && ctx.state === 'running') {
          void Promise.resolve(ctx.suspend()).catch(() => {});
        }
      } else {
        if (typeof ctx.resume === 'function' && ctx.state !== 'running') {
          void Promise.resolve(ctx.resume()).catch(() => {});
        }
        masterGain.gain.setTargetAtTime(0.85, now, 0.03);
        if (bedFilter) {
          bedFilter.frequency.setTargetAtTime(PHASE_BED_FREQ_HZ[activePhase], now, 0.14);
        }
      }
    } catch {
      // No-op if audio node state transitions in restricted runtime
    }
  };

  const ensureContext = (): AudioContext | null => {
    if (disposed || !ctor) return null;
    if (ctx) return ctx;
    try {
      const created = new ctor();
      const master = created.createGain();
      master.gain.setValueAtTime(0, created.currentTime);
      master.connect(created.destination);

      // Quiet Datacenter Rack Bed: procedural warm filtered airflow + subtle low rack hum
      const rackGain = created.createGain();
      rackGain.gain.setValueAtTime(0.024, created.currentTime);

      const rackFilter = created.createBiquadFilter();
      rackFilter.type = 'bandpass';
      rackFilter.frequency.setValueAtTime(PHASE_BED_FREQ_HZ[activePhase], created.currentTime);
      rackFilter.Q.setValueAtTime(0.8, created.currentTime);

      const rackLp = created.createBiquadFilter();
      rackLp.type = 'lowpass';
      rackLp.frequency.setValueAtTime(460, created.currentTime);

      rackFilter.connect(rackLp);
      rackLp.connect(rackGain);
      rackGain.connect(master);

      // Deterministic 2-second procedural airflow noise buffer (zero external files!)
      let noiseSource: AudioBufferSourceNode | null = null;
      if (typeof created.createBuffer === 'function' && typeof created.createBufferSource === 'function') {
        const sampleRate = Math.max(8000, Math.min(48000, created.sampleRate || 44100));
        const length = sampleRate * 2;
        const buf = created.createBuffer(1, length, sampleRate);
        const data = buf.getChannelData(0);
        let seed = 0x51a7c3d1;
        let lastOut = 0;
        for (let i = 0; i < length; i += 1) {
          seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
          const white = (seed / 0xffffffff) * 2 - 1;
          // Soft brownian smoothing for realistic datacenter airflow
          lastOut = (lastOut + 0.045 * white) / 1.045;
          data[i] = lastOut * 2.6;
        }
        // Smooth loop seam (last 256 samples crossfaded toward sample 0)
        const seam = Math.min(256, length >> 2);
        for (let i = 0; i < seam; i += 1) {
          const blend = i / seam;
          const tailIdx = length - seam + i;
          data[tailIdx] = data[tailIdx] * (1 - blend) + data[i] * blend;
        }
        noiseSource = created.createBufferSource();
        noiseSource.buffer = buf;
        noiseSource.loop = true;
        noiseSource.connect(rackFilter);
        noiseSource.start();
      }

      // Subtle low rack transformer harmonics (62 Hz + 124 Hz)
      const humGain = created.createGain();
      humGain.gain.setValueAtTime(0.0095, created.currentTime);
      humGain.connect(rackLp);

      const oscA = created.createOscillator();
      oscA.type = 'sine';
      oscA.frequency.setValueAtTime(62, created.currentTime);
      oscA.connect(humGain);
      oscA.start();

      const humSubGain = created.createGain();
      humSubGain.gain.setValueAtTime(0.004, created.currentTime);
      humSubGain.connect(rackLp);

      const oscB = created.createOscillator();
      oscB.type = 'triangle';
      oscB.frequency.setValueAtTime(124.2, created.currentTime);
      oscB.connect(humSubGain);
      oscB.start();

      ctx = created;
      masterGain = master;
      bedGain = rackGain;
      bedFilter = rackFilter;
      bedNoiseSource = noiseSource;
      bedHumOsc = oscA;
      bedHumSubOsc = oscB;
      return ctx;
    } catch {
      ctx = null;
      masterGain = null;
      bedGain = null;
      bedFilter = null;
      return null;
    }
  };

  const triggerTone = (
    ac: AudioContext,
    bus: GainNode,
    opts: {
      type: OscillatorType;
      freqStart: number;
      freqEnd?: number;
      startOffsetSec?: number;
      durationSec: number;
      peakGain: number;
      attackSec?: number;
      filterFreqHz?: number;
      filterQ?: number;
    },
  ) => {
    try {
      const t0 = ac.currentTime + (opts.startOffsetSec ?? 0);
      const tEnd = t0 + opts.durationSec;
      const attack = Math.min(opts.durationSec * 0.45, opts.attackSec ?? 0.006);

      const osc = ac.createOscillator();
      osc.type = opts.type;
      osc.frequency.setValueAtTime(opts.freqStart, t0);
      if (opts.freqEnd !== undefined && opts.freqEnd !== opts.freqStart) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.freqEnd), tEnd);
      }

      const env = ac.createGain();
      env.gain.setValueAtTime(0.0001, t0);
      env.gain.linearRampToValueAtTime(opts.peakGain, t0 + attack);
      env.gain.exponentialRampToValueAtTime(0.0001, tEnd);

      if (opts.filterFreqHz !== undefined) {
        const flt = ac.createBiquadFilter();
        flt.type = 'bandpass';
        flt.frequency.setValueAtTime(opts.filterFreqHz, t0);
        flt.Q.setValueAtTime(opts.filterQ ?? 3.5, t0);
        osc.connect(flt);
        flt.connect(env);
      } else {
        osc.connect(env);
      }

      env.connect(bus);
      osc.start(t0);
      osc.stop(tEnd + 0.015);
    } catch {
      // safe no-op
    }
  };

  const playSimdScanTick = (intensity: number = 1) => {
    if (isSilenced() || !ctx || !masterGain) return;
    const nowMs = safeNowMs();
    if (nowMs - lastTickMs < 45) return;
    lastTickMs = nowMs;

    const clamped = Math.max(0.25, Math.min(1.5, intensity));
    const baseFreq = 1480 + ((Math.floor(nowMs) % 5) * 140);
    triggerTone(ctx, masterGain, {
      type: 'triangle',
      freqStart: baseFreq,
      freqEnd: baseFreq * 1.42,
      durationSec: 0.024,
      peakGain: 0.03 * clamped,
      attackSec: 0.002,
      filterFreqHz: 2100,
      filterQ: 4.2,
    });
  };

  const playAnomalyPulse = (severity: 'watch' | 'critical' = 'critical') => {
    if (isSilenced() || !ctx || !masterGain) return;
    const nowMs = safeNowMs();
    if (nowMs - lastPulseMs < 140) return;
    lastPulseMs = nowMs;

    const gainScale = severity === 'critical' ? 1.0 : 0.72;
    // Primary alert ping
    triggerTone(ctx, masterGain, {
      type: 'triangle',
      freqStart: 698.46,
      freqEnd: 523.25,
      startOffsetSec: 0,
      durationSec: 0.14,
      peakGain: 0.048 * gainScale,
      attackSec: 0.006,
      filterFreqHz: 920,
      filterQ: 2.2,
    });
    // High sonar harmonic overtone
    triggerTone(ctx, masterGain, {
      type: 'sine',
      freqStart: 1396.91,
      freqEnd: 1046.5,
      startOffsetSec: 0.01,
      durationSec: 0.11,
      peakGain: 0.02 * gainScale,
      attackSec: 0.004,
    });
    // Secondary double-pulse echo
    triggerTone(ctx, masterGain, {
      type: 'triangle',
      freqStart: 783.99,
      freqEnd: 587.33,
      startOffsetSec: 0.135,
      durationSec: 0.16,
      peakGain: 0.036 * gainScale,
      attackSec: 0.006,
      filterFreqHz: 980,
      filterQ: 2.4,
    });
  };

  const playQueryCommit = () => {
    if (isSilenced() || !ctx || !masterGain) return;
    // Resonant major-9th crystalline commit chord (C5, E5, G5, D6)
    const notes = [523.25, 659.25, 783.99, 1174.66];
    for (let i = 0; i < notes.length; i += 1) {
      triggerTone(ctx, masterGain, {
        type: i === 0 ? 'triangle' : 'sine',
        freqStart: notes[i],
        startOffsetSec: i * 0.032,
        durationSec: 0.34 - i * 0.02,
        peakGain: 0.032 - i * 0.004,
        attackSec: 0.008,
      });
    }
  };

  const playPhaseTransition = (phase: LivingActivityPhaseId) => {
    activePhase = phase;
    if (isSilenced() || !ctx || !masterGain) return;

    try {
      if (bedFilter) {
        bedFilter.frequency.setTargetAtTime(PHASE_BED_FREQ_HZ[phase], ctx.currentTime, 0.14);
      }
      if (bedGain) {
        const targetBed =
          phase === 'anomaly_spike' ? 0.03 : phase === 'zorder_compact' ? 0.027 : 0.024;
        bedGain.gain.setTargetAtTime(targetBed, ctx.currentTime, 0.16);
      }
    } catch {
      // safe no-op
    }

    if (phase === 'stream_ingest') {
      // Ascending warm CDC pipeline shimmer + crisp packet tick
      triggerTone(ctx, masterGain, {
        type: 'sine',
        freqStart: 440,
        startOffsetSec: 0,
        durationSec: 0.24,
        peakGain: 0.028,
        attackSec: 0.008,
      });
      triggerTone(ctx, masterGain, {
        type: 'sine',
        freqStart: 659.25,
        startOffsetSec: 0.055,
        durationSec: 0.28,
        peakGain: 0.026,
        attackSec: 0.008,
      });
      playSimdScanTick(0.8);
    } else if (phase === 'zorder_compact') {
      // Rhythmic 3-step Parquet Z-Order row-group compaction lock cadence
      const triad = [587.33, 739.99, 880.0];
      for (let i = 0; i < triad.length; i += 1) {
        triggerTone(ctx, masterGain, {
          type: 'triangle',
          freqStart: triad[i],
          startOffsetSec: i * 0.048,
          durationSec: 0.19,
          peakGain: 0.028,
          attackSec: 0.005,
          filterFreqHz: 1200 + i * 260,
          filterQ: 2.2,
        });
      }
    } else if (phase === 'anomaly_spike') {
      playAnomalyPulse('critical');
    } else {
      // subms_query: rapid SIMD vectorized scan tick cascade + resonant query-commit chime
      const ticks = [1520, 1840, 2240];
      for (let i = 0; i < ticks.length; i += 1) {
        triggerTone(ctx, masterGain, {
          type: 'triangle',
          freqStart: ticks[i],
          freqEnd: ticks[i] * 1.28,
          startOffsetSec: i * 0.036,
          durationSec: 0.022,
          peakGain: 0.026,
          attackSec: 0.002,
          filterFreqHz: 2200,
          filterQ: 4.5,
        });
      }
      // Follow with resonant query-commit harmonic chime
      const chord = [523.25, 659.25, 783.99, 1046.5];
      for (let i = 0; i < chord.length; i += 1) {
        triggerTone(ctx, masterGain, {
          type: i === 0 ? 'triangle' : 'sine',
          freqStart: chord[i],
          startOffsetSec: 0.11 + i * 0.028,
          durationSec: 0.34,
          peakGain: 0.03 - i * 0.0035,
          attackSec: 0.008,
        });
      }
    }
  };

  const setPauseReason = (reason: AudioPauseReason, paused: boolean) => {
    if (disposed) return;
    if (pauseReasons[reason] === paused) return;
    pauseReasons[reason] = paused;
    applyGainAndPowerState();
  };

  const onVisibilityChange = () => {
    if (typeof document === 'undefined') return;
    setPauseReason('hidden', Boolean(document.hidden));
  };

  const onExternalBgPause = (ev: Event) => {
    const paused = resolveExternalBgPauseEvent((ev as CustomEvent).detail);
    setPauseReason('externalBg', paused);
  };

  if (bindWindowListeners) {
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibilityChange);
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('tvt:pause-bg-webgl', onExternalBgPause);
    }
  }

  const enable = (): boolean => {
    if (disposed) return false;
    const ac = ensureContext();
    if (!ac) {
      enabled = false;
      return false;
    }
    enabled = true;
    applyGainAndPowerState();
    // Subtle opt-in confirmation chime when unpaused
    if (!isSilenced()) {
      playQueryCommit();
    }
    return true;
  };

  const disable = () => {
    if (disposed) return;
    enabled = false;
    applyGainAndPowerState();
  };

  const toggle = (): boolean => {
    if (enabled) {
      disable();
      return false;
    }
    return enable();
  };

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    enabled = false;

    if (bindWindowListeners) {
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibilityChange);
      }
      if (typeof window !== 'undefined') {
        window.removeEventListener('tvt:pause-bg-webgl', onExternalBgPause);
      }
    }

    if (masterGain && ctx) {
      try {
        masterGain.gain.cancelScheduledValues(ctx.currentTime);
        masterGain.gain.setValueAtTime(0, ctx.currentTime);
      } catch {
        // ignore
      }
    }

    for (const src of [bedNoiseSource, bedHumOsc, bedHumSubOsc]) {
      if (src) {
        try {
          src.stop();
          src.disconnect();
        } catch {
          // ignore
        }
      }
    }
    bedNoiseSource = null;
    bedHumOsc = null;
    bedHumSubOsc = null;
    bedFilter = null;
    bedGain = null;
    masterGain = null;

    if (ctx) {
      const closing = ctx;
      ctx = null;
      try {
        if (typeof closing.close === 'function') {
          void Promise.resolve(closing.close()).catch(() => {});
        }
      } catch {
        // ignore
      }
    }
  };

  const getState = (): LakehouseAudioState => ({
    enabled,
    supported: ctor !== null,
    contextCreated: ctx !== null,
    silenced: isSilenced(),
    disposed,
    activePhase,
    pauseReasons: {
      hidden: pauseReasons.hidden,
      externalBg: pauseReasons.externalBg,
      stagePaused: pauseReasons.stagePaused,
    },
  });

  return {
    getState,
    isEnabled: () => enabled && !disposed,
    enable,
    disable,
    toggle,
    setPauseReason,
    playPhaseTransition,
    playSimdScanTick,
    playAnomalyPulse,
    playQueryCommit,
    dispose,
  };
}
