import { describe, expect, it } from 'vitest';
import {
  ANOMALY_COMPUTE_MANIFEST,
  ANOMALY_COMPUTE_WGSL,
  NEXUS_OLAP_BIN_MANIFEST,
  NEXUS_OLAP_BIN_WGSL,
  NEXUS_WGSL_MANIFESTS,
} from '../engine/wgslShaders';
import { validateWgslKernelContract } from '../engine/wgslContractValidator';
import {
  buildDeterministic500kColumn,
  clampFinite,
  clampUint,
  computeOlapHistogram500k,
  detectComputeBackend,
  packOlapBinUniforms,
  runOlapHistogramCpu,
  sanitizeFiniteFloat32Rows,
} from '../engine/olapHistogramCompute';
import { createUnifiedPerfClock, MAX_DISPLAY_FPS } from '../engine/studioMotion';

describe('Wave 12 Static WGSL Kernel Contracts (nexus-lake)', () => {
  it('validates ANOMALY_COMPUTE_MANIFEST (32B FilterUniforms, 4 bindings, @workgroup_size(256))', () => {
    const res = validateWgslKernelContract(ANOMALY_COMPUTE_MANIFEST);
    expect(res.valid).toBe(true);
    expect(res.errors).toEqual([]);
    expect(res.workgroupSize).toBe(256);
    expect(res.bindingsFound).toHaveLength(4);
    const uniformStruct = res.structs.find((s) => s.name === 'FilterUniforms');
    expect(uniformStruct?.byteSize).toBe(32);
  });

  it('validates NEXUS_OLAP_BIN_MANIFEST (16B OlapBinUniforms, 3 bindings, @workgroup_size(256))', () => {
    const res = validateWgslKernelContract(NEXUS_OLAP_BIN_MANIFEST);
    expect(res.valid).toBe(true);
    expect(res.errors).toEqual([]);
    expect(res.workgroupSize).toBe(256);
    expect(res.bindingsFound).toHaveLength(3);
    const uniformStruct = res.structs.find((s) => s.name === 'OlapBinUniforms');
    expect(uniformStruct?.byteSize).toBe(16);
    expect(NEXUS_OLAP_BIN_WGSL).toContain('u.binCount == 0u');
    expect(NEXUS_OLAP_BIN_WGSL).toContain('atomicAdd(&bins[clamped], 1u)');
  });

  it('validates every manifest in NEXUS_WGSL_MANIFESTS without error', () => {
    expect(NEXUS_WGSL_MANIFESTS).toHaveLength(2);
    for (const m of NEXUS_WGSL_MANIFESTS) {
      const res = validateWgslKernelContract(m);
      expect(res.valid).toBe(true);
      expect(res.errors).toHaveLength(0);
    }
  });

  it('rejects vec3<f32> alignment hazard inside uniform structs', () => {
    const mutated = {
      ...NEXUS_OLAP_BIN_MANIFEST,
      wgslSource: NEXUS_OLAP_BIN_WGSL.replace('minVal: f32,', 'badVec: vec3<f32>,'),
    };
    const res = validateWgslKernelContract(mutated);
    expect(res.valid).toBe(false);
    expect(res.errors.some((e) => e.startsWith('UNIFORM_VEC3_ALIGNMENT_HAZARD'))).toBe(true);
  });

  it('rejects forbidden f64 types in WGSL', () => {
    const mutated = {
      ...NEXUS_OLAP_BIN_MANIFEST,
      wgslSource: NEXUS_OLAP_BIN_WGSL.replace('minVal: f32,', 'minVal: f64,'),
    };
    const res = validateWgslKernelContract(mutated);
    expect(res.valid).toBe(false);
    expect(res.errors.includes('ILLEGAL_F64_TYPE_IN_WGSL')).toBe(true);
  });

  it('rejects unbounded while (true) loops in WGSL', () => {
    const mutated = {
      ...NEXUS_OLAP_BIN_MANIFEST,
      wgslSource: NEXUS_OLAP_BIN_WGSL.replace(
        'atomicAdd(&bins[clamped], 1u);',
        'while (true) { atomicAdd(&bins[clamped], 1u); }',
      ),
    };
    const res = validateWgslKernelContract(mutated);
    expect(res.valid).toBe(false);
    expect(res.errors.includes('ILLEGAL_INFINITE_WHILE_TRUE')).toBe(true);
  });

  it('rejects dynamic eval() tokens in shader source', () => {
    const mutated = {
      ...ANOMALY_COMPUTE_MANIFEST,
      wgslSource: `${ANOMALY_COMPUTE_WGSL}\nfn bad() { eval(0); }`,
    };
    const res = validateWgslKernelContract(mutated);
    expect(res.valid).toBe(false);
    expect(res.errors.includes('ILLEGAL_EVAL_CALL')).toBe(true);
  });

  it('rejects invalid workgroup_size (32) against manifest contract', () => {
    const mutated = {
      ...NEXUS_OLAP_BIN_MANIFEST,
      wgslSource: NEXUS_OLAP_BIN_WGSL.replace('@workgroup_size(256)', '@workgroup_size(32)'),
    };
    const res = validateWgslKernelContract(mutated);
    expect(res.valid).toBe(false);
    expect(res.errors.some((e) => e.startsWith('INVALID_WORKGROUP_SIZE_32'))).toBe(true);
  });

  it('rejects missing @group/@binding declarations', () => {
    const mutated = {
      ...NEXUS_OLAP_BIN_MANIFEST,
      wgslSource: NEXUS_OLAP_BIN_WGSL.replace(
        '@group(0) @binding(2) var<storage, read_write> bins: array<atomic<u32>>;',
        '',
      ),
    };
    const res = validateWgslKernelContract(mutated);
    expect(res.valid).toBe(false);
    expect(res.errors.some((e) => e.startsWith('MISSING_OR_MISMATCHED_BINDING_G0_B2'))).toBe(true);
  });

  it('rejects non-16-byte-aligned uniform struct mutations', () => {
    const mutated = {
      ...NEXUS_OLAP_BIN_MANIFEST,
      wgslSource: NEXUS_OLAP_BIN_WGSL.replace(
        'recordCount: u32,',
        'recordCount: u32,\n  extraPad: f32,',
      ),
    };
    const res = validateWgslKernelContract(mutated);
    expect(res.valid).toBe(false);
    expect(res.errors.some((e) => e.startsWith('UNIFORM_NOT_16BYTE_ALIGNED_'))).toBe(true);
    expect(res.errors.some((e) => e.startsWith('UNIFORM_SIZE_MISMATCH_'))).toBe(true);
  });

  it('rejects unbalanced WGSL braces', () => {
    const mutated = {
      ...NEXUS_OLAP_BIN_MANIFEST,
      wgslSource: `${NEXUS_OLAP_BIN_WGSL}\n}`,
    };
    const res = validateWgslKernelContract(mutated);
    expect(res.valid).toBe(false);
    expect(res.errors.some((e) => e.startsWith('UNBALANCED_'))).toBe(true);
  });
});

describe('Wave 12 Track 1B Uniform Clamping, NaN Sanitizer & Dual-Tier Compute', () => {
  it('guards negative u32 wrap traps by clamping BEFORE unsigned shift', () => {
    expect(clampUint(-1, 64, 0, 1024)).toBe(0);
    expect(clampUint(-50, 0, 0, 500_000)).toBe(0);
    expect(clampUint(Number.NaN, 64, 0, 1024)).toBe(64);
    expect(clampUint(Number.POSITIVE_INFINITY, 64, 0, 1024)).toBe(64);
    expect(clampFinite(Number.NaN, 12.5, 0, 100)).toBe(12.5);

    const buf = packOlapBinUniforms(new ArrayBuffer(16), 0, 1000, -1, -50);
    const u32 = new Uint32Array(buf);
    expect(u32[2]).toBe(0); // NEVER 4294967295!
    expect(u32[3]).toBe(0); // NEVER 4294967246!
  });

  it('guards NaN/Infinity bounds and zero-width intervals in packOlapBinUniforms', () => {
    const buf = packOlapBinUniforms(
      new ArrayBuffer(16),
      Number.NaN,
      Number.POSITIVE_INFINITY,
      64,
      500_000,
    );
    const f32 = new Float32Array(buf);
    const u32 = new Uint32Array(buf);
    expect(Number.isFinite(f32[0])).toBe(true);
    expect(Number.isFinite(f32[1])).toBe(true);
    expect(f32[1]).toBeGreaterThan(0);
    expect(u32[2]).toBe(64);
    expect(u32[3]).toBe(500_000);

    const zeroSpan = packOlapBinUniforms(new ArrayBuffer(16), 42, 42, 64, 10);
    const fZero = new Float32Array(zeroSpan);
    expect(Number.isFinite(fZero[1])).toBe(true);
    expect(fZero[1]).toBeGreaterThan(0);
  });

  it('sanitizes NaN and +-Infinity cells with exact row conservation', () => {
    const raw = new Float32Array([10, Number.NaN, 250, Number.POSITIVE_INFINITY, -Infinity, 999]);
    const { clean, droppedNonFinite } = sanitizeFiniteFloat32Rows(raw);
    expect(droppedNonFinite).toBe(3);
    expect(clean.length).toBe(3);
    expect(clean.length + droppedNonFinite).toBe(raw.length);
    expect(Array.from(clean)).toEqual([10, 250, 999]);
  });

  it('returns empty Uint32Array for binCount=0 and clamps out-of-range values safely', () => {
    const empty = runOlapHistogramCpu(new Float32Array([10, 20]), {
      minVal: 0,
      invBinWidth: 1,
      binCount: 0,
    });
    expect(empty.length).toBe(0);

    const clamped = runOlapHistogramCpu(new Float32Array([-500, 0, 500, 1000, 9999]), {
      minVal: 0,
      invBinWidth: 64 / 1000,
      binCount: 64,
    });
    const total = clamped.reduce((a, b) => a + b, 0);
    expect(total).toBe(5);
    expect(clamped[0]).toBe(2); // -500 and 0 both clamp into bin 0
    expect(clamped[63]).toBe(2); // 1000 and 9999 both clamp into bin 63
  });

  it('detectComputeBackend degrades gracefully on missing/null/throwing navigator.gpu and detects WebGPU', async () => {
    const noNav = await detectComputeBackend(null);
    expect(noNav.backend).toBe('webgl2-fallback');

    const nullAdapter = await detectComputeBackend({
      gpu: { requestAdapter: async () => null },
    });
    expect(nullAdapter.backend).toBe('webgl2-fallback');

    const throwingAdapter = await detectComputeBackend({
      gpu: {
        requestAdapter: async () => {
          throw new Error('SwiftShader blocklist');
        },
      },
    });
    expect(throwingAdapter.backend).toBe('webgl2-fallback');

    const realGpu = await detectComputeBackend({
      gpu: { requestAdapter: async () => ({ name: 'WebGPU Mock RTX' }) },
    });
    expect(realGpu.backend).toBe('webgpu');
    expect(realGpu.adapterLabel).toBe('WebGPU Mock RTX');
  });

  it('computes 500,000-row OLAP histogram with exact conservation and clean CPU-Vector badge', async () => {
    const col = buildDeterministic500kColumn(500_000, 20261205);
    const res = await computeOlapHistogram500k(col, {
      minVal: 0,
      maxVal: 1000,
      binCount: 64,
      zThreshold: 2.5,
      preferWebGpu: false,
    });
    expect(res.totalBinned).toBe(500_000);
    expect(res.droppedNonFinite).toBe(0);
    expect(res.bins.length).toBe(64);
    expect(res.backend).toBe('cpu-vector');
    expect(res.badgeLabel).toBe('CPU-Vector · 500K');
    expect(res.anomalyRowCount).toBeGreaterThan(20_000);
    expect(res.anomalyRowCount).toBeLessThan(60_000);
  });

  it('enforces Rule 14 UnifiedPerfClock warmup skip (skipFirstN=3) and <= 60 FPS ceiling', () => {
    expect(MAX_DISPLAY_FPS).toBe(60);
    const clock = createUnifiedPerfClock({ skipFirstN: 3, isSoftware: true, emitIntervalMs: 500 });
    // First 3 frames simulate cold JIT shader compilation spikes (250ms each) — MUST be ignored!
    expect(clock.recordWork(100, 250)).toBeNull();
    expect(clock.recordWork(350, 220)).toBeNull();
    expect(clock.recordWork(570, 200)).toBeNull();
    // Subsequent fast work frames (2.4ms) -> reported FPS MUST be clamped <= 60 and carry "| SW"!
    const firstEmit = clock.recordWork(600, 2.4);
    expect(firstEmit).not.toBeNull();
    expect(firstEmit!.fps).toBe(60);
    expect(firstEmit!.frameTimeMs).toBeLessThan(5);
    expect(firstEmit!.label).toMatch(/^60 FPS · \d+\.\dms \| SW$/);

    const sample = clock.recordWork(1150, 2.6);
    expect(sample).not.toBeNull();
    expect(sample!.fps).toBe(60);
    expect(sample!.frameTimeMs).toBeLessThan(5);
    expect(sample!.fps).toBeLessThanOrEqual(Math.min(60, Math.ceil(1000 / sample!.frameTimeMs) + 2));
  });
});
