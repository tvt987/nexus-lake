/**
 * NEXUS LAKE — Wave 18 Living Data Lakehouse Command World Engine
 * Pure, zero-allocation actor kinematics, 4-phase choreography director,
 * CDC Data Ingestion Shuttles, Partition Compaction Drones, and telemetry pulses.
 */

export type LivingActivityPhaseId =
  | 'stream_ingest'
  | 'zorder_compact'
  | 'anomaly_spike'
  | 'subms_query';

export type HumanExpressionMode = 'calm' | 'focused' | 'alert' | 'delighted';

export interface LivingActivityPhaseSpec {
  id: LivingActivityPhaseId;
  order: number;
  labelEn: string;
  labelVi: string;
  shortEn: string;
  shortVi: string;
  accentDark: string;
  accentLight: string;
  architectCalloutEn: string;
  architectCalloutVi: string;
  analystCalloutEn: string;
  analystCalloutVi: string;
  telemetryEn: string;
  telemetryVi: string;
  dwellSec: number;
}

export const LIVING_ACTIVITY_PHASES: readonly LivingActivityPhaseSpec[] = [
  {
    id: 'stream_ingest',
    order: 1,
    labelEn: 'Stream Ingest',
    labelVi: 'Nạp Luồng CDC',
    shortEn: 'Stream Ingest',
    shortVi: 'Nạp CDC',
    accentDark: '#22D3EE',
    accentLight: '#0284C7',
    architectCalloutEn: 'CDC +5.4K/s · BRONZE OK',
    architectCalloutVi: 'CDC +5.4K/s · BRONZE TỐT',
    analystCalloutEn: 'INGEST NOMINAL · P99 OK',
    analystCalloutVi: 'NẠP ỔN ĐỊNH · P99 ĐẠT',
    telemetryEn: '3 SHUTTLES STREAMING BRONZE PARTITIONS',
    telemetryVi: '3 TÀU DỮ LIỆU ĐANG NẠP PHÂN VÙNG BRONZE',
    dwellSec: 7.5,
  },
  {
    id: 'zorder_compact',
    order: 2,
    labelEn: 'Z-Order Compact',
    labelVi: 'Nén Z-Order',
    shortEn: 'Z-Order Compact',
    shortVi: 'Nén Z-Order',
    accentDark: '#FACC15',
    accentLight: '#D97706',
    architectCalloutEn: 'COMPACT 16 RG · 4.2x ARROW',
    architectCalloutVi: 'NÉN 16 RG · 4.2x ARROW',
    analystCalloutEn: 'Z-ORDER MERGE · +68% PRUNED',
    analystCalloutVi: 'GỘP Z-ORDER · TỈA +68% I/O',
    telemetryEn: 'DRONES MERGING SMALL PARQUET FILES -> GOLD',
    telemetryVi: 'DRONE ĐANG GỘP TỆP PARQUET NHỎ -> GOLD',
    dwellSec: 7.5,
  },
  {
    id: 'anomaly_spike',
    order: 3,
    labelEn: 'Anomaly Spike',
    labelVi: 'Đỉnh Dị Thường',
    shortEn: 'Anomaly Spike',
    shortVi: 'Dị Thường',
    accentDark: '#FB7185',
    accentLight: '#E11D48',
    architectCalloutEn: 'DBT GUARD · 0 GOLD ERR',
    architectCalloutVi: 'CỔNG DBT · 0 LỖI GOLD',
    analystCalloutEn: 'WHALE SPIKE LOCK · Z>2.5!',
    analystCalloutVi: 'KHÓA ĐỈNH CÁ VOI · Z>2.5!',
    telemetryEn: 'OUTLIER CLUSTER ISOLATED · LASER SCAN LOCK',
    telemetryVi: 'ĐÃ CÔ LẬP CỤM DỊ THƯỜNG · QUÉT LASER',
    dwellSec: 7.5,
  },
  {
    id: 'subms_query',
    order: 4,
    labelEn: 'Sub-ms Query',
    labelVi: 'Truy Vấn Sub-ms',
    shortEn: 'Sub-ms Query',
    shortVi: 'Quét Sub-ms',
    accentDark: '#34D399',
    accentLight: '#059669',
    architectCalloutEn: 'SIMD 0.8ms · GOLD VERIFIED',
    architectCalloutVi: 'SIMD 0.8ms · GOLD ĐẠT CHUẨN',
    analystCalloutEn: 'SUB-MS SCAN · 100% PASS',
    analystCalloutVi: 'QUÉT SUB-MS · ĐẠT 100%',
    telemetryEn: 'VECTORIZED SIMD BEAM SWEEPING GOLD LAKEHOUSE',
    telemetryVi: 'TIA QUÉT SIMD VECTOR ĐANG XÁC MINH GOLD',
    dwellSec: 7.5,
  },
] as const;

export const LIVING_PHASE_ORDER: readonly LivingActivityPhaseId[] = [
  'stream_ingest',
  'zorder_compact',
  'anomaly_spike',
  'subms_query',
];

export interface DataShuttleAgent {
  id: number;
  /** Normalized progress along Medallion conduit [0..1] */
  u: number;
  /** Vertical lane offset [-1..1] */
  lane: number;
  /** Base speed in conduit lengths/sec */
  speed: number;
  /** Cargo layer visual tint: 0=bronze, 1=silver, 2=gold */
  cargoTier: 0 | 1 | 2;
  /** Active dive factor [0..1] when dropping a CDC pod into Control Deck pad */
  diveProgress: number;
  diveActive: boolean;
  thrusterPulse: number;
}

export interface CompactionDroneAgent {
  id: number;
  /** Normalized stage viewport coordinates [0..1] */
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  hoverPhase: number;
  rotorAngle: number;
  beamIntensity: number;
  /** Visual role tone driven by choreography phase */
  mode: 'patrol' | 'compact' | 'sentinel' | 'verify';
}

export interface LivingRipplePulse {
  active: boolean;
  /** Normalized stage viewport coords [0..1] */
  x: number;
  y: number;
  age: number;
  maxAge: number;
  kind: 'ingest' | 'compact' | 'anomaly' | 'verify';
}

export interface ArchitectKinematics {
  breathY: number;
  headNodRad: number;
  gazeX: number;
  blinkOpen: number;
  leftHandY: number;
  rightHandY: number;
  browLift: number;
  smileAmount: number;
  screenPulse: number;
  expression: HumanExpressionMode;
}

export interface AnalystKinematics {
  breathY: number;
  headNodRad: number;
  gazeX: number;
  blinkOpen: number;
  /** Angle in radians for right pointer arm (0=right, -PI/2=up, -2.35=up-left toward Whale cluster) */
  pointAngleRad: number;
  laserIntensity: number;
  tabletPulse: number;
  browLift: number;
  smileAmount: number;
  expression: HumanExpressionMode;
}

export interface LivingWorldState {
  phase: LivingActivityPhaseId;
  autoCycle: boolean;
  phaseElapsedSec: number;
  worldTimeSec: number;
  transitionBlend: number;
  simdScanProgress: number;
  anomalyPulsePhase: number;
  compactionProgress: number;
  rippleCursor: number;
  lastRippleEmitSec: number;
  shuttles: DataShuttleAgent[];
  drones: CompactionDroneAgent[];
  ripples: LivingRipplePulse[];
  architect: ArchitectKinematics;
  analyst: AnalystKinematics;
}

export function getLivingPhaseSpec(phase: LivingActivityPhaseId): LivingActivityPhaseSpec {
  const found = LIVING_ACTIVITY_PHASES.find((p) => p.id === phase);
  return found ?? LIVING_ACTIVITY_PHASES[0];
}

export function getNextLivingPhase(current: LivingActivityPhaseId): LivingActivityPhaseId {
  const idx = LIVING_PHASE_ORDER.indexOf(current);
  return LIVING_PHASE_ORDER[(idx + 1) % LIVING_PHASE_ORDER.length];
}

export function resolveExternalBgPauseEvent(detail: unknown): boolean {
  if (typeof detail === 'boolean') return detail;
  if (detail && typeof detail === 'object') {
    const obj = detail as { paused?: unknown; pause?: unknown };
    if (typeof obj.paused === 'boolean') return obj.paused;
    if (typeof obj.pause === 'boolean') return obj.pause;
  }
  return false;
}

function expDamp(current: number, target: number, lambda: number, dt: number): number {
  if (dt <= 0) return current;
  const f = 1 - Math.exp(-lambda * dt);
  return current + (target - current) * f;
}

function computeBlinkOpen(tSec: number, periodSec: number, offsetSec: number): number {
  const cycle = (tSec + offsetSec) % periodSec;
  if (cycle < 0.06) {
    return Math.max(0.08, 1 - (cycle / 0.06) * 0.92);
  }
  if (cycle < 0.13) {
    return Math.min(1, 0.08 + ((cycle - 0.06) / 0.07) * 0.92);
  }
  return 1;
}

function emitRipple(
  state: LivingWorldState,
  x: number,
  y: number,
  kind: LivingRipplePulse['kind'],
  maxAge: number = 1.4,
): void {
  const slot = state.ripples[state.rippleCursor];
  slot.active = true;
  slot.x = x;
  slot.y = y;
  slot.age = 0;
  slot.maxAge = maxAge;
  slot.kind = kind;
  state.rippleCursor = (state.rippleCursor + 1) % state.ripples.length;
}

export function createLivingWorldState(
  initialPhase: LivingActivityPhaseId = 'stream_ingest',
  autoCycle: boolean = true,
): LivingWorldState {
  const shuttles: DataShuttleAgent[] = [
    {
      id: 0,
      u: 0.12,
      lane: -0.35,
      speed: 0.145,
      cargoTier: 0,
      diveProgress: 0,
      diveActive: false,
      thrusterPulse: 0.5,
    },
    {
      id: 1,
      u: 0.46,
      lane: 0.25,
      speed: 0.132,
      cargoTier: 1,
      diveProgress: 0.2,
      diveActive: initialPhase === 'stream_ingest',
      thrusterPulse: 0.8,
    },
    {
      id: 2,
      u: 0.78,
      lane: -0.15,
      speed: 0.155,
      cargoTier: 2,
      diveProgress: 0,
      diveActive: false,
      thrusterPulse: 0.3,
    },
  ];

  const drones: CompactionDroneAgent[] = [
    {
      id: 0,
      x: 0.34,
      y: 0.44,
      targetX: 0.34,
      targetY: 0.44,
      hoverPhase: 0.4,
      rotorAngle: 0,
      beamIntensity: 0.35,
      mode: 'patrol',
    },
    {
      id: 1,
      x: 0.58,
      y: 0.32,
      targetX: 0.58,
      targetY: 0.32,
      hoverPhase: 2.1,
      rotorAngle: 1.5,
      beamIntensity: 0.35,
      mode: 'patrol',
    },
  ];

  const ripples: LivingRipplePulse[] = [];
  for (let i = 0; i < 8; i += 1) {
    ripples.push({
      active: false,
      x: 0.5,
      y: 0.5,
      age: 0,
      maxAge: 1.4,
      kind: 'ingest',
    });
  }

  const state: LivingWorldState = {
    phase: initialPhase,
    autoCycle,
    phaseElapsedSec: 0,
    worldTimeSec: 0.65,
    transitionBlend: 1,
    simdScanProgress: 0.25,
    anomalyPulsePhase: 0.2,
    compactionProgress: 0.3,
    rippleCursor: 0,
    lastRippleEmitSec: 0,
    shuttles,
    drones,
    ripples,
    architect: {
      breathY: 0,
      headNodRad: 0,
      gazeX: 0.15,
      blinkOpen: 1,
      leftHandY: 0,
      rightHandY: 0,
      browLift: 0,
      smileAmount: 0.75,
      screenPulse: 0.5,
      expression: 'calm',
    },
    analyst: {
      breathY: 0,
      headNodRad: 0,
      gazeX: -0.25,
      blinkOpen: 1,
      pointAngleRad: -2.15,
      laserIntensity: 0,
      tabletPulse: 0.5,
      browLift: 0.1,
      smileAmount: 0.8,
      expression: 'calm',
    },
  };

  applyPhaseSnapTargets(state, initialPhase, true);
  return state;
}

function applyPhaseSnapTargets(
  state: LivingWorldState,
  phase: LivingActivityPhaseId,
  immediatePose: boolean,
): void {
  if (phase === 'stream_ingest') {
    state.drones[0].mode = 'patrol';
    state.drones[1].mode = 'patrol';
    state.architect.expression = 'calm';
    state.analyst.expression = 'calm';
    if (immediatePose) {
      state.drones[0].x = 0.24;
      state.drones[0].y = 0.32;
      state.drones[1].x = 0.52;
      state.drones[1].y = 0.27;
      state.analyst.pointAngleRad = -2.42;
      state.analyst.laserIntensity = 0.12;
      state.architect.smileAmount = 0.78;
      state.analyst.smileAmount = 0.82;
    }
  } else if (phase === 'zorder_compact') {
    state.drones[0].mode = 'compact';
    state.drones[1].mode = 'compact';
    state.architect.expression = 'focused';
    state.analyst.expression = 'focused';
    if (immediatePose) {
      state.drones[0].x = 0.36;
      state.drones[0].y = 0.62;
      state.drones[1].x = 0.65;
      state.drones[1].y = 0.56;
      state.analyst.pointAngleRad = -0.32;
      state.analyst.laserIntensity = 0.25;
      state.architect.smileAmount = 0.65;
      state.analyst.smileAmount = 0.72;
    }
  } else if (phase === 'anomaly_spike') {
    state.drones[0].mode = 'sentinel';
    state.drones[1].mode = 'sentinel';
    state.architect.expression = 'alert';
    state.analyst.expression = 'alert';
    if (immediatePose) {
      state.drones[0].x = 0.42;
      state.drones[0].y = 0.24;
      state.drones[1].x = 0.56;
      state.drones[1].y = 0.36;
      state.analyst.pointAngleRad = -2.06;
      state.analyst.laserIntensity = 1.0;
      state.architect.browLift = 0.65;
      state.analyst.browLift = 0.85;
      state.architect.smileAmount = 0.22;
      state.analyst.smileAmount = 0.28;
    }
  } else {
    state.drones[0].mode = 'verify';
    state.drones[1].mode = 'verify';
    state.architect.expression = 'delighted';
    state.analyst.expression = 'delighted';
    if (immediatePose) {
      state.drones[0].x = 0.38;
      state.drones[0].y = 0.28;
      state.drones[1].x = 0.62;
      state.drones[1].y = 0.44;
      state.analyst.pointAngleRad = -1.25;
      state.analyst.laserIntensity = 0.2;
      state.architect.smileAmount = 1.0;
      state.analyst.smileAmount = 1.0;
    }
  }
}

export function setLivingWorldPhase(
  state: LivingWorldState,
  phase: LivingActivityPhaseId,
  disableAutoCycle: boolean = true,
): void {
  state.phase = phase;
  state.phaseElapsedSec = 0;
  state.transitionBlend = 0;
  if (disableAutoCycle) {
    state.autoCycle = false;
  }
  applyPhaseSnapTargets(state, phase, false);

  // Fire an immediate signature visual ripple for instant tactile feedback!
  if (phase === 'stream_ingest') {
    emitRipple(state, 0.36, 0.78, 'ingest', 1.35);
    state.shuttles[1].diveActive = true;
    state.shuttles[1].diveProgress = 0.12;
  } else if (phase === 'zorder_compact') {
    emitRipple(state, 0.36, 0.78, 'compact', 1.5);
    emitRipple(state, 0.78, 0.68, 'compact', 1.5);
  } else if (phase === 'anomaly_spike') {
    state.anomalyPulsePhase = 0.05;
    emitRipple(state, 0.49, 0.28, 'anomaly', 1.6);
  } else {
    state.simdScanProgress = 0.04;
    emitRipple(state, 0.78, 0.66, 'verify', 1.45);
  }
}

export function toggleLivingWorldAutoCycle(
  state: LivingWorldState,
  enabled?: boolean,
): boolean {
  state.autoCycle = enabled ?? !state.autoCycle;
  if (state.autoCycle) {
    state.phaseElapsedSec = 0;
  }
  return state.autoCycle;
}

export interface StepLivingWorldOptions {
  reducedMotion?: boolean;
  isSurge?: boolean;
  isDrift?: boolean;
}

/**
 * Advances all living world actors, vehicles, ripples, and phase choreography
 * in-place with ZERO heap allocations. Returns `true` when Auto-Cycle advances
 * to the next phase so the UI can sync its pill state cleanly.
 */
export function stepLivingWorld(
  state: LivingWorldState,
  rawDtSec: number,
  options?: StepLivingWorldOptions,
): boolean {
  const dt = Math.min(0.05, Math.max(0, Number.isFinite(rawDtSec) ? rawDtSec : 0));
  const reducedMotion = options?.reducedMotion ?? false;
  const isSurge = options?.isSurge ?? false;
  const isDrift = options?.isDrift ?? false;
  const motionDt = reducedMotion ? dt * 0.15 : dt;

  state.worldTimeSec += motionDt;
  state.phaseElapsedSec += dt;
  state.transitionBlend = Math.min(1, state.transitionBlend + dt * 2.8);

  let phaseChanged = false;
  if (state.autoCycle && !reducedMotion) {
    const spec = getLivingPhaseSpec(state.phase);
    if (state.phaseElapsedSec >= spec.dwellSec) {
      const next = getNextLivingPhase(state.phase);
      setLivingWorldPhase(state, next, false);
      phaseChanged = true;
    }
  }

  const t = state.worldTimeSec;
  const phase = state.phase;
  const speedScale = isSurge ? 1.75 : phase === 'stream_ingest' ? 1.32 : 1.0;

  // 1. Advance Data Ingestion Shuttles along Medallion CDC Conduit
  for (let i = 0; i < state.shuttles.length; i += 1) {
    const sh = state.shuttles[i];
    sh.u = (sh.u + motionDt * sh.speed * speedScale) % 1;
    sh.cargoTier = sh.u < 0.34 ? 0 : sh.u < 0.72 ? 1 : 2;
    sh.thrusterPulse = 0.55 + 0.45 * Math.sin(t * 14 + i * 2.1);

    if (i === 1 && phase === 'stream_ingest') {
      sh.diveActive = true;
      sh.diveProgress += motionDt * 0.42;
      if (sh.diveProgress >= 1) {
        sh.diveProgress = 0;
        emitRipple(state, 0.36, 0.79, 'ingest', 1.35);
      }
    } else {
      sh.diveActive = false;
      sh.diveProgress = expDamp(sh.diveProgress, 0, 5.5, dt);
    }
  }

  // 2. Advance Phase-specific wave cursors
  state.compactionProgress = (state.compactionProgress + motionDt * (phase === 'zorder_compact' ? 0.55 : 0.18)) % 1;
  state.anomalyPulsePhase = (state.anomalyPulsePhase + motionDt * (phase === 'anomaly_spike' || isDrift ? 0.72 : 0.25)) % 1;
  state.simdScanProgress = (state.simdScanProgress + motionDt * (phase === 'subms_query' ? 0.48 : 0.12)) % 1;

  // Periodic phase ripples (throttled cleanly, 0 allocations)
  if (!reducedMotion && t - state.lastRippleEmitSec >= 1.15) {
    state.lastRippleEmitSec = t;
    if (phase === 'zorder_compact') {
      emitRipple(state, 0.36, 0.79, 'compact', 1.45);
      emitRipple(state, 0.79 + 0.08 * Math.sin(t), 0.72 + 0.08 * Math.cos(t), 'compact', 1.35);
    } else if (phase === 'anomaly_spike') {
      emitRipple(state, 0.49, 0.28, 'anomaly', 1.55);
    } else if (phase === 'subms_query') {
      emitRipple(state, 0.1 + state.simdScanProgress * 0.55, 0.44, 'verify', 1.25);
    }
  }

  // 3. Advance Partition Compaction / Sentinel Drones
  const d0 = state.drones[0];
  const d1 = state.drones[1];
  if (phase === 'stream_ingest') {
    d0.mode = 'patrol';
    d1.mode = 'patrol';
    d0.targetX = 0.22 + Math.sin(t * 1.1) * 0.055;
    d0.targetY = 0.31 + Math.cos(t * 1.4) * 0.035;
    d1.targetX = 0.54 + Math.cos(t * 0.95) * 0.05;
    d1.targetY = 0.25 + Math.sin(t * 1.3) * 0.03;
  } else if (phase === 'zorder_compact') {
    d0.mode = 'compact';
    d1.mode = 'compact';
    // Drone 0 hovers directly over Control Deck Compaction Pad
    d0.targetX = 0.36 + Math.sin(t * 2.2) * 0.022;
    d0.targetY = 0.62 + Math.cos(t * 2.4) * 0.015;
    // Drone 1 sweeps right toward Parquet Z-Order Row-Group grid
    d1.targetX = 0.655 + Math.sin(t * 1.8) * 0.024;
    d1.targetY = 0.56 + Math.cos(t * 1.5) * 0.06;
  } else if (phase === 'anomaly_spike') {
    d0.mode = 'sentinel';
    d1.mode = 'sentinel';
    // Orbit closely around the Whale Anomaly Cluster (normalized plot u~0.49, v~0.28)
    d0.targetX = 0.49 + Math.cos(t * 2.0) * 0.085;
    d0.targetY = 0.28 + Math.sin(t * 2.0) * 0.055;
    d1.targetX = 0.49 + Math.cos(t * 2.0 + Math.PI) * 0.085;
    d1.targetY = 0.28 + Math.sin(t * 2.0 + Math.PI) * 0.055;
  } else {
    d0.mode = 'verify';
    d1.mode = 'verify';
    // Flank the sweeping Vectorized SIMD scan beam
    const scanX = 0.09 + state.simdScanProgress * 0.56;
    d0.targetX = scanX;
    d0.targetY = 0.23 + Math.sin(t * 2.6) * 0.02;
    d1.targetX = Math.min(0.67, scanX + 0.04);
    d1.targetY = 0.55 + Math.cos(t * 2.6) * 0.02;
  }

  for (let i = 0; i < state.drones.length; i += 1) {
    const dr = state.drones[i];
    dr.x = expDamp(dr.x, dr.targetX, 5.2, dt);
    dr.y = expDamp(dr.y, dr.targetY, 5.2, dt);
    dr.hoverPhase += motionDt * 3.8;
    dr.rotorAngle = (dr.rotorAngle + motionDt * 18.0) % (Math.PI * 2);
    const targetBeam =
      phase === 'zorder_compact' || phase === 'anomaly_spike'
        ? 0.92
        : phase === 'subms_query'
          ? 0.72
          : 0.3;
    dr.beamIntensity = expDamp(dr.beamIntensity, targetBeam, 6.0, dt);
  }

  // 4. Advance Living Ripples
  for (let i = 0; i < state.ripples.length; i += 1) {
    const rp = state.ripples[i];
    if (!rp.active) continue;
    rp.age += motionDt;
    if (rp.age >= rp.maxAge) {
      rp.active = false;
      rp.age = 0;
    }
  }

  // 5. Advance Principal Data Architect Kinematics
  const arch = state.architect;
  const typingFreq = phase === 'stream_ingest' ? 11.5 : phase === 'zorder_compact' ? 14.0 : 8.5;
  arch.breathY = Math.sin(t * 2.15) * 1.35;
  arch.headNodRad =
    phase === 'subms_query'
      ? Math.sin(t * 3.2) * 0.055
      : Math.sin(t * 1.35 + 0.6) * 0.03;
  const targetArchGaze =
    phase === 'anomaly_spike' ? 0.85 : phase === 'zorder_compact' ? 0.45 : Math.sin(t * 0.9) * 0.4;
  arch.gazeX = expDamp(arch.gazeX, targetArchGaze, 6.0, dt);
  arch.blinkOpen = reducedMotion ? 1 : computeBlinkOpen(t, 4.1, 0.7);
  arch.leftHandY = Math.sin(t * typingFreq) * 2.2;
  arch.rightHandY = Math.sin(t * typingFreq + Math.PI * 0.85) * 2.2;
  arch.screenPulse = 0.55 + 0.45 * Math.sin(t * 3.8);

  const targetArchBrow = phase === 'anomaly_spike' || isDrift ? 0.68 : phase === 'subms_query' ? 0.3 : 0.12;
  const targetArchSmile =
    phase === 'subms_query' ? 1.0 : phase === 'anomaly_spike' || isDrift ? 0.25 : 0.82;
  arch.browLift = expDamp(arch.browLift, targetArchBrow, 7.0, dt);
  arch.smileAmount = expDamp(arch.smileAmount, targetArchSmile, 7.0, dt);
  arch.expression =
    phase === 'anomaly_spike' || isDrift
      ? 'alert'
      : phase === 'subms_query'
        ? 'delighted'
        : phase === 'zorder_compact'
          ? 'focused'
          : 'calm';

  // 6. Advance ML Anomaly Analyst Kinematics
  const anl = state.analyst;
  anl.breathY = Math.sin(t * 2.3 + 1.2) * 1.25;
  anl.headNodRad = Math.sin(t * 1.7 + 0.3) * 0.035;
  const targetAnlGaze =
    phase === 'anomaly_spike'
      ? -0.78
      : phase === 'zorder_compact'
        ? 0.72
        : phase === 'stream_ingest'
          ? -0.55
          : 0.05;
  anl.gazeX = expDamp(anl.gazeX, targetAnlGaze, 6.5, dt);
  anl.blinkOpen = reducedMotion ? 1 : computeBlinkOpen(t, 4.7, 2.3);
  anl.tabletPulse = 0.55 + 0.45 * Math.sin(t * 3.1 + 1.0);

  const targetPointAngle =
    phase === 'anomaly_spike'
      ? -2.08 + Math.sin(t * 3.2) * 0.035 // Pointing sharply up-left directly into Whale Anomalies cluster
      : phase === 'zorder_compact'
        ? -0.28 + Math.sin(t * 2.4) * 0.05 // Pointing right toward Parquet Z-Order Row Groups
        : phase === 'subms_query'
          ? -1.18 + Math.sin(t * 2.8) * 0.04 // Upbeat verification gesture
          : -2.44 + Math.sin(t * 1.9) * 0.04; // Gesturing calmly toward Bronze/Compaction flow
  anl.pointAngleRad = expDamp(anl.pointAngleRad, targetPointAngle, 6.2, dt);

  const targetLaser = phase === 'anomaly_spike' || isDrift ? 1.0 : phase === 'zorder_compact' ? 0.22 : 0.0;
  anl.laserIntensity = expDamp(anl.laserIntensity, targetLaser, 7.5, dt);

  const targetAnlBrow = phase === 'anomaly_spike' || isDrift ? 0.85 : phase === 'subms_query' ? 0.35 : 0.15;
  const targetAnlSmile =
    phase === 'subms_query' ? 1.0 : phase === 'anomaly_spike' || isDrift ? 0.3 : 0.88;
  anl.browLift = expDamp(anl.browLift, targetAnlBrow, 7.0, dt);
  anl.smileAmount = expDamp(anl.smileAmount, targetAnlSmile, 7.0, dt);
  anl.expression =
    phase === 'anomaly_spike' || isDrift
      ? 'alert'
      : phase === 'subms_query'
        ? 'delighted'
        : phase === 'zorder_compact'
          ? 'focused'
          : 'calm';

  return phaseChanged;
}
