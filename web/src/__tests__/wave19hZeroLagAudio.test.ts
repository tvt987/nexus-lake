import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  createLakehouseAudioFoley,
  getSoundPillCopy,
} from '../engines/lakehouseAudioFoley';

const WEB_ROOT = path.resolve(__dirname, '..', '..');
const SRC_ROOT = path.resolve(WEB_ROOT, 'src');

function collectSourceFiles(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === '__tests__' || entry.name === 'node_modules' || entry.name === 'dist') {
        continue;
      }
      collectSourceFiles(full, out);
    } else if (/\.(ts|tsx|css)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

function createMockAudioContextClass() {
  const instances: Array<{
    state: AudioContextState;
    currentTime: number;
    sampleRate: number;
    oscillatorsStarted: number;
    oscillatorsStopped: number;
    buffersCreated: number;
    bufferSourcesStarted: number;
    bufferSourcesStopped: number;
    filtersCreated: number;
    suspendCalls: number;
    resumeCalls: number;
    closeCalls: number;
    masterGainTargets: number[];
  }> = [];

  class MockAudioContext {
    state: AudioContextState = 'running';
    currentTime = 1.0;
    sampleRate = 16000;
    destination = {};
    oscillatorsStarted = 0;
    oscillatorsStopped = 0;
    buffersCreated = 0;
    bufferSourcesStarted = 0;
    bufferSourcesStopped = 0;
    filtersCreated = 0;
    suspendCalls = 0;
    resumeCalls = 0;
    closeCalls = 0;
    masterGainTargets: number[] = [];
    private gainCount = 0;

    constructor() {
      instances.push(this);
    }

    createGain() {
      const isMaster = this.gainCount === 0;
      this.gainCount += 1;
      return {
        gain: {
          setValueAtTime: (val: number) => {
            if (isMaster) this.masterGainTargets.push(val);
          },
          setTargetAtTime: (val: number) => {
            if (isMaster) this.masterGainTargets.push(val);
          },
          linearRampToValueAtTime: () => {},
          exponentialRampToValueAtTime: () => {},
          cancelScheduledValues: () => {},
        },
        connect: () => {},
        disconnect: () => {},
      };
    }

    createBiquadFilter() {
      this.filtersCreated += 1;
      return {
        type: 'lowpass',
        frequency: { setValueAtTime: () => {}, setTargetAtTime: () => {} },
        Q: { setValueAtTime: () => {} },
        connect: () => {},
        disconnect: () => {},
      };
    }

    createOscillator() {
      return {
        type: 'sine',
        frequency: {
          setValueAtTime: () => {},
          exponentialRampToValueAtTime: () => {},
        },
        connect: () => {},
        disconnect: () => {},
        start: () => {
          this.oscillatorsStarted += 1;
        },
        stop: () => {
          this.oscillatorsStopped += 1;
        },
      };
    }

    createBuffer(_channels: number, length: number) {
      this.buffersCreated += 1;
      const arr = new Float32Array(length);
      return {
        getChannelData: () => arr,
      };
    }

    createBufferSource() {
      return {
        buffer: null,
        loop: false,
        connect: () => {},
        disconnect: () => {},
        start: () => {
          this.bufferSourcesStarted += 1;
        },
        stop: () => {
          this.bufferSourcesStopped += 1;
        },
      };
    }

    suspend() {
      this.suspendCalls += 1;
      this.state = 'suspended';
      return Promise.resolve();
    }

    resume() {
      this.resumeCalls += 1;
      this.state = 'running';
      return Promise.resolve();
    }

    close() {
      this.closeCalls += 1;
      this.state = 'closed';
      return Promise.resolve();
    }
  }

  return {
    MockAudioContext: MockAudioContext as unknown as new () => AudioContext,
    instances,
  };
}

describe('Wave 19H Zero-Lag Interaction Hardening, Lean T=0 Bundle & Procedural Web Audio Foley', () => {
  it('configures vite.config.ts modulePreload.resolveDependencies excluding lazy docs and heavy workbench chunks while keeping preload-helper & studioMotion in lightweight react chunk', () => {
    const viteCfg = fs.readFileSync(path.join(WEB_ROOT, 'vite.config.ts'), 'utf-8');
    expect(viteCfg).toContain('modulePreload');
    expect(viteCfg).toContain('resolveDependencies');
    expect(viteCfg).toContain("'project-docs'");
    expect(viteCfg).toContain("'workbench-deep'");
    expect(viteCfg).toContain("'vendor-duckdb'");
    expect(viteCfg).toContain("'vendor-arrow'");
    expect(viteCfg).toContain("'vendor-table'");
    expect(viteCfg).toContain('preload-helper');
    expect(viteCfg).toContain('/src/engine/studioMotion');
    expect(viteCfg).toContain('/src/engines/lakehouseAudioFoley');
  });

  it('hardens InteractiveOlapStage, WebGpuAnomalyCanvas, and App with startTransition, useDeferredValue, DPR clamping <= 2, tvt:pause-bg-webgl, and document.hidden', () => {
    const appSrc = fs.readFileSync(path.join(SRC_ROOT, 'App.tsx'), 'utf-8');
    const stageSrc = fs.readFileSync(
      path.join(SRC_ROOT, 'components', 'InteractiveOlapStage.tsx'),
      'utf-8',
    );
    const gpuCanvasSrc = fs.readFileSync(
      path.join(SRC_ROOT, 'components', 'WebGpuAnomalyCanvas.tsx'),
      'utf-8',
    );

    expect(appSrc).toContain('startTransition');

    expect(stageSrc).toContain('startTransition');
    expect(stageSrc).toContain('useDeferredValue');
    expect(stageSrc).toContain('tvt:pause-bg-webgl');
    expect(stageSrc).toContain('document.hidden');
    expect(stageSrc).toContain('Math.min(nativeDpr, 2.0)');
    expect(stageSrc).toContain('olap-sound-toggle');

    expect(gpuCanvasSrc).toContain('startTransition');
    expect(gpuCanvasSrc).toContain('useDeferredValue');
    expect(gpuCanvasSrc).toContain('tvt:pause-bg-webgl');
    expect(gpuCanvasSrc).toContain('document.hidden');
    expect(gpuCanvasSrc).toContain('Math.min(window.devicePixelRatio || 1, 2)');
  });

  it('enforces zero backdrop-filter, zero UI emojis, zero external audio assets, and zero unsafe DOM/code sinks across all production sources', () => {
    const files = [path.join(WEB_ROOT, 'index.html'), ...collectSourceFiles(SRC_ROOT)];
    const emojiRe = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
    const backdropRe = /backdrop-filter|backdrop-blur/i;
    const externalAudioRe = /\.(mp3|wav|ogg|m4a|flac)\b|new\s+Audio\s*\(/i;
    const unsafePatterns = [
      new RegExp(`${['dangerouslySet', 'InnerHTML'].join('')}\\s*=`, 'i'),
      new RegExp(`${['\\.inner', 'HTML'].join('')}\\s*=`, 'i'),
    ];

    expect(files.length).toBeGreaterThan(20);
    for (const filePath of files) {
      const content = fs.readFileSync(filePath, 'utf-8');
      const rel = path.relative(WEB_ROOT, filePath);
      expect(emojiRe.test(content), `Unexpected emoji in ${rel}`).toBe(false);
      expect(backdropRe.test(content), `Unexpected backdrop-filter in ${rel}`).toBe(false);
      expect(externalAudioRe.test(content), `Unexpected external audio in ${rel}`).toBe(false);
      for (const pat of unsafePatterns) {
        expect(pat.test(content), `Unexpected unsafe sink ${pat} in ${rel}`).toBe(false);
      }
    }
  });

  it('starts muted with ZERO AudioContext creation until explicit user opt-in and synthesizes full lakehouse foley palette once enabled', () => {
    const { MockAudioContext, instances } = createMockAudioContextClass();
    const foley = createLakehouseAudioFoley({
      audioContextCtor: MockAudioContext,
      bindWindowListeners: false,
    });

    // Strictly muted by default with 0 AudioContext created
    expect(foley.isEnabled()).toBe(false);
    expect(foley.getState().contextCreated).toBe(false);
    expect(foley.getState().silenced).toBe(true);
    expect(instances).toHaveLength(0);

    // Triggering cues while muted must NEVER allocate AudioContext
    foley.playPhaseTransition('anomaly_spike');
    foley.playSimdScanTick(1.0);
    foley.playAnomalyPulse('critical');
    foley.playQueryCommit();
    expect(instances).toHaveLength(0);

    // Explicit opt-in toggle creates AudioContext + quiet datacenter rack bed + confirmation chime
    expect(foley.toggle()).toBe(true);
    expect(foley.isEnabled()).toBe(true);
    expect(foley.getState().contextCreated).toBe(true);
    expect(foley.getState().silenced).toBe(false);
    expect(instances).toHaveLength(1);

    const ac = instances[0];
    expect(ac.buffersCreated).toBe(1);
    expect(ac.bufferSourcesStarted).toBe(1);
    expect(ac.filtersCreated).toBeGreaterThanOrEqual(2);
    const oscBefore = ac.oscillatorsStarted;

    // Exercise all 4 choreography phase transitions + discrete OLAP cues
    foley.playPhaseTransition('stream_ingest');
    foley.playPhaseTransition('zorder_compact');
    foley.playPhaseTransition('anomaly_spike');
    foley.playPhaseTransition('subms_query');
    foley.playQueryCommit();
    expect(ac.oscillatorsStarted).toBeGreaterThan(oscBefore + 10);

    // Toggle OFF mutes & suspends AudioContext cleanly
    expect(foley.toggle()).toBe(false);
    expect(foley.isEnabled()).toBe(false);
    expect(foley.getState().silenced).toBe(true);
    expect(ac.suspendCalls).toBeGreaterThanOrEqual(1);
    expect(ac.masterGainTargets.at(-1)).toBe(0);

    foley.dispose();
    expect(foley.getState().disposed).toBe(true);
    expect(ac.bufferSourcesStopped).toBe(1);
    expect(ac.closeCalls).toBe(1);
  });

  it('auto-silences immediately on tvt:pause-bg-webgl (Docs drawer), document.hidden, and stage pause, then resumes cleanly', () => {
    const { MockAudioContext, instances } = createMockAudioContextClass();
    const foley = createLakehouseAudioFoley({
      audioContextCtor: MockAudioContext,
      bindWindowListeners: true,
    });

    expect(foley.enable()).toBe(true);
    const ac = instances[0];
    expect(foley.getState().silenced).toBe(false);

    // 1. Docs drawer dispatches tvt:pause-bg-webgl { paused: true }
    window.dispatchEvent(new CustomEvent('tvt:pause-bg-webgl', { detail: { paused: true } }));
    expect(foley.getState().pauseReasons.externalBg).toBe(true);
    expect(foley.getState().silenced).toBe(true);
    expect(ac.state).toBe('suspended');

    // Closing Docs drawer restores audio cleanly
    window.dispatchEvent(new CustomEvent('tvt:pause-bg-webgl', { detail: { paused: false } }));
    expect(foley.getState().pauseReasons.externalBg).toBe(false);
    expect(foley.getState().silenced).toBe(false);
    expect(ac.state).toBe('running');

    // 2. Tab hidden via visibilitychange auto-silences immediately
    const hiddenSpy = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(foley.getState().pauseReasons.hidden).toBe(true);
    expect(foley.getState().silenced).toBe(true);
    expect(ac.state).toBe('suspended');

    // Stage pause + tab visible still keeps audio silenced until stage unpauses
    foley.setPauseReason('stagePaused', true);
    hiddenSpy.mockReturnValue(false);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(foley.getState().pauseReasons.hidden).toBe(false);
    expect(foley.getState().silenced).toBe(true);

    foley.setPauseReason('stagePaused', false);
    expect(foley.getState().silenced).toBe(false);
    expect(ac.state).toBe('running');

    hiddenSpy.mockRestore();
    foley.dispose();
  });

  it('falls back safely as a zero-throw no-op when AudioContext is absent or throws', () => {
    const missing = createLakehouseAudioFoley({
      audioContextCtor: null,
      bindWindowListeners: false,
    });
    expect(missing.getState().supported).toBe(false);
    expect(missing.enable()).toBe(false);
    expect(missing.toggle()).toBe(false);
    expect(() => {
      missing.playPhaseTransition('subms_query');
      missing.playSimdScanTick(1.0);
      missing.playAnomalyPulse('watch');
      missing.playQueryCommit();
      missing.setPauseReason('externalBg', true);
      missing.dispose();
    }).not.toThrow();

    const ThrowingCtor = function ThrowingAudioContext() {
      throw new Error('AudioContext blocked by policy');
    } as unknown as new () => AudioContext;
    const blocked = createLakehouseAudioFoley({
      audioContextCtor: ThrowingCtor,
      bindWindowListeners: false,
    });
    expect(blocked.enable()).toBe(false);
    expect(blocked.isEnabled()).toBe(false);
    blocked.dispose();
  });

  it('provides clean bilingual EN/VI Sound pill labels with zero emojis', () => {
    const emojiRe = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
    const enOff = getSoundPillCopy('en', false);
    const enOn = getSoundPillCopy('en', true);
    const viOff = getSoundPillCopy('vi', false);
    const viOn = getSoundPillCopy('vi', true);

    expect(enOff.label).toBe('Sound: OFF');
    expect(enOn.label).toBe('Sound: ON');
    expect(viOff.label).toBe('Âm Thanh: TẮT');
    expect(viOn.label).toBe('Âm Thanh: BẬT');

    for (const c of [enOff, enOn, viOff, viOn]) {
      expect(emojiRe.test(`${c.label} ${c.ariaLabel} ${c.title}`)).toBe(false);
    }
  });
});
