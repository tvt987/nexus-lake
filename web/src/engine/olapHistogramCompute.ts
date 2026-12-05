/**
 * TVT Wave 12 Track 1B — Dual-Tier WebGPU WGSL 500K-Row OLAP Histogram Compute
 * + Exact Math.fround CPU-Vector Fallback (`olapHistogramCompute.ts`).
 *
 * Strictly event-driven (NEVER invoked inside requestAnimationFrame).
 * Guards NaN / +-Infinity cells and negative-to-u32 wrap traps (clamp BEFORE >>> 0).
 */

import { NEXUS_OLAP_BIN_WGSL } from './wgslShaders';

export interface ComputeBackendDetection {
  readonly backend: 'webgpu' | 'webgl2-fallback';
  readonly adapterLabel: string;
  readonly reason: string;
}

export interface OlapHistogramComputeResult {
  readonly bins: Uint32Array;
  readonly binCount: number;
  readonly totalBinned: number;
  readonly droppedNonFinite: number;
  readonly minVal: number;
  readonly maxVal: number;
  readonly zScoreMean: number;
  readonly zScoreStd: number;
  readonly anomalyThresholdVal: number;
  readonly anomalyRowCount: number;
  readonly backend: 'webgpu' | 'cpu-vector';
  readonly badgeLabel: string;
  readonly computeMs: number;
}

const f32 = Math.fround;

export function clampFinite(v: unknown, fallback: number, lo: number, hi: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * Clamp to [lo, hi] BEFORE unsigned shift so negative numbers NEVER wrap to 4294967295!
 */
export function clampUint(v: unknown, fallback: number, lo: number, hi: number): number {
  return Math.trunc(clampFinite(v, fallback, lo, hi)) >>> 0;
}

/**
 * Packs 16-byte aligned OlapBinUniforms matching NEXUS_OLAP_BIN_WGSL:
 *  0: minVal (f32)
 *  4: invBinWidth (f32)
 *  8: binCount (u32)
 * 12: recordCount (u32)
 */
export function packOlapBinUniforms(
  outBuf: ArrayBuffer,
  minVal: number,
  maxVal: number,
  binCount: number,
  recordCount: number,
): ArrayBuffer {
  const lo = clampFinite(minVal, 0, -1e9, 1e9);
  const hiRaw = clampFinite(maxVal, lo + 1, -1e9, 1e9);
  const hi = hiRaw > lo ? hiRaw : lo + 1e-6;
  const safeBins = clampUint(binCount, 64, 0, 1024);
  const safeRows = clampUint(recordCount, 0, 0, 500_000);
  const f32View = new Float32Array(outBuf);
  const u32View = new Uint32Array(outBuf);
  f32View[0] = f32(lo);
  f32View[1] = f32(safeBins / Math.max(1e-6, hi - lo));
  u32View[2] = safeBins;
  u32View[3] = safeRows;
  return outBuf;
}

/**
 * Strips NaN / +-Infinity cells before binning so sum(bins) + droppedNonFinite === raw.length.
 */
export function sanitizeFiniteFloat32Rows(raw: Float32Array): {
  clean: Float32Array;
  droppedNonFinite: number;
} {
  const clean = new Float32Array(raw.length);
  let n = 0;
  for (let i = 0; i < raw.length; i += 1) {
    const v = raw[i];
    if (Number.isFinite(v)) {
      clean[n++] = v;
    }
  }
  return { clean: clean.subarray(0, n), droppedNonFinite: raw.length - n };
}

/**
 * Exact Math.fround CPU mirror of NEXUS_OLAP_BIN_WGSL.
 * Guarantees sum(bins) === rows.length for finite Float32Array inputs.
 */
export function runOlapHistogramCpu(
  rows: Float32Array,
  u: { minVal: number; invBinWidth: number; binCount: number },
): Uint32Array {
  const safeBinCount = clampUint(u.binCount, 0, 0, 1024);
  if (safeBinCount <= 0) return new Uint32Array(0);
  const bins = new Uint32Array(safeBinCount);
  const maxBin = safeBinCount - 1;
  const minF = f32(clampFinite(u.minVal, 0, -1e9, 1e9));
  const invW = f32(clampFinite(u.invBinWidth, 1, 0, 1e9));
  for (let i = 0; i < rows.length; i += 1) {
    const scaled = Math.floor(f32(f32(rows[i] - minF) * invW));
    const clamped = scaled < 0 ? 0 : scaled > maxBin ? maxBin : scaled;
    bins[clamped] += 1;
  }
  return bins;
}

/**
 * Non-blocking WebGPU compute detection. Degrades cleanly with zero throws/warnings on SwiftShader/SSR.
 */
export async function detectComputeBackend(
  navOverride?: { gpu?: { requestAdapter?: () => Promise<{ name?: string } | null> } } | null,
): Promise<ComputeBackendDetection> {
  const nav =
    navOverride !== undefined
      ? navOverride
      : typeof globalThis !== 'undefined'
        ? ((globalThis as unknown as {
            navigator?: { gpu?: { requestAdapter?: () => Promise<{ name?: string } | null> } };
          }).navigator ?? null)
        : null;

  if (!nav || !nav.gpu || typeof nav.gpu.requestAdapter !== 'function') {
    return {
      backend: 'webgl2-fallback',
      adapterLabel: 'CPU-Vector Deterministic Tier',
      reason: 'navigator.gpu unavailable',
    };
  }

  try {
    const adapter = await nav.gpu.requestAdapter();
    if (!adapter) {
      return {
        backend: 'webgl2-fallback',
        adapterLabel: 'CPU-Vector Deterministic Tier',
        reason: 'requestAdapter returned null',
      };
    }
    return {
      backend: 'webgpu',
      adapterLabel:
        typeof adapter.name === 'string' && adapter.name ? adapter.name : 'WebGPU Hardware Adapter',
      reason: 'hardware WebGPU active',
    };
  } catch {
    return {
      backend: 'webgl2-fallback',
      adapterLabel: 'CPU-Vector Deterministic Tier',
      reason: 'requestAdapter threw gracefully caught error',
    };
  }
}

/**
 * Synthesizes a deterministic 500,000-row columnar latency Float32Array via SplitMix32
 * matching the exact 4-stratum retail settlement distribution (8ms..995ms).
 */
export function buildDeterministic500kColumn(rowCount = 500_000, seed = 20261205): Float32Array {
  const safeCount = clampUint(rowCount, 500_000, 1, 500_000);
  const out = new Float32Array(safeCount);
  let state = seed >>> 0;

  const nextU32 = () => {
    state = (state + 0x9e3779b9) >>> 0;
    let z = state;
    z = Math.imul(z ^ (z >>> 16), 0x85ebca6b) >>> 0;
    z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35) >>> 0;
    return (z ^ (z >>> 16)) >>> 0;
  };

  const scale = 1 / 4294967296;
  for (let i = 0; i < safeCount; i += 1) {
    const r0 = nextU32() * scale;
    const r1 = nextU32() * scale;
    const r2 = nextU32() * scale;
    let lat: number;
    if (r0 < 0.056) {
      // High-latency whale anomalies
      lat = 480 + (r1 + r2) * 245;
    } else if (r0 < 0.088) {
      // Voucher bot bursts
      lat = 445 + (r1 + r2) * 180;
    } else if (r0 < 0.245) {
      // Mid-latency watch corridor
      lat = 155 + (r1 + r2) * 145;
    } else {
      // Nominal low-latency core
      lat = 18 + r1 * r2 * 195 + r1 * 32;
    }
    out[i] = f32(lat < 0 ? 0 : lat > 1000 ? 1000 : lat);
  }
  return out;
}

/**
 * Optional hardware WebGPU 500K-row atomic histogram executor.
 * Returns null cleanly if WebGPU device or mapAsync is unavailable so CPU-Vector takes over.
 */
async function tryWebGpuOlapHistogram(
  cleanRows: Float32Array,
  uniformBuf: ArrayBuffer,
  binCount: number,
): Promise<Uint32Array | null> {
  const nav = (globalThis as unknown as { navigator?: { gpu?: any } }).navigator;
  const gpu = nav?.gpu;
  const GPUBufferUsage = (globalThis as unknown as { GPUBufferUsage?: any }).GPUBufferUsage;
  const GPUMapMode = (globalThis as unknown as { GPUMapMode?: any }).GPUMapMode;
  if (!gpu || !GPUBufferUsage || !GPUMapMode || binCount <= 0 || cleanRows.length === 0) {
    return null;
  }

  let device: any = null;
  let uBuf: any = null;
  let rowsBuf: any = null;
  let binsBuf: any = null;
  let readBuf: any = null;

  try {
    const adapter = await gpu.requestAdapter({ powerPreference: 'high-performance' });
    if (!adapter) return null;
    device = await adapter.requestDevice();

    const module = device.createShaderModule({ code: NEXUS_OLAP_BIN_WGSL });
    const pipeline = device.createComputePipeline({
      layout: 'auto',
      compute: { module, entryPoint: 'main' },
    });

    uBuf = device.createBuffer({
      size: 16,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    rowsBuf = device.createBuffer({
      size: cleanRows.byteLength,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
    binsBuf = device.createBuffer({
      size: binCount * 4,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST,
    });
    readBuf = device.createBuffer({
      size: binCount * 4,
      usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
    });

    device.queue.writeBuffer(uBuf, 0, uniformBuf);
    device.queue.writeBuffer(rowsBuf, 0, cleanRows);

    const bindGroup = device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: uBuf } },
        { binding: 1, resource: { buffer: rowsBuf } },
        { binding: 2, resource: { buffer: binsBuf } },
      ],
    });

    const encoder = device.createCommandEncoder();
    encoder.clearBuffer(binsBuf);
    const pass = encoder.beginComputePass();
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, bindGroup);
    pass.dispatchWorkgroups(Math.ceil(cleanRows.length / 256));
    pass.end();
    encoder.copyBufferToBuffer(binsBuf, 0, readBuf, 0, binCount * 4);
    device.queue.submit([encoder.finish()]);

    await readBuf.mapAsync(GPUMapMode.READ);
    const copy = new Uint32Array(readBuf.getMappedRange().slice(0));
    readBuf.unmap();
    return copy;
  } catch {
    return null;
  } finally {
    try {
      uBuf?.destroy?.();
      rowsBuf?.destroy?.();
      binsBuf?.destroy?.();
      readBuf?.destroy?.();
      device?.destroy?.();
    } catch {
      // ignore cleanup errors
    }
  }
}

/**
 * Event-driven dual-tier 500K-row OLAP Histogram + Z-Score Anomaly Summary.
 * Computes exact conservation sum(bins) === clean.length and switches cleanly
 * between WebGPU WGSL ('WebGPU · 500K OLAP') and CPU-Vector ('CPU-Vector · 500K').
 */
export async function computeOlapHistogram500k(
  rawRows: Float32Array,
  options?: {
    minVal?: number;
    maxVal?: number;
    binCount?: number;
    zThreshold?: number;
    preferWebGpu?: boolean;
  },
): Promise<OlapHistogramComputeResult> {
  const t0 = performance.now();
  const minVal = clampFinite(options?.minVal, 0, -1e9, 1e9);
  const maxValRaw = clampFinite(options?.maxVal, 1000, -1e9, 1e9);
  const maxVal = maxValRaw > minVal ? maxValRaw : minVal + 1;
  const binCount = clampUint(options?.binCount, 64, 1, 1024);
  const zThreshold = clampFinite(options?.zThreshold, 2.5, 0.5, 6.0);

  const { clean, droppedNonFinite } = sanitizeFiniteFloat32Rows(rawRows);
  const uniformBuf = packOlapBinUniforms(new ArrayBuffer(16), minVal, maxVal, binCount, clean.length);
  const f32U = new Float32Array(uniformBuf);
  const invBinWidth = f32U[1];

  let bins: Uint32Array | null = null;
  let backend: 'webgpu' | 'cpu-vector' = 'cpu-vector';

  if (options?.preferWebGpu !== false) {
    bins = await tryWebGpuOlapHistogram(clean, uniformBuf, binCount);
    if (bins) {
      backend = 'webgpu';
    }
  }

  if (!bins) {
    bins = runOlapHistogramCpu(clean, { minVal: f32U[0], invBinWidth, binCount });
    backend = 'cpu-vector';
  }

  // Exact population mean/std & Z-score anomaly count over finite rows
  let sum = 0;
  for (let i = 0; i < clean.length; i += 1) sum += clean[i];
  const mean = clean.length > 0 ? sum / clean.length : 0;
  let sqDiff = 0;
  for (let i = 0; i < clean.length; i += 1) {
    const d = clean[i] - mean;
    sqDiff += d * d;
  }
  const std = clean.length > 0 ? Math.sqrt(sqDiff / clean.length) : 0;
  const anomalyThresholdVal = std > 0 ? mean + zThreshold * std : maxVal;

  let anomalyRowCount = 0;
  if (std > 0) {
    for (let i = 0; i < clean.length; i += 1) {
      if ((clean[i] - mean) / std >= zThreshold) anomalyRowCount += 1;
    }
  }

  let totalBinned = 0;
  for (let b = 0; b < bins.length; b += 1) totalBinned += bins[b];

  const rowK = clean.length >= 1000 ? `${Math.round(clean.length / 1000)}K` : String(clean.length);
  const badgeLabel =
    backend === 'webgpu' ? `WebGPU · ${rowK} OLAP` : `CPU-Vector · ${rowK}`;

  return {
    bins,
    binCount,
    totalBinned,
    droppedNonFinite,
    minVal,
    maxVal,
    zScoreMean: Number(mean.toFixed(3)),
    zScoreStd: Number(std.toFixed(3)),
    anomalyThresholdVal: Number(anomalyThresholdVal.toFixed(2)),
    anomalyRowCount,
    backend,
    badgeLabel,
    computeMs: Number(Math.max(0.1, performance.now() - t0).toFixed(2)),
  };
}
