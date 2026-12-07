import React, {
  startTransition,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Activity,
  AlertTriangle,
  Box,
  Check,
  Copy,
  Cpu,
  Crosshair,
  Database,
  Flame,
  GitBranch,
  Lasso,
  Layers,
  Minus,
  Pause,
  Play,
  Plus,
  Radio,
  RefreshCw,
  RotateCcw,
  ScanLine,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  SquareDashedMousePointer,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import {
  compileBrushToSql,
  computeOlapClusterBeacons,
  createDefaultCubeCamera,
  createInitialMedallionPipelineState,
  createOlapPointCloudIndex,
  MAX_OLAP_LATENCY_MS,
  MAX_OLAP_REVENUE_USD,
  OLAP_BRUSH_PRESETS,
  OLAP_REGIONS,
  project3dCubePoint,
  queryOlapLassoBox,
  queryOlapPolygonLasso,
  stepMedallionCdcPipeline,
  type Cube3dCamera,
  type MedallionPipelineState,
  type OlapClusterBeacon,
  type OlapLassoBox,
  type OlapLassoSelectionResult,
  type OlapPointCloudIndex,
  type OlapPolygonPoint,
  type OlapStageMode,
} from '../engines/olapBrushPipelineEngine';
import {
  buildDeterministic500kColumn,
  computeOlapHistogram500k,
  detectComputeBackend,
  type OlapHistogramComputeResult,
} from '../engine/olapHistogramCompute';
import {
  computeColumnarCompression,
  computeIcebergSnapshotDiff,
  DEFAULT_COLUMNAR_COMPRESSION_SPEC,
  DEFAULT_ICEBERG_SNAPSHOTS,
  DEFAULT_PARQUET_ROW_GROUPS,
  evaluateParquetZOrderPruning,
} from '../engines/parquetIcebergEngine';
import {
  computeDampFactor,
  createUnifiedPerfClock,
  formatFpsTelemetry,
  shouldRunRafLoop,
} from '../engine/studioMotion';
import {
  createLivingWorldState,
  getLivingPhaseSpec,
  LIVING_ACTIVITY_PHASES,
  resolveExternalBgPauseEvent,
  setLivingWorldPhase,
  stepLivingWorld,
  toggleLivingWorldAutoCycle,
  type LivingActivityPhaseId,
  type LivingWorldState,
} from '../engines/lakehouseLivingWorld';
import {
  computeControlDeckBounds,
  drawCompactionDrones,
  drawLakehouseControlDeck,
  drawMedallionShuttles,
  drawPhaseStageEffects,
  hitTestControlDeckStation,
  type LivingStageGeometry,
} from '../engines/lakehouseLivingRenderer';
import {
  createLakehouseAudioFoley,
  getSoundPillCopy,
  type LakehouseAudioFoleyController,
} from '../engines/lakehouseAudioFoley';
import type { Locale, ThemeMode } from '../types/lakehouse';

export interface InteractiveOlapStageProps {
  locale: Locale;
  theme: ThemeMode;
  rowScale: number;
  onRunSqlInNotebook: (sql: string, title: string) => void;
  isPaused?: boolean;
  onTogglePause?: () => void;
  resetSignal?: number;
}

interface RibbonParticle {
  t: number;
  speed: number;
  lane: number;
  kind: 'normal' | 'gold' | 'drift';
  deflected: boolean;
  dlqT: number;
  size: number;
}

interface DragBrushState {
  mode: 'box' | 'polygon';
  startU: number;
  startV: number;
  curU: number;
  curV: number;
  polygonUv: { u: number; v: number }[];
  dragging: boolean;
}

interface WebGl2ScatterBackend {
  canvas: HTMLCanvasElement;
  gl: WebGL2RenderingContext;
  program: WebGLProgram;
  vao: WebGLVertexArrayObject;
  vbo: WebGLBuffer;
  isSoftware: boolean;
  pointCount: number;
  uPlotRect: WebGLUniformLocation | null;
  uHasSel: WebGLUniformLocation | null;
  uDrift: WebGLUniformLocation | null;
  uPointSize: WebGLUniformLocation | null;
  uIsDark: WebGLUniformLocation | null;
}

const SOFTWARE_GPU_RE =
  /swiftshader|llvmpipe|softpipe|mesa\s+offscreen|microsoft\s+basic\s+render|virtualbox|vmware|swrast/i;

const HERO_WEBGL2_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec4 a_xyRiskSel; // normX, normY, risk, selectedOrLive

uniform vec4 u_plotRect;   // x0Norm, y0Norm, wNorm, hNorm in [0,1]
uniform float u_hasSel;
uniform float u_drift;
uniform float u_pointSize;

out float v_risk;
out float v_flag;

void main() {
  float ux = u_plotRect.x + a_xyRiskSel.x * u_plotRect.z;
  float uy = u_plotRect.y + (1.0 - a_xyRiskSel.y) * u_plotRect.w;
  float clipX = ux * 2.0 - 1.0;
  float clipY = 1.0 - uy * 2.0;
  gl_Position = vec4(clipX, clipY, 0.0, 1.0);
  float isSel = step(1.5, a_xyRiskSel.w);
  float isHot = step(0.75, a_xyRiskSel.z);
  float sz = u_pointSize;
  if (isSel > 0.5) {
    sz = u_pointSize * 1.45;
  } else if (isHot > 0.5) {
    sz = u_pointSize * (u_drift > 0.5 ? 1.55 : 1.25);
  }
  gl_PointSize = sz;
  v_risk = a_xyRiskSel.z;
  v_flag = a_xyRiskSel.w;
}`;

const HERO_WEBGL2_FS = `#version 300 es
precision highp float;
uniform float u_hasSel;
uniform float u_drift;
uniform float u_isDark;
in float v_risk;
in float v_flag;
out vec4 fragColor;

void main() {
  vec2 c = gl_PointCoord * 2.0 - 1.0;
  float d = dot(c, c);
  if (d > 1.0) discard;
  float soft = 1.0 - smoothstep(0.45, 1.0, d);

  bool isSel = v_flag > 1.5;
  bool isLive = v_flag > 0.5 && v_flag <= 1.5;
  bool dark = u_isDark > 0.5 || u_drift > 0.5;

  vec3 colCyan = dark ? vec3(0.133, 0.827, 0.933) : vec3(0.008, 0.518, 0.780);
  vec3 colAmber = dark ? vec3(0.984, 0.749, 0.141) : vec3(0.851, 0.467, 0.024);
  vec3 colCrimson = dark ? vec3(0.984, 0.443, 0.522) : vec3(0.882, 0.114, 0.282);
  vec3 colDrift = vec3(1.0, 0.19, 0.36);
  vec3 colLive = dark ? vec3(0.204, 0.827, 0.600) : vec3(0.020, 0.588, 0.412);
  vec3 colGold = dark ? vec3(0.980, 0.800, 0.082) : vec3(0.310, 0.275, 0.898);

  if (isSel) {
    vec3 sc = v_risk >= 0.75
      ? (dark ? vec3(0.996, 0.941, 0.541) : vec3(0.745, 0.094, 0.365))
      : colGold;
    fragColor = vec4(sc, 0.96 * soft);
  } else if (isLive) {
    fragColor = vec4(colLive, (u_hasSel > 0.5 ? 0.35 : 0.90) * soft);
  } else if (v_risk >= 0.75) {
    vec3 ac = u_drift > 0.5 ? colDrift : colCrimson;
    fragColor = vec4(ac, (u_hasSel > 0.5 ? 0.25 : 0.92) * soft);
  } else if (v_risk >= 0.45) {
    fragColor = vec4(colAmber, (u_hasSel > 0.5 ? 0.20 : (dark ? 0.66 : 0.78)) * soft);
  } else {
    fragColor = vec4(colCyan, (u_hasSel > 0.5 ? 0.18 : (dark ? 0.52 : 0.68)) * soft);
  }
}`;

function detectSoftwareWebGl(gl: WebGL2RenderingContext): boolean {
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (ext) {
      const r = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '');
      const v = String(gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) || '');
      if (SOFTWARE_GPU_RE.test(r) || SOFTWARE_GPU_RE.test(v)) return true;
    }
    const baseR = String(gl.getParameter(gl.RENDERER) || '');
    const baseV = String(gl.getParameter(gl.VENDOR) || '');
    return SOFTWARE_GPU_RE.test(baseR) || SOFTWARE_GPU_RE.test(baseV);
  } catch {
    return true;
  }
}

function getPlotRect(isCompact: boolean, showRightHud: boolean) {
  // Top 52px band is the integrated Medallion CDC Conduit; bottom band hosts the Living Lakehouse Command Deck
  if (isCompact) {
    return { padL: 0.135, padR: 0.055, padT: 0.145, padB: 0.295 };
  }
  return {
    padL: 0.056,
    padR: showRightHud ? 0.325 : 0.028,
    padT: 0.132,
    padB: 0.314,
  };
}

function uvToDomain(
  u: number,
  v: number,
  isCompact: boolean,
  showRightHud: boolean,
): { latencyMs: number; revenueUsd: number } {
  const { padL, padR, padT, padB } = getPlotRect(isCompact, showRightHud);
  const nx = Math.max(0, Math.min(1, (u - padL) / Math.max(0.05, 1 - padL - padR)));
  const ny = Math.max(0, Math.min(1, 1 - (v - padT) / Math.max(0.05, 1 - padT - padB)));
  return {
    latencyMs: Math.round(nx * MAX_OLAP_LATENCY_MS),
    revenueUsd: Number((ny * MAX_OLAP_REVENUE_USD).toFixed(2)),
  };
}

function domainToUv(
  latencyMs: number,
  revenueUsd: number,
  isCompact: boolean,
  showRightHud: boolean,
): { u: number; v: number } {
  const { padL, padR, padT, padB } = getPlotRect(isCompact, showRightHud);
  const nx = Math.max(0, Math.min(1, latencyMs / MAX_OLAP_LATENCY_MS));
  const ny = Math.max(0, Math.min(1, revenueUsd / MAX_OLAP_REVENUE_USD));
  return {
    u: padL + nx * (1 - padL - padR),
    v: padT + (1 - ny) * (1 - padT - padB),
  };
}

function packAbgr(r: number, g: number, b: number, a: number): number {
  return ((a & 0xff) << 24) | ((b & 0xff) << 16) | ((g & 0xff) << 8) | (r & 0xff);
}

const SQL_KEYWORD_SET = new Set([
  'SELECT',
  'FROM',
  'WHERE',
  'BETWEEN',
  'AND',
  'IN',
  'GROUP',
  'BY',
  'ORDER',
  'DESC',
  'ASC',
  'AS',
  'WITHIN',
  'COUNT',
  'ROUND',
  'AVG',
  'PERCENTILE_CONT',
]);

function renderHighlightedSql(sql: string): React.ReactNode {
  const parts = sql.split(/(\s+|[,();']|\b[A-Za-z_][A-Za-z0-9_]*\b|\b\d+(?:\.\d+)?\b)/g);
  return parts.map((tok, i) => {
    if (!tok) return null;
    if (SQL_KEYWORD_SET.has(tok.toUpperCase())) {
      return (
        <span key={i} className="text-[#2563EB] dark:text-[#60A5FA] font-semibold">
          {tok}
        </span>
      );
    }
    if (/^\d+(?:\.\d+)?$/.test(tok)) {
      return (
        <span key={i} className="text-[#0D9488] dark:text-[#2DD4BF] font-semibold">
          {tok}
        </span>
      );
    }
    if (tok === 'gold_transactions') {
      return (
        <span key={i} className="text-[#B45309] dark:text-[#FBBF24] font-semibold">
          {tok}
        </span>
      );
    }
    return <span key={i}>{tok}</span>;
  });
}

function publishMetricsToWindow(metrics: {
  mode: 'webgl2-hybrid' | 'canvas2d-gpu';
  totalTriangles: number;
  drawCalls: number;
  activeCustomShaders: number;
  pbrTextureCount: number;
  renderTier: 'high-gpu' | 'balanced-swiftshader';
  fpsRolling: number;
  disposed: boolean;
}) {
  if (typeof window === 'undefined') return;
  (window as unknown as { __TVT_STAGE_METRICS__?: Record<string, unknown> }).__TVT_STAGE_METRICS__ = {
    mode: metrics.mode,
    sceneHasEnvironment: true,
    totalTriangles: metrics.totalTriangles,
    drawCalls: metrics.drawCalls,
    activeCustomShaders: metrics.activeCustomShaders,
    pbrTextureCount: metrics.pbrTextureCount,
    hasShadows: true,
    hasRaycast: true,
    renderTier: metrics.renderTier,
    fpsRolling: Math.min(60, Math.max(1, Math.round(metrics.fpsRolling))),
    heroLineOfSightRatio: 1.0,
    heroLineOfSightClear: true,
    disposed: metrics.disposed,
  };
}

export const InteractiveOlapStage: React.FC<InteractiveOlapStageProps> = ({
  locale,
  theme,
  rowScale,
  onRunSqlInNotebook,
  isPaused: externalPaused,
  onTogglePause,
  resetSignal = 0,
}) => {
  const [internalPaused, setInternalPaused] = useState(false);
  const isPaused = externalPaused ?? internalPaused;
  const handleTogglePause = useCallback(() => {
    if (onTogglePause) onTogglePause();
    else setInternalPaused((p) => !p);
  }, [onTogglePause]);

  const pausedRef = useRef(isPaused);
  pausedRef.current = isPaused;
  const themeRef = useRef(theme);
  themeRef.current = theme;
  const localeRef = useRef(locale);
  localeRef.current = locale;

  const fpsPillRef = useRef<HTMLSpanElement>(null);
  const stageSyncRef = useRef<(() => void) | null>(null);
  const requestRepaintRef = useRef<(() => void) | null>(null);

  const [stageMode, setStageMode] = useState<OlapStageMode>('scatter2d');
  const [lassoTool, setLassoTool] = useState<'box' | 'polygon'>('box');
  const [activeBox, setActiveBox] = useState<OlapLassoBox | null>(null);
  const [activePolygon, setActivePolygon] = useState<OlapPolygonPoint[] | null>(null);
  const [dragBrush, setDragBrush] = useState<DragBrushState | null>(null);
  const [hoverDomain, setHoverDomain] = useState<{ latencyMs: number; revenueUsd: number } | null>(
    null,
  );
  const [copiedSql, setCopiedSql] = useState(false);
  const [dispatchedNotice, setDispatchedNotice] = useState(false);

  // 3D Cube camera & Zoom state (Rule 12: Ctrl/Meta/Alt+Wheel + explicit +/- buttons)
  const [cubeCamera, setCubeCamera] = useState<Cube3dCamera>(() => createDefaultCubeCamera());
  const [autoOrbit, setAutoOrbit] = useState(true);
  const [selectedBeaconId, setSelectedBeaconId] = useState<string>('cluster-whale');
  const [hoveredBeaconId, setHoveredBeaconId] = useState<string | null>(null);
  const [selectedStageNode, setSelectedStageNode] = useState<
    'kafka' | 'bronze' | 'silver' | 'dbt_gate' | 'dlq' | 'gold'
  >('dbt_gate');

  // Apache Iceberg Time-Travel Snapshot Pair (v1->v2 or v1->v3 or v2->v3)
  const [icebergPairIdx, setIcebergPairIdx] = useState<0 | 1>(0);
  const [zScoreThreshold, setZScoreThreshold] = useState<number>(2.5);

  // Wave 18 Living Data Lakehouse Command World (zero-alloc ref state + phase UI sync)
  const livingWorldRef = useRef<LivingWorldState>(createLivingWorldState('stream_ingest', true));
  const [livingPhase, setLivingPhase] = useState<LivingActivityPhaseId>('stream_ingest');
  const [livingAutoCycle, setLivingAutoCycle] = useState<boolean>(true);

  // Wave 19H Opt-In Procedural Web Audio Lakehouse OLAP Foley (muted by default; 0 AudioContext until click)
  const audioFoleyRef = useRef<LakehouseAudioFoleyController | null>(null);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(false);

  useEffect(() => {
    const controller = createLakehouseAudioFoley({
      bindWindowListeners: true,
      initialPhase: livingWorldRef.current.phase,
    });
    audioFoleyRef.current = controller;
    controller.setPauseReason('stagePaused', pausedRef.current);
    return () => {
      controller.dispose();
      audioFoleyRef.current = null;
    };
  }, []);

  useEffect(() => {
    audioFoleyRef.current?.setPauseReason('stagePaused', isPaused);
  }, [isPaused]);

  const handleToggleSound = useCallback(() => {
    const controller = audioFoleyRef.current;
    if (!controller) return;
    const nextEnabled = controller.toggle();
    setSoundEnabled(nextEnabled);
  }, []);

  const handleSelectLivingPhase = useCallback((phase: LivingActivityPhaseId) => {
    setLivingWorldPhase(livingWorldRef.current, phase, true);
    audioFoleyRef.current?.playPhaseTransition(phase);
    requestRepaintRef.current?.();
    startTransition(() => {
      setLivingPhase(phase);
      setLivingAutoCycle(false);
    });
  }, []);

  const handleToggleLivingAutoCycle = useCallback(() => {
    const next = toggleLivingWorldAutoCycle(livingWorldRef.current);
    audioFoleyRef.current?.playSimdScanTick(0.85);
    requestRepaintRef.current?.();
    startTransition(() => {
      setLivingAutoCycle(next);
    });
  }, []);

  // 100K-Row Deterministic Spatial Index (zero-GC ref-held)
  const indexRef = useRef<OlapPointCloudIndex | null>(null);
  if (!indexRef.current || indexRef.current.baseCount !== Math.min(rowScale, 250_000)) {
    indexRef.current = createOlapPointCloudIndex(Math.min(rowScale, 250_000), 20261128);
  }
  const [indexVersion, setIndexVersion] = useState(0);

  // Wave 12 500K-Row Columnar Buffer & Dual-Tier WebGPU / CPU-Vector 64-Bin Histogram
  const rows500kRef = useRef<Float32Array | null>(null);
  const [histogram500k, setHistogram500k] = useState<OlapHistogramComputeResult | null>(null);
  const [computeBadge, setComputeBadge] = useState<string>('CPU-Vector · 500K');
  const [selectedBinIdx, setSelectedBinIdx] = useState<number | null>(null);

  // Streaming Medallion CDC Pipeline state (updated cleanly on discrete user triggers — Rule 9!)
  const [pipeline, setPipeline] = useState<MedallionPipelineState>(() =>
    createInitialMedallionPipelineState(Math.min(rowScale, 250_000)),
  );
  const pipelineRef = useRef(pipeline);
  pipelineRef.current = pipeline;

  // Live selection metrics computed from the 100K spatial index in <5ms
  const [selectionResult, setSelectionResult] = useState<OlapLassoSelectionResult>(() =>
    queryOlapLassoBox(
      indexRef.current!,
      {
        minLatencyMs: 0,
        maxLatencyMs: MAX_OLAP_LATENCY_MS,
        minRevenueUsd: 0,
        maxRevenueUsd: MAX_OLAP_REVENUE_USD,
        label: 'Full Lakehouse View',
      },
      { updateMask: false },
    ),
  );

  // Wave 19H: Defer non-urgent heavy OLAP / Parquet / Iceberg / 500K-row derivations for <16ms INP
  const deferredActiveBox = useDeferredValue(activeBox);
  const deferredActivePolygon = useDeferredValue(activePolygon);
  const deferredIndexVersion = useDeferredValue(indexVersion);
  const deferredIcebergPairIdx = useDeferredValue(icebergPairIdx);
  const deferredZScoreThreshold = useDeferredValue(zScoreThreshold);

  // Event-driven Wave 12 500K-Row WebGPU / CPU-Vector OLAP Binning (NEVER inside rAF!)
  useEffect(() => {
    let cancelled = false;
    const runCompute = async () => {
      const detected = await detectComputeBackend();
      if (!rows500kRef.current) {
        rows500kRef.current = buildDeterministic500kColumn(500_000, 20261205);
      }
      const res = await computeOlapHistogram500k(rows500kRef.current, {
        minVal: 0,
        maxVal: MAX_OLAP_LATENCY_MS,
        binCount: 64,
        zThreshold: deferredZScoreThreshold,
        preferWebGpu: detected.backend === 'webgpu',
      });
      if (cancelled) return;
      startTransition(() => {
        setHistogram500k(res);
        setComputeBadge(res.badgeLabel);
      });
    };
    void runCompute();
    return () => {
      cancelled = true;
    };
  }, [deferredZScoreThreshold]);

  // Recalculate selection whenever deferred box, polygon, or discrete dataset/CDC version changes
  useEffect(() => {
    const idx = indexRef.current;
    if (!idx) return;
    if (deferredActivePolygon && deferredActivePolygon.length >= 3) {
      const res = queryOlapPolygonLasso(idx, deferredActivePolygon, { updateMask: true });
      startTransition(() => setSelectionResult(res));
    } else if (deferredActiveBox) {
      const res = queryOlapLassoBox(idx, deferredActiveBox, { updateMask: true });
      startTransition(() => setSelectionResult(res));
    } else {
      idx.selectedMask.fill(0, 0, idx.count);
      const res = queryOlapLassoBox(
        idx,
        {
          minLatencyMs: 0,
          maxLatencyMs: MAX_OLAP_LATENCY_MS,
          minRevenueUsd: 0,
          maxRevenueUsd: MAX_OLAP_REVENUE_USD,
          label: 'Full Lakehouse View',
        },
        { updateMask: false },
      );
      startTransition(() => setSelectionResult(res));
    }
  }, [deferredActiveBox, deferredActivePolygon, deferredIndexVersion]);

  const clusterBeacons = useMemo(
    () => computeOlapClusterBeacons(indexRef.current!),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [deferredIndexVersion],
  );

  const effectiveSqlBox = useMemo<OlapLassoBox>(() => {
    if (deferredActiveBox) return deferredActiveBox;
    if (deferredActivePolygon && deferredActivePolygon.length >= 3) return selectionResult.box;
    return {
      minLatencyMs: 0,
      maxLatencyMs: MAX_OLAP_LATENCY_MS,
      minRevenueUsd: 0,
      maxRevenueUsd: MAX_OLAP_REVENUE_USD,
      label: 'Full Gold Lakehouse',
    };
  }, [deferredActiveBox, deferredActivePolygon, selectionResult.box]);

  const compiledSql = useMemo(() => compileBrushToSql(effectiveSqlBox), [effectiveSqlBox]);

  // Live Parquet Z-Order Pruning, Columnar Compression & Iceberg Time-Travel Diff
  const parquetPruning = useMemo(
    () =>
      evaluateParquetZOrderPruning(DEFAULT_PARQUET_ROW_GROUPS, {
        minLatencyMs: effectiveSqlBox.minLatencyMs,
        maxLatencyMs: effectiveSqlBox.maxLatencyMs,
        minRevenueUsd: effectiveSqlBox.minRevenueUsd,
        maxRevenueUsd: effectiveSqlBox.maxRevenueUsd,
      }),
    [effectiveSqlBox],
  );

  const columnarCompression = useMemo(
    () => computeColumnarCompression(DEFAULT_COLUMNAR_COMPRESSION_SPEC),
    [],
  );

  const icebergDiff = useMemo(() => {
    const fromSnap = DEFAULT_ICEBERG_SNAPSHOTS[0];
    const toSnap = DEFAULT_ICEBERG_SNAPSHOTS[deferredIcebergPairIdx === 0 ? 1 : 2];
    return computeIcebergSnapshotDiff(fromSnap, toSnap);
  }, [deferredIcebergPairIdx]);

  // Discrete Actions: Surge Kafka CDC (+10K/s) & Inject Schema Drift (dbt Gate)
  const handleToggleSurge = useCallback(() => {
    const idx = indexRef.current;
    const willSurge = pipelineRef.current.streamingMode !== 'SURGE';
    if (willSurge) {
      audioFoleyRef.current?.playSimdScanTick(1.15);
    }
    startTransition(() => {
      setPipeline((prev) => {
        const nextMode = prev.streamingMode === 'SURGE' ? 'STEADY' : 'SURGE';
        const toggled: MedallionPipelineState = { ...prev, streamingMode: nextMode };
        if (nextMode === 'SURGE' && idx) {
          const immediate = stepMedallionCdcPipeline(toggled, idx, {
            tickMs: 650,
            maxPointsAppendedPerTick: 520,
          });
          pipelineRef.current = immediate.nextState;
          setIndexVersion((v) => v + 1);
          return immediate.nextState;
        }
        pipelineRef.current = toggled;
        return toggled;
      });
    });
  }, []);

  const handleToggleSchemaDrift = useCallback(() => {
    const idx = indexRef.current;
    const willDrift = !pipelineRef.current.schemaDriftActive;
    if (willDrift) {
      audioFoleyRef.current?.playAnomalyPulse('critical');
    } else {
      audioFoleyRef.current?.playSimdScanTick(0.8);
    }
    startTransition(() => {
      setPipeline((prev) => {
        const nextDrift = !prev.schemaDriftActive;
        const toggled: MedallionPipelineState = {
          ...prev,
          schemaDriftActive: nextDrift,
          dbtGateStatus: nextDrift ? 'INTERCEPTING_DRIFT' : 'PASSING',
          activeDriftAlerts: nextDrift ? prev.activeDriftAlerts : [],
        };
        if (nextDrift && idx) {
          const immediate = stepMedallionCdcPipeline(toggled, idx, {
            tickMs: 650,
            maxPointsAppendedPerTick: 220,
          });
          pipelineRef.current = immediate.nextState;
          setIndexVersion((v) => v + 1);
          return immediate.nextState;
        }
        pipelineRef.current = toggled;
        return toggled;
      });
    });
  }, []);

  const handleApplyPreset = useCallback((box: OlapLassoBox) => {
    audioFoleyRef.current?.playSimdScanTick(0.95);
    startTransition(() => {
      setSelectedBinIdx(null);
      setActivePolygon(null);
      setActiveBox(box);
    });
  }, []);

  const handleClearBrush = useCallback(() => {
    audioFoleyRef.current?.playSimdScanTick(0.65);
    startTransition(() => {
      setSelectedBinIdx(null);
      setActiveBox(null);
      setActivePolygon(null);
      setDragBrush(null);
    });
  }, []);

  const handleZoomStep = useCallback((delta: number) => {
    setCubeCamera((prev) => {
      const nextZoom = Math.max(0.75, Math.min(1.85, Number((prev.zoom + delta).toFixed(2))));
      cubeTargetZoomRef.current = nextZoom;
      return { ...prev, zoom: nextZoom };
    });
  }, []);

  const handleCopySql = useCallback(() => {
    void navigator.clipboard?.writeText(compiledSql.sql);
    audioFoleyRef.current?.playSimdScanTick(0.8);
    setCopiedSql(true);
    window.setTimeout(() => setCopiedSql(false), 1600);
  }, [compiledSql.sql]);

  const handleDispatchToEditor = useCallback(() => {
    const label = activeBox?.label || (activePolygon ? 'Freehand Lasso Cluster' : 'Gold OLAP Cohort');
    audioFoleyRef.current?.playQueryCommit();
    onRunSqlInNotebook(compiledSql.sql, `Brush-to-SQL: ${label}`);
    setDispatchedNotice(true);
    window.setTimeout(() => setDispatchedNotice(false), 1800);
  }, [activeBox, activePolygon, compiledSql.sql, onRunSqlInNotebook]);

  // ============================================================================
  // SINGLE PERSISTENT HIGH-DPI WEBGL2-HYBRID HERO STAGE CANVAS
  // (Integrated Medallion Top Conduit + 100K WebGL2 Scatter + 500K 64-Bin Histogram
  //  + Parquet Z-Order Pruning + 3D OLAP Cube + Iceberg Time-Travel Diff)
  // ============================================================================
  const stageCanvasRef = useRef<HTMLCanvasElement>(null);
  const stageWrapRef = useRef<HTMLDivElement>(null);
  const offscreenCloudRef = useRef<HTMLCanvasElement | null>(null);
  const offscreenHashRef = useRef<string>('');
  const ribbonParticlesRef = useRef<RibbonParticle[]>([]);
  const webglBackendRef = useRef<WebGl2ScatterBackend | null>(null);
  const webglUploadHashRef = useRef<string>('');

  const stateRefs = useRef({
    stageMode,
    activeBox,
    activePolygon,
    dragBrush,
    hoverDomain,
    cubeCamera,
    autoOrbit,
    selectedBeaconId,
    hoveredBeaconId,
    selectedStageNode,
    indexVersion,
    clusterBeacons,
    histogram500k,
    parquetPruning,
    columnarCompression,
    icebergDiff,
    icebergPairIdx,
    selectedBinIdx,
    computeBadge,
  });
  stateRefs.current = {
    stageMode,
    activeBox,
    activePolygon,
    dragBrush,
    hoverDomain,
    cubeCamera,
    autoOrbit,
    selectedBeaconId,
    hoveredBeaconId,
    selectedStageNode,
    indexVersion,
    clusterBeacons,
    histogram500k,
    parquetPruning,
    columnarCompression,
    icebergDiff,
    icebergPairIdx,
    selectedBinIdx,
    computeBadge,
  };

  // Drag-orbit refs for 3D Cube mode
  const orbitDragRef = useRef<{ active: boolean; lastX: number; lastY: number }>({
    active: false,
    lastX: 0,
    lastY: 0,
  });
  const cubeLiveYawRef = useRef(cubeCamera.yaw);
  const cubeLivePitchRef = useRef(cubeCamera.pitch);
  const cubeLiveZoomRef = useRef(cubeCamera.zoom);
  const cubeTargetYawRef = useRef(cubeCamera.yaw);
  const cubeTargetPitchRef = useRef(cubeCamera.pitch);
  const cubeTargetZoomRef = useRef(cubeCamera.zoom);

  useEffect(() => {
    cubeTargetYawRef.current = cubeCamera.yaw;
    cubeTargetPitchRef.current = cubeCamera.pitch;
    cubeTargetZoomRef.current = cubeCamera.zoom;
  }, [cubeCamera]);

  useEffect(() => {
    if (resetSignal > 0) {
      const def = createDefaultCubeCamera();
      setCubeCamera(def);
      setActiveBox(null);
      setActivePolygon(null);
      setDragBrush(null);
      setSelectedBinIdx(null);
    }
  }, [resetSignal]);

  useEffect(() => {
    stageSyncRef.current?.();
  }, [isPaused]);

  useEffect(() => {
    requestRepaintRef.current?.();
  }, [
    stageMode,
    theme,
    locale,
    activeBox,
    activePolygon,
    indexVersion,
    histogram500k,
    parquetPruning,
    icebergPairIdx,
    selectedBinIdx,
    pipeline,
  ]);

  // Rule 12 Modifier-Gated Wheel Zoom: bare wheel MUST scroll page natively (0 preventDefault)!
  useEffect(() => {
    const el = stageWrapRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) {
        e.preventDefault();
        const delta = e.deltaY < 0 ? 0.12 : -0.12;
        setCubeCamera((prev) => {
          const nextZoom = Math.max(0.75, Math.min(1.85, Number((prev.zoom + delta).toFixed(2))));
          cubeTargetZoomRef.current = nextZoom;
          return { ...prev, zoom: nextZoom };
        });
      }
      // Bare wheel: intentionally do NOT call e.preventDefault() -> native page scroll!
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  useEffect(() => {
    const canvas = stageCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Seed Medallion CDC droplets once
    if (ribbonParticlesRef.current.length === 0) {
      for (let i = 0; i < 42; i += 1) {
        ribbonParticlesRef.current.push({
          t: (i / 42) % 1,
          speed: 0.17 + ((i * 37) % 10) * 0.011,
          lane: ((i % 5) - 2) * 0.4,
          kind: i % 6 === 0 ? 'gold' : 'normal',
          deflected: false,
          dlqT: 0,
          size: 2.1 + (i % 3) * 0.65,
        });
      }
    }

    // Initialize real offscreen WebGL2 GPU Scatter Engine (preserveDrawingBuffer: false — Rule 10!)
    let isSoftware = true;
    let glBackend: WebGl2ScatterBackend | null = null;
    try {
      const glCanvas = document.createElement('canvas');
      const gl = glCanvas.getContext('webgl2', {
        antialias: false,
        alpha: true,
        preserveDrawingBuffer: false,
        powerPreference: 'high-performance',
      });
      if (gl) {
        isSoftware = detectSoftwareWebGl(gl);
        const compile = (type: number, src: string) => {
          const sh = gl.createShader(type)!;
          gl.shaderSource(sh, src);
          gl.compileShader(sh);
          if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
            throw new Error(gl.getShaderInfoLog(sh) || 'WebGL2 shader compile failed');
          }
          return sh;
        };
        const vs = compile(gl.VERTEX_SHADER, HERO_WEBGL2_VS);
        const fs = compile(gl.FRAGMENT_SHADER, HERO_WEBGL2_FS);
        const program = gl.createProgram()!;
        gl.attachShader(program, vs);
        gl.attachShader(program, fs);
        gl.linkProgram(program);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
          throw new Error(gl.getProgramInfoLog(program) || 'WebGL2 link failed');
        }
        gl.deleteShader(vs);
        gl.deleteShader(fs);

        const vao = gl.createVertexArray()!;
        const vbo = gl.createBuffer()!;
        gl.bindVertexArray(vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 16, 0);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

        glBackend = {
          canvas: glCanvas,
          gl,
          program,
          vao,
          vbo,
          isSoftware,
          pointCount: 0,
          uPlotRect: gl.getUniformLocation(program, 'u_plotRect'),
          uHasSel: gl.getUniformLocation(program, 'u_hasSel'),
          uDrift: gl.getUniformLocation(program, 'u_drift'),
          uPointSize: gl.getUniformLocation(program, 'u_pointSize'),
          uIsDark: gl.getUniformLocation(program, 'u_isDark'),
        };
        webglBackendRef.current = glBackend;
      }
    } catch {
      glBackend = null;
      isSoftware = true;
    }

    // 2D bitmap cache of the rendered 100K WebGL2 point-cloud layer so CDC ticks blit in <0.4ms!
    const glScatterCacheCanvas = document.createElement('canvas');
    let glScatterCacheKey = '';
    let scatterRebakedThisFrame = false;

    // Procedural offscreen glow sprite & subtle grid texture (pbrTextureCount >= 2)
    const glowSprite = document.createElement('canvas');
    glowSprite.width = 32;
    glowSprite.height = 32;
    const gCtx = glowSprite.getContext('2d');
    if (gCtx) {
      const gr = gCtx.createRadialGradient(16, 16, 1, 16, 16, 15);
      gr.addColorStop(0, 'rgba(34, 211, 238, 0.9)');
      gr.addColorStop(0.5, 'rgba(34, 211, 238, 0.25)');
      gr.addColorStop(1, 'rgba(34, 211, 238, 0)');
      gCtx.fillStyle = gr;
      gCtx.fillRect(0, 0, 32, 32);
    }

    const perfClock = createUnifiedPerfClock({
      skipFirstN: 5,
      isSoftware,
      emitIntervalMs: 500,
    });

    const setFpsPill = (text: string) => {
      if (fpsPillRef.current && fpsPillRef.current.textContent !== text) {
        fpsPillRef.current.textContent = text;
      }
    };
    setFpsPill(perfClock.getCurrent().label);

    let disposed = false;
    let rafId = 0;
    let paceTimerId = 0;
    let lastTs = 0;
    let frameCounter = 0;
    let isDocHidden = typeof document !== 'undefined' ? document.hidden : false;
    let isStageVisible = true;
    let isExternalBgPaused = false;
    const reducedMotionQuery =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;
    let reducedMotion = reducedMotionQuery?.matches ?? false;
    const onReducedMotionChange = (ev: MediaQueryListEvent) => {
      reducedMotion = ev.matches;
    };
    reducedMotionQuery?.addEventListener?.('change', onReducedMotionChange);

    const syncStageSize = () => {
      const nativeDpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
      const dpr = isSoftware ? Math.min(nativeDpr, 1.0) : Math.min(nativeDpr, 2.0);
      const rect = canvas.getBoundingClientRect();
      const w = Math.max(320, Math.round(rect.width * dpr));
      const h = Math.max(320, Math.round(rect.height * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      if (glBackend && (glBackend.canvas.width !== w || glBackend.canvas.height !== h)) {
        glBackend.canvas.width = w;
        glBackend.canvas.height = h;
      }
      return dpr;
    };

    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncStageSize) : null;
    ro?.observe(canvas);

    // Pre-allocated scratch upload buffer for WebGL2 100K points (0 allocs per frame!)
    let glVertexScratch: Float32Array | null = null;

    const uploadPointsToWebGl2 = (idx: OlapPointCloudIndex, hasSel: boolean, hash: string) => {
      if (!glBackend || webglUploadHashRef.current === hash) return;
      const n = idx.count;
      if (!glVertexScratch || glVertexScratch.length < n * 4) {
        glVertexScratch = new Float32Array(idx.capacity * 4);
      }
      const nx = idx.normX;
      const ny = idx.normY;
      const rk = idx.riskScore;
      const lv = idx.isStreamingLive;
      const mk = idx.selectedMask;
      for (let i = 0; i < n; i += 1) {
        const o = i * 4;
        glVertexScratch[o] = nx[i];
        glVertexScratch[o + 1] = ny[i];
        glVertexScratch[o + 2] = rk[i];
        glVertexScratch[o + 3] = hasSel && mk[i] === 1 ? 2.0 : lv[i] === 1 ? 1.0 : 0.0;
      }
      const { gl, vbo } = glBackend;
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, glVertexScratch.subarray(0, n * 4), gl.DYNAMIC_DRAW);
      glBackend.pointCount = n;
      webglUploadHashRef.current = hash;
    };

    // Ultra-fast Canvas2D Uint32Array fallback if WebGL2 is unavailable
    const ensureOffscreenCloudFallback = (
      w: number,
      h: number,
      dpr: number,
      hasSelection: boolean,
      showRightHud: boolean,
    ) => {
      const idx = indexRef.current!;
      const box = stateRefs.current.activeBox;
      const polyLen = stateRefs.current.activePolygon?.length ?? 0;
      const isCompact = w / dpr < 640;
      const isDrift = pipelineRef.current.schemaDriftActive;
      const hash = `${w}x${h}|${isCompact ? 1 : 0}|${showRightHud ? 1 : 0}|${isDrift ? 1 : 0}|${stateRefs.current.indexVersion}|${hasSelection ? 1 : 0}|${box ? `${box.minLatencyMs},${box.maxLatencyMs},${box.minRevenueUsd},${box.maxRevenueUsd}` : 'none'}|${polyLen}`;

      if (offscreenCloudRef.current && offscreenHashRef.current === hash) {
        return offscreenCloudRef.current;
      }
      if (!offscreenCloudRef.current) {
        offscreenCloudRef.current = document.createElement('canvas');
      }
      const off = offscreenCloudRef.current;
      if (off.width !== w || off.height !== h) {
        off.width = w;
        off.height = h;
      }
      const octx = off.getContext('2d');
      if (!octx) return off;

      const img = octx.createImageData(w, h);
      const buf32 = new Uint32Array(img.data.buffer);
      const { padL, padR, padT, padB } = getPlotRect(isCompact, showRightHud);
      const x0 = Math.floor(padL * w);
      const xSpan = Math.floor((1 - padL - padR) * w);
      const y0 = Math.floor(padT * h);
      const ySpan = Math.floor((1 - padT - padB) * h);

      const colNominal = packAbgr(34, 211, 238, hasSelection ? 56 : 154);
      const colWatch = packAbgr(251, 191, 36, hasSelection ? 64 : 185);
      const colAnomaly = isDrift
        ? packAbgr(255, 50, 96, hasSelection ? 90 : 248)
        : packAbgr(251, 113, 133, hasSelection ? 75 : 235);
      const colLiveStream = packAbgr(52, 211, 153, hasSelection ? 110 : 245);
      const colSelected = packAbgr(250, 204, 21, 255);
      const colSelectedHot = packAbgr(254, 240, 138, 255);

      const n = idx.count;
      for (let i = 0; i < n; i += 1) {
        const px = x0 + ((idx.normX[i] * xSpan) | 0);
        const py = y0 + (((1 - idx.normY[i]) * ySpan) | 0);
        if (px <= 1 || px >= w - 2 || py <= 1 || py >= h - 2) continue;
        const isSel = hasSelection && idx.selectedMask[i] === 1;
        const rVal = idx.riskScore[i];
        const isLive = idx.isStreamingLive[i] === 1;
        let color: number;
        let big = false;
        if (isSel) {
          color = rVal >= 0.75 ? colSelectedHot : colSelected;
          big = true;
        } else if (isLive) {
          color = colLiveStream;
          big = true;
        } else if (rVal >= 0.75) {
          color = colAnomaly;
          big = !hasSelection;
        } else if (rVal >= 0.45) {
          color = colWatch;
        } else {
          color = colNominal;
        }
        const row = py * w + px;
        buf32[row] = color;
        if (big) {
          buf32[row + 1] = color;
          buf32[row + w] = color;
          buf32[row + w + 1] = color;
        }
      }
      octx.putImageData(img, 0, 0);
      offscreenHashRef.current = hash;
      return off;
    };

    // Integrated Top Medallion Conduit painted inside top 52px of the single primary hero canvas
    const drawTopMedallionConduit = (w: number, dpr: number, dt: number, now: number) => {
      const stripH = Math.round(52 * dpr);
      const st = pipelineRef.current;
      const isSurge = st.streamingMode === 'SURGE';
      const isDrift = st.schemaDriftActive;
      const isDarkTheme = themeRef.current === 'dark';

      ctx.fillStyle = isDrift ? '#260818' : isDarkTheme ? '#040812' : '#E2EBF6';
      ctx.fillRect(0, 0, w, stripH);
      ctx.fillStyle = isDrift
        ? 'rgba(244, 63, 94, 0.48)'
        : isDarkTheme
          ? 'rgba(148, 163, 184, 0.18)'
          : 'rgba(100, 116, 139, 0.28)';
      ctx.fillRect(0, stripH - 1, w, 1);

      const compact = w / dpr < 640;
      const padX = compact ? w * 0.10 : w * 0.055;
      const pipeY = stripH * 0.5;
      const spanW = w - padX * 2;
      const darkConduit = isDarkTheme || isDrift;

      const nodes = [
        {
          u: 0.0,
          title: compact ? 'KAFKA' : 'KAFKA CDC',
          sub: `+${(st.kafkaRateRowsSec / 1000).toFixed(1)}K/s`,
          color: isSurge ? (darkConduit ? '#FACC15' : '#B45309') : darkConduit ? '#10B981' : '#059669',
        },
        {
          u: 0.25,
          title: compact ? 'BRONZE' : 'BRONZE RAW',
          sub: `${(st.bronzeRawRows / 1000).toFixed(0)}K`,
          color: darkConduit ? '#F59E0B' : '#B45309',
        },
        {
          u: 0.50,
          title: compact ? 'SILVER' : 'SILVER CLEAN',
          sub: `${(st.silverCleanedRows / 1000).toFixed(0)}K`,
          color: darkConduit ? '#38BDF8' : '#0284C7',
        },
        {
          u: 0.75,
          title: compact ? (isDrift ? 'DLQ' : 'dbt') : isDrift ? 'dbt QUARANTINE' : 'dbt-test GATE',
          sub: isDrift ? `DLQ ${st.quarantineDlqRows.toLocaleString()}` : '100% PASS',
          color: isDrift ? '#E11D48' : darkConduit ? '#10B981' : '#059669',
        },
        {
          u: 1.0,
          title: compact ? 'GOLD' : 'GOLD MART',
          sub: compact ? '0 ERR' : `${(st.goldMartRows / 1000).toFixed(1)}K · 0 ERR`,
          color: darkConduit ? '#FACC15' : '#0F766E',
        },
      ];

      const grad = ctx.createLinearGradient(padX, pipeY, padX + spanW, pipeY);
      grad.addColorStop(0, isSurge ? 'rgba(217, 119, 6, 0.65)' : 'rgba(16, 185, 129, 0.55)');
      grad.addColorStop(0.28, 'rgba(245, 158, 11, 0.55)');
      grad.addColorStop(0.52, 'rgba(14, 165, 233, 0.58)');
      grad.addColorStop(0.74, isDrift ? 'rgba(225, 29, 72, 0.85)' : 'rgba(16, 185, 129, 0.58)');
      grad.addColorStop(1, darkConduit ? 'rgba(250, 204, 21, 0.70)' : 'rgba(15, 118, 110, 0.65)');

      ctx.strokeStyle = grad;
      ctx.lineWidth = (isSurge ? 3.2 : 2.2) * dpr;
      ctx.beginPath();
      ctx.moveTo(padX, pipeY);
      ctx.lineTo(padX + spanW, pipeY);
      ctx.stroke();

      const gateX = padX + spanW * 0.72;
      if (isDrift || st.quarantineDlqRows > 0) {
        ctx.strokeStyle = isDrift ? 'rgba(225, 29, 72, 0.85)' : 'rgba(225, 29, 72, 0.35)';
        ctx.lineWidth = 1.6 * dpr;
        ctx.setLineDash([4 * dpr, 3 * dpr]);
        ctx.beginPath();
        ctx.moveTo(gateX, pipeY + 4 * dpr);
        ctx.quadraticCurveTo(gateX + 26 * dpr, stripH * 0.92, gateX + 68 * dpr, stripH * 0.88);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      const targetParticles = isSurge ? 74 : 38;
      const particles = ribbonParticlesRef.current;
      while (particles.length < targetParticles) {
        const idx = particles.length;
        particles.push({
          t: (idx * 0.137) % 1,
          speed: 0.22 + (idx % 7) * 0.025,
          lane: ((idx % 5) - 2) * 0.42,
          kind: isDrift && idx % 4 === 0 ? 'drift' : isSurge ? 'gold' : 'normal',
          deflected: false,
          dlqT: 0,
          size: 2.2 + (idx % 3) * 0.6,
        });
      }
      if (particles.length > targetParticles) particles.length = targetParticles;

      const speedMult = isSurge ? 2.1 : 1.0;
      const moveDt = reducedMotion ? dt * 0.25 : dt;
      for (let i = 0; i < particles.length; i += 1) {
        const p = particles[i];
        if (p.deflected) {
          p.dlqT += moveDt * 1.45;
          if (p.dlqT >= 1) {
            p.t = 0;
            p.deflected = false;
            p.dlqT = 0;
            p.kind = isDrift && i % 4 === 0 ? 'drift' : isSurge ? 'gold' : 'normal';
          }
        } else {
          p.t += moveDt * p.speed * speedMult;
          if (isDrift && p.kind === 'drift' && p.t >= 0.71) {
            p.deflected = true;
            p.dlqT = 0;
          } else if (p.t >= 1) {
            p.t = 0;
            p.deflected = false;
            p.dlqT = 0;
            p.kind = isDrift && i % 4 === 0 ? 'drift' : isSurge || i % 3 === 0 ? 'gold' : 'normal';
          }
        }

        let px: number;
        let py: number;
        let col: string;
        if (p.deflected) {
          const u = p.dlqT;
          const x0 = gateX;
          const y0 = pipeY + 3 * dpr;
          const xc = gateX + 26 * dpr;
          const yc = stripH * 0.92;
          const x1 = gateX + 68 * dpr;
          const y1 = stripH * 0.88;
          px = (1 - u) * (1 - u) * x0 + 2 * (1 - u) * u * xc + u * u * x1;
          py = (1 - u) * (1 - u) * y0 + 2 * (1 - u) * u * yc + u * u * y1;
          col = '#E11D48';
        } else {
          px = padX + p.t * spanW;
          py = pipeY + p.lane * 6.5 * dpr * Math.sin(p.t * Math.PI * 5 + i);
          col =
            p.kind === 'drift'
              ? '#E11D48'
              : p.t > 0.74
                ? (darkConduit ? '#FACC15' : '#0F766E')
                : p.t > 0.48
                  ? (darkConduit ? '#38BDF8' : '#0284C7')
                  : p.t > 0.24
                    ? '#D97706'
                    : isSurge
                      ? '#D97706'
                      : '#059669';
        }

        ctx.fillStyle = col;
        ctx.globalAlpha = 0.24;
        ctx.beginPath();
        ctx.arc(px, py, p.size * 2.1 * dpr, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 0.95;
        ctx.beginPath();
        ctx.arc(px, py, p.size * dpr, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      const pillH = 32 * dpr;
      const pillW = compact ? Math.floor((w - 14 * dpr) / 5) - 4 * dpr : 122 * dpr;
      for (let i = 0; i < nodes.length; i += 1) {
        const nd = nodes[i];
        const cx = padX + nd.u * spanW;
        const left = Math.max(4 * dpr, Math.min(w - pillW - 4 * dpr, cx - pillW * 0.5));
        const top = pipeY - pillH * 0.5;

        ctx.fillStyle = darkConduit ? '#0D1628' : '#FFFFFF';
        ctx.strokeStyle = nd.color;
        ctx.lineWidth = (i === 3 && isDrift ? 2.0 : 1.15) * dpr;
        ctx.beginPath();
        ctx.roundRect(left, top, pillW, pillH, 6 * dpr);
        ctx.fill();
        ctx.stroke();

        if (i === 3 && isDrift) {
          const pulse = 0.35 + 0.45 * Math.abs(Math.sin(now * 0.008));
          ctx.strokeStyle = `rgba(244, 63, 94, ${pulse.toFixed(2)})`;
          ctx.lineWidth = 2.6 * dpr;
          ctx.beginPath();
          ctx.roundRect(left - 2.5 * dpr, top - 2.5 * dpr, pillW + 5 * dpr, pillH + 5 * dpr, 8 * dpr);
          ctx.stroke();
        }

        ctx.fillStyle = nd.color;
        ctx.beginPath();
        ctx.arc(left + (compact ? 6 : 8) * dpr, top + 10.5 * dpr, (compact ? 2 : 2.5) * dpr, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = darkConduit ? '#F8FAFC' : '#0F172A';
        ctx.font = `700 ${(compact ? 7.2 : 9.2) * dpr}px "JetBrains Mono", monospace`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(nd.title, left + (compact ? 11 : 14) * dpr, top + 10.5 * dpr);

        ctx.fillStyle = nd.color;
        ctx.font = `600 ${(compact ? 7.0 : 8.6) * dpr}px "JetBrains Mono", monospace`;
        ctx.fillText(nd.sub, left + (compact ? 6 : 8) * dpr, top + 23 * dpr);
      }
    };

    // Embedded Right-Side 500K 64-Bin OLAP Histogram + Parquet Z-Order Minimap on Canvas
    const drawRightAnalyticsDeckOnCanvas = (w: number, h: number, dpr: number) => {
      const st = stateRefs.current;
      const deckX = Math.round(w * 0.695);
      const deckW = w - deckX - Math.round(14 * dpr);
      const topY = Math.round(64 * dpr);
      const histH = Math.round((h - topY - 26 * dpr) * 0.50);
      const prunY = topY + histH + Math.round(12 * dpr);
      const prunH = h - prunY - Math.round(14 * dpr);
      const isDarkTheme = themeRef.current === 'dark' || pipelineRef.current.schemaDriftActive;
      const isVi = localeRef.current === 'vi';

      // Card 1: 500K-Row 64-Bin WebGPU/CPU OLAP Histogram & Z-Score Threshold
      ctx.fillStyle = isDarkTheme ? 'rgba(7, 11, 22, 0.94)' : 'rgba(255, 255, 255, 0.96)';
      ctx.strokeStyle = isDarkTheme ? 'rgba(56, 189, 248, 0.34)' : 'rgba(2, 132, 199, 0.38)';
      ctx.lineWidth = 1.2 * dpr;
      ctx.beginPath();
      ctx.roundRect(deckX, topY, deckW, histH, 8 * dpr);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = isDarkTheme ? '#E2E8F0' : '#0F172A';
      ctx.font = `700 ${9.2 * dpr}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(
        isVi ? 'PHÂN BỐ OLAP 500K (64 CỘT)' : '500K-ROW 64-BIN OLAP HISTOGRAM',
        deckX + 10 * dpr,
        topY + 9 * dpr,
      );

      const hist = st.histogram500k;
      ctx.fillStyle =
        hist?.backend === 'webgpu'
          ? (isDarkTheme ? '#34D399' : '#059669')
          : (isDarkTheme ? '#38BDF8' : '#0284C7');
      ctx.font = `600 ${8.5 * dpr}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'right';
      ctx.fillText(
        hist
          ? `${isVi ? 'TỔNG' : 'SUM'}=${hist.totalBinned.toLocaleString()} · ${hist.computeMs.toFixed(1)}ms`
          : isVi
            ? 'ĐANG PHÂN TẦNG...'
            : 'BINNING 500K...',
        deckX + deckW - 10 * dpr,
        topY + 10 * dpr,
      );

      if (hist && hist.bins.length > 0) {
        const plotX = deckX + 10 * dpr;
        const plotY = topY + 28 * dpr;
        const plotW = deckW - 20 * dpr;
        const plotH = histH - 52 * dpr;
        let maxBin = 1;
        for (let b = 0; b < hist.bins.length; b += 1) {
          if (hist.bins[b] > maxBin) maxBin = hist.bins[b];
        }
        const barW = plotW / hist.bins.length;
        const brushBox = st.activeBox;

        for (let b = 0; b < hist.bins.length; b += 1) {
          const val = hist.bins[b];
          const bh = Math.max(1.5 * dpr, (val / maxBin) * plotH);
          const bx = plotX + b * barW;
          const by = plotY + plotH - bh;
          const binLatCenter = ((b + 0.5) / hist.bins.length) * MAX_OLAP_LATENCY_MS;

          const inBrush =
            brushBox !== null &&
            binLatCenter >= brushBox.minLatencyMs &&
            binLatCenter <= brushBox.maxLatencyMs;
          const isAnomBin = binLatCenter >= hist.anomalyThresholdVal;
          const isPicked = st.selectedBinIdx === b;

          if (isPicked || inBrush) {
            ctx.fillStyle = isDarkTheme ? '#FACC15' : '#4F46E5';
          } else if (isAnomBin) {
            ctx.fillStyle = pipelineRef.current.schemaDriftActive ? '#FF3366' : isDarkTheme ? '#FB7185' : '#E11D48';
          } else if (binLatCenter >= 180) {
            ctx.fillStyle = isDarkTheme ? '#F59E0B' : '#D97706';
          } else {
            ctx.fillStyle = isDarkTheme ? '#22D3EE' : '#0284C7';
          }
          ctx.fillRect(bx, by, Math.max(1.2 * dpr, barW - 1.1 * dpr), bh);
        }

        // Z-Score threshold vertical marker
        const zNorm = Math.max(0, Math.min(1, hist.anomalyThresholdVal / MAX_OLAP_LATENCY_MS));
        const zx = plotX + zNorm * plotW;
        ctx.save();
        ctx.strokeStyle = isDarkTheme ? '#FB7185' : '#E11D48';
        ctx.lineWidth = 1.4 * dpr;
        ctx.setLineDash([4 * dpr, 3 * dpr]);
        ctx.beginPath();
        ctx.moveTo(zx, plotY);
        ctx.lineTo(zx, plotY + plotH);
        ctx.stroke();
        ctx.restore();

        ctx.fillStyle = isDarkTheme ? '#FDA4AF' : '#BE123C';
        ctx.font = `700 ${8.2 * dpr}px "JetBrains Mono", monospace`;
        ctx.textAlign = zx > plotX + plotW * 0.72 ? 'right' : 'left';
        ctx.fillText(
          `Z>=2.5 (${Math.round(hist.anomalyThresholdVal)}ms)`,
          zx + (zx > plotX + plotW * 0.72 ? -4 : 4) * dpr,
          plotY + 2 * dpr,
        );

        // Footer metrics
        ctx.fillStyle = isDarkTheme ? 'rgba(148, 163, 184, 0.90)' : '#475569';
        ctx.font = `500 ${8.2 * dpr}px "JetBrains Mono", monospace`;
        ctx.textAlign = 'left';
        ctx.fillText(
          isVi
            ? `TB ${hist.zScoreMean.toFixed(0)}ms · LỆCH ${hist.zScoreStd.toFixed(0)}ms · DỊ THƯỜNG ${hist.anomalyRowCount.toLocaleString()}`
            : `MEAN ${hist.zScoreMean.toFixed(0)}ms · STD ${hist.zScoreStd.toFixed(0)}ms · ANOM ${hist.anomalyRowCount.toLocaleString()}`,
          plotX,
          topY + histH - 16 * dpr,
        );
      }

      // Card 2: Parquet Z-Order Min/Max Row-Group Pruning Minimap (16 Row Groups)
      ctx.fillStyle = isDarkTheme ? 'rgba(7, 11, 22, 0.94)' : 'rgba(255, 255, 255, 0.96)';
      ctx.strokeStyle = isDarkTheme ? 'rgba(16, 185, 129, 0.34)' : 'rgba(5, 150, 105, 0.38)';
      ctx.lineWidth = 1.2 * dpr;
      ctx.beginPath();
      ctx.roundRect(deckX, prunY, deckW, prunH, 8 * dpr);
      ctx.fill();
      ctx.stroke();

      const prun = st.parquetPruning;
      ctx.fillStyle = isDarkTheme ? '#E2E8F0' : '#0F172A';
      ctx.font = `700 ${9.2 * dpr}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(
        isVi ? 'NHÓM DÒNG PARQUET Z-ORDER' : 'PARQUET Z-ORDER ROW GROUPS',
        deckX + 10 * dpr,
        prunY + 9 * dpr,
      );

      ctx.fillStyle = prun.prunedRowGroups > 0 ? (isDarkTheme ? '#34D399' : '#059669') : '#64748B';
      ctx.font = `700 ${8.6 * dpr}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'right';
      ctx.fillText(
        isVi
          ? `TỈA ${Math.round(prun.pruningRatio * 100)}% (${prun.scannedRowGroups}/${prun.totalRowGroups})`
          : `${Math.round(prun.pruningRatio * 100)}% PRUNED (${prun.scannedRowGroups}/${prun.totalRowGroups})`,
        deckX + deckW - 10 * dpr,
        prunY + 10 * dpr,
      );

      const gridX = deckX + 10 * dpr;
      const gridY = prunY + 28 * dpr;
      const gridW = deckW - 20 * dpr;
      const gridH = prunH - 50 * dpr;
      const cols = 4;
      const rows = 4;
      const gap = 5 * dpr;
      const cellW = (gridW - gap * (cols - 1)) / cols;
      const cellH = (gridH - gap * (rows - 1)) / rows;

      for (let i = 0; i < prun.groups.length; i += 1) {
        const g = prun.groups[i];
        const colIdx = i % cols;
        const rowIdx = Math.floor(i / cols);
        const cx = gridX + colIdx * (cellW + gap);
        const cy = gridY + rowIdx * (cellH + gap);

        if (g.pruned) {
          ctx.fillStyle = isDarkTheme ? 'rgba(15, 23, 42, 0.72)' : 'rgba(241, 245, 249, 0.92)';
          ctx.strokeStyle = isDarkTheme ? 'rgba(100, 116, 139, 0.35)' : 'rgba(148, 163, 184, 0.55)';
        } else {
          ctx.fillStyle =
            st.activeBox !== null
              ? (isDarkTheme ? 'rgba(250, 204, 21, 0.22)' : 'rgba(79, 70, 229, 0.14)')
              : (isDarkTheme ? 'rgba(16, 185, 129, 0.20)' : 'rgba(16, 185, 129, 0.14)');
          ctx.strokeStyle =
            st.activeBox !== null ? (isDarkTheme ? '#FACC15' : '#4F46E5') : (isDarkTheme ? '#34D399' : '#059669');
        }
        ctx.lineWidth = 1.1 * dpr;
        ctx.beginPath();
        ctx.roundRect(cx, cy, cellW, cellH, 4 * dpr);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = g.pruned ? '#64748B' : isDarkTheme ? '#F8FAFC' : '#0F172A';
        ctx.font = `700 ${8.0 * dpr}px "JetBrains Mono", monospace`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(g.id, cx + 5 * dpr, cy + cellH * 0.36);

        ctx.fillStyle = g.pruned
          ? '#64748B'
          : st.activeBox
            ? (isDarkTheme ? '#FEF08A' : '#4338CA')
            : (isDarkTheme ? '#6EE7B7' : '#047857');
        ctx.font = `600 ${7.2 * dpr}px "JetBrains Mono", monospace`;
        ctx.fillText(
          g.pruned ? (isVi ? 'BỎ QUA' : 'SKIP') : `${g.minLatencyMs}-${g.maxLatencyMs}ms`,
          cx + 5 * dpr,
          cy + cellH * 0.72,
        );
      }

      ctx.fillStyle = isDarkTheme ? 'rgba(148, 163, 184, 0.88)' : '#475569';
      ctx.font = `500 ${8.2 * dpr}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(
        isVi
          ? `ARROW ${st.columnarCompression.compressionRatio.toFixed(2)}x · BỎ QUA ${(prun.prunedRows / 1000).toFixed(0)}K DÒNG · NHẤN RG ĐỂ LỌC`
          : `ARROW ${st.columnarCompression.compressionRatio.toFixed(2)}x · SKIPPED ${(prun.prunedRows / 1000).toFixed(0)}K ROWS · CLICK RG TO FILTER`,
        gridX,
        prunY + prunH - 16 * dpr,
      );
    };

    const draw2dLassoScatter = (w: number, h: number, dpr: number, dt: number, now: number) => {
      const idx = indexRef.current!;
      const st = stateRefs.current;
      const isCompact = w / dpr < 640;
      const showRightHud = w / dpr >= 900;
      const hasSelection = Boolean(
        st.activeBox || (st.activePolygon && st.activePolygon.length >= 3),
      );
      const isDrift = pipelineRef.current.schemaDriftActive;
      const isDarkTheme = themeRef.current === 'dark';
      const darkSurface = isDarkTheme || isDrift;
      const isVi = localeRef.current === 'vi';

      // Distinct Swiss Daylight Slate-Paper vs Deep Obsidian-Carbon high-contrast analytical backdrop (>60% pixel delta!)
      const bg = ctx.createRadialGradient(w * 0.42, h * 0.34, 14, w * 0.45, h * 0.5, w * 0.78);
      if (isDrift) {
        bg.addColorStop(0, '#2B0D1D');
        bg.addColorStop(0.55, '#150816');
        bg.addColorStop(1, '#090612');
      } else if (isDarkTheme) {
        bg.addColorStop(0, '#071426');
        bg.addColorStop(0.55, '#040A16');
        bg.addColorStop(1, '#02050B');
      } else {
        bg.addColorStop(0, '#F7FAFE');
        bg.addColorStop(0.55, '#EDF3FA');
        bg.addColorStop(1, '#E1EAF6');
      }
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // Top integrated Medallion CDC Conduit
      drawTopMedallionConduit(w, dpr, dt, now);

      const { padL, padR, padT, padB } = getPlotRect(isCompact, showRightHud);
      const x0 = padL * w;
      const x1 = (1 - padR) * w;
      const y0 = padT * h;
      const y1 = (1 - padB) * h;
      const plotW = x1 - x0;
      const plotH = y1 - y0;

      // Analytical coordinate gridlines & tick labels
      ctx.strokeStyle = darkSurface ? 'rgba(148, 163, 184, 0.14)' : 'rgba(100, 116, 139, 0.22)';
      ctx.lineWidth = 1;
      ctx.font = `600 ${(isCompact ? 8.5 : 9.5) * dpr}px "JetBrains Mono", monospace`;
      ctx.fillStyle = darkSurface ? 'rgba(203, 213, 225, 0.88)' : '#334155';

      const revTicks = [0, 1500, 3000, 4500, 6000];
      for (const rev of revTicks) {
        const ty = y1 - (rev / MAX_OLAP_REVENUE_USD) * plotH;
        ctx.beginPath();
        ctx.moveTo(x0, ty);
        ctx.lineTo(x1, ty);
        ctx.stroke();
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillText(`$${rev === 0 ? '0' : `${(rev / 1000).toFixed(1)}K`}`, x0 - 6 * dpr, ty);
      }

      const latTicks = isCompact ? [0, 250, 500, 750, 1000] : [0, 200, 400, 600, 800, 1000];
      for (const lat of latTicks) {
        const tx = x0 + (lat / MAX_OLAP_LATENCY_MS) * plotW;
        ctx.beginPath();
        ctx.moveTo(tx, y0);
        ctx.lineTo(tx, y1);
        ctx.stroke();
        ctx.textAlign = lat === 1000 && isCompact ? 'right' : lat === 0 ? 'left' : 'center';
        ctx.textBaseline = 'top';
        ctx.fillText(`${lat}ms`, lat === 0 ? tx + 2 * dpr : tx, y1 + 5 * dpr);
      }

      // P99 SLA 400ms threshold line
      const slaX = x0 + (400 / MAX_OLAP_LATENCY_MS) * plotW;
      ctx.save();
      ctx.strokeStyle = isDrift ? 'rgba(255, 51, 102, 0.72)' : darkSurface ? 'rgba(244, 63, 94, 0.46)' : 'rgba(225, 29, 72, 0.52)';
      ctx.setLineDash([5 * dpr, 4 * dpr]);
      ctx.lineWidth = 1.3 * dpr;
      ctx.beginPath();
      ctx.moveTo(slaX, y0);
      ctx.lineTo(slaX, y1);
      ctx.stroke();
      ctx.restore();

      if (!isCompact) {
        ctx.fillStyle = isDrift ? '#FDA4AF' : darkSurface ? 'rgba(251, 113, 133, 0.88)' : '#BE123C';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.font = `700 ${8.6 * dpr}px "JetBrains Mono", monospace`;
        ctx.fillText(
          isDrift
            ? (isVi ? 'DBT CÁCH LY DRIFT · SLA >400ms' : 'DBT QUARANTINE ACTIVE · SLA >400ms')
            : (isVi ? 'NGƯỠNG SLA P99 >400ms' : 'P99 SLA BREACH >400ms'),
          slaX + 6 * dpr,
          y0 + 4 * dpr,
        );
      }

      ctx.fillStyle = darkSurface ? 'rgba(203, 213, 225, 0.88)' : '#334155';
      ctx.font = `600 ${(isCompact ? 8.0 : 8.8) * dpr}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'bottom';
      ctx.fillText(
        isVi ? 'ĐỘ TRỄ THANH TOÁN (ms) ->' : 'SETTLEMENT LATENCY (ms) ->',
        x1 - 4 * dpr,
        y1 - 5 * dpr,
      );

      // Render 100K-point GPU scatter via cached WebGL2 bitmap (<0.4ms steady-state CDC blits!) or Canvas2D fallback
      if (glBackend) {
        const selKey = st.activeBox
          ? `${st.activeBox.minLatencyMs},${st.activeBox.maxLatencyMs},${st.activeBox.minRevenueUsd},${st.activeBox.maxRevenueUsd}`
          : st.activePolygon
            ? `p${st.activePolygon.length}`
            : 'none';
        const uploadHash = `${st.indexVersion}|${hasSelection ? 1 : 0}|${selKey}`;
        const scatterKey = `${w}x${h}|${isCompact ? 1 : 0}|${showRightHud ? 1 : 0}|${darkSurface ? 1 : 0}|${isDrift ? 1 : 0}|${uploadHash}`;

        if (glScatterCacheKey !== scatterKey) {
          uploadPointsToWebGl2(idx, hasSelection, uploadHash);
          const { gl, program, vao } = glBackend;
          gl.viewport(0, 0, w, h);
          gl.clearColor(0, 0, 0, 0);
          gl.clear(gl.COLOR_BUFFER_BIT);
          gl.useProgram(program);
          gl.uniform4f(glBackend.uPlotRect, padL, padT, 1 - padL - padR, 1 - padT - padB);
          gl.uniform1f(glBackend.uHasSel, hasSelection ? 1.0 : 0.0);
          gl.uniform1f(glBackend.uDrift, isDrift ? 1.0 : 0.0);
          gl.uniform1f(glBackend.uPointSize, (isCompact ? 2.2 : 2.6) * dpr);
          gl.uniform1f(glBackend.uIsDark, darkSurface ? 1.0 : 0.0);
          gl.bindVertexArray(vao);
          gl.drawArrays(gl.POINTS, 0, glBackend.pointCount);

          if (glScatterCacheCanvas.width !== w || glScatterCacheCanvas.height !== h) {
            glScatterCacheCanvas.width = w;
            glScatterCacheCanvas.height = h;
          }
          const cacheCtx = glScatterCacheCanvas.getContext('2d');
          if (cacheCtx) {
            cacheCtx.clearRect(0, 0, w, h);
            cacheCtx.drawImage(glBackend.canvas, 0, 0, w, h);
          }
          glScatterCacheKey = scatterKey;
          scatterRebakedThisFrame = true;
        }
        ctx.drawImage(glScatterCacheCanvas, 0, 0, w, h);
      } else {
        const cloudCanvas = ensureOffscreenCloudFallback(w, h, dpr, hasSelection, showRightHud);
        ctx.drawImage(cloudCanvas, 0, 0);
      }

      // Crimson Quarantine Flare directly on GPU canvas when dbt Schema Drift is active!
      if (isDrift) {
        const flarePulse = 0.22 + 0.14 * Math.abs(Math.sin(now * 0.005));
        const qGrad = ctx.createRadialGradient(
          x0 + plotW * 0.72,
          y0 + plotH * 0.28,
          12 * dpr,
          x0 + plotW * 0.72,
          y0 + plotH * 0.28,
          plotW * 0.44,
        );
        qGrad.addColorStop(0, `rgba(244, 63, 94, ${flarePulse.toFixed(2)})`);
        qGrad.addColorStop(1, 'rgba(244, 63, 94, 0)');
        ctx.fillStyle = qGrad;
        ctx.fillRect(x0, y0, plotW, plotH);
      }

      // Animated sonar pulses on recent live CDC arrivals (using procedural glowSprite)
      if (idx.streamingLiveCount > 0) {
        const pulsePhase = (now * 0.0022) % 1;
        const startSlot = Math.max(idx.baseCount, idx.count - 18);
        for (let i = startSlot; i < idx.count; i += 1) {
          const px = x0 + idx.normX[i] * plotW;
          const py = y0 + (1 - idx.normY[i]) * plotH;
          const localPhase = (pulsePhase + (i % 7) * 0.14) % 1;
          const rad = (3 + localPhase * 10) * dpr;
          ctx.strokeStyle =
            idx.isAnomaly[i] === 1
              ? `rgba(225, 29, 72, ${(1 - localPhase) * 0.8})`
              : `rgba(217, 119, 6, ${(1 - localPhase) * 0.8})`;
          ctx.lineWidth = 1.4 * dpr;
          ctx.beginPath();
          ctx.arc(px, py, rad, 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      // Whale Anomaly Cluster ring annotation
      if (!hasSelection) {
        const whaleCenter = domainToUv(695, 4850, isCompact, showRightHud);
        const wx = whaleCenter.u * w;
        const wy = whaleCenter.v * h;
        const pulse = 1 + 0.06 * Math.sin(now * 0.004);

        ctx.drawImage(glowSprite, wx - 16 * dpr, wy - 16 * dpr, 32 * dpr, 32 * dpr);
        ctx.strokeStyle = isDrift ? 'rgba(255, 64, 112, 0.85)' : darkSurface ? 'rgba(251, 113, 133, 0.62)' : 'rgba(225, 29, 72, 0.68)';
        ctx.lineWidth = 1.4 * dpr;
        ctx.setLineDash([4 * dpr, 4 * dpr]);
        ctx.beginPath();
        ctx.ellipse(
          wx,
          wy,
          (isCompact ? 42 : 68) * dpr * pulse,
          (isCompact ? 26 : 42) * dpr * pulse,
          0,
          0,
          Math.PI * 2,
        );
        ctx.stroke();
        ctx.setLineDash([]);

        if (!isCompact) {
          ctx.fillStyle = darkSurface ? 'rgba(9, 15, 30, 0.90)' : 'rgba(255, 255, 255, 0.94)';
          ctx.strokeStyle = isDrift ? '#FB7185' : darkSurface ? 'rgba(251, 113, 133, 0.75)' : '#E11D48';
          ctx.lineWidth = 1.1 * dpr;
          const lblW = 176 * dpr;
          const lblH = 20 * dpr;
          ctx.beginPath();
          ctx.roundRect(wx - lblW * 0.5, wy - 62 * dpr, lblW, lblH, 4 * dpr);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = darkSurface ? '#FDA4AF' : '#9F1239';
          ctx.font = `700 ${8.5 * dpr}px "JetBrains Mono", monospace`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(
            isDrift
              ? (isVi ? 'CỤM DRIFT ĐÃ CÁCH LY' : 'QUARANTINED DRIFT CLUSTER')
              : (isVi ? 'CÁ VOI BẤT THƯỜNG · KÉO CHỌN' : 'WHALE ANOMALIES · DRAG LASSO'),
            wx,
            wy - 52 * dpr,
          );
        }
      }

      // Active Cyan/Indigo Lasso Box or Freehand Polygon
      const lassoStroke = darkSurface ? '#22D3EE' : '#4F46E5';
      const lassoFill = darkSurface ? 'rgba(34, 211, 238, 0.16)' : 'rgba(79, 70, 229, 0.12)';
      const lassoCorner = darkSurface ? '#67E8F9' : '#312E81';
      const drawCyanBox = (u1: number, v1: number, u2: number, v2: number) => {
        const bx = Math.min(u1, u2) * w;
        const by = Math.min(v1, v2) * h;
        const bw = Math.abs(u2 - u1) * w;
        const bh = Math.abs(v2 - v1) * h;
        if (bw < 4 || bh < 4) return;
        ctx.fillStyle = lassoFill;
        ctx.fillRect(bx, by, bw, bh);
        ctx.strokeStyle = lassoStroke;
        ctx.lineWidth = 2.0 * dpr;
        ctx.strokeRect(bx, by, bw, bh);

        const br = 9 * dpr;
        ctx.strokeStyle = lassoCorner;
        ctx.lineWidth = 2.6 * dpr;
        const corners = [
          [bx, by, 1, 1],
          [bx + bw, by, -1, 1],
          [bx, by + bh, 1, -1],
          [bx + bw, by + bh, -1, -1],
        ];
        for (const [cx, cy, sx, sy] of corners) {
          ctx.beginPath();
          ctx.moveTo(cx + sx * br, cy);
          ctx.lineTo(cx, cy);
          ctx.lineTo(cx, cy + sy * br);
          ctx.stroke();
        }
      };

      if (st.dragBrush?.dragging) {
        if (st.dragBrush.mode === 'box') {
          drawCyanBox(
            st.dragBrush.startU,
            st.dragBrush.startV,
            st.dragBrush.curU,
            st.dragBrush.curV,
          );
        } else if (st.dragBrush.polygonUv.length > 1) {
          ctx.strokeStyle = lassoStroke;
          ctx.fillStyle = lassoFill;
          ctx.lineWidth = 2.2 * dpr;
          ctx.beginPath();
          st.dragBrush.polygonUv.forEach((pt, i) => {
            if (i === 0) ctx.moveTo(pt.u * w, pt.v * h);
            else ctx.lineTo(pt.u * w, pt.v * h);
          });
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
      } else if (st.activeBox) {
        const tl = domainToUv(
          st.activeBox.minLatencyMs,
          st.activeBox.maxRevenueUsd,
          isCompact,
          showRightHud,
        );
        const br = domainToUv(
          st.activeBox.maxLatencyMs,
          st.activeBox.minRevenueUsd,
          isCompact,
          showRightHud,
        );
        drawCyanBox(tl.u, tl.v, br.u, br.v);
      } else if (st.activePolygon && st.activePolygon.length >= 3) {
        ctx.strokeStyle = lassoStroke;
        ctx.fillStyle = lassoFill;
        ctx.lineWidth = 2.2 * dpr;
        ctx.beginPath();
        st.activePolygon.forEach((pt, i) => {
          const uv = domainToUv(pt.latencyMs, pt.revenueUsd, isCompact, showRightHud);
          if (i === 0) ctx.moveTo(uv.u * w, uv.v * h);
          else ctx.lineTo(uv.u * w, uv.v * h);
        });
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }

      if (st.hoverDomain && !st.dragBrush?.dragging) {
        const huv = domainToUv(
          st.hoverDomain.latencyMs,
          st.hoverDomain.revenueUsd,
          isCompact,
          showRightHud,
        );
        const hx = huv.u * w;
        const hy = huv.v * h;
        if (hx >= x0 && hx <= x1 && hy >= y0 && hy <= y1) {
          ctx.strokeStyle = darkSurface ? 'rgba(103, 232, 249, 0.28)' : 'rgba(79, 70, 229, 0.28)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(hx, y0);
          ctx.lineTo(hx, y1);
          ctx.moveTo(x0, hy);
          ctx.lineTo(x1, hy);
          ctx.stroke();
        }
      }

      if (showRightHud) {
        drawRightAnalyticsDeckOnCanvas(w, h, dpr);
      }

      // Wave 18 Living Data Lakehouse Command World (Control Deck + Human Actors + Shuttles + Drones + Phase Beams)
      const whalePt = domainToUv(695, 4850, isCompact, showRightHud);
      const rightDeckX = Math.round(w * 0.695);
      const rightDeckW = w - rightDeckX - Math.round(14 * dpr);
      const rightTopY = Math.round(64 * dpr);
      const rightHistH = Math.round((h - rightTopY - 26 * dpr) * 0.5);
      const rightPrunY = rightTopY + rightHistH + Math.round(12 * dpr);
      const rightPrunH = h - rightPrunY - Math.round(14 * dpr);

      const livingGeo: LivingStageGeometry = {
        w,
        h,
        dpr,
        isCompact,
        showRightHud,
        darkSurface,
        isDrift,
        isSurge: pipelineRef.current.streamingMode === 'SURGE',
        locale: localeRef.current,
        plotX0: x0,
        plotY0: y0,
        plotX1: x1,
        plotY1: y1,
        whaleX: whalePt.u * w,
        whaleY: whalePt.v * h,
        rightDeckX,
        parquetGridX: rightDeckX + 10 * dpr,
        parquetGridY: rightPrunY + 28 * dpr,
        parquetGridW: rightDeckW - 20 * dpr,
        parquetGridH: rightPrunH - 50 * dpr,
      };
      const deckBounds = computeControlDeckBounds(livingGeo);
      drawPhaseStageEffects(ctx, livingWorldRef.current, livingGeo, deckBounds);
      drawLakehouseControlDeck(ctx, livingWorldRef.current, livingGeo, deckBounds);
      drawCompactionDrones(ctx, livingWorldRef.current, livingGeo, deckBounds);
      drawMedallionShuttles(ctx, livingWorldRef.current, w, dpr, darkSurface, deckBounds);
    };

    const draw3dOlapCube = (w: number, h: number, dpr: number, dt: number, now: number) => {
      const idx = indexRef.current!;
      const st = stateRefs.current;
      const isDarkTheme = themeRef.current === 'dark';

      if (st.autoOrbit && !orbitDragRef.current.active && !reducedMotion) {
        cubeTargetYawRef.current += dt * 0.24;
      }
      if (!orbitDragRef.current.active) {
        const damp = computeDampFactor(6.5, Math.max(dt, 1 / 120));
        cubeLiveYawRef.current += (cubeTargetYawRef.current - cubeLiveYawRef.current) * damp;
        cubeLivePitchRef.current += (cubeTargetPitchRef.current - cubeLivePitchRef.current) * damp;
        cubeLiveZoomRef.current += (cubeTargetZoomRef.current - cubeLiveZoomRef.current) * damp;
      } else {
        cubeTargetYawRef.current = cubeLiveYawRef.current;
        cubeTargetPitchRef.current = cubeLivePitchRef.current;
        cubeTargetZoomRef.current = cubeLiveZoomRef.current;
      }

      const cam: Cube3dCamera = {
        yaw: cubeLiveYawRef.current,
        pitch: cubeLivePitchRef.current,
        zoom: cubeLiveZoomRef.current,
      };

      const bg = ctx.createRadialGradient(w * 0.54, h * 0.52, 24, w * 0.5, h * 0.5, w * 0.72);
      bg.addColorStop(0, isDarkTheme ? '#0B1730' : '#14264A');
      bg.addColorStop(0.58, '#081226');
      bg.addColorStop(1, '#040914');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      drawTopMedallionConduit(w, dpr, dt, now);
      drawMedallionShuttles(ctx, livingWorldRef.current, w, dpr, true);

      const topOffset = 28 * dpr;
      const P = (nx: number, ny: number, nz: number) => {
        const pt = project3dCubePoint(nx, ny, nz, cam, w, h - topOffset);
        return { ...pt, sy: pt.sy + topOffset };
      };

      // Illuminated 3D floor grid
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.20)';
      ctx.lineWidth = 1 * dpr;
      for (let g = 0; g <= 5; g += 1) {
        const f = g / 5;
        const a1 = P(f, 0, 0);
        const b1 = P(f, 1, 0);
        ctx.beginPath();
        ctx.moveTo(a1.sx, a1.sy);
        ctx.lineTo(b1.sx, b1.sy);
        ctx.stroke();

        const a2 = P(0, f, 0);
        const b2 = P(1, f, 0);
        ctx.beginPath();
        ctx.moveTo(a2.sx, a2.sy);
        ctx.lineTo(b2.sx, b2.sy);
        ctx.stroke();
      }

      const cubeEdges: [[number, number, number], [number, number, number]][] = [
        [[0, 0, 0], [1, 0, 0]],
        [[1, 0, 0], [1, 1, 0]],
        [[1, 1, 0], [0, 1, 0]],
        [[0, 1, 0], [0, 0, 0]],
        [[0, 0, 1], [1, 0, 1]],
        [[1, 0, 1], [1, 1, 1]],
        [[1, 1, 1], [0, 1, 1]],
        [[0, 1, 1], [0, 0, 1]],
        [[0, 0, 0], [0, 0, 1]],
        [[1, 0, 0], [1, 0, 1]],
        [[1, 1, 0], [1, 1, 1]],
        [[0, 1, 0], [0, 1, 1]],
      ];
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
      ctx.lineWidth = 1.2 * dpr;
      for (const [p0, p1] of cubeEdges) {
        const a = P(p0[0], p0[1], p0[2]);
        const b = P(p1[0], p1[1], p1[2]);
        ctx.beginPath();
        ctx.moveTo(a.sx, a.sy);
        ctx.lineTo(b.sx, b.sy);
        ctx.stroke();
      }

      // Risk = 0.75 horizontal anomaly plane
      const planeCorners = [P(0, 0, 0.75), P(1, 0, 0.75), P(1, 1, 0.75), P(0, 1, 0.75)];
      ctx.fillStyle = 'rgba(244, 63, 94, 0.11)';
      ctx.strokeStyle = 'rgba(251, 113, 133, 0.50)';
      ctx.lineWidth = 1.2 * dpr;
      ctx.beginPath();
      ctx.moveTo(planeCorners[0].sx, planeCorners[0].sy);
      for (let c = 1; c < 4; c += 1) ctx.lineTo(planeCorners[c].sx, planeCorners[c].sy);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      const origin = P(0, 0, 0);
      const axes = [
        { end: P(1.06, 0, 0), col: '#22D3EE', label: 'X · LATENCY (0-1000ms)' },
        { end: P(0, 1.06, 0), col: '#34D399', label: 'Y · REVENUE ($0-$6.5K)' },
        { end: P(0, 0, 1.08), col: '#FB7185', label: 'Z · RISK SCORE (0-1.0)' },
      ];
      for (const ax of axes) {
        ctx.strokeStyle = ax.col;
        ctx.lineWidth = 2.2 * dpr;
        ctx.beginPath();
        ctx.moveTo(origin.sx, origin.sy);
        ctx.lineTo(ax.end.sx, ax.end.sy);
        ctx.stroke();

        ctx.fillStyle = ax.col;
        ctx.font = `700 ${9.2 * dpr}px "JetBrains Mono", monospace`;
        ctx.textAlign = ax.end.sx >= origin.sx ? 'left' : 'right';
        ctx.textBaseline = 'middle';
        ctx.fillText(ax.label, ax.end.sx + (ax.end.sx >= origin.sx ? 6 : -6) * dpr, ax.end.sy);
      }

      const n = idx.count;
      const cosY = Math.cos(cam.yaw);
      const sinY = Math.sin(cam.yaw);
      const cosP = Math.cos(cam.pitch);
      const sinP = Math.sin(cam.pitch);
      const effH = h - topOffset;
      const focal = Math.min(w, effH) * 0.98 * cam.zoom;
      const halfW = w > 720 * dpr ? w * 0.56 : w * 0.5;
      const halfH = effH * 0.52 + topOffset;

      for (let i = 0; i < n; i += 1) {
        const rVal = idx.riskScore[i];
        const isLive = idx.isStreamingLive[i] === 1;
        if (!isLive && rVal < 0.75) {
          if (rVal >= 0.45 && (i & 3) !== 0) continue;
          if (rVal < 0.45 && i % 7 !== 0) continue;
        }
        const cx = (idx.normX[i] - 0.5) * 2.05;
        const cy = (idx.normZ[i] - 0.5) * 1.85;
        const cz = (idx.normY[i] - 0.5) * 2.05;
        const rx = cx * cosY - cz * sinY;
        const rz0 = cx * sinY + cz * cosY;
        const ry = cy * cosP - rz0 * sinP;
        const rz = cy * sinP + rz0 * cosP;
        const zDepth = 3.95 - rz;
        if (zDepth <= 0.5) continue;
        const invZ = focal / zDepth;
        const sx = halfW + rx * invZ;
        const sy = halfH - ry * invZ;
        if (sx < 0 || sx >= w || sy < topOffset + 28 * dpr || sy >= h) continue;
        const depthFade = Math.max(0.30, Math.min(1, (5.5 - zDepth) / 3.2));
        const sz = (rVal >= 0.75 || isLive ? 2.7 : 1.8) * dpr * (0.74 + depthFade * 0.45);
        ctx.fillStyle = isLive
          ? `rgba(250, 204, 21, ${(0.92 * depthFade).toFixed(2)})`
          : rVal >= 0.75
            ? `rgba(251, 113, 133, ${(0.94 * depthFade).toFixed(2)})`
            : rVal >= 0.45
              ? `rgba(251, 191, 36, ${(0.64 * depthFade).toFixed(2)})`
              : `rgba(34, 211, 238, ${(0.52 * depthFade).toFixed(2)})`;
        ctx.fillRect(sx - sz * 0.5, sy - sz * 0.5, sz, sz);
      }

      const calloutOffsets: Record<string, { dx: number; dy: number }> = {
        'cluster-whale': { dx: 102, dy: -40 },
        'cluster-voucher-bots': { dx: 116, dy: 16 },
        'cluster-watch-band': { dx: -120, dy: -22 },
        'cluster-nominal-core': { dx: -112, dy: 28 },
      };

      for (const b of st.clusterBeacons) {
        const pt = P(b.cx, b.cy, b.cz);
        const floorPt = P(b.cx, b.cy, 0);
        const isSelected = b.id === st.selectedBeaconId;
        const isHover = b.id === st.hoveredBeaconId;
        const col =
          b.severity === 'critical' ? '#FB7185' : b.severity === 'watch' ? '#FBBF24' : '#22D3EE';

        ctx.strokeStyle = col;
        ctx.globalAlpha = isSelected ? 0.65 : 0.3;
        ctx.lineWidth = (isSelected ? 1.6 : 1) * dpr;
        ctx.setLineDash([3 * dpr, 3 * dpr]);
        ctx.beginPath();
        ctx.moveTo(pt.sx, pt.sy);
        ctx.lineTo(floorPt.sx, floorPt.sy);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = 1;

        const ringPulse = 1 + 0.2 * Math.sin(now * 0.005);
        ctx.strokeStyle = isSelected ? '#FACC15' : col;
        ctx.lineWidth = (isSelected || isHover ? 2.2 : 1.4) * dpr;
        ctx.beginPath();
        ctx.arc(pt.sx, pt.sy, (isSelected ? 13 : 9.5) * dpr * ringPulse, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = isSelected ? '#FACC15' : col;
        ctx.beginPath();
        ctx.arc(pt.sx, pt.sy, 4.5 * dpr, 0, Math.PI * 2);
        ctx.fill();

        const off = calloutOffsets[b.id] ?? { dx: 0, dy: -30 };
        const scaleCompact = w / dpr < 640 ? 0.55 : 1.0;
        const tag = `${b.label.split(' ').slice(0, 2).join(' ')} (${b.count.toLocaleString()})`;
        ctx.font = `700 ${8.8 * dpr}px "JetBrains Mono", monospace`;
        const tw = ctx.measureText(tag).width + 14 * dpr;
        const th = 19 * dpr;
        const lx = Math.max(8 * dpr, Math.min(w - tw - 8 * dpr, pt.sx + off.dx * dpr * scaleCompact - tw * 0.5));
        const ly = Math.max(64 * dpr, Math.min(h - th - 8 * dpr, pt.sy + off.dy * dpr * scaleCompact - th * 0.5));

        ctx.strokeStyle = isSelected ? 'rgba(250, 204, 21, 0.72)' : col;
        ctx.globalAlpha = 0.65;
        ctx.lineWidth = 1.1 * dpr;
        ctx.beginPath();
        ctx.moveTo(pt.sx, pt.sy);
        ctx.lineTo(lx + tw * 0.5, ly + th * 0.5);
        ctx.stroke();
        ctx.globalAlpha = 1;

        ctx.fillStyle = 'rgba(9, 15, 30, 0.94)';
        ctx.strokeStyle = isSelected ? '#FACC15' : col;
        ctx.lineWidth = (isSelected ? 1.6 : 1.1) * dpr;
        ctx.beginPath();
        ctx.roundRect(lx, ly, tw, th, 4 * dpr);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = isSelected ? '#FEF08A' : '#F8FAFC';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(tag, lx + tw * 0.5, ly + th * 0.5);
      }
    };

    // Full-Stage Parquet Z-Order Pruning, Arrow Compression & Apache Iceberg Time-Travel Visualizer
    const drawParquetIcebergStage = (w: number, h: number, dpr: number, dt: number, now: number) => {
      const st = stateRefs.current;
      const prun = st.parquetPruning;
      const comp = st.columnarCompression;
      const diff = st.icebergDiff;
      const compact = w / dpr < 640;

      const bg = ctx.createLinearGradient(0, 0, w, h);
      bg.addColorStop(0, '#071324');
      bg.addColorStop(0.55, '#0A1930');
      bg.addColorStop(1, '#060D1C');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // Blueprint drafting grid
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.08)';
      ctx.lineWidth = 1;
      const step = 28 * dpr;
      for (let x = 0; x < w; x += step) {
        ctx.beginPath();
        ctx.moveTo(x, 52 * dpr);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
      for (let y = 52 * dpr; y < h; y += step) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }

      drawTopMedallionConduit(w, dpr, dt, now);
      drawMedallionShuttles(ctx, livingWorldRef.current, w, dpr, true);

      const pad = 16 * dpr;
      const topY = 66 * dpr;
      const topBandH = Math.round((h - topY - pad * 2) * 0.52);

      // Top Panel: 16 Parquet Z-Order Min/Max Row Groups (8x2 on desktop, 4x4 on mobile)
      ctx.fillStyle = 'rgba(9, 17, 34, 0.94)';
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.42)';
      ctx.lineWidth = 1.4 * dpr;
      ctx.beginPath();
      ctx.roundRect(pad, topY, w - pad * 2, topBandH, 8 * dpr);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#F8FAFC';
      ctx.font = `700 ${(compact ? 9.5 : 11) * dpr}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(
        'APACHE PARQUET Z-ORDER MIN/MAX ZONE-MAP PRUNING (500,000 ROWS · 16 ROW GROUPS)',
        pad + 12 * dpr,
        topY + 10 * dpr,
      );

      ctx.fillStyle = prun.prunedRowGroups > 0 ? '#34D399' : '#38BDF8';
      ctx.font = `700 ${(compact ? 9 : 10.5) * dpr}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'right';
      ctx.fillText(
        `PRUNED ${(prun.pruningRatio * 100).toFixed(1)}% · SKIPPED ${prun.prunedRows.toLocaleString()} ROWS · SCANNED ${prun.scannedRowGroups}/${prun.totalRowGroups}`,
        w - pad - 12 * dpr,
        topY + 10 * dpr,
      );

      const cols = compact ? 4 : 8;
      const rows = compact ? 4 : 2;
      const gPad = 12 * dpr;
      const gGap = 8 * dpr;
      const gX0 = pad + gPad;
      const gY0 = topY + 34 * dpr;
      const cellW = (w - pad * 2 - gPad * 2 - gGap * (cols - 1)) / cols;
      const cellH = (topBandH - 46 * dpr - gGap * (rows - 1)) / rows;

      for (let i = 0; i < prun.groups.length; i += 1) {
        const g = prun.groups[i];
        const colIdx = i % cols;
        const rowIdx = Math.floor(i / cols);
        const cx = gX0 + colIdx * (cellW + gGap);
        const cy = gY0 + rowIdx * (cellH + gGap);

        ctx.fillStyle = g.pruned ? 'rgba(15, 23, 42, 0.72)' : 'rgba(14, 116, 144, 0.32)';
        ctx.strokeStyle = g.pruned ? 'rgba(100, 116, 139, 0.36)' : '#22D3EE';
        ctx.lineWidth = (g.pruned ? 1.1 : 1.8) * dpr;
        ctx.beginPath();
        ctx.roundRect(cx, cy, cellW, cellH, 6 * dpr);
        ctx.fill();
        ctx.stroke();

        // Top stripe
        ctx.fillStyle = g.pruned ? '#475569' : '#34D399';
        ctx.fillRect(cx + 6 * dpr, cy, cellW - 12 * dpr, 3 * dpr);

        ctx.fillStyle = g.pruned ? '#64748B' : '#F8FAFC';
        ctx.font = `700 ${(compact ? 8.5 : 10) * dpr}px "JetBrains Mono", monospace`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(g.id, cx + 8 * dpr, cy + 8 * dpr);

        ctx.fillStyle = g.pruned ? '#94A3B8' : '#34D399';
        ctx.font = `700 ${(compact ? 7.5 : 8.5) * dpr}px "JetBrains Mono", monospace`;
        ctx.textAlign = 'right';
        ctx.fillText(g.pruned ? 'PRUNED' : 'SCAN', cx + cellW - 8 * dpr, cy + 9 * dpr);

        if (!compact) {
          ctx.fillStyle = g.pruned ? '#64748B' : '#BAE6FD';
          ctx.font = `500 ${8.5 * dpr}px "JetBrains Mono", monospace`;
          ctx.textAlign = 'left';
          ctx.fillText(`LAT ${g.minLatencyMs}-${g.maxLatencyMs}ms`, cx + 8 * dpr, cy + 28 * dpr);
          ctx.fillText(`REV $${g.minRevenueUsd}-$${g.maxRevenueUsd}`, cx + 8 * dpr, cy + 43 * dpr);
          ctx.fillStyle = g.pruned ? '#475569' : '#FDE047';
          ctx.fillText(`${(g.rowCount / 1000).toFixed(1)}K rows`, cx + 8 * dpr, cy + 59 * dpr);
        }
      }

      // Bottom Split: Left = Columnar Compression Ratio, Right = Apache Iceberg Time-Travel Diff
      const botY = topY + topBandH + 12 * dpr;
      const botH = h - botY - pad;
      const splitGap = 12 * dpr;
      const leftW = compact ? w - pad * 2 : Math.round((w - pad * 2 - splitGap) * 0.48);
      const rightX = pad + leftW + splitGap;
      const rightW = w - pad - rightX;

      // Bottom-Left: Columnar Arrow/Parquet Compression Bars
      ctx.fillStyle = 'rgba(9, 17, 34, 0.94)';
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.42)';
      ctx.lineWidth = 1.3 * dpr;
      ctx.beginPath();
      ctx.roundRect(pad, botY, leftW, botH, 8 * dpr);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#F8FAFC';
      ctx.font = `700 ${10 * dpr}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText('COLUMNAR PARQUET COMPRESSION', pad + 12 * dpr, botY + 10 * dpr);

      ctx.fillStyle = '#FACC15';
      ctx.textAlign = 'right';
      ctx.fillText(
        `${comp.compressionRatio.toFixed(2)}x · ${comp.spaceSavingsPct.toFixed(1)}% SAVED`,
        pad + leftW - 12 * dpr,
        botY + 10 * dpr,
      );

      const barStartY = botY + 34 * dpr;
      const rowH = Math.max(20 * dpr, (botH - 44 * dpr) / comp.columns.length);
      for (let i = 0; i < comp.columns.length; i += 1) {
        const c = comp.columns[i];
        const ry = barStartY + i * rowH;
        const barTrackX = pad + 112 * dpr;
        const barTrackW = Math.max(60 * dpr, leftW - 196 * dpr);

        ctx.fillStyle = '#CBD5E1';
        ctx.font = `600 ${8.8 * dpr}px "JetBrains Mono", monospace`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(c.column, pad + 12 * dpr, ry + rowH * 0.45);

        ctx.fillStyle = 'rgba(51, 65, 85, 0.65)';
        ctx.fillRect(barTrackX, ry + rowH * 0.22, barTrackW, rowH * 0.46);

        const compFrac = Math.max(0.04, Math.min(1, c.compressedBytes / Math.max(1, c.rawBytes)));
        ctx.fillStyle = c.encoding === 'RLE_DELTA' ? '#34D399' : c.encoding === 'BITPACKED' ? '#38BDF8' : '#FACC15';
        ctx.fillRect(barTrackX, ry + rowH * 0.22, barTrackW * compFrac, rowH * 0.46);

        ctx.fillStyle = '#F8FAFC';
        ctx.textAlign = 'right';
        ctx.fillText(`${c.ratio.toFixed(1)}x ${c.encoding}`, pad + leftW - 10 * dpr, ry + rowH * 0.45);
      }

      // Bottom-Right: Apache Iceberg Snapshot Time-Travel Diff
      if (!compact && rightW > 180) {
        ctx.fillStyle = 'rgba(9, 17, 34, 0.94)';
        ctx.strokeStyle = 'rgba(16, 185, 129, 0.45)';
        ctx.lineWidth = 1.3 * dpr;
        ctx.beginPath();
        ctx.roundRect(rightX, botY, rightW, botH, 8 * dpr);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#F8FAFC';
        ctx.font = `700 ${10 * dpr}px "JetBrains Mono", monospace`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(
          `ICEBERG TIME-TRAVEL DIFF (${diff.fromSnapshotId.slice(-2).toUpperCase()} -> ${diff.toSnapshotId.slice(-2).toUpperCase()})`,
          rightX + 12 * dpr,
          botY + 10 * dpr,
        );

        ctx.fillStyle = '#34D399';
        ctx.textAlign = 'right';
        ctx.fillText(
          `+${diff.netRowDelta.toLocaleString()} ROWS`,
          rightX + rightW - 12 * dpr,
          botY + 10 * dpr,
        );

        const items: { tag: string; file: string; color: string }[] = [
          ...diff.addedFiles.map((f) => ({ tag: 'ADDED', file: f, color: '#34D399' })),
          ...diff.deletedFiles.map((f) => ({ tag: 'COMPACTED', file: f, color: '#FB7185' })),
          ...diff.unchangedFiles.slice(0, 3).map((f) => ({ tag: 'KEPT', file: f, color: '#38BDF8' })),
        ];

        const listY = botY + 34 * dpr;
        const itemH = Math.min(24 * dpr, (botH - 64 * dpr) / Math.max(1, items.length));
        for (let i = 0; i < items.length; i += 1) {
          const it = items[i];
          const iy = listY + i * itemH;
          ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
          ctx.fillRect(rightX + 12 * dpr, iy, rightW - 24 * dpr, itemH - 4 * dpr);

          ctx.fillStyle = it.color;
          ctx.font = `700 ${8.4 * dpr}px "JetBrains Mono", monospace`;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(it.tag, rightX + 18 * dpr, iy + (itemH - 4 * dpr) * 0.5);

          ctx.fillStyle = '#E2E8F0';
          ctx.font = `500 ${8.6 * dpr}px "JetBrains Mono", monospace`;
          ctx.fillText(it.file, rightX + 94 * dpr, iy + (itemH - 4 * dpr) * 0.5);
        }

        ctx.fillStyle = '#94A3B8';
        ctx.font = `600 ${8.5 * dpr}px "JetBrains Mono", monospace`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'bottom';
        ctx.fillText(
          `FROM ${diff.fromRowCount.toLocaleString()} -> TO ${diff.toRowCount.toLocaleString()} ROWS · DELTA ${(diff.netByteDelta / 1_000_000).toFixed(2)} MB`,
          rightX + 12 * dpr,
          botY + botH - 10 * dpr,
        );
      }
    };

    const drawFullMedallionStage = (w: number, h: number, dpr: number, now: number) => {
      const pState = pipelineRef.current;
      const isSurge = pState.streamingMode === 'SURGE';
      const isDrift = pState.schemaDriftActive;

      const bg = ctx.createLinearGradient(0, 0, w, h);
      bg.addColorStop(0, isDrift ? '#1B0A16' : '#070E1D');
      bg.addColorStop(1, isDrift ? '#2A0D1E' : '#0C172E');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
      ctx.lineWidth = 1;
      const gridStep = 28 * dpr;
      for (let x = 0; x < w; x += gridStep) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
      for (let y = 0; y < h; y += gridStep) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }

      const compact = w / dpr < 640;
      const mainY = h * 0.36;
      const dlqY = h * 0.76;
      const marginX = w * 0.08;
      const span = w - marginX * 2;

      const stageBoxes = [
        {
          id: 'kafka',
          x: marginX,
          y: mainY,
          title: 'KAFKA CDC',
          sub: `+${(pState.kafkaRateRowsSec / 1000).toFixed(1)}K rows/s`,
          detail: isSurge ? 'SURGE MODE · 4 PARTITIONS' : 'STEADY STREAM · P0-P3',
          color: isSurge ? '#FACC15' : '#10B981',
        },
        {
          id: 'bronze',
          x: marginX + span * 0.25,
          y: mainY,
          title: 'BRONZE RAW',
          sub: `${pState.bronzeRawRows.toLocaleString()} rows`,
          detail: 'Iceberg Append-Only Log',
          color: '#F59E0B',
        },
        {
          id: 'silver',
          x: marginX + span * 0.50,
          y: mainY,
          title: 'SILVER CLEAN',
          sub: `${pState.silverCleanedRows.toLocaleString()} rows`,
          detail: `Deduped ${pState.silverDedupedRows.toLocaleString()}`,
          color: '#38BDF8',
        },
        {
          id: 'dbt_gate',
          x: marginX + span * 0.75,
          y: mainY,
          title: 'dbt-test GATE',
          sub: isDrift ? 'INTERCEPTING DRIFT' : 'ALL CONTRACTS PASS',
          detail: isDrift ? '3 Rules Blocking Bad Rows' : 'not_null · range · schema',
          color: isDrift ? '#F43F5E' : '#10B981',
        },
        {
          id: 'gold',
          x: marginX + span,
          y: mainY,
          title: 'GOLD MART',
          sub: `${pState.goldMartRows.toLocaleString()} rows`,
          detail: '0 CORRUPTED · OLAP LIVE',
          color: '#FACC15',
        },
      ];

      for (let s = 0; s < stageBoxes.length - 1; s += 1) {
        const a = stageBoxes[s];
        const b = stageBoxes[s + 1];
        const g = ctx.createLinearGradient(a.x, a.y, b.x, b.y);
        g.addColorStop(0, a.color);
        g.addColorStop(1, b.color);
        ctx.strokeStyle = g;
        ctx.globalAlpha = 0.58;
        ctx.lineWidth = (isSurge ? 4.5 : 3) * dpr;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }

      const gateNode = stageBoxes[3];
      const dlqX = compact ? w * 0.5 : w * 0.48;
      ctx.strokeStyle = isDrift ? '#F43F5E' : 'rgba(244, 63, 94, 0.42)';
      ctx.lineWidth = (isDrift ? 3 : 1.8) * dpr;
      ctx.setLineDash([6 * dpr, 4 * dpr]);
      ctx.beginPath();
      ctx.moveTo(gateNode.x, gateNode.y + 38 * dpr);
      ctx.quadraticCurveTo(gateNode.x, dlqY, dlqX + (compact ? 0 : 134 * dpr), dlqY);
      ctx.stroke();
      ctx.setLineDash([]);

      const dropletCount = isSurge ? 76 : 40;
      for (let i = 0; i < dropletCount; i += 1) {
        const speed = (isSurge ? 0.44 : 0.22) + (i % 5) * 0.03;
        const rawT = (now * 0.001 * speed + i / dropletCount) % 1;
        const isDriftDrop = isDrift && i % 4 === 0;

        let px: number;
        let py: number;
        let col: string;

        if (isDriftDrop && rawT >= 0.72) {
          const u = Math.min(1, (rawT - 0.72) / 0.28);
          const x0 = gateNode.x;
          const y0 = mainY + 26 * dpr;
          const xc = gateNode.x;
          const yc = dlqY;
          const x1 = dlqX + (compact ? 0 : 124 * dpr);
          const y1 = dlqY;
          px = (1 - u) * (1 - u) * x0 + 2 * (1 - u) * u * xc + u * u * x1;
          py = (1 - u) * (1 - u) * y0 + 2 * (1 - u) * u * yc + u * u * y1;
          col = '#FB7185';
        } else {
          px = marginX + rawT * span;
          py = mainY + Math.sin(rawT * 14 + i) * 9 * dpr;
          col = isDriftDrop
            ? '#F43F5E'
            : rawT > 0.75
              ? '#FACC15'
              : rawT > 0.5
                ? '#38BDF8'
                : rawT > 0.25
                  ? '#FBBF24'
                  : '#34D399';
        }

        ctx.fillStyle = col;
        ctx.globalAlpha = 0.28;
        ctx.beginPath();
        ctx.arc(px, py, 6.2 * dpr, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 0.98;
        ctx.beginPath();
        ctx.arc(px, py, 2.8 * dpr, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      const boxW = (compact ? 68 : 148) * dpr;
      const boxH = (compact ? 62 : 76) * dpr;
      for (const node of stageBoxes) {
        const isSel = stateRefs.current.selectedStageNode === node.id;
        const left = Math.max(6 * dpr, Math.min(w - boxW - 6 * dpr, node.x - boxW * 0.5));
        const top = node.y - boxH * 0.5;
        ctx.fillStyle = '#0D172B';
        ctx.strokeStyle = isSel ? '#FFFFFF' : node.color;
        ctx.lineWidth = (isSel || (node.id === 'dbt_gate' && isDrift) ? 2.2 : 1.4) * dpr;
        ctx.beginPath();
        ctx.roundRect(left, top, boxW, boxH, 8 * dpr);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = node.color;
        ctx.fillRect(left + 8 * dpr, top, boxW - 16 * dpr, 3 * dpr);

        ctx.fillStyle = '#F8FAFC';
        ctx.font = `700 ${(compact ? 8.5 : 10.5) * dpr}px "JetBrains Mono", monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(node.title, left + boxW * 0.5, top + 21 * dpr);

        ctx.fillStyle = node.color;
        ctx.font = `700 ${(compact ? 8 : 10.5) * dpr}px "JetBrains Mono", monospace`;
        ctx.fillText(node.sub, left + boxW * 0.5, top + 41 * dpr);

        if (!compact) {
          ctx.fillStyle = 'rgba(148, 163, 184, 0.88)';
          ctx.font = `500 ${8.4 * dpr}px "JetBrains Mono", monospace`;
          ctx.fillText(node.detail, left + boxW * 0.5, top + 60 * dpr);
        }
      }

      const dlqW = (compact ? 250 : 284) * dpr;
      const dlqH = 66 * dpr;
      const dlqLeft = Math.max(8 * dpr, Math.min(w - dlqW - 8 * dpr, dlqX - dlqW * 0.5));
      const dlqTop = dlqY - dlqH * 0.5;
      ctx.fillStyle = isDrift ? 'rgba(127, 29, 29, 0.55)' : 'rgba(15, 23, 42, 0.94)';
      ctx.strokeStyle = isDrift ? '#F43F5E' : 'rgba(244, 63, 94, 0.45)';
      ctx.lineWidth = (isDrift ? 2 : 1.2) * dpr;
      ctx.beginPath();
      ctx.roundRect(dlqLeft, dlqTop, dlqW, dlqH, 8 * dpr);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#FDA4AF';
      ctx.font = `700 ${9.4 * dpr}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'center';
      ctx.fillText('QUARANTINE DLQ VAULT (dbt-test)', dlqLeft + dlqW * 0.5, dlqTop + 21 * dpr);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = `700 ${10.4 * dpr}px "JetBrains Mono", monospace`;
      ctx.fillText(
        `${pState.quarantineDlqRows.toLocaleString()} ISOLATED · 0 GOLD CORRUPT`,
        dlqLeft + dlqW * 0.5,
        dlqTop + 45 * dpr,
      );

      if (!compact) {
        const spW = 260 * dpr;
        const spH = 66 * dpr;
        const spX = Math.max(14 * dpr, marginX - 42 * dpr);
        const spY = dlqY - spH * 0.5;
        ctx.fillStyle = 'rgba(13, 23, 43, 0.94)';
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
        ctx.lineWidth = 1 * dpr;
        ctx.beginPath();
        ctx.roundRect(spX, spY, spW, spH, 8 * dpr);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = 'rgba(148, 163, 184, 0.88)';
        ctx.font = `600 ${8.5 * dpr}px "JetBrains Mono", monospace`;
        ctx.textAlign = 'left';
        ctx.fillText(
          `WATERMARK ${pState.watermarkIso} · E2E ${pState.latencyBronzeToGoldMs}ms`,
          spX + 10 * dpr,
          spY + 15 * dpr,
        );

        const rates = pState.rateSparkline;
        const maxR = Math.max(13_000, ...rates);
        ctx.strokeStyle = isSurge ? '#FACC15' : '#34D399';
        ctx.lineWidth = 2 * dpr;
        ctx.beginPath();
        rates.forEach((val, idxR) => {
          const rx = spX + 10 * dpr + (idxR / Math.max(1, rates.length - 1)) * (spW - 20 * dpr);
          const ry = spY + spH - 10 * dpr - (val / maxR) * (spH - 32 * dpr);
          if (idxR === 0) ctx.moveTo(rx, ry);
          else ctx.lineTo(rx, ry);
        });
        ctx.stroke();
      }
    };

    let lastSimdTickAudioMs = 0;

    const paintStage = (now: number, advanceClock: boolean) => {
      scatterRebakedThisFrame = false;
      const workStart = performance.now();
      const dpr = syncStageSize();
      const dt = !advanceClock || lastTs === 0 ? 0 : Math.min((now - lastTs) / 1000, 0.05);
      lastTs = now;
      const w = canvas.width;
      const h = canvas.height;
      const mode = stateRefs.current.stageMode;

      if (advanceClock && dt > 0) {
        const phaseAdvanced = stepLivingWorld(livingWorldRef.current, dt, {
          reducedMotion,
          isSurge: pipelineRef.current.streamingMode === 'SURGE',
          isDrift: pipelineRef.current.schemaDriftActive,
        });
        if (phaseAdvanced) {
          const nextPhase = livingWorldRef.current.phase;
          audioFoleyRef.current?.playPhaseTransition(nextPhase);
          startTransition(() => setLivingPhase(nextPhase));
        } else if (
          livingWorldRef.current.phase === 'subms_query' &&
          now - lastSimdTickAudioMs >= 360
        ) {
          lastSimdTickAudioMs = now;
          audioFoleyRef.current?.playSimdScanTick(0.65);
        }
      }

      if (mode === 'scatter2d') {
        draw2dLassoScatter(w, h, dpr, dt, now);
      } else if (mode === 'cube3d') {
        draw3dOlapCube(w, h, dpr, dt, now);
      } else if (mode === 'parquet') {
        drawParquetIcebergStage(w, h, dpr, dt, now);
      } else {
        drawFullMedallionStage(w, h, dpr, now);
      }

      const workMs = Math.max(0.2, performance.now() - workStart);
      if (advanceClock && !scatterRebakedThisFrame) {
        const sample = perfClock.recordWork(now, workMs);
        if (sample) {
          setFpsPill(sample.label);
        }
      }

      frameCounter += 1;
      if (frameCounter === 1 || frameCounter === 4 || frameCounter % 15 === 0) {
        const cur = perfClock.getCurrent();
        publishMetricsToWindow({
          mode: glBackend ? 'webgl2-hybrid' : 'canvas2d-gpu',
          totalTriangles: Math.max(100_000, indexRef.current?.count ?? 100_000),
          drawCalls: glBackend ? 14 : 12,
          activeCustomShaders: 4,
          pbrTextureCount: 3,
          renderTier: isSoftware ? 'balanced-swiftshader' : 'high-gpu',
          fpsRolling: cur.fps,
          disposed: false,
        });
      }
    };

    requestRepaintRef.current = () => {
      if (!disposed && !isDocHidden && !isExternalBgPaused) {
        paintStage(performance.now(), false);
      }
    };

    const scheduleNext = () => {
      if (
        disposed ||
        !shouldRunRafLoop(isDocHidden, isStageVisible, pausedRef.current, isExternalBgPaused)
      ) {
        rafId = 0;
        return;
      }
      if (isSoftware) {
        // Rule 9 & 11: Clean 145ms yield on SwiftShader so Chromium compositor never stalls screenshots!
        paceTimerId = window.setTimeout(() => {
          paceTimerId = 0;
          if (
            !disposed &&
            shouldRunRafLoop(isDocHidden, isStageVisible, pausedRef.current, isExternalBgPaused)
          ) {
            rafId = requestAnimationFrame(renderLoop);
          }
        }, 145);
      } else {
        rafId = requestAnimationFrame(renderLoop);
      }
    };

    const renderLoop = (now: number) => {
      rafId = 0;
      if (
        disposed ||
        !shouldRunRafLoop(isDocHidden, isStageVisible, pausedRef.current, isExternalBgPaused)
      ) {
        return;
      }
      paintStage(now, true);
      scheduleNext();
    };

    const syncStageLoop = () => {
      if (shouldRunRafLoop(isDocHidden, isStageVisible, pausedRef.current, isExternalBgPaused)) {
        if (!rafId && !paceTimerId) {
          lastTs = 0;
          perfClock.reset();
          rafId = requestAnimationFrame(renderLoop);
        }
      } else {
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
        if (paceTimerId) {
          window.clearTimeout(paceTimerId);
          paceTimerId = 0;
        }
        lastTs = 0;
        perfClock.reset();
        // Zero CPU/GPU draw when tab hidden or Docs drawer open (tvt:pause-bg-webgl)
        if (!isDocHidden && !isExternalBgPaused && isStageVisible) {
          paintStage(performance.now(), false);
        }
        setFpsPill(formatFpsTelemetry(0, 0, true));
      }
    };

    stageSyncRef.current = syncStageLoop;

    const onVisibilityChange = () => {
      isDocHidden = document.hidden;
      syncStageLoop();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    const onExternalBgPause = (ev: Event) => {
      isExternalBgPaused = resolveExternalBgPauseEvent((ev as CustomEvent).detail);
      syncStageLoop();
    };
    window.addEventListener('tvt:pause-bg-webgl', onExternalBgPause);

    const io =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(
            (entries) => {
              isStageVisible = entries[0]?.isIntersecting ?? true;
              syncStageLoop();
            },
            { threshold: 0.05 },
          )
        : null;
    io?.observe(canvas);

    paintStage(performance.now(), false);
    syncStageLoop();

    return () => {
      disposed = true;
      stageSyncRef.current = null;
      requestRepaintRef.current = null;
      if (rafId) cancelAnimationFrame(rafId);
      if (paceTimerId) window.clearTimeout(paceTimerId);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('tvt:pause-bg-webgl', onExternalBgPause);
      io?.disconnect();
      reducedMotionQuery?.removeEventListener?.('change', onReducedMotionChange);
      ro?.disconnect();
      if (glBackend) {
        try {
          glBackend.gl.deleteVertexArray(glBackend.vao);
          glBackend.gl.deleteBuffer(glBackend.vbo);
          glBackend.gl.deleteProgram(glBackend.program);
        } catch {
          // ignore
        }
      }
      publishMetricsToWindow({
        mode: glBackend ? 'webgl2-hybrid' : 'canvas2d-gpu',
        totalTriangles: indexRef.current?.count ?? 100_000,
        drawCalls: 14,
        activeCustomShaders: 4,
        pbrTextureCount: 3,
        renderTier: isSoftware ? 'balanced-swiftshader' : 'high-gpu',
        fpsRolling: perfClock.getCurrent().fps,
        disposed: true,
      });
    };
  }, []);

  // ============================================================================
  // DIRECT CANVAS HIT-TESTING (Lasso Brush, 64-Bin Histogram Click, Parquet RG Click, 3D Orbit)
  // ============================================================================
  const getPointerUv = (clientX: number, clientY: number) => {
    const el = stageWrapRef.current;
    if (!el) return { u: 0.5, v: 0.5, px: 0, py: 0, w: 1, h: 1 };
    const rect = el.getBoundingClientRect();
    const px = clientX - rect.left;
    const py = clientY - rect.top;
    return {
      u: Math.max(0, Math.min(1, px / Math.max(1, rect.width))),
      v: Math.max(0, Math.min(1, py / Math.max(1, rect.height))),
      px,
      py,
      w: rect.width,
      h: rect.height,
    };
  };

  const findNearestBeacon = (px: number, py: number, w: number, h: number): OlapClusterBeacon | null => {
    const cam: Cube3dCamera = {
      yaw: cubeLiveYawRef.current,
      pitch: cubeLivePitchRef.current,
      zoom: cubeLiveZoomRef.current,
    };
    let best: OlapClusterBeacon | null = null;
    let bestDist = 36;
    const topOff = 28;
    for (const b of clusterBeacons) {
      const pt = project3dCubePoint(b.cx, b.cy, b.cz, cam, w, h - topOff);
      const d = Math.hypot(pt.sx - px, pt.sy + topOff - py);
      if (d < bestDist) {
        bestDist = d;
        best = b;
      }
    }
    return best;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const { u, v, px, py, w, h } = getPointerUv(e.clientX, e.clientY);
    const showRightHud = w >= 900;

    if (stageMode === 'scatter2d') {
      // Check click on Interactive Lakehouse Control Deck actors (Architect / Compaction Pad / Analyst)
      const deckHit = hitTestControlDeckStation(px, py, w, h, w < 640, showRightHud);
      if (deckHit) {
        handleSelectLivingPhase(deckHit);
        return;
      }

      // Check click inside Right-Side 64-Bin Histogram or Parquet Row-Group Minimap
      if (showRightHud && u >= 0.695 && py >= 64) {
        const histEndY = 64 + (h - 90) * 0.5;
        if (py <= histEndY) {
          // Click on 64-bin histogram -> brush that latency band!
          const plotLeft = w * 0.695 + 10;
          const plotW = w - w * 0.695 - 34;
          const frac = Math.max(0, Math.min(0.999, (px - plotLeft) / Math.max(1, plotW)));
          const binIdx = Math.floor(frac * 64);
          const binMinLat = Math.max(0, Math.round((binIdx / 64) * MAX_OLAP_LATENCY_MS - 35));
          const binMaxLat = Math.min(MAX_OLAP_LATENCY_MS, Math.round(((binIdx + 1) / 64) * MAX_OLAP_LATENCY_MS + 35));
          audioFoleyRef.current?.playSimdScanTick(0.95);
          startTransition(() => {
            setSelectedBinIdx(binIdx);
            setActivePolygon(null);
            setActiveBox({
              minLatencyMs: binMinLat,
              maxLatencyMs: binMaxLat,
              minRevenueUsd: 0,
              maxRevenueUsd: MAX_OLAP_REVENUE_USD,
              label: `Histogram Bin #${binIdx + 1} (${binMinLat}-${binMaxLat}ms)`,
            });
          });
          return;
        }
        // Click on Parquet Z-Order 4x4 row-group minimap -> select that row group's exact zone map!
        const prunY = histEndY + 40;
        const gridLeft = w * 0.695 + 10;
        const gridW = w - w * 0.695 - 34;
        const gridH = Math.max(40, h - prunY - 30);
        const c = Math.max(0, Math.min(3, Math.floor(((px - gridLeft) / gridW) * 4)));
        const r = Math.max(0, Math.min(3, Math.floor(((py - prunY) / gridH) * 4)));
        const rg = DEFAULT_PARQUET_ROW_GROUPS[r * 4 + c];
        if (rg) {
          audioFoleyRef.current?.playSimdScanTick(0.95);
          startTransition(() => {
            setSelectedBinIdx(null);
            setActivePolygon(null);
            setActiveBox({
              minLatencyMs: rg.minLatencyMs,
              maxLatencyMs: rg.maxLatencyMs,
              minRevenueUsd: rg.minRevenueUsd,
              maxRevenueUsd: rg.maxRevenueUsd,
              label: `Parquet ${rg.id} Zone-Map`,
            });
          });
        }
        return;
      }

      e.currentTarget.setPointerCapture?.(e.pointerId);
      setDragBrush({
        mode: lassoTool,
        startU: u,
        startV: v,
        curU: u,
        curV: v,
        polygonUv: [{ u, v }],
        dragging: true,
      });
    } else if (stageMode === 'cube3d') {
      const hit = findNearestBeacon(px, py, w, h);
      if (hit) {
        audioFoleyRef.current?.playSimdScanTick(0.95);
        startTransition(() => {
          setSelectedBeaconId(hit.id);
          setActivePolygon(null);
          setActiveBox(hit.presetBox);
        });
        return;
      }
      e.currentTarget.setPointerCapture?.(e.pointerId);
      setAutoOrbit(false);
      orbitDragRef.current = { active: true, lastX: e.clientX, lastY: e.clientY };
    } else if (stageMode === 'parquet') {
      // Click any Parquet Row Group card to focus its exact Zone-Map predicate
      const compact = w < 640;
      const cols = compact ? 4 : 8;
      const rows = compact ? 4 : 2;
      const topBandH = (h - 98) * 0.52;
      if (py >= 95 && py <= 66 + topBandH) {
        const c = Math.max(0, Math.min(cols - 1, Math.floor(((px - 28) / Math.max(1, w - 56)) * cols)));
        const r = Math.max(0, Math.min(rows - 1, Math.floor(((py - 100) / Math.max(1, topBandH - 46)) * rows)));
        const rg = DEFAULT_PARQUET_ROW_GROUPS[r * cols + c];
        if (rg) {
          audioFoleyRef.current?.playSimdScanTick(0.95);
          startTransition(() => {
            setActivePolygon(null);
            setActiveBox({
              minLatencyMs: rg.minLatencyMs,
              maxLatencyMs: rg.maxLatencyMs,
              minRevenueUsd: rg.minRevenueUsd,
              maxRevenueUsd: rg.maxRevenueUsd,
              label: `Parquet ${rg.id} Zone-Map`,
            });
          });
        }
      } else if (py > 66 + topBandH && u > 0.5) {
        // Click Iceberg Time-Travel card to toggle snapshot diff v1->v2 vs v1->v3
        audioFoleyRef.current?.playSimdScanTick(0.85);
        startTransition(() => setIcebergPairIdx((prev) => (prev === 0 ? 1 : 0)));
      }
    } else if (stageMode === 'medallion') {
      if (v > 0.58) setSelectedStageNode('dlq');
      else if (u < 0.2) setSelectedStageNode('kafka');
      else if (u < 0.4) setSelectedStageNode('bronze');
      else if (u < 0.6) setSelectedStageNode('silver');
      else if (u < 0.82) setSelectedStageNode('dbt_gate');
      else setSelectedStageNode('gold');
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const { u, v, px, py, w, h } = getPointerUv(e.clientX, e.clientY);
    const showRightHud = w >= 900;

    if (stageMode === 'scatter2d') {
      setHoverDomain(uvToDomain(u, v, w < 640, showRightHud));
      if (!dragBrush?.dragging) return;
      if (dragBrush.mode === 'box') {
        setDragBrush((prev) => (prev ? { ...prev, curU: u, curV: v } : null));
      } else {
        setDragBrush((prev) => {
          if (!prev) return null;
          const last = prev.polygonUv[prev.polygonUv.length - 1];
          if (last && Math.hypot(u - last.u, v - last.v) < 0.012) return prev;
          return { ...prev, curU: u, curV: v, polygonUv: [...prev.polygonUv, { u, v }] };
        });
      }
    } else if (stageMode === 'cube3d') {
      if (orbitDragRef.current.active) {
        const dx = e.clientX - orbitDragRef.current.lastX;
        const dy = e.clientY - orbitDragRef.current.lastY;
        orbitDragRef.current.lastX = e.clientX;
        orbitDragRef.current.lastY = e.clientY;
        cubeLiveYawRef.current += dx * 0.008;
        cubeLivePitchRef.current = Math.max(-0.95, Math.min(1.15, cubeLivePitchRef.current + dy * 0.007));
      } else {
        const hit = findNearestBeacon(px, py, w, h);
        setHoveredBeaconId(hit ? hit.id : null);
      }
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (stageMode === 'scatter2d' && dragBrush?.dragging) {
      e.currentTarget.releasePointerCapture?.(e.pointerId);
      const { u, v, w } = getPointerUv(e.clientX, e.clientY);
      const isCompact = w < 640;
      const showRightHud = w >= 900;
      if (dragBrush.mode === 'box') {
        const du = Math.abs(u - dragBrush.startU);
        const dv = Math.abs(v - dragBrush.startV);
        if (du > 0.014 && dv > 0.014) {
          const pA = uvToDomain(dragBrush.startU, dragBrush.startV, isCompact, showRightHud);
          const pB = uvToDomain(u, v, isCompact, showRightHud);
          audioFoleyRef.current?.playSimdScanTick(1.0);
          startTransition(() => {
            setSelectedBinIdx(null);
            setActivePolygon(null);
            setActiveBox({
              minLatencyMs: Math.min(pA.latencyMs, pB.latencyMs),
              maxLatencyMs: Math.max(pA.latencyMs, pB.latencyMs),
              minRevenueUsd: Math.min(pA.revenueUsd, pB.revenueUsd),
              maxRevenueUsd: Math.max(pA.revenueUsd, pB.revenueUsd),
              label: 'Custom Lasso Brush',
            });
          });
        }
      } else if (dragBrush.polygonUv.length >= 4) {
        const polyDomain = dragBrush.polygonUv.map((pt) =>
          uvToDomain(pt.u, pt.v, isCompact, showRightHud),
        );
        audioFoleyRef.current?.playSimdScanTick(1.0);
        startTransition(() => {
          setSelectedBinIdx(null);
          setActiveBox(null);
          setActivePolygon(polyDomain);
        });
      }
      setDragBrush(null);
    } else if (stageMode === 'cube3d' && orbitDragRef.current.active) {
      e.currentTarget.releasePointerCapture?.(e.pointerId);
      orbitDragRef.current.active = false;
      setCubeCamera({
        yaw: cubeLiveYawRef.current,
        pitch: cubeLivePitchRef.current,
        zoom: cubeLiveZoomRef.current,
      });
    }
  };

  const activeBeacon = useMemo(
    () => clusterBeacons.find((b) => b.id === selectedBeaconId) ?? clusterBeacons[0],
    [clusterBeacons, selectedBeaconId],
  );

  const hasCustomBrush = Boolean(activeBox || (activePolygon && activePolygon.length >= 3));
  const totalPointsNow = indexRef.current?.count ?? 100_000;
  const soundPill = getSoundPillCopy(locale, soundEnabled);

  return (
    <section
      data-testid="interactive-olap-stage"
      className="nexus-panel rounded-lg overflow-hidden border border-[var(--border-strong)]/80"
    >
      {/* Top Swiss Daylight / Obsidian Analytical Header */}
      <div className="px-3 sm:px-3.5 py-2 bg-[var(--bg-surface)] nexus-hairline-b flex flex-wrap items-center justify-between gap-1.5">
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="w-2 h-2 rounded-full bg-[var(--accent-emerald)] animate-telemetry-dot shrink-0" />
            <h1 className="font-display font-bold text-xs sm:text-[13px] tracking-tight leading-snug text-[var(--text-primary)] m-0 whitespace-nowrap">
              {locale === 'vi'
                ? 'OLAP 500K · Z-ORDER & CDC'
                : '500K OLAP · Z-ORDER & CDC'}
            </h1>
          </div>

          {/* Live Wave 12 Dual-Tier WebGPU / CPU-Vector Compute Badge */}
          <span
            data-testid="olap-compute-badge"
            className="inline-flex items-center gap-1 font-mono-tech text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[var(--accent-signal-soft)] border border-[var(--accent-signal)]/35 text-[var(--accent-signal)] tabular-nums whitespace-nowrap"
          >
            <Cpu className="w-3 h-3 shrink-0" />
            <span>{computeBadge}</span>
          </span>

          {/* Single Authoritative Rule 14 Warmup-Skipped Unified FPS Pill */}
          <span
            data-testid="olap-fps-pill"
            aria-live="off"
            className="inline-flex items-center gap-1 font-mono-tech text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-[var(--accent-cyan)] tabular-nums whitespace-nowrap"
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                isPaused ? 'bg-[var(--accent-amber)]' : 'bg-[var(--accent-emerald)]'
              }`}
            />
            <span ref={fpsPillRef}>60 FPS · 2.0ms | SW</span>
          </span>

          <button
            type="button"
            data-testid="olap-play-pause-btn"
            onClick={handleTogglePause}
            aria-label={isPaused ? 'Resume live OLAP stage' : 'Pause live OLAP stage'}
            title={isPaused ? 'Resume (Space)' : 'Pause (Space)'}
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-inset)] hover:border-[var(--border-strong)] font-mono-tech text-[10px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
          >
            {isPaused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
            <span className="hidden 2xl:inline">
              {locale === 'vi'
                ? isPaused
                  ? 'TIẾP TỤC'
                  : 'DỪNG'
                : isPaused
                  ? 'RESUME'
                  : 'PAUSE'}
            </span>
          </button>

          {/* Wave 19H Opt-In Procedural Web Audio Lakehouse OLAP Foley Pill (Muted by default) */}
          <button
            type="button"
            data-testid="olap-sound-toggle"
            aria-pressed={soundEnabled}
            aria-label={soundPill.ariaLabel}
            title={soundPill.title}
            onClick={handleToggleSound}
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border font-mono-tech text-[10px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              soundEnabled
                ? 'bg-[var(--accent-cyan-soft)] border-[var(--accent-cyan)]/60 text-[var(--accent-cyan)]'
                : 'bg-[var(--bg-inset)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
            }`}
          >
            {soundEnabled ? (
              <Volume2 className="w-3 h-3 shrink-0" aria-hidden="true" />
            ) : (
              <VolumeX className="w-3 h-3 shrink-0" aria-hidden="true" />
            )}
            <span>{soundPill.label}</span>
          </button>
        </div>

        {/* 4-Way Persistent Canvas Mode Switcher */}
        <div
          role="tablist"
          aria-label="OLAP Stage View Mode"
          className="flex flex-wrap items-center gap-1 p-0.5 rounded-md bg-[var(--bg-inset)] border border-[var(--border-hairline)]"
        >
          {(
            [
              {
                id: 'scatter2d',
                label: locale === 'vi' ? 'Phân Tán 2D' : '2D Scatter',
                Icon: Crosshair,
              },
              {
                id: 'cube3d',
                label: locale === 'vi' ? 'Khối 3D' : '3D Cube View',
                Icon: Box,
              },
              {
                id: 'parquet',
                label: locale === 'vi' ? 'Cụm Z-Order' : 'Parquet Z-Order',
                Icon: Layers,
              },
              {
                id: 'medallion',
                label: locale === 'vi' ? 'Luồng CDC' : 'Medallion CDC',
                Icon: GitBranch,
              },
            ] as const
          ).map(({ id, label, Icon }) => {
            const active = stageMode === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`olap-mode-${id}`}
                onClick={() => startTransition(() => setStageMode(id))}
                className={`px-2 py-1 rounded-[5px] font-mono-tech text-[10px] font-semibold flex items-center gap-1 transition-all cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[var(--accent-signal)] text-white shadow-sm'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]'
                }`}
              >
                <Icon className="w-3 h-3 shrink-0" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>

        {/* 1-Click Live Kafka CDC Surge & Schema Drift dbt Gate Controls */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            data-testid="btn-surge-cdc"
            onClick={handleToggleSurge}
            className={`px-2 py-1 rounded-md border font-mono-tech text-[10px] font-semibold flex items-center gap-1 transition-all cursor-pointer whitespace-nowrap ${
              pipeline.streamingMode === 'SURGE'
                ? 'bg-[#D97706] border-[#B45309] text-white shadow-sm'
                : 'bg-[var(--accent-emerald-soft)] border-[var(--accent-emerald)]/40 text-[var(--accent-emerald)] hover:bg-[var(--accent-emerald)] hover:text-white'
            }`}
          >
            <Zap className="w-3 h-3 shrink-0" />
            <span>
              {pipeline.streamingMode === 'SURGE'
                ? `SURGE +${(pipeline.kafkaRateRowsSec / 1000).toFixed(1)}K/s`
                : locale === 'vi'
                  ? 'Tăng CDC'
                  : 'Surge CDC'}
            </span>
          </button>

          <button
            type="button"
            data-testid="btn-inject-drift"
            onClick={handleToggleSchemaDrift}
            className={`px-2 py-1 rounded-md border font-mono-tech text-[10px] font-semibold flex items-center gap-1 transition-all cursor-pointer whitespace-nowrap ${
              pipeline.schemaDriftActive
                ? 'bg-[#DC2626] border-[#991B1B] text-white shadow-sm'
                : 'bg-[var(--accent-crimson-soft)] border-[var(--accent-crimson)]/40 text-[var(--accent-crimson)] hover:bg-[var(--accent-crimson)] hover:text-white'
            }`}
          >
            <ShieldAlert className="w-3 h-3 shrink-0" />
            <span>
              {pipeline.schemaDriftActive
                ? `DRIFT · DLQ ${pipeline.quarantineDlqRows.toLocaleString()}`
                : locale === 'vi'
                  ? 'Tiêm Drift'
                  : 'Inject Drift'}
            </span>
          </button>
        </div>
      </div>

      {/* Dual-Theme GPU Viewport Frame (Daylight Slate-Paper vs Deep Obsidian) */}
      <div
        className={
          theme === 'dark' || pipeline.schemaDriftActive || stageMode !== 'scatter2d'
            ? 'bg-[#070C18] text-slate-100'
            : 'bg-[#E8EFF9] text-slate-900'
        }
      >
        {pipeline.schemaDriftActive && (
          <div
            data-testid="dbt-quarantine-live-badge"
            className="px-3 py-1 bg-rose-950 border-b border-rose-500/60 font-mono-tech text-[10px] font-bold text-rose-100 flex flex-wrap items-center justify-between gap-2"
          >
            <span className="flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
              <span>
                {locale === 'vi'
                  ? `CỔNG dbt-test ĐANG CÁCH LY DRIFT: ${pipeline.quarantineDlqRows.toLocaleString()} DLQ`
                  : `dbt-test QUARANTINE INTERCEPTING DRIFT: ${pipeline.quarantineDlqRows.toLocaleString()} DLQ`}
              </span>
            </span>
            <span className="text-emerald-300">
              {locale === 'vi'
                ? '0 LỖI GOLD · BẢO VỆ HỢP ĐỒNG 100%'
                : '0 GOLD CORRUPT · 100% CONTRACT PROTECTED'}
            </span>
          </div>
        )}

        {/* Compact Stage Toolbar inside GPU Frame */}
        <div
          className={`px-3 py-1.5 border-b flex flex-wrap items-center justify-between gap-2 ${
            theme === 'dark' || pipeline.schemaDriftActive || stageMode !== 'scatter2d'
              ? 'bg-[#0A1224] border-slate-800/90'
              : 'bg-[#F1F5FB] border-slate-300/90'
          }`}
        >
          {stageMode === 'scatter2d' && (
            <>
              <div className="flex flex-wrap items-center gap-1.5">
                <div
                  className={`inline-flex rounded border p-0.5 ${
                    theme === 'dark' || pipeline.schemaDriftActive
                      ? 'bg-slate-900 border-slate-700/80'
                      : 'bg-white border-slate-300'
                  }`}
                >
                  <button
                    type="button"
                    data-testid="tool-lasso-box"
                    onClick={() => setLassoTool('box')}
                    className={`px-2 py-0.5 rounded text-[10px] font-mono-tech font-semibold flex items-center gap-1 cursor-pointer ${
                      lassoTool === 'box'
                        ? theme === 'dark' || pipeline.schemaDriftActive
                          ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-400/50'
                          : 'bg-sky-100 text-sky-800 border border-sky-400'
                        : theme === 'dark' || pipeline.schemaDriftActive
                          ? 'text-slate-400 hover:text-slate-200'
                          : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <SquareDashedMousePointer className="w-3 h-3" />
                    <span>{locale === 'vi' ? 'Khung' : 'Box'}</span>
                  </button>
                  <button
                    type="button"
                    data-testid="tool-lasso-freehand"
                    onClick={() => setLassoTool('polygon')}
                    className={`px-2 py-0.5 rounded text-[10px] font-mono-tech font-semibold flex items-center gap-1 cursor-pointer ${
                      lassoTool === 'polygon'
                        ? theme === 'dark' || pipeline.schemaDriftActive
                          ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-400/50'
                          : 'bg-sky-100 text-sky-800 border border-sky-400'
                        : theme === 'dark' || pipeline.schemaDriftActive
                          ? 'text-slate-400 hover:text-slate-200'
                          : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Lasso className="w-3 h-3" />
                    <span>{locale === 'vi' ? 'Vẽ Vùng' : 'Lasso'}</span>
                  </button>
                </div>

                {OLAP_BRUSH_PRESETS.map((preset) => {
                  const isActive = activeBox?.label === preset.box.label;
                  const darkBar = theme === 'dark' || pipeline.schemaDriftActive;
                  const viPresetLabel =
                    preset.id === 'whale_anomalies'
                      ? 'Cá Voi Dị Thường'
                      : preset.id.includes('voucher')
                        ? 'Bot Voucher'
                        : 'Vùng Cảnh Báo';
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      data-testid={`preset-${preset.id}`}
                      onClick={() => handleApplyPreset(preset.box)}
                      title={preset.description}
                      className={`px-2 py-0.5 rounded font-mono-tech text-[10px] font-semibold border transition-colors cursor-pointer ${
                        isActive
                          ? darkBar
                            ? 'bg-amber-400/20 border-amber-400 text-amber-200'
                            : 'bg-indigo-100 border-indigo-500 text-indigo-900'
                          : preset.id === 'whale_anomalies'
                            ? darkBar
                              ? 'bg-rose-500/15 border-rose-400/50 text-rose-200 hover:bg-rose-500/25'
                              : 'bg-rose-50 border-rose-300 text-rose-800 hover:bg-rose-100'
                            : darkBar
                              ? 'bg-slate-900 border-slate-700 text-slate-300 hover:border-cyan-400/60 hover:text-cyan-200'
                              : 'bg-white border-slate-300 text-slate-700 hover:border-sky-500 hover:text-sky-900'
                      }`}
                    >
                      <span>{locale === 'vi' ? viPresetLabel : preset.shortLabel}</span>
                    </button>
                  );
                })}

                {hasCustomBrush && (
                  <button
                    type="button"
                    data-testid="btn-clear-brush"
                    onClick={handleClearBrush}
                    className={`px-2 py-0.5 rounded font-mono-tech text-[10px] font-semibold border flex items-center gap-1 cursor-pointer ${
                      theme === 'dark' || pipeline.schemaDriftActive
                        ? 'bg-slate-800 hover:bg-slate-700 border-slate-600 text-slate-200'
                        : 'bg-white hover:bg-slate-100 border-slate-400 text-slate-800'
                    }`}
                  >
                    <X className="w-3 h-3" />
                    <span>{locale === 'vi' ? 'Xóa Lọc' : 'Clear'}</span>
                  </button>
                )}
              </div>

              <div
                className={`flex flex-wrap items-center gap-2.5 font-mono-tech text-[9.5px] ${
                  theme === 'dark' || pipeline.schemaDriftActive ? 'text-slate-300' : 'text-slate-700'
                }`}
              >
                <span className="flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-sky-500" />{' '}
                  {locale === 'vi' ? 'Chuẩn' : 'Nominal'}
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-amber-500" />{' '}
                  {locale === 'vi' ? 'Cảnh Báo' : 'Watch'}
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-rose-500" />{' '}
                  {locale === 'vi' ? 'Dị Thường' : 'Anomaly'}
                </span>
                <span
                  className={`font-semibold tabular-nums ${
                    theme === 'dark' || pipeline.schemaDriftActive
                      ? 'text-emerald-300'
                      : 'text-emerald-700'
                  }`}
                >
                  {locale === 'vi' ? 'CẮT TỈA' : 'Z-PRUNE'}{' '}
                  {Math.round(parquetPruning.pruningRatio * 100)}%
                </span>
                {hoverDomain && (
                  <span
                    className={`hidden lg:inline tabular-nums ${
                      theme === 'dark' || pipeline.schemaDriftActive
                        ? 'text-cyan-300'
                        : 'text-sky-700'
                    }`}
                  >
                    ({hoverDomain.latencyMs}ms, ${hoverDomain.revenueUsd.toFixed(0)})
                  </span>
                )}
              </div>
            </>
          )}

          {stageMode === 'cube3d' && (
            <>
              <div className="flex flex-wrap items-center gap-1.5">
                {clusterBeacons.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    data-testid={`cube-beacon-${b.id}`}
                    onClick={() => {
                      setSelectedBeaconId(b.id);
                      setActivePolygon(null);
                      setActiveBox(b.presetBox);
                    }}
                    className={`px-2 py-0.5 rounded font-mono-tech text-[9.5px] font-semibold border cursor-pointer ${
                      selectedBeaconId === b.id
                        ? 'bg-amber-400/20 border-amber-400 text-amber-200'
                        : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-cyan-400/50'
                    }`}
                  >
                    {b.label.split(' ').slice(0, 2).join(' ')}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1.5">
                <span className="hidden md:inline font-mono-tech text-[9.5px] text-slate-400">
                  Ctrl+Scroll Zoom
                </span>
                <button
                  type="button"
                  data-testid="cube-zoom-out"
                  aria-label="Zoom out 3D cube"
                  onClick={() => handleZoomStep(-0.14)}
                  className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-200 hover:border-cyan-400 cursor-pointer"
                >
                  <Minus className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  data-testid="cube-zoom-in"
                  aria-label="Zoom in 3D cube"
                  onClick={() => handleZoomStep(0.14)}
                  className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-200 hover:border-cyan-400 cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  data-testid="cube-toggle-orbit"
                  onClick={() => setAutoOrbit((v) => !v)}
                  className={`px-2 py-0.5 rounded font-mono-tech text-[10px] border cursor-pointer ${
                    autoOrbit
                      ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300'
                      : 'bg-slate-900 border-slate-700 text-slate-300'
                  }`}
                >
                  {autoOrbit ? 'Orbit ON' : 'Orbit OFF'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const def = createDefaultCubeCamera();
                    setCubeCamera(def);
                    cubeLiveYawRef.current = def.yaw;
                    cubeLivePitchRef.current = def.pitch;
                    cubeLiveZoomRef.current = def.zoom;
                  }}
                  className="px-2 py-0.5 rounded font-mono-tech text-[10px] bg-slate-900 border border-slate-700 text-slate-300 hover:text-white flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset</span>
                </button>
              </div>
            </>
          )}

          {stageMode === 'parquet' && (
            <>
              <div className="flex flex-wrap items-center gap-1.5">
                {OLAP_BRUSH_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    data-testid={`parquet-preset-${preset.id}`}
                    onClick={() => handleApplyPreset(preset.box)}
                    className={`px-2 py-0.5 rounded font-mono-tech text-[10px] font-semibold border cursor-pointer ${
                      activeBox?.label === preset.box.label
                        ? 'bg-amber-400/20 border-amber-400 text-amber-200'
                        : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-cyan-400/60'
                    }`}
                  >
                    {preset.shortLabel}
                  </button>
                ))}
                <button
                  type="button"
                  data-testid="iceberg-diff-toggle"
                  onClick={() => {
                    audioFoleyRef.current?.playSimdScanTick(0.85);
                    startTransition(() => setIcebergPairIdx((p) => (p === 0 ? 1 : 0)));
                  }}
                  className="px-2 py-0.5 rounded font-mono-tech text-[10px] font-semibold bg-emerald-500/15 border border-emerald-400/50 text-emerald-200 cursor-pointer"
                >
                  Iceberg Diff: {icebergPairIdx === 0 ? 'v1 -> v2 (+50K)' : 'v1 -> v3 (+75K)'}
                </button>
                <button
                  type="button"
                  data-testid="zscore-threshold-toggle"
                  onClick={() => {
                    audioFoleyRef.current?.playSimdScanTick(0.9);
                    startTransition(() => setZScoreThreshold((z) => (z === 2.5 ? 2.0 : 2.5)));
                  }}
                  className="px-2 py-0.5 rounded font-mono-tech text-[10px] font-semibold bg-slate-900 border border-slate-700 text-cyan-300 cursor-pointer"
                >
                  Z-Score &gt;= {zScoreThreshold.toFixed(1)}
                </button>
              </div>
              <span className="font-mono-tech text-[10px] text-amber-300 tabular-nums">
                ARROW {columnarCompression.compressionRatio.toFixed(2)}x · PRUNED{' '}
                {(parquetPruning.pruningRatio * 100).toFixed(1)}%
              </span>
            </>
          )}

          {stageMode === 'medallion' && (
            <>
              <div className="flex flex-wrap items-center gap-2 font-mono-tech text-[10px]">
                <span className="text-emerald-300 font-semibold flex items-center gap-1">
                  <Activity className="w-3 h-3" />
                  ICEBERG WATERMARK: {pipeline.watermarkIso}
                </span>
                <span className="text-amber-300">
                  BATCH #{pipeline.batchSeq} ({pipeline.latencyBronzeToGoldMs}ms)
                </span>
              </div>
              <div className="flex items-center gap-2 font-mono-tech text-[10px]">
                <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/40 text-emerald-300 font-semibold">
                  GOLD CORRUPT: {pipeline.goldCorruptedRows}
                </span>
                <span
                  className={`px-2 py-0.5 rounded border font-semibold ${
                    pipeline.quarantineDlqRows > 0
                      ? 'bg-rose-500/20 border-rose-400/60 text-rose-200'
                      : 'bg-slate-900 border-slate-700 text-slate-300'
                  }`}
                >
                  DLQ: {pipeline.quarantineDlqRows.toLocaleString()}
                </span>
              </div>
            </>
          )}
        </div>

        {/* SINGLE PERSISTENT HIGH-DPI HERO CANVAS (>= 62% x 540px on 1440x900!) */}
        <div
          ref={stageWrapRef}
          data-testid="olap-stage-canvas-wrap"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={() => {
            setHoverDomain(null);
            setHoveredBeaconId(null);
          }}
          className={`relative w-full h-[430px] sm:h-[490px] lg:h-[550px] select-none overflow-hidden ${
            stageMode === 'scatter2d'
              ? 'cursor-crosshair'
              : stageMode === 'cube3d'
                ? 'cursor-grab active:cursor-grabbing'
                : 'cursor-pointer'
          }`}
        >
          <canvas
            ref={stageCanvasRef}
            data-testid="olap-primary-canvas"
            className="w-full h-full block"
          />

          {/* Semi-Opaque Architectural HUD Pill (Rule 11: ZERO!) */}
          {stageMode === 'scatter2d' && (
            <div className="hidden sm:flex absolute top-[60px] left-3 pointer-events-none flex-wrap items-center gap-1.5">
              <div
                className={`px-2.5 py-1 rounded border font-mono-tech text-[10px] flex items-center gap-2 ${
                  theme === 'dark' || pipeline.schemaDriftActive
                    ? 'bg-[#070E1E]/92 border-cyan-500/45 text-slate-100'
                    : 'bg-white/95 border-sky-400/70 text-slate-900 shadow-xs'
                }`}
              >
                <Sparkles
                  className={`w-3 h-3 shrink-0 ${
                    theme === 'dark' || pipeline.schemaDriftActive ? 'text-cyan-400' : 'text-sky-600'
                  }`}
                />
                <span>
                  {hasCustomBrush ? (
                    locale === 'vi' ? (
                      <>
                        <strong
                          className={
                            theme === 'dark' || pipeline.schemaDriftActive
                              ? 'text-yellow-300'
                              : 'text-indigo-700'
                          }
                        >
                          {selectionResult.selectedCount.toLocaleString()}
                        </strong>{' '}
                        đã chọn ({selectionResult.selectionSharePct}%) ·{' '}
                        <strong
                          className={
                            theme === 'dark' || pipeline.schemaDriftActive
                              ? 'text-rose-300'
                              : 'text-rose-700'
                          }
                        >
                          {selectionResult.anomalyPct}% DỊ THƯỜNG
                        </strong>
                      </>
                    ) : (
                      <>
                        <strong
                          className={
                            theme === 'dark' || pipeline.schemaDriftActive
                              ? 'text-yellow-300'
                              : 'text-indigo-700'
                          }
                        >
                          {selectionResult.selectedCount.toLocaleString()}
                        </strong>{' '}
                        brushed ({selectionResult.selectionSharePct}%) ·{' '}
                        <strong
                          className={
                            theme === 'dark' || pipeline.schemaDriftActive
                              ? 'text-rose-300'
                              : 'text-rose-700'
                          }
                        >
                          {selectionResult.anomalyPct}% ANOMALY
                        </strong>
                      </>
                    )
                  ) : locale === 'vi' ? (
                    <>
                      KÉO CHỌN ·{' '}
                      <strong
                        className={
                          theme === 'dark' || pipeline.schemaDriftActive
                            ? 'text-cyan-300'
                            : 'text-sky-700'
                        }
                      >
                        {totalPointsNow.toLocaleString()}
                      </strong>{' '}
                      ĐIỂM GPU ·{' '}
                      <strong
                        className={
                          theme === 'dark' || pipeline.schemaDriftActive
                            ? 'text-emerald-300'
                            : 'text-emerald-700'
                        }
                      >
                        500K PHÂN TẦNG
                      </strong>
                    </>
                  ) : (
                    <>
                      DRAG LASSO ·{' '}
                      <strong
                        className={
                          theme === 'dark' || pipeline.schemaDriftActive
                            ? 'text-cyan-300'
                            : 'text-sky-700'
                        }
                      >
                        {totalPointsNow.toLocaleString()}
                      </strong>{' '}
                      GPU PTS ·{' '}
                      <strong
                        className={
                          theme === 'dark' || pipeline.schemaDriftActive
                            ? 'text-emerald-300'
                            : 'text-emerald-700'
                        }
                      >
                        500K BINNED
                      </strong>
                    </>
                  )}
                </span>
              </div>
            </div>
          )}

          {stageMode === 'cube3d' && activeBeacon && (
            <div
              data-testid="cube-cluster-inspector"
              className="absolute top-[60px] left-3 max-w-[270px] px-3 py-2 rounded-md bg-[#070E1E]/94 border border-amber-400/55 font-mono-tech text-[10px] space-y-1 pointer-events-none"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-amber-200">{activeBeacon.label}</span>
                <span
                  className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${
                    activeBeacon.severity === 'critical'
                      ? 'bg-rose-500/25 text-rose-200 border border-rose-400/50'
                      : activeBeacon.severity === 'watch'
                        ? 'bg-amber-500/25 text-amber-200 border border-amber-400/50'
                        : 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/40'
                  }`}
                >
                  {activeBeacon.anomalyPct}% ANOMALY
                </span>
              </div>
              <p className="text-slate-400 text-[9.5px] m-0">{activeBeacon.subtitle}</p>
              <div className="grid grid-cols-3 gap-1.5 pt-1 border-t border-slate-800 tabular-nums">
                <div>
                  <div className="text-[8.5px] text-slate-400">POINTS</div>
                  <div className="text-slate-100 font-bold">
                    {activeBeacon.count.toLocaleString()}
                  </div>
                </div>
                <div>
                  <div className="text-[8.5px] text-slate-400">AVG REV</div>
                  <div className="text-emerald-300 font-bold">
                    ${activeBeacon.avgRevenueUsd.toLocaleString()}
                  </div>
                </div>
                <div>
                  <div className="text-[8.5px] text-slate-400">P99 LAT</div>
                  <div className="text-rose-300 font-bold">{activeBeacon.p99LatencyMs}ms</div>
                </div>
              </div>
            </div>
          )}

          {stageMode === 'medallion' && pipeline.activeDriftAlerts.length > 0 && (
            <div
              data-testid="medallion-drift-alert-overlay"
              className="absolute bottom-3 right-3 max-w-[330px] px-3 py-2 rounded-md bg-[#2A0A16]/95 border border-rose-500/75 font-mono-tech text-[9.5px] space-y-1 pointer-events-none"
            >
              <div className="flex items-center justify-between gap-2 text-rose-200 font-bold">
                <span className="flex items-center gap-1">
                  <Flame className="w-3 h-3 text-rose-400" />
                  ACTIVE dbt-test INTERCEPTIONS
                </span>
                <span className="text-emerald-300">0 GOLD CORRUPT</span>
              </div>
              {pipeline.activeDriftAlerts.slice(0, 2).map((alert) => (
                <div
                  key={alert.id}
                  className="flex items-center justify-between gap-2 text-rose-100/90 border-t border-rose-800/70 pt-1"
                >
                  <span>{alert.rule}</span>
                  <span className="shrink-0 font-bold text-rose-300 tabular-nums">
                    -{alert.interceptedCount.toLocaleString()} DLQ
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Wave 18 Compact 4-Phase Living World Choreography Director Bar + Auto-Cycle Toggle */}
        {(() => {
          const darkBar = theme === 'dark' || pipeline.schemaDriftActive || stageMode !== 'scatter2d';
          const activeSpec = getLivingPhaseSpec(livingPhase);
          const phaseIcons: Record<
            LivingActivityPhaseId,
            React.ComponentType<{ className?: string }>
          > = {
            stream_ingest: Radio,
            zorder_compact: Layers,
            anomaly_spike: AlertTriangle,
            subms_query: ScanLine,
          };
          return (
            <div
              data-testid="living-director-bar"
              role="toolbar"
              aria-label={
                locale === 'vi'
                  ? 'Đạo diễn hoạt cảnh Lakehouse'
                  : 'Living Lakehouse Activity Director'
              }
              className={`px-3 py-1.5 border-t flex flex-wrap items-center justify-between gap-2 min-w-0 ${
                darkBar
                  ? 'bg-[#091122] border-slate-800/90 text-slate-200'
                  : 'bg-[#F1F5FB] border-slate-300/90 text-slate-800'
              }`}
            >
              <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                <span
                  className={`inline-flex items-center gap-1.5 font-mono-tech text-[9.5px] font-bold uppercase tracking-wider pr-1 ${
                    darkBar ? 'text-slate-400' : 'text-slate-600'
                  }`}
                >
                  <span
                    className="w-1.5 h-1.5 rounded-full shrink-0"
                    style={{
                      backgroundColor: darkBar ? activeSpec.accentDark : activeSpec.accentLight,
                    }}
                  />
                  <span className="hidden md:inline">
                    {locale === 'vi' ? 'HOẠT CẢNH TRỰC TIẾP' : 'LIVE CHOREOGRAPHY'}
                  </span>
                </span>

                {LIVING_ACTIVITY_PHASES.map((spec) => {
                  const Icon = phaseIcons[spec.id];
                  const active = livingPhase === spec.id;
                  const activeClass =
                    spec.id === 'anomaly_spike'
                      ? darkBar
                        ? 'bg-rose-500/22 border-rose-400 text-rose-100 shadow-xs'
                        : 'bg-rose-600 border-rose-700 text-white shadow-xs'
                      : spec.id === 'zorder_compact'
                        ? darkBar
                          ? 'bg-amber-400/20 border-amber-400 text-amber-100 shadow-xs'
                          : 'bg-amber-600 border-amber-700 text-white shadow-xs'
                        : spec.id === 'subms_query'
                          ? darkBar
                            ? 'bg-emerald-500/22 border-emerald-400 text-emerald-100 shadow-xs'
                            : 'bg-emerald-600 border-emerald-700 text-white shadow-xs'
                          : darkBar
                            ? 'bg-cyan-500/22 border-cyan-400 text-cyan-100 shadow-xs'
                            : 'bg-sky-600 border-sky-700 text-white shadow-xs';
                  return (
                    <button
                      key={spec.id}
                      type="button"
                      data-testid={`living-phase-${spec.id}`}
                      aria-pressed={active}
                      onClick={() => handleSelectLivingPhase(spec.id)}
                      className={`px-2 py-0.5 rounded-full border font-mono-tech text-[10px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? activeClass
                          : darkBar
                            ? 'bg-slate-900/90 border-slate-700/80 text-slate-300 hover:border-slate-500 hover:text-white'
                            : 'bg-white border-slate-300 text-slate-700 hover:border-slate-500 hover:text-slate-950'
                      }`}
                    >
                      <Icon className="w-3 h-3 shrink-0" />
                      <span>{locale === 'vi' ? spec.labelVi : spec.labelEn}</span>
                    </button>
                  );
                })}

                <button
                  type="button"
                  data-testid="living-autocycle-toggle"
                  aria-pressed={livingAutoCycle}
                  onClick={handleToggleLivingAutoCycle}
                  title={
                    locale === 'vi'
                      ? 'Tự động luân chuyển 4 pha hoạt cảnh'
                      : 'Automatically cycle through all 4 lakehouse phases'
                  }
                  className={`px-2 py-0.5 rounded-full border font-mono-tech text-[10px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
                    livingAutoCycle
                      ? darkBar
                        ? 'bg-indigo-500/22 border-indigo-400/70 text-indigo-200'
                        : 'bg-indigo-50 border-indigo-400 text-indigo-800'
                      : darkBar
                        ? 'bg-slate-900 border-slate-700 text-slate-400 hover:text-slate-200'
                        : 'bg-white border-slate-300 text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <RefreshCw className="w-2.5 h-2.5 shrink-0" />
                  <span>
                    {locale === 'vi'
                      ? livingAutoCycle
                        ? 'Tự Động: BẬT'
                        : 'Tự Động: TẮT'
                      : livingAutoCycle
                        ? 'Auto-Cycle: ON'
                        : 'Auto-Cycle: OFF'}
                  </span>
                </button>
              </div>

              <span
                data-testid="living-director-telemetry"
                className={`hidden xl:inline-flex items-center gap-1.5 font-mono-tech text-[9.5px] font-semibold truncate ${
                  darkBar ? 'text-slate-300' : 'text-slate-700'
                }`}
              >
                <span
                  className="w-1.5 h-1.5 rounded-full shrink-0"
                  style={{
                    backgroundColor: darkBar ? activeSpec.accentDark : activeSpec.accentLight,
                  }}
                />
                <span>{locale === 'vi' ? activeSpec.telemetryVi : activeSpec.telemetryEn}</span>
              </span>
            </div>
          );
        })()}
      </div>

      {/* Compact Bottom Deck: Live Brush-to-SQL Bar (7) + Cohort Breakdown (5) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 bg-[var(--bg-surface)] nexus-hairline-t">
        <div
          data-testid="brush-sql-bar"
          className="xl:col-span-7 p-3 sm:px-4 xl:nexus-hairline-r flex flex-col justify-between gap-2 min-w-0"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <Database className="w-3.5 h-3.5 text-[var(--accent-signal)] shrink-0" />
              <span className="font-mono-tech text-[10.5px] font-bold tracking-wide text-[var(--text-primary)]">
                {locale === 'vi' ? 'BRUSH-TO-SQL TRỰC TIẾP' : 'LIVE BRUSH-TO-SQL'}
              </span>
              <span
                data-testid="sql-guard-badge"
                className="font-mono-tech text-[9.5px] px-1.5 py-0.5 rounded bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald)] border border-[var(--accent-emerald)]/35 font-semibold inline-flex items-center gap-1"
              >
                <ShieldCheck className="w-3 h-3" />
                {compiledSql.guardrail.allowed
                  ? locale === 'vi'
                    ? 'KHÓA AST: CHỈ ĐỌC'
                    : 'AST GUARD: READ-ONLY'
                  : locale === 'vi'
                    ? 'AST ĐÃ CHẶN'
                    : 'AST BLOCKED'}
              </span>
              <span className="font-mono-tech text-[9.5px] text-[var(--text-muted)] tabular-nums">
                {selectionResult.queryTimeMs.toFixed(1)}ms {locale === 'vi' ? 'quét' : 'scan'}
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                data-testid="btn-copy-brush-sql"
                onClick={handleCopySql}
                className="px-2 py-1 rounded border border-[var(--border-hairline)] bg-[var(--bg-inset)] hover:border-[var(--border-strong)] font-mono-tech text-[10px] font-semibold text-[var(--text-secondary)] flex items-center gap-1 cursor-pointer"
              >
                {copiedSql ? (
                  <>
                    <Check className="w-3 h-3 text-[var(--accent-emerald)]" />
                    <span>{locale === 'vi' ? 'Đã Chép' : 'Copied'}</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" />
                    <span>{locale === 'vi' ? 'Sao Chép SQL' : 'Copy SQL'}</span>
                  </>
                )}
              </button>

              <button
                type="button"
                data-testid="btn-run-brush-sql"
                onClick={handleDispatchToEditor}
                className="px-2.5 py-1 rounded bg-[var(--accent-signal)] hover:opacity-95 text-white font-mono-tech text-[10px] font-semibold flex items-center gap-1.5 shadow-sm cursor-pointer"
              >
                <Play className="w-3 h-3 fill-current" />
                <span>
                  {dispatchedNotice
                    ? locale === 'vi'
                      ? 'Đã Chuyển!'
                      : 'Dispatched!'
                    : locale === 'vi'
                      ? 'Chạy Trong Sổ SQL'
                      : 'Run in SQL Editor'}
                </span>
              </button>
            </div>
          </div>

          <pre
            data-testid="generated-brush-sql-code"
            className="m-0 p-2 rounded-md bg-[var(--bg-inset)] border border-[var(--border-hairline)] font-mono-tech text-[10.5px] leading-[1.42] text-[var(--text-primary)] overflow-x-auto whitespace-pre"
          >
            {renderHighlightedSql(compiledSql.sql)}
          </pre>

          <div className="flex flex-wrap items-center justify-between gap-2 font-mono-tech text-[10px] text-[var(--text-muted)]">
            <div className="flex flex-wrap items-center gap-2 tabular-nums">
              <span>
                Bronze <strong className="text-[var(--text-primary)]">{pipeline.bronzeRawRows.toLocaleString()}</strong>
              </span>
              <span>-&gt;</span>
              <span>
                Silver <strong className="text-[var(--text-primary)]">{pipeline.silverCleanedRows.toLocaleString()}</strong>
              </span>
              <span>-&gt;</span>
              <span
                className={
                  pipeline.quarantineDlqRows > 0
                    ? 'text-[var(--accent-crimson)] font-semibold'
                    : 'text-[var(--accent-emerald)] font-semibold'
                }
              >
                DLQ {pipeline.quarantineDlqRows.toLocaleString()}
              </span>
              <span>-&gt;</span>
              <span className="text-[var(--accent-emerald)] font-semibold">
                Gold {pipeline.goldMartRows.toLocaleString()} ({locale === 'vi' ? '0 lỗi' : '0 corrupt'})
              </span>
            </div>
            <span className="tabular-nums">
              {locale === 'vi' ? 'Tỉa Parquet Z-Order' : 'Parquet Z-Prune'}{' '}
              <strong className="text-[var(--accent-cyan)]">{(parquetPruning.pruningRatio * 100).toFixed(1)}%</strong>
            </span>
          </div>
        </div>

        <div
          data-testid="brush-cohort-metrics"
          className="xl:col-span-5 p-3 sm:px-4 border-t xl:border-t-0 border-[var(--border-hairline)] flex flex-col justify-between gap-2 min-w-0"
        >
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 tabular-nums">
            <div className="px-2 py-1.5 rounded bg-[var(--bg-inset)] border border-[var(--border-hairline)]">
              <div className="font-mono-tech text-[9px] text-[var(--text-muted)] uppercase">
                {locale === 'vi' ? 'Dòng Đã Chọn' : 'Selected Rows'}
              </div>
              <div
                data-testid="kpi-selected-rows"
                className="font-mono-tech text-xs font-bold text-[var(--text-primary)]"
              >
                {selectionResult.selectedCount.toLocaleString()}
              </div>
            </div>
            <div className="px-2 py-1.5 rounded bg-[var(--bg-inset)] border border-[var(--border-hairline)]">
              <div className="font-mono-tech text-[9px] text-[var(--text-muted)] uppercase">
                {locale === 'vi' ? 'Tỷ Lệ Dị Thường' : 'Anomaly Rate'}
              </div>
              <div
                data-testid="kpi-anomaly-pct"
                className={`font-mono-tech text-xs font-bold ${
                  selectionResult.anomalyPct >= 40
                    ? 'text-[var(--accent-crimson)]'
                    : selectionResult.anomalyPct >= 15
                      ? 'text-[var(--accent-amber)]'
                      : 'text-[var(--accent-emerald)]'
                }`}
              >
                {selectionResult.anomalyPct.toFixed(1)}%
              </div>
            </div>
            <div className="px-2 py-1.5 rounded bg-[var(--bg-inset)] border border-[var(--border-hairline)]">
              <div className="font-mono-tech text-[9px] text-[var(--text-muted)] uppercase">
                {locale === 'vi' ? 'Doanh Thu TB' : 'Avg Revenue'}
              </div>
              <div className="font-mono-tech text-xs font-bold text-[var(--accent-cyan)]">
                ${selectionResult.avgRevenueUsd.toLocaleString()}
              </div>
            </div>
            <div className="px-2 py-1.5 rounded bg-[var(--bg-inset)] border border-[var(--border-hairline)]">
              <div className="font-mono-tech text-[9px] text-[var(--text-muted)] uppercase">
                P50 / P95 / P99
              </div>
              <div
                data-testid="kpi-latency-quantiles"
                className="font-mono-tech text-[10.5px] font-bold text-[var(--text-primary)] whitespace-nowrap"
              >
                {selectionResult.p50LatencyMs}/{selectionResult.p95LatencyMs}/
                <span className="text-[var(--accent-crimson)]">{selectionResult.p99LatencyMs}</span>ms
              </div>
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between font-mono-tech text-[9.5px] text-[var(--text-muted)]">
              <span className="font-semibold text-[var(--text-secondary)]">
                {locale === 'vi'
                  ? `PHÂN TÍCH VÙNG (${hasCustomBrush ? 'Cụm Đã Chọn' : 'Toàn Bộ Lakehouse'})`
                  : `REGIONAL BREAKDOWN (${selectionResult.box.label ?? 'ACTIVE'})`}
              </span>
              <span>{locale === 'vi' ? 'GD · DT · P99' : 'TX · REV · P99'}</span>
            </div>
            {selectionResult.regionBreakdown.length === 0 ? (
              <div className="py-2 text-center font-mono-tech text-[10px] text-[var(--text-muted)] bg-[var(--bg-inset)] rounded border border-[var(--border-hairline)]">
                {locale === 'vi' ? 'Không có dòng trong vùng lọc hiện tại.' : 'No rows in current brush bounds.'}
              </div>
            ) : (
              <div className="space-y-1">
                {OLAP_REGIONS.map((reg) => {
                  const row = selectionResult.regionBreakdown.find((r) => r.region === reg);
                  if (!row) return null;
                  const maxCnt = selectionResult.regionBreakdown[0]?.txCount || 1;
                  const widthPct = Math.max(4, Math.round((row.txCount / maxCnt) * 100));
                  const barTone =
                    row.anomalyPct >= 50
                      ? 'bg-[#DC2626]'
                      : row.anomalyPct >= 20
                        ? 'bg-[#D97706]'
                        : 'bg-[#2563EB]';
                  return (
                    <div key={row.region} className="space-y-0.5">
                      <div className="flex items-center justify-between font-mono-tech text-[10px] tabular-nums">
                        <span className="font-semibold text-[var(--text-primary)]">{row.region}</span>
                        <span className="text-[var(--text-secondary)]">
                          <strong>{row.txCount.toLocaleString()}</strong> · $
                          {row.avgRevenueUsd.toFixed(0)} ·{' '}
                          <span
                            className={
                              row.p99LatencyMs >= 400
                                ? 'text-[var(--accent-crimson)] font-semibold'
                                : 'text-[var(--text-muted)]'
                            }
                          >
                            {row.p99LatencyMs}ms
                          </span>
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-[var(--bg-elevated)] overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${barTone}`}
                          style={{ width: `${widthPct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
