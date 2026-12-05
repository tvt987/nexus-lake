/**
 * Real WebGPU WGSL Compute + Render Shaders for Nexus Lake 100K-500K OLAP Engine.
 * Includes:
 *  - ANOMALY_COMPUTE_WGSL  (@workgroup_size(256), FilterUniforms 32B, 4 bindings)
 *  - ANOMALY_RENDER_WGSL   (instanced quad point-cloud vertex + fragment shader)
 *  - NEXUS_OLAP_BIN_WGSL   (@workgroup_size(256), OlapBinUniforms 16B, 3 bindings, 500K-row atomic histogram)
 */

export interface WgslBindingContract {
  readonly group: number;
  readonly binding: number;
  readonly addressSpace: 'uniform' | 'storage_read' | 'storage_read_write';
  readonly name: string;
}

export interface ComputeKernelManifest {
  readonly id: string;
  readonly maxParticlesOrRows: number;
  readonly workgroupSize: 64 | 128 | 256;
  readonly uniformStructName: string;
  readonly expectedUniformBytes: number;
  readonly expectedBindings: readonly WgslBindingContract[];
  readonly wgslSource: string;
}

export const ANOMALY_COMPUTE_WGSL = /* wgsl */ `
struct FilterUniforms {
  riskThreshold : f32,
  regionMask    : u32,
  minTimeNorm   : f32,
  yAxisMode     : u32, // 0 = risk_score, 1 = latency_ms
  pointCount    : u32,
  pointSizePx   : f32,
  viewportW     : f32,
  viewportH     : f32,
};

struct RawPoint {
  xNorm      : f32,
  riskScore  : f32,
  latNorm    : f32,
  regionIdx  : f32,
  timeNorm   : f32,
  isAnomaly  : f32,
};

struct FilteredPoint {
  clipX      : f32,
  clipY      : f32,
  risk       : f32,
  visible    : f32,
};

struct TelemetryCounters {
  visibleCount : atomic<u32>,
  anomalyCount : atomic<u32>,
};

@group(0) @binding(0) var<uniform> u : FilterUniforms;
@group(0) @binding(1) var<storage, read> inputPoints : array<RawPoint>;
@group(0) @binding(2) var<storage, read_write> outputPoints : array<FilteredPoint>;
@group(0) @binding(3) var<storage, read_write> counters : TelemetryCounters;

@compute @workgroup_size(256)
fn cs_filter_anomalies(@builtin(global_invocation_id) gid : vec3<u32>) {
  let idx = gid.x;
  if (idx >= u.pointCount) {
    return;
  }

  let pt = inputPoints[idx];
  let rBit = 1u << u32(pt.regionIdx);
  let regionPass = (u.regionMask & rBit) != 0u;
  let timePass = pt.timeNorm >= u.minTimeNorm;
  let riskPass = pt.riskScore >= u.riskThreshold;

  if (regionPass && timePass && riskPass) {
    let yVal = select(pt.riskScore, pt.latNorm, u.yAxisMode == 1u);
    let cx = pt.xNorm * 1.88 - 0.94;
    let cy = yVal * 1.84 - 0.92;

    outputPoints[idx] = FilteredPoint(cx, cy, pt.riskScore, 1.0);
    atomicAdd(&counters.visibleCount, 1u);
    if (pt.isAnomaly > 0.5) {
      atomicAdd(&counters.anomalyCount, 1u);
    }
  } else {
    outputPoints[idx] = FilteredPoint(2.5, 2.5, 0.0, 0.0);
  }
}
`.trim();

export const ANOMALY_RENDER_WGSL = /* wgsl */ `
struct FilterUniforms {
  riskThreshold : f32,
  regionMask    : u32,
  minTimeNorm   : f32,
  yAxisMode     : u32,
  pointCount    : u32,
  pointSizePx   : f32,
  viewportW     : f32,
  viewportH     : f32,
};

struct FilteredPoint {
  clipX      : f32,
  clipY      : f32,
  risk       : f32,
  visible    : f32,
};

struct VertexOut {
  @builtin(position) position : vec4<f32>,
  @location(0) localUv        : vec2<f32>,
  @location(1) risk           : f32,
  @location(2) visible        : f32,
};

@group(0) @binding(0) var<uniform> u : FilterUniforms;
@group(0) @binding(1) var<storage, read> points : array<FilteredPoint>;

const QUAD_CORNERS = array<vec2<f32>, 6>(
  vec2<f32>(-1.0, -1.0),
  vec2<f32>( 1.0, -1.0),
  vec2<f32>(-1.0,  1.0),
  vec2<f32>(-1.0,  1.0),
  vec2<f32>( 1.0, -1.0),
  vec2<f32>( 1.0,  1.0)
);

@vertex
fn vs_main(
  @builtin(vertex_index) vIdx : u32,
  @builtin(instance_index) iIdx : u32
) -> VertexOut {
  let pt = points[iIdx];
  let corner = QUAD_CORNERS[vIdx];
  let isHighRisk = pt.risk >= 0.75;
  let pxScale = select(u.pointSizePx, u.pointSizePx * 1.55, isHighRisk);

  let offsetX = (corner.x * pxScale) / max(1.0, u.viewportW);
  let offsetY = (corner.y * pxScale) / max(1.0, u.viewportH);

  var out : VertexOut;
  out.position = vec4<f32>(pt.clipX + offsetX, pt.clipY + offsetY, 0.0, 1.0);
  out.localUv = corner;
  out.risk = pt.risk;
  out.visible = pt.visible;
  return out;
}

@fragment
fn fs_main(in : VertexOut) -> @location(0) vec4<f32> {
  if (in.visible < 0.5) {
    discard;
  }
  let dist = length(in.localUv);
  if (dist > 1.0) {
    discard;
  }

  let softEdge = 1.0 - smoothstep(0.62, 1.0, dist);
  let isAnomaly = in.risk >= 0.75;

  // Nominal: Electric Cyan (#06B6D4) | Anomaly Burst: Signal Vermilion (#FF5500)
  let cyanColor = vec3<f32>(0.024, 0.714, 0.831);
  let amberColor = vec3<f32>(0.961, 0.620, 0.043);
  let signalColor = vec3<f32>(1.0, 0.333, 0.0);

  var color = cyanColor;
  var alpha = 0.42 * softEdge;

  if (isAnomaly) {
    color = signalColor;
    alpha = 0.92 * softEdge;
  } else if (in.risk >= 0.50) {
    color = mix(cyanColor, amberColor, (in.risk - 0.50) * 4.0);
    alpha = 0.65 * softEdge;
  }

  return vec4<f32>(color, alpha);
}
`.trim();

/**
 * Wave 12 Pillar 1 — 500,000-Row Columnar OLAP Atomic Histogram Compute Kernel.
 * 16-byte aligned OlapBinUniforms, @workgroup_size(256), zero-bin guard.
 */
export const NEXUS_OLAP_BIN_WGSL = /* wgsl */ `
struct OlapBinUniforms {
  minVal: f32,
  invBinWidth: f32,
  binCount: u32,
  recordCount: u32,
};

@group(0) @binding(0) var<uniform> u: OlapBinUniforms;
@group(0) @binding(1) var<storage, read> rows: array<f32>;
@group(0) @binding(2) var<storage, read_write> bins: array<atomic<u32>>;

@compute @workgroup_size(256)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let idx = gid.x;
  if (idx >= u.recordCount || u.binCount == 0u) { return; }
  let scaled = floor((rows[idx] - u.minVal) * u.invBinWidth);
  let clamped = u32(clamp(scaled, 0.0, f32(u.binCount - 1u)));
  atomicAdd(&bins[clamped], 1u);
}
`.trim();

export const ANOMALY_COMPUTE_MANIFEST: ComputeKernelManifest = {
  id: 'nexus-lake-anomaly-filter',
  maxParticlesOrRows: 500000,
  workgroupSize: 256,
  uniformStructName: 'FilterUniforms',
  expectedUniformBytes: 32,
  expectedBindings: [
    { group: 0, binding: 0, addressSpace: 'uniform', name: 'u' },
    { group: 0, binding: 1, addressSpace: 'storage_read', name: 'inputPoints' },
    { group: 0, binding: 2, addressSpace: 'storage_read_write', name: 'outputPoints' },
    { group: 0, binding: 3, addressSpace: 'storage_read_write', name: 'counters' },
  ],
  wgslSource: ANOMALY_COMPUTE_WGSL,
};

export const NEXUS_OLAP_BIN_MANIFEST: ComputeKernelManifest = {
  id: 'nexus-lake-olap-bin',
  maxParticlesOrRows: 500000,
  workgroupSize: 256,
  uniformStructName: 'OlapBinUniforms',
  expectedUniformBytes: 16,
  expectedBindings: [
    { group: 0, binding: 0, addressSpace: 'uniform', name: 'u' },
    { group: 0, binding: 1, addressSpace: 'storage_read', name: 'rows' },
    { group: 0, binding: 2, addressSpace: 'storage_read_write', name: 'bins' },
  ],
  wgslSource: NEXUS_OLAP_BIN_WGSL,
};

export const NEXUS_WGSL_MANIFESTS: readonly ComputeKernelManifest[] = [
  ANOMALY_COMPUTE_MANIFEST,
  NEXUS_OLAP_BIN_MANIFEST,
];
