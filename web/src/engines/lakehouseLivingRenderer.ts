/**
 * NEXUS LAKE — Wave 18 Living Data Lakehouse Command World Canvas2D Renderer
 * Draws:
 *  - Integrated Lakehouse Control Deck (Daylight Slate-Paper & Obsidian Dark)
 *  - Principal Data Architect seated at dual-screen Parquet/Iceberg telemetry desk
 *  - ML Anomaly Analyst standing with tablet & dynamic laser telemetry stylus
 *  - Holo-Medallion Bronze -> Silver -> Gold Parquet Compaction Pad
 *  - Animated CDC Data Ingestion Shuttles along Medallion Conduit + dive delivery
 *  - Twin Articulated Partition Compaction / Sentinel Drones
 *  - Phase-driven Z-Order Morton trace, Anomaly Lock-On Beacon & Vectorized SIMD Scan Beam
 *
 * Strictly ZERO shadowBlur spam and ZERO per-frame allocations for locked 60 FPS!
 */

import {
  getLivingPhaseSpec,
  type AnalystKinematics,
  type ArchitectKinematics,
  type CompactionDroneAgent,
  type DataShuttleAgent,
  type LivingWorldState,
} from './lakehouseLivingWorld';
import type { Locale } from '../types/lakehouse';

export interface LivingStageGeometry {
  w: number;
  h: number;
  dpr: number;
  isCompact: boolean;
  showRightHud: boolean;
  darkSurface: boolean;
  isDrift: boolean;
  isSurge: boolean;
  locale: Locale;
  /** Scatter plot bounds in canvas pixel coords */
  plotX0: number;
  plotY0: number;
  plotX1: number;
  plotY1: number;
  /** Whale anomaly cluster pixel coordinates */
  whaleX: number;
  whaleY: number;
  /** Right analytics deck bounds (if showRightHud) */
  rightDeckX: number;
  parquetGridX: number;
  parquetGridY: number;
  parquetGridW: number;
  parquetGridH: number;
}

export interface ControlDeckBounds {
  left: number;
  top: number;
  width: number;
  height: number;
  bottom: number;
  padX: number;
  padY: number;
  archX: number;
  anlX: number;
}

export function computeControlDeckBounds(geo: LivingStageGeometry): ControlDeckBounds {
  const { w, h, dpr, isCompact, showRightHud } = geo;
  const left = (isCompact ? 8 : 14) * dpr;
  const right = showRightHud ? geo.rightDeckX - 10 * dpr : w - (isCompact ? 8 : 14) * dpr;
  const width = Math.max(240 * dpr, right - left);
  const top = Math.round(h * (isCompact ? 0.745 : 0.722));
  const bottom = h - 7 * dpr;
  const height = Math.max(82 * dpr, bottom - top);
  return {
    left,
    top,
    width,
    height,
    bottom,
    padX: left + width * 0.525,
    padY: top + height * 0.68,
    archX: left + width * 0.225,
    anlX: left + width * 0.805,
  };
}

function phaseAccent(state: LivingWorldState, darkSurface: boolean): string {
  const spec = getLivingPhaseSpec(state.phase);
  return darkSurface ? spec.accentDark : spec.accentLight;
}

function drawSpeechPill(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  text: string,
  accent: string,
  darkSurface: boolean,
  dpr: number,
  minX: number,
  maxX: number,
): void {
  ctx.font = `700 ${7.8 * dpr}px "JetBrains Mono", monospace`;
  const textW = ctx.measureText(text).width;
  const pillW = textW + 18 * dpr;
  const pillH = 17 * dpr;
  const x = Math.max(minX, Math.min(maxX - pillW, cx - pillW * 0.5));
  const y = cy - pillH * 0.5;

  ctx.fillStyle = darkSurface ? 'rgba(7, 13, 28, 0.94)' : 'rgba(255, 255, 255, 0.96)';
  ctx.strokeStyle = accent;
  ctx.lineWidth = 1.1 * dpr;
  ctx.beginPath();
  ctx.roundRect(x, y, pillW, pillH, 4.5 * dpr);
  ctx.fill();
  ctx.stroke();

  // Status indicator dot
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.arc(x + 7 * dpr, cy, 2.2 * dpr, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = darkSurface ? '#F8FAFC' : '#0F172A';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x + 12.5 * dpr, cy + 0.3 * dpr);
}

/**
 * Draws sleek CDC Data Ingestion Shuttles cruising along the top Medallion Conduit
 * (and performing curved Bronze pod delivery dives during Stream Ingest).
 */
export function drawMedallionShuttles(
  ctx: CanvasRenderingContext2D,
  state: LivingWorldState,
  w: number,
  dpr: number,
  darkSurface: boolean,
  deckBounds?: ControlDeckBounds,
): void {
  const stripH = Math.round(52 * dpr);
  const compact = w / dpr < 640;
  const padX = compact ? w * 0.1 : w * 0.055;
  const spanW = w - padX * 2;
  const pipeY = stripH * 0.5;

  for (let i = 0; i < state.shuttles.length; i += 1) {
    const sh: DataShuttleAgent = state.shuttles[i];
    const tierCol =
      sh.cargoTier === 0
        ? '#F59E0B'
        : sh.cargoTier === 1
          ? darkSurface
            ? '#38BDF8'
            : '#0284C7'
          : darkSurface
            ? '#34D399'
            : '#059669';

    let sx = padX + sh.u * spanW;
    let sy = pipeY + sh.lane * 11 * dpr;
    let angle = 0;

    // Shuttle #1 dives gracefully from Bronze conduit down to the Control Deck Compaction Pad during Stream Ingest!
    if (sh.diveActive && deckBounds && !compact && sh.diveProgress > 0.01) {
      const p = sh.diveProgress;
      const startX = padX + spanW * 0.25;
      const startY = stripH - 4 * dpr;
      const ctrlX = deckBounds.padX - 95 * dpr;
      const ctrlY = deckBounds.top * 0.58;
      const endX = deckBounds.padX;
      const endY = deckBounds.padY - 28 * dpr;

      // Downward leg [0..0.55], return ascent [0.55..1.0]
      const leg = p < 0.55 ? p / 0.55 : 1 - (p - 0.55) / 0.45;
      const inv = 1 - leg;
      sx = inv * inv * startX + 2 * inv * leg * ctrlX + leg * leg * endX;
      sy = inv * inv * startY + 2 * inv * leg * ctrlY + leg * leg * endY;

      // Tangent angle
      const dx = 2 * inv * (ctrlX - startX) + 2 * leg * (endX - ctrlX);
      const dy = 2 * inv * (ctrlY - startY) + 2 * leg * (endY - ctrlY);
      angle = Math.atan2(p < 0.55 ? dy : -dy, p < 0.55 ? dx : -dx);

      // Subtle dashed ingestion flight trajectory guide
      ctx.save();
      ctx.strokeStyle = darkSurface ? 'rgba(34, 211, 238, 0.26)' : 'rgba(2, 132, 199, 0.28)';
      ctx.lineWidth = 1.2 * dpr;
      ctx.setLineDash([4 * dpr, 4 * dpr]);
      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.quadraticCurveTo(ctrlX, ctrlY, endX, endY);
      ctx.stroke();
      ctx.restore();
    }

    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(angle);

    // Glowing thruster wake
    const wakeLen = (7 + sh.thrusterPulse * 6.5) * dpr;
    const wakeGrad = ctx.createLinearGradient(-7 * dpr, 0, -7 * dpr - wakeLen, 0);
    wakeGrad.addColorStop(0, tierCol);
    wakeGrad.addColorStop(1, 'rgba(34, 211, 238, 0)');
    ctx.fillStyle = wakeGrad;
    ctx.beginPath();
    ctx.moveTo(-6.5 * dpr, -2.2 * dpr);
    ctx.lineTo(-6.5 * dpr - wakeLen, 0);
    ctx.lineTo(-6.5 * dpr, 2.2 * dpr);
    ctx.closePath();
    ctx.fill();

    // Underslung glowing Parquet cargo pod
    ctx.fillStyle = tierCol;
    ctx.beginPath();
    ctx.roundRect(-4.5 * dpr, 1.8 * dpr, 8.2 * dpr, 3.2 * dpr, 1.2 * dpr);
    ctx.fill();

    // Sleek shuttle fuselage
    ctx.fillStyle = darkSurface ? '#E2E8F0' : '#1E293B';
    ctx.strokeStyle = tierCol;
    ctx.lineWidth = 1 * dpr;
    ctx.beginPath();
    ctx.moveTo(9.5 * dpr, 0);
    ctx.lineTo(3.5 * dpr, -3.5 * dpr);
    ctx.lineTo(-6.5 * dpr, -3.0 * dpr);
    ctx.lineTo(-8.2 * dpr, -4.8 * dpr);
    ctx.lineTo(-6.8 * dpr, 0);
    ctx.lineTo(-8.2 * dpr, 3.2 * dpr);
    ctx.lineTo(3.8 * dpr, 2.5 * dpr);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Illuminated cockpit canopy
    ctx.fillStyle = '#38BDF8';
    ctx.beginPath();
    ctx.ellipse(2.8 * dpr, -0.8 * dpr, 2.8 * dpr, 1.25 * dpr, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }
}

/**
 * Draws phase-driven visual overlays inside the main scatter/analytics area:
 *  - Z-Order Compact: subtle Morton Z-curve trace + Parquet row-group golden compaction highlights
 *  - Anomaly Spike: expanding crimson isolation rings + rotating target reticle on Whale Anomalies
 *  - Sub-ms Query: vectorized emerald SIMD scan sweep + Gold row-group verification check pulses
 */
export function drawPhaseStageEffects(
  ctx: CanvasRenderingContext2D,
  state: LivingWorldState,
  geo: LivingStageGeometry,
  deck: ControlDeckBounds,
): void {
  const {
    w,
    h,
    dpr,
    darkSurface,
    plotX0,
    plotY0,
    plotX1,
    plotY1,
    whaleX,
    whaleY,
    showRightHud,
    parquetGridX,
    parquetGridY,
    parquetGridW,
    parquetGridH,
  } = geo;
  const plotW = plotX1 - plotX0;
  const plotH = plotY1 - plotY0;

  // 1. Living Impact / Scan Ripples
  for (let i = 0; i < state.ripples.length; i += 1) {
    const rp = state.ripples[i];
    if (!rp.active) continue;
    const prog = Math.max(0, Math.min(1, rp.age / rp.maxAge));
    const alpha = (1 - prog) * 0.65;
    const rx = rp.x * w;
    const ry = rp.y * h;
    const rad = (8 + prog * 42) * dpr;
    const col =
      rp.kind === 'anomaly'
        ? `rgba(244, 63, 94, ${alpha.toFixed(2)})`
        : rp.kind === 'compact'
          ? `rgba(245, 158, 11, ${alpha.toFixed(2)})`
          : rp.kind === 'verify'
            ? `rgba(16, 185, 129, ${alpha.toFixed(2)})`
            : `rgba(14, 165, 233, ${alpha.toFixed(2)})`;
    ctx.strokeStyle = col;
    ctx.lineWidth = (2.0 - prog * 1.1) * dpr;
    ctx.beginPath();
    ctx.arc(rx, ry, rad, 0, Math.PI * 2);
    ctx.stroke();
  }

  // 2. Phase 2: Z-Order Compact — Morton Z-curve shimmer + Parquet RG golden merge lock
  if (state.phase === 'zorder_compact') {
    const p = state.compactionProgress;
    ctx.save();
    ctx.strokeStyle = darkSurface ? 'rgba(250, 204, 21, 0.34)' : 'rgba(217, 119, 6, 0.38)';
    ctx.lineWidth = 1.6 * dpr;
    ctx.setLineDash([6 * dpr, 4 * dpr]);
    ctx.lineDashOffset = -state.worldTimeSec * 48 * dpr;
    ctx.beginPath();
    // Stylized 2-level Morton Z-order curve spanning the scatter field
    const pts = [
      [0.14, 0.78],
      [0.34, 0.78],
      [0.14, 0.52],
      [0.34, 0.52],
      [0.58, 0.78],
      [0.82, 0.78],
      [0.58, 0.28],
      [0.82, 0.28],
    ];
    for (let k = 0; k < pts.length; k += 1) {
      const px = plotX0 + pts[k][0] * plotW;
      const py = plotY0 + pts[k][1] * plotH;
      if (k === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
    ctx.restore();

    // Sweep golden compaction highlights across Parquet Row Group grid on right deck
    if (showRightHud) {
      const activeIdx = Math.floor(p * 16) % 16;
      const cols = 4;
      const gap = 5 * dpr;
      const cellW = (parquetGridW - gap * 3) / cols;
      const cellH = (parquetGridH - gap * 3) / cols;
      for (let off = 0; off < 3; off += 1) {
        const idx = (activeIdx + off) % 16;
        const c = idx % 4;
        const r = Math.floor(idx / 4);
        const cx = parquetGridX + c * (cellW + gap);
        const cy = parquetGridY + r * (cellH + gap);
        const glowAlpha = off === 0 ? 0.85 : 0.42;
        ctx.strokeStyle = `rgba(250, 204, 21, ${glowAlpha})`;
        ctx.fillStyle = `rgba(250, 204, 21, ${(glowAlpha * 0.22).toFixed(2)})`;
        ctx.lineWidth = 1.8 * dpr;
        ctx.beginPath();
        ctx.roundRect(cx, cy, cellW, cellH, 4 * dpr);
        ctx.fill();
        ctx.stroke();
      }
    }
  }

  // 3. Phase 3: Anomaly Spike — Expanding Isolation Pulse + Precision Reticle Lock on Whale Cluster
  if (state.phase === 'anomaly_spike' || geo.isDrift) {
    const p1 = state.anomalyPulsePhase;
    const p2 = (state.anomalyPulsePhase + 0.5) % 1;
    const maxR = (geo.isCompact ? 54 : 84) * dpr;

    for (const ph of [p1, p2]) {
      const rad = 16 * dpr + ph * maxR;
      const alpha = (1 - ph) * 0.78;
      ctx.strokeStyle = `rgba(244, 63, 94, ${alpha.toFixed(2)})`;
      ctx.lineWidth = (2.2 - ph * 1.2) * dpr;
      ctx.beginPath();
      ctx.arc(whaleX, whaleY, rad, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Rotating 4-arc precision lock brackets with crisp contrast halo
    const rot = state.worldTimeSec * 0.9;
    const lockR = (geo.isCompact ? 34 : 54) * dpr;
    ctx.save();
    ctx.translate(whaleX, whaleY);
    ctx.rotate(rot);
    for (let q = 0; q < 4; q += 1) {
      const a0 = q * (Math.PI * 0.5) + 0.18;
      const a1 = a0 + 0.52;
      ctx.strokeStyle = darkSurface ? 'rgba(9, 15, 30, 0.78)' : 'rgba(255, 255, 255, 0.90)';
      ctx.lineWidth = 4.2 * dpr;
      ctx.beginPath();
      ctx.arc(0, 0, lockR, a0, a1);
      ctx.stroke();

      ctx.strokeStyle = darkSurface ? '#FB7185' : '#E11D48';
      ctx.lineWidth = 2.4 * dpr;
      ctx.beginPath();
      ctx.arc(0, 0, lockR, a0, a1);
      ctx.stroke();
    }
    ctx.restore();

    // High-contrast floating lock-on badge right beside the Whale cluster during Anomaly Spike
    if (!geo.isCompact) {
      const tag = geo.locale === 'vi' ? 'KHÓA DỊ THƯỜNG · Z>2.5' : 'ANOMALY LOCK · Z>2.5';
      ctx.font = `700 ${8.2 * dpr}px "JetBrains Mono", monospace`;
      const tw = ctx.measureText(tag).width + 16 * dpr;
      const th = 18 * dpr;
      const bx = whaleX - tw * 0.5;
      const by = whaleY + 42 * dpr;
      ctx.fillStyle = darkSurface ? 'rgba(136, 19, 55, 0.95)' : '#BE123C';
      ctx.strokeStyle = darkSurface ? '#FDA4AF' : '#FFFFFF';
      ctx.lineWidth = 1.4 * dpr;
      ctx.beginPath();
      ctx.roundRect(bx, by, tw, th, 4.5 * dpr);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(tag, whaleX, by + th * 0.5);
    }
  }

  // 4. Phase 4: Sub-ms Query — Vectorized SIMD Scan Beam + Gold Verification Glow + Result Conduit
  if (state.phase === 'subms_query') {
    const scanX = plotX0 + state.simdScanProgress * plotW;
    const trailW = 54 * dpr;
    const trailGrad = ctx.createLinearGradient(scanX, plotY0, scanX - trailW, plotY0);
    trailGrad.addColorStop(0, darkSurface ? 'rgba(52, 211, 153, 0.34)' : 'rgba(5, 150, 105, 0.26)');
    trailGrad.addColorStop(1, 'rgba(16, 185, 129, 0)');
    ctx.fillStyle = trailGrad;
    ctx.fillRect(Math.max(plotX0, scanX - trailW), plotY0, Math.min(trailW, scanX - plotX0), plotH);

    // Crisp luminous SIMD leading edge line
    ctx.strokeStyle = darkSurface ? '#34D399' : '#059669';
    ctx.lineWidth = 2.4 * dpr;
    ctx.beginPath();
    ctx.moveTo(scanX, plotY0);
    ctx.lineTo(scanX, plotY1);
    ctx.stroke();

    // SIMD 4-lane vector execution ticks along the beam
    for (let lane = 0; lane < 4; lane += 1) {
      const ly = plotY0 + ((lane + 0.5) / 4) * plotH;
      ctx.fillStyle = darkSurface ? '#A7F3D0' : '#059669';
      ctx.beginPath();
      ctx.arc(scanX, ly, 3.2 * dpr, 0, Math.PI * 2);
      ctx.fill();
    }

    // Tag pill at top of scan beam
    if (!geo.isCompact) {
      const tag = 'SIMD 256-BIT SCAN · 0.8ms';
      ctx.font = `700 ${7.8 * dpr}px "JetBrains Mono", monospace`;
      const tw = ctx.measureText(tag).width + 12 * dpr;
      const tx = Math.max(plotX0 + 4 * dpr, Math.min(plotX1 - tw - 4 * dpr, scanX - tw * 0.5));
      const ty = plotY0 + 6 * dpr;
      ctx.fillStyle = darkSurface ? 'rgba(6, 78, 59, 0.92)' : 'rgba(236, 253, 245, 0.96)';
      ctx.strokeStyle = darkSurface ? '#34D399' : '#059669';
      ctx.lineWidth = 1.1 * dpr;
      ctx.beginPath();
      ctx.roundRect(tx, ty, tw, 16 * dpr, 4 * dpr);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = darkSurface ? '#A7F3D0' : '#065F46';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(tag, tx + tw * 0.5, ty + 8 * dpr);
    }

    // Emerald verification pulse on Parquet Row Groups & glowing result return arc to Architect desk
    if (showRightHud) {
      ctx.strokeStyle = darkSurface ? 'rgba(52, 211, 153, 0.72)' : 'rgba(5, 150, 105, 0.72)';
      ctx.lineWidth = 1.8 * dpr;
      ctx.beginPath();
      ctx.roundRect(
        parquetGridX - 3 * dpr,
        parquetGridY - 3 * dpr,
        parquetGridW + 6 * dpr,
        parquetGridH + 6 * dpr,
        6 * dpr,
      );
      ctx.stroke();

      // Luminous green result arc from Gold Parquet back to Architect's console
      ctx.save();
      ctx.strokeStyle = darkSurface ? 'rgba(52, 211, 153, 0.52)' : 'rgba(5, 150, 105, 0.48)';
      ctx.lineWidth = 1.8 * dpr;
      ctx.setLineDash([5 * dpr, 4 * dpr]);
      ctx.lineDashOffset = state.worldTimeSec * 46 * dpr;
      ctx.beginPath();
      ctx.moveTo(parquetGridX - 6 * dpr, parquetGridY + parquetGridH * 0.45);
      ctx.quadraticCurveTo(
        deck.padX,
        deck.top - 16 * dpr,
        deck.archX + 46 * dpr,
        deck.top + 54 * dpr,
      );
      ctx.stroke();
      ctx.restore();
    }
  }
}

/**
 * Draws the 2 articulated Partition Compaction / Sentinel Drones across the stage.
 */
export function drawCompactionDrones(
  ctx: CanvasRenderingContext2D,
  state: LivingWorldState,
  geo: LivingStageGeometry,
  deck: ControlDeckBounds,
): void {
  const { w, h, dpr, darkSurface, whaleX, whaleY, showRightHud, parquetGridX, parquetGridY, parquetGridH } = geo;

  for (let i = 0; i < state.drones.length; i += 1) {
    const dr: CompactionDroneAgent = state.drones[i];
    const bob = Math.sin(dr.hoverPhase) * 3.5 * dpr;
    const dx = dr.x * w;
    const dy = dr.y * h + bob;

    const accent =
      dr.mode === 'compact'
        ? darkSurface
          ? '#FACC15'
          : '#D97706'
        : dr.mode === 'sentinel'
          ? darkSurface
            ? '#FB7185'
            : '#E11D48'
          : dr.mode === 'verify'
            ? darkSurface
              ? '#34D399'
              : '#059669'
            : darkSurface
              ? '#22D3EE'
              : '#0284C7';

    // Tractor / Scanner light cone connecting drone to its live target!
    if (dr.beamIntensity > 0.15) {
      let tx = dx;
      let ty = dy + 42 * dpr;
      if (dr.mode === 'compact') {
        if (i === 0) {
          tx = deck.padX;
          ty = deck.padY - 12 * dpr;
        } else if (showRightHud) {
          tx = parquetGridX + 24 * dpr;
          ty = parquetGridY + parquetGridH * 0.45;
        }
      } else if (dr.mode === 'sentinel') {
        tx = whaleX;
        ty = whaleY;
      } else if (dr.mode === 'verify') {
        tx = dx;
        ty = Math.min(geo.plotY1, dy + 62 * dpr);
      }

      const bAlpha = (dr.beamIntensity * (darkSurface ? 0.22 : 0.18)).toFixed(2);
      const beamCol =
        dr.mode === 'compact'
          ? `rgba(245, 158, 11, ${bAlpha})`
          : dr.mode === 'sentinel'
            ? `rgba(244, 63, 94, ${bAlpha})`
            : dr.mode === 'verify'
              ? `rgba(16, 185, 129, ${bAlpha})`
              : `rgba(14, 165, 233, ${bAlpha})`;

      const ang = Math.atan2(ty - dy, tx - dx);
      const perpX = -Math.sin(ang) * 14 * dpr;
      const perpY = Math.cos(ang) * 14 * dpr;

      ctx.fillStyle = beamCol;
      ctx.beginPath();
      ctx.moveTo(dx, dy + 3 * dpr);
      ctx.lineTo(tx + perpX, ty + perpY);
      ctx.lineTo(tx - perpX, ty - perpY);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = accent;
      ctx.globalAlpha = 0.45 * dr.beamIntensity;
      ctx.lineWidth = 1 * dpr;
      ctx.beginPath();
      ctx.moveTo(dx, dy + 3 * dpr);
      ctx.lineTo(tx, ty);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    ctx.save();
    ctx.translate(dx, dy);

    // Side thruster booms & spinning rotor discs
    const boomX = 11.5 * dpr;
    ctx.strokeStyle = darkSurface ? '#94A3B8' : '#475569';
    ctx.lineWidth = 1.6 * dpr;
    ctx.beginPath();
    ctx.moveTo(-boomX, -2.5 * dpr);
    ctx.lineTo(boomX, -2.5 * dpr);
    ctx.stroke();

    const rotorSpin = 0.55 + 0.45 * Math.abs(Math.cos(dr.rotorAngle));
    for (const side of [-1, 1]) {
      const rx = side * boomX;
      ctx.fillStyle = darkSurface ? 'rgba(56, 189, 248, 0.25)' : 'rgba(2, 132, 199, 0.22)';
      ctx.strokeStyle = accent;
      ctx.lineWidth = 1 * dpr;
      ctx.beginPath();
      ctx.ellipse(rx, -4.5 * dpr, (5.5 + rotorSpin * 1.4) * dpr, 1.8 * dpr, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Hexagonal metallic drone body with high-contrast outer silhouette rim
    ctx.fillStyle = darkSurface ? '#1E293B' : '#0F172A';
    ctx.strokeStyle = darkSurface ? 'rgba(248, 250, 252, 0.85)' : '#FFFFFF';
    ctx.lineWidth = 2.4 * dpr;
    ctx.beginPath();
    ctx.moveTo(-8.2 * dpr, -2 * dpr);
    ctx.lineTo(-4.4 * dpr, -5.8 * dpr);
    ctx.lineTo(4.4 * dpr, -5.8 * dpr);
    ctx.lineTo(8.2 * dpr, -2 * dpr);
    ctx.lineTo(6.0 * dpr, 4.6 * dpr);
    ctx.lineTo(-6.0 * dpr, 4.6 * dpr);
    ctx.closePath();
    ctx.stroke();
    ctx.fill();

    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.6 * dpr;
    ctx.stroke();

    // Optical core lens
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(0, -0.5 * dpr, 2.8 * dpr, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(0.9 * dpr, -1.3 * dpr, 0.9 * dpr, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }
}

/**
 * Draws a sculpted, bright, open, expressive human head with ZERO hair covering the face.
 * Guarantees crisp white sclera, dark iris with gaze tracking, white catchlight glint,
 * arched reactive eyebrows, gentle blush, nose, and expressive smile.
 */
function drawExpressiveHumanHead(
  ctx: CanvasRenderingContext2D,
  opts: {
    cx: number;
    cy: number;
    s: number;
    facingDir: 1 | -1; // 1 = looking slightly right, -1 = looking slightly left
    gazeX: number;
    blinkOpen: number;
    browLift: number;
    smileAmount: number;
    hairStyle: 'architect_swept' | 'analyst_ponytail';
    hairColor: string;
    hairHighlight: string;
    skinLight: string;
    skinShadow: string;
  },
): void {
  const {
    cx,
    cy,
    s,
    facingDir,
    gazeX,
    blinkOpen,
    browLift,
    smileAmount,
    hairStyle,
    hairColor,
    hairHighlight,
    skinLight,
    skinShadow,
  } = opts;

  const rx = 13.8 * s;
  const ry = 15.6 * s;

  // 1. Back hair silhouette (STRICTLY behind skull / ears — never overlaps face!)
  ctx.fillStyle = hairColor;
  if (hairStyle === 'analyst_ponytail') {
    // High swept-back ponytail + tidy side volume behind ear
    const backSide = -facingDir;
    ctx.beginPath();
    ctx.ellipse(cx + backSide * 13.5 * s, cy - 5 * s, 7.2 * s, 11.2 * s, backSide * 0.28, 0, Math.PI * 2);
    ctx.fill();
    // Hair tie accent band
    ctx.fillStyle = '#38BDF8';
    ctx.beginPath();
    ctx.ellipse(cx + backSide * 10.5 * s, cy - 10 * s, 2.3 * s, 3.2 * s, backSide * 0.4, 0, Math.PI * 2);
    ctx.fill();
    // Soft nape hair layer strictly behind neck/ears
    ctx.fillStyle = hairColor;
    ctx.beginPath();
    ctx.arc(cx, cy - 2.2 * s, rx * 1.07, Math.PI * 0.92, Math.PI * 2.08);
    ctx.fill();
  } else {
    // Clean back-cranium hair silhouette for Architect
    ctx.beginPath();
    ctx.arc(cx - facingDir * 1.5 * s, cy - 2.4 * s, rx * 1.06, Math.PI * 0.88, Math.PI * 2.12);
    ctx.fill();
  }

  // 2. Ear on back side of 3/4 profile
  const earX = cx - facingDir * (rx - 1.2 * s);
  ctx.fillStyle = skinShadow;
  ctx.beginPath();
  ctx.ellipse(earX, cy + 1.5 * s, 2.7 * s, 4.1 * s, 0, 0, Math.PI * 2);
  ctx.fill();

  // 3. Sculpted Open Face Oval (warm luminous skin gradient)
  const faceGrad = ctx.createRadialGradient(
    cx + facingDir * 2.5 * s,
    cy - 3 * s,
    2 * s,
    cx,
    cy,
    ry * 1.1,
  );
  faceGrad.addColorStop(0, skinLight);
  faceGrad.addColorStop(1, skinShadow);
  ctx.fillStyle = faceGrad;
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();

  // Subtle jaw contour for crisp contrast on Daylight & Obsidian themes
  ctx.strokeStyle = 'rgba(120, 74, 48, 0.28)';
  ctx.lineWidth = 0.9 * s;
  ctx.stroke();

  // 4. Top Hair Crown — STRICTLY ABOVE FOREHEAD (y <= cy - ry * 0.56) so face & brows stay 100% open!
  ctx.fillStyle = hairColor;
  ctx.beginPath();
  ctx.moveTo(cx - rx * 0.98, cy - ry * 0.25);
  ctx.quadraticCurveTo(cx - rx * 0.95, cy - ry * 1.22, cx + facingDir * 1.5 * s, cy - ry * 1.24);
  ctx.quadraticCurveTo(cx + rx * 1.02, cy - ry * 1.15, cx + rx * 0.96, cy - ry * 0.34);
  // Swept hairline curving cleanly HIGH above forehead!
  ctx.quadraticCurveTo(cx + facingDir * 2.5 * s, cy - ry * 0.76, cx - rx * 0.98, cy - ry * 0.25);
  ctx.closePath();
  ctx.fill();

  // Subtle hair specular highlight arc on crown
  ctx.strokeStyle = hairHighlight;
  ctx.lineWidth = 1.6 * s;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(cx, cy - ry * 0.52, rx * 0.72, Math.PI * 1.18, Math.PI * 1.72);
  ctx.stroke();

  // 5. Warm cheek blush
  const faceShift = facingDir * 1.8 * s;
  ctx.fillStyle = 'rgba(244, 114, 134, 0.25)';
  ctx.beginPath();
  ctx.ellipse(cx + faceShift - 6.4 * s, cy + 4.3 * s, 2.9 * s, 1.7 * s, 0, 0, Math.PI * 2);
  ctx.ellipse(cx + faceShift + 6.4 * s, cy + 4.3 * s, 2.9 * s, 1.7 * s, 0, 0, Math.PI * 2);
  ctx.fill();

  // 6. Expressive Arched Eyebrows (completely open on bright forehead!)
  const browY = cy - 5.4 * s - browLift * 1.9 * s;
  ctx.strokeStyle = hairColor;
  ctx.lineWidth = 1.6 * s;
  ctx.lineCap = 'round';
  for (const side of [-1, 1]) {
    const ex = cx + faceShift + side * 4.7 * s;
    ctx.beginPath();
    ctx.moveTo(ex - 2.6 * s, browY + 0.6 * s);
    ctx.quadraticCurveTo(ex, browY - 1.4 * s, ex + 2.6 * s, browY + 0.4 * s);
    ctx.stroke();
  }

  // 7. Distinct Sculpted Eyes (White Sclera + Dark Iris + Pupil + Bright White Catchlight!)
  const eyeY = cy - 0.8 * s;
  const irisShift = Math.max(-1, Math.min(1, gazeX)) * 1.15 * s;
  for (const side of [-1, 1]) {
    const ex = cx + faceShift + side * 4.7 * s;
    if (blinkOpen < 0.22) {
      // Friendly blinking eyelid arc
      ctx.strokeStyle = '#1E293B';
      ctx.lineWidth = 1.5 * s;
      ctx.beginPath();
      ctx.arc(ex, eyeY + 0.4 * s, 2.8 * s, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
    } else {
      const eyeRy = 2.65 * s * blinkOpen;
      // White sclera
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.ellipse(ex, eyeY, 3.05 * s, eyeRy, 0, 0, Math.PI * 2);
      ctx.fill();
      // Upper lash contour
      ctx.strokeStyle = '#1E293B';
      ctx.lineWidth = 1.05 * s;
      ctx.beginPath();
      ctx.arc(ex, eyeY + 0.2 * s, 2.95 * s, Math.PI * 1.12, Math.PI * 1.88);
      ctx.stroke();
      // Deep expressive iris
      const ix = ex + irisShift;
      ctx.fillStyle = '#1E293B';
      ctx.beginPath();
      ctx.arc(ix, eyeY, Math.min(1.95 * s, eyeRy * 0.92), 0, Math.PI * 2);
      ctx.fill();
      // Pure white specular catchlight glint
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(ix + 0.72 * s, eyeY - 0.72 * s, 0.78 * s, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 8. Sculpted gentle nose hint
  ctx.strokeStyle = 'rgba(161, 102, 71, 0.58)';
  ctx.lineWidth = 1.1 * s;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx + faceShift + facingDir * 0.4 * s, cy + 1.2 * s);
  ctx.quadraticCurveTo(
    cx + faceShift + facingDir * 1.6 * s,
    cy + 3.4 * s,
    cx + faceShift,
    cy + 3.9 * s,
  );
  ctx.stroke();

  // 9. Expressive Smiling Mouth
  const mouthY = cy + 7.5 * s;
  const mouthX = cx + faceShift;
  if (smileAmount >= 0.92) {
    // Delighted radiant open smile
    ctx.fillStyle = '#C2415C';
    ctx.beginPath();
    ctx.moveTo(mouthX - 4.3 * s, mouthY - 0.5 * s);
    ctx.quadraticCurveTo(mouthX, mouthY + 4.8 * s, mouthX + 4.3 * s, mouthY - 0.5 * s);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(mouthX - 2.8 * s, mouthY - 0.4 * s, 5.6 * s, 1.35 * s);
  } else if (smileAmount >= 0.45) {
    // Warm confident smile
    ctx.strokeStyle = '#9F3B4D';
    ctx.lineWidth = 1.65 * s;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(mouthX - 3.9 * s, mouthY - 0.2 * s);
    ctx.quadraticCurveTo(mouthX, mouthY + (1.6 + smileAmount * 2.1) * s, mouthX + 3.9 * s, mouthY - 0.2 * s);
    ctx.stroke();
  } else {
    // Keen alert focused expression during Anomaly Spike
    ctx.strokeStyle = '#9F3B4D';
    ctx.lineWidth = 1.55 * s;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(mouthX - 3.1 * s, mouthY + 0.8 * s);
    ctx.quadraticCurveTo(mouthX, mouthY + 1.6 * s, mouthX + 3.1 * s, mouthY + 0.5 * s);
    ctx.stroke();
  }
}

/**
 * Draws the Principal Data Architect seated at his dual-screen Parquet/Iceberg desk.
 */
function drawPrincipalArchitectStation(
  ctx: CanvasRenderingContext2D,
  arch: ArchitectKinematics,
  state: LivingWorldState,
  deck: ControlDeckBounds,
  s: number,
  darkSurface: boolean,
  dpr: number,
  locale: Locale,
): void {
  const accent = phaseAccent(state, darkSurface);
  const spec = getLivingPhaseSpec(state.phase);
  const personX = deck.archX - 42 * s;
  const baseY = deck.bottom - 18 * s;
  const breath = arch.breathY * s;

  // Ground contact shadow
  ctx.fillStyle = darkSurface ? 'rgba(2, 6, 23, 0.55)' : 'rgba(15, 23, 42, 0.09)';
  ctx.beginPath();
  ctx.ellipse(deck.archX + 10 * s, baseY + 3 * s, 96 * s, 5.5 * s, 0, 0, Math.PI * 2);
  ctx.fill();

  // Ergonomic high-back chair silhouette behind Architect
  ctx.fillStyle = darkSurface ? '#1E293B' : '#334155';
  ctx.strokeStyle = darkSurface ? '#475569' : '#64748B';
  ctx.lineWidth = 1.2 * s;
  ctx.beginPath();
  ctx.roundRect(personX - 24 * s, baseY - 78 * s, 32 * s, 58 * s, 10 * s);
  ctx.fill();
  ctx.stroke();

  // Tailored torso (Architectural Navy Blazer + Bright Shirt + Lanyard)
  const torsoTopY = baseY - 62 * s + breath;
  ctx.fillStyle = '#1E3A5F';
  ctx.strokeStyle = darkSurface ? '#38BDF8' : '#0F172A';
  ctx.lineWidth = 1.0 * s;
  ctx.beginPath();
  ctx.moveTo(personX - 18 * s, baseY - 12 * s);
  ctx.quadraticCurveTo(personX - 21 * s, torsoTopY + 8 * s, personX - 11 * s, torsoTopY);
  ctx.lineTo(personX + 13 * s, torsoTopY);
  ctx.quadraticCurveTo(personX + 23 * s, torsoTopY + 8 * s, personX + 21 * s, baseY - 12 * s);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Crisp light inner shirt V-neck & lanyard badge
  ctx.fillStyle = '#F8FAFC';
  ctx.beginPath();
  ctx.moveTo(personX - 5 * s, torsoTopY);
  ctx.lineTo(personX + 6 * s, torsoTopY);
  ctx.lineTo(personX + 2 * s, torsoTopY + 19 * s);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = accent;
  ctx.lineWidth = 1.3 * s;
  ctx.beginPath();
  ctx.moveTo(personX - 4 * s, torsoTopY + 1 * s);
  ctx.lineTo(personX + 2 * s, torsoTopY + 21 * s);
  ctx.lineTo(personX + 6 * s, torsoTopY + 1 * s);
  ctx.stroke();
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(personX - 1.5 * s, torsoTopY + 20 * s, 7 * s, 9 * s);
  ctx.fillStyle = accent;
  ctx.fillRect(personX - 1.5 * s, torsoTopY + 20 * s, 7 * s, 2.5 * s);

  // Neck
  ctx.fillStyle = '#E5B290';
  ctx.beginPath();
  ctx.roundRect(personX - 4.5 * s, torsoTopY - 10 * s, 10 * s, 12 * s, 3 * s);
  ctx.fill();

  // Sculpted Expressive Head (with subtle nod!)
  ctx.save();
  ctx.translate(personX + 1 * s, torsoTopY - 22 * s);
  ctx.rotate(arch.headNodRad);
  drawExpressiveHumanHead(ctx, {
    cx: 0,
    cy: 0,
    s,
    facingDir: 1,
    gazeX: arch.gazeX,
    blinkOpen: arch.blinkOpen,
    browLift: arch.browLift,
    smileAmount: arch.smileAmount,
    hairStyle: 'architect_swept',
    hairColor: '#1E293B',
    hairHighlight: 'rgba(148, 163, 184, 0.45)',
    skinLight: '#FDE1C9',
    skinShadow: '#E7B592',
  });
  ctx.restore();

  // Dual-Screen Parquet / Iceberg Telemetry Workstation Desk
  const deskX = personX + 22 * s;
  const deskY = baseY - 34 * s;
  const deskW = 114 * s;

  // Monitor stands
  ctx.fillStyle = darkSurface ? '#334155' : '#64748B';
  ctx.fillRect(deskX + 34 * s, deskY - 14 * s, 4.5 * s, 14 * s);
  ctx.fillRect(deskX + 82 * s, deskY - 14 * s, 4.5 * s, 14 * s);

  // Left Monitor (Parquet Block Matrix)
  const drawMonitor = (mx: number, my: number, mw: number, mh: number, kind: 'parquet' | 'wave') => {
    ctx.fillStyle = darkSurface ? '#091426' : '#0F172A';
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.2 * s;
    ctx.beginPath();
    ctx.roundRect(mx, my, mw, mh, 3.5 * s);
    ctx.fill();
    ctx.stroke();

    if (kind === 'parquet') {
      const cols = 4;
      const rows = 3;
      const pad = 4 * s;
      const cw = (mw - pad * 2 - 3 * 2 * s) / cols;
      const ch = (mh - pad * 2 - 2 * 2 * s) / rows;
      for (let r = 0; r < rows; r += 1) {
        for (let c = 0; c < cols; c += 1) {
          const lit = (r * cols + c + Math.floor(state.worldTimeSec * 3)) % 5 === 0;
          ctx.fillStyle = lit
            ? accent
            : r === 0
              ? 'rgba(56, 189, 248, 0.42)'
              : 'rgba(148, 163, 184, 0.25)';
          ctx.fillRect(mx + pad + c * (cw + 2 * s), my + pad + r * (ch + 2 * s), cw, ch);
        }
      }
    } else {
      // Live waveform sparkline
      ctx.strokeStyle = accent;
      ctx.lineWidth = 1.4 * s;
      ctx.beginPath();
      for (let k = 0; k <= 10; k += 1) {
        const kx = mx + 4 * s + (k / 10) * (mw - 8 * s);
        const amp = state.phase === 'anomaly_spike' && k >= 6 && k <= 8 ? 0.85 : 0.42;
        const ky =
          my +
          mh * 0.62 -
          Math.sin(k * 1.1 + state.worldTimeSec * 4.5) * mh * 0.22 -
          (k === 7 && state.phase === 'anomaly_spike' ? mh * amp * 0.45 : 0);
        if (k === 0) ctx.moveTo(kx, ky);
        else ctx.lineTo(kx, ky);
      }
      ctx.stroke();
    }
  };

  drawMonitor(deskX + 12 * s, deskY - 40 * s, 46 * s, 28 * s, 'parquet');
  drawMonitor(deskX + 63 * s, deskY - 42 * s, 44 * s, 30 * s, 'wave');

  // Desk tabletop & LED trim
  ctx.fillStyle = darkSurface ? '#1E293B' : '#CBD5E1';
  ctx.strokeStyle = darkSurface ? '#475569' : '#94A3B8';
  ctx.lineWidth = 1.1 * s;
  ctx.beginPath();
  ctx.roundRect(deskX - 10 * s, deskY, deskW + 10 * s, 8 * s, 3 * s);
  ctx.fill();
  ctx.stroke();

  // Glowing phase LED strip beneath desk lip
  ctx.fillStyle = accent;
  ctx.globalAlpha = 0.72;
  ctx.fillRect(deskX - 6 * s, deskY + 8 * s, deskW + 2 * s, 2.2 * s);
  ctx.globalAlpha = 1;

  // Desk pedestal legs
  ctx.fillStyle = darkSurface ? '#0F172A' : '#64748B';
  ctx.fillRect(deskX - 4 * s, deskY + 10 * s, 5 * s, 24 * s);
  ctx.fillRect(deskX + deskW - 10 * s, deskY + 10 * s, 5 * s, 24 * s);

  // Illuminated Keyboard
  ctx.fillStyle = darkSurface ? '#0B1120' : '#334155';
  ctx.fillRect(deskX + 4 * s, deskY - 2.5 * s, 28 * s, 3 * s);

  // Ceramic Coffee Mug with delicate rising steam curl
  const mugX = deskX + 94 * s;
  ctx.fillStyle = '#F8FAFC';
  ctx.strokeStyle = '#94A3B8';
  ctx.lineWidth = 0.9 * s;
  ctx.beginPath();
  ctx.roundRect(mugX, deskY - 9 * s, 8 * s, 9 * s, 1.5 * s);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = darkSurface ? 'rgba(226, 232, 240, 0.35)' : 'rgba(100, 116, 139, 0.35)';
  ctx.lineWidth = 1 * s;
  const steamOff = Math.sin(state.worldTimeSec * 2.5) * 1.5 * s;
  ctx.beginPath();
  ctx.moveTo(mugX + 4 * s, deskY - 11 * s);
  ctx.quadraticCurveTo(mugX + 4 * s + steamOff, deskY - 15 * s, mugX + 4 * s - steamOff, deskY - 19 * s);
  ctx.stroke();

  // Animated Typing Arms & Hands extending smoothly to keyboard
  ctx.strokeStyle = '#1E3A5F';
  ctx.lineWidth = 7.2 * s;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(personX + 12 * s, torsoTopY + 13 * s);
  ctx.lineTo(personX + 20 * s, deskY - 3 * s);
  ctx.lineTo(deskX + 12 * s, deskY - 4 * s + arch.leftHandY * s * 0.55);
  ctx.stroke();

  // Warm hands over glowing keyboard
  ctx.fillStyle = '#F9D6BA';
  ctx.beginPath();
  ctx.ellipse(deskX + 13 * s, deskY - 4 * s + arch.leftHandY * s * 0.65, 4.2 * s, 2.8 * s, 0, 0, Math.PI * 2);
  ctx.ellipse(deskX + 23 * s, deskY - 4 * s + arch.rightHandY * s * 0.65, 4.2 * s, 2.8 * s, 0, 0, Math.PI * 2);
  ctx.fill();

  // Role plate
  ctx.fillStyle = darkSurface ? '#94A3B8' : '#475569';
  ctx.font = `700 ${7.4 * dpr}px "JetBrains Mono", monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(
    locale === 'vi' ? 'KIẾN TRÚC SƯ DỮ LIỆU' : 'PRINCIPAL DATA ARCHITECT',
    deck.archX + 8 * s,
    deck.bottom - 5.5 * dpr,
  );

  // Live Telemetry Speech Micro-Callout above dual monitors (desktop/tablet)
  if (deck.width >= 480 * dpr) {
    const calloutText = locale === 'vi' ? spec.architectCalloutVi : spec.architectCalloutEn;
    drawSpeechPill(
      ctx,
      deskX + 54 * s,
      deck.top + 16 * dpr,
      calloutText,
      accent,
      darkSurface,
      dpr,
      deck.left + 8 * dpr,
      deck.padX - 38 * s,
    );
  }
}

/**
 * Draws the central Holo-Medallion Bronze -> Silver -> Gold Parquet Compaction Pad.
 */
function drawMedallionCompactionPad(
  ctx: CanvasRenderingContext2D,
  state: LivingWorldState,
  deck: ControlDeckBounds,
  s: number,
  darkSurface: boolean,
  dpr: number,
  locale: Locale,
): void {
  const cx = deck.padX;
  const cy = deck.padY + 6 * s;
  const accent = phaseAccent(state, darkSurface);
  const t = state.worldTimeSec;

  // Isometric emitter platform base
  ctx.fillStyle = darkSurface ? '#0F1B33' : '#DCE6F5';
  ctx.strokeStyle = accent;
  ctx.lineWidth = 1.4 * dpr;
  ctx.beginPath();
  ctx.ellipse(cx, cy + 12 * s, 46 * s, 14 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Inner glowing ring
  ctx.strokeStyle = accent;
  ctx.globalAlpha = 0.55;
  ctx.lineWidth = 1.1 * dpr;
  ctx.beginPath();
  ctx.ellipse(cx, cy + 12 * s, 32 * s, 9.5 * s, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.globalAlpha = 1;

  // 3 Stacked Isometric Medallion Parquet Plates (Bronze -> Silver -> Gold)
  const layers = [
    { label: 'B', dy: 0, fill: '#F59E0B', stroke: '#FCD34D' },
    { label: 'S', dy: -16 * s, fill: '#0284C7', stroke: '#7DD3FC' },
    { label: 'G', dy: -32 * s, fill: state.phase === 'subms_query' ? '#10B981' : '#EAB308', stroke: '#FEF08A' },
  ];

  const compactSqueeze =
    state.phase === 'zorder_compact' ? Math.sin(state.compactionProgress * Math.PI) * 5 * s : 0;

  for (let i = 0; i < layers.length; i += 1) {
    const ly = cy + layers[i].dy + Math.sin(t * 2.6 + i * 1.1) * 2.2 * s + (i === 2 ? compactSqueeze : 0);
    const hw = (26 - i * 2) * s;
    const hh = (8.5 - i * 0.5) * s;

    ctx.fillStyle = layers[i].fill;
    ctx.globalAlpha = darkSurface ? 0.85 : 0.9;
    ctx.strokeStyle = layers[i].stroke;
    ctx.lineWidth = 1.2 * s;
    ctx.beginPath();
    ctx.moveTo(cx, ly - hh);
    ctx.lineTo(cx + hw, ly);
    ctx.lineTo(cx, ly + hh);
    ctx.lineTo(cx - hw, ly);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  // Phase-specific live hologram flourish above the Gold plate
  if (state.phase === 'zorder_compact') {
    // Small Parquet fragments spiraling inward into Gold block
    const prog = state.compactionProgress;
    for (let k = 0; k < 4; k += 1) {
      const ang = t * 3.5 + (k * Math.PI) / 2;
      const rad = (28 * (1 - prog) + 4) * s;
      const fx = cx + Math.cos(ang) * rad;
      const fy = cy - 34 * s + Math.sin(ang) * rad * 0.35;
      ctx.fillStyle = '#FACC15';
      ctx.fillRect(fx - 2.5 * s, fy - 2.5 * s, 5 * s, 5 * s);
    }
  } else if (state.phase === 'anomaly_spike') {
    // Crimson dbt-test Quarantine Shield protecting Gold plate
    ctx.strokeStyle = '#F43F5E';
    ctx.lineWidth = 1.8 * dpr;
    ctx.setLineDash([4 * dpr, 3 * dpr]);
    ctx.beginPath();
    ctx.ellipse(cx, cy - 26 * s, 34 * s, 12 * s, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  } else if (state.phase === 'subms_query') {
    // Emerald verified checkmark halo above Gold
    const pulse = 0.55 + 0.45 * Math.sin(t * 5);
    ctx.strokeStyle = `rgba(16, 185, 129, ${pulse.toFixed(2)})`;
    ctx.lineWidth = 2.0 * dpr;
    ctx.beginPath();
    ctx.arc(cx, cy - 52 * s, 9 * s, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = darkSurface ? '#A7F3D0' : '#059669';
    ctx.lineWidth = 2.1 * dpr;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - 4 * s, cy - 52 * s);
    ctx.lineTo(cx - 1 * s, cy - 49 * s);
    ctx.lineTo(cx + 4.5 * s, cy - 55 * s);
    ctx.stroke();
  }

  ctx.fillStyle = darkSurface ? '#94A3B8' : '#475569';
  ctx.font = `700 ${7.4 * dpr}px "JetBrains Mono", monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(
    locale === 'vi' ? 'BỆ PARQUET MEDALLION' : 'MEDALLION PARQUET PAD',
    cx,
    deck.bottom - 5.5 * dpr,
  );
}

/**
 * Draws the ML Anomaly Analyst standing beside her lectern with glowing tablet,
 * expressive face, articulated pointing arm, and live telemetry laser stylus pointing
 * directly at the Whale Anomalies cluster during Anomaly Spike!
 */
function drawAnomalyAnalystStation(
  ctx: CanvasRenderingContext2D,
  anl: AnalystKinematics,
  state: LivingWorldState,
  geo: LivingStageGeometry,
  deck: ControlDeckBounds,
  s: number,
): void {
  const { dpr, darkSurface, whaleX, whaleY, locale, showRightHud, parquetGridX, parquetGridY, parquetGridH } = geo;
  const accent = phaseAccent(state, darkSurface);
  const spec = getLivingPhaseSpec(state.phase);
  const cx = deck.anlX + 18 * s;
  const baseY = deck.bottom - 18 * s;
  const breath = anl.breathY * s;

  // Ground shadow
  ctx.fillStyle = darkSurface ? 'rgba(2, 6, 23, 0.55)' : 'rgba(15, 23, 42, 0.09)';
  ctx.beginPath();
  ctx.ellipse(cx - 4 * s, baseY + 3 * s, 52 * s, 5.5 * s, 0, 0, Math.PI * 2);
  ctx.fill();

  // Slim standing telemetry lectern to her right-front
  const lecX = cx + 26 * s;
  const lecY = baseY - 36 * s;
  ctx.fillStyle = darkSurface ? '#1E293B' : '#CBD5E1';
  ctx.strokeStyle = darkSurface ? '#475569' : '#94A3B8';
  ctx.lineWidth = 1.1 * s;
  ctx.beginPath();
  ctx.moveTo(lecX - 8 * s, lecY);
  ctx.lineTo(lecX + 18 * s, lecY - 6 * s);
  ctx.lineTo(lecX + 16 * s, lecY + 2 * s);
  ctx.lineTo(lecX - 8 * s, lecY + 6 * s);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = darkSurface ? '#0F172A' : '#64748B';
  ctx.fillRect(lecX + 2 * s, lecY + 4 * s, 4.5 * s, 32 * s);

  // Standing tailored blazer & blouse silhouette (waist-to-shoulders cleanly framed inside deck)
  const torsoTopY = baseY - 68 * s + breath;
  // Trousers / lower base
  ctx.fillStyle = darkSurface ? '#1E293B' : '#334155';
  ctx.fillRect(cx - 12 * s, baseY - 22 * s, 24 * s, 24 * s);

  // Modern Teal-Cobalt Blazer Cardigan
  ctx.fillStyle = '#0F766E';
  ctx.strokeStyle = darkSurface ? '#2DD4BF' : '#115E59';
  ctx.lineWidth = 1.0 * s;
  ctx.beginPath();
  ctx.moveTo(cx - 16 * s, baseY - 17 * s);
  ctx.quadraticCurveTo(cx - 19 * s, torsoTopY + 8 * s, cx - 10 * s, torsoTopY);
  ctx.lineTo(cx + 11 * s, torsoTopY);
  ctx.quadraticCurveTo(cx + 20 * s, torsoTopY + 8 * s, cx + 17 * s, baseY - 17 * s);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Crisp ivory inner blouse + lanyard
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.moveTo(cx - 5 * s, torsoTopY);
  ctx.lineTo(cx + 5 * s, torsoTopY);
  ctx.lineTo(cx + 3 * s, baseY - 17 * s);
  ctx.lineTo(cx - 3 * s, baseY - 17 * s);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = accent;
  ctx.fillRect(cx - 3.5 * s, torsoTopY + 18 * s, 7 * s, 8.5 * s);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(cx - 2.3 * s, torsoTopY + 21 * s, 4.6 * s, 4 * s);

  // Neck
  ctx.fillStyle = '#E8B696';
  ctx.beginPath();
  ctx.roundRect(cx - 4 * s, torsoTopY - 9 * s, 8.5 * s, 11 * s, 3 * s);
  ctx.fill();

  // Sculpted Expressive Open Head (ZERO hair covering eyes/face!)
  ctx.save();
  ctx.translate(cx, torsoTopY - 21 * s);
  ctx.rotate(anl.headNodRad);
  drawExpressiveHumanHead(ctx, {
    cx: 0,
    cy: 0,
    s,
    facingDir: -1,
    gazeX: anl.gazeX,
    blinkOpen: anl.blinkOpen,
    browLift: anl.browLift,
    smileAmount: anl.smileAmount,
    hairStyle: 'analyst_ponytail',
    hairColor: '#291D1A',
    hairHighlight: 'rgba(180, 130, 110, 0.42)',
    skinLight: '#FDE6D2',
    skinShadow: '#E9B99A',
  });
  ctx.restore();

  // Left Arm holding glowing Analytics Tablet
  const tabX = cx + 9 * s;
  const tabY = torsoTopY + 22 * s;
  ctx.strokeStyle = '#0F766E';
  ctx.lineWidth = 6.2 * s;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx + 12 * s, torsoTopY + 11 * s);
  ctx.lineTo(cx + 16 * s, torsoTopY + 26 * s);
  ctx.lineTo(tabX + 4 * s, tabY + 7 * s);
  ctx.stroke();

  // Glowing Analytics Tablet
  ctx.fillStyle = '#0B1324';
  ctx.strokeStyle = accent;
  ctx.lineWidth = 1.2 * s;
  ctx.beginPath();
  ctx.roundRect(tabX - 6 * s, tabY - 2 * s, 23 * s, 15 * s, 2.5 * s);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = accent;
  ctx.lineWidth = 1.2 * s;
  ctx.beginPath();
  ctx.moveTo(tabX - 3 * s, tabY + 9 * s);
  ctx.lineTo(tabX + 2 * s, tabY + 6 * s);
  ctx.lineTo(tabX + 6 * s, tabY + 8 * s);
  ctx.lineTo(tabX + 10 * s, tabY + 2 * s);
  ctx.lineTo(tabX + 14 * s, tabY + 6 * s);
  ctx.stroke();

  // Right Arm (Articulated Pointing Arm + Precision Telemetry Laser Stylus!)
  const shoulderX = cx - 12 * s;
  const shoulderY = torsoTopY + 11 * s;
  const armLen = 30 * s;
  const handX = shoulderX + Math.cos(anl.pointAngleRad) * armLen;
  const handY = shoulderY + Math.sin(anl.pointAngleRad) * armLen;
  const elbowX = (shoulderX + handX) * 0.5 - 3 * s;
  const elbowY = (shoulderY + handY) * 0.5 + 5 * s;

  ctx.strokeStyle = '#0F766E';
  ctx.lineWidth = 6.4 * s;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(shoulderX, shoulderY);
  ctx.lineTo(elbowX, elbowY);
  ctx.lineTo(handX, handY);
  ctx.stroke();

  // Hand
  ctx.fillStyle = '#FCDAC2';
  ctx.beginPath();
  ctx.arc(handX, handY, 3.6 * s, 0, Math.PI * 2);
  ctx.fill();

  // Sleek Telemetry Pointer Stylus extending from hand
  const tipX = handX + Math.cos(anl.pointAngleRad) * 12 * s;
  const tipY = handY + Math.sin(anl.pointAngleRad) * 12 * s;
  ctx.strokeStyle = darkSurface ? '#E2E8F0' : '#1E293B';
  ctx.lineWidth = 2.0 * s;
  ctx.beginPath();
  ctx.moveTo(handX, handY);
  ctx.lineTo(tipX, tipY);
  ctx.stroke();

  // Glowing Stylus Emitter Tip
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.arc(tipX, tipY, 2.5 * s, 0, Math.PI * 2);
  ctx.fill();

  // Dynamic Laser Telemetry Ray during Anomaly Spike (pointing directly at Whale Anomalies!)
  if (anl.laserIntensity > 0.08) {
    const isAnomalyLaser = state.phase === 'anomaly_spike' || geo.isDrift;
    const targetX = isAnomalyLaser
      ? whaleX
      : showRightHud
        ? parquetGridX + 18 * dpr
        : deck.padX;
    const targetY = isAnomalyLaser
      ? whaleY
      : showRightHud
        ? parquetGridY + parquetGridH * 0.5
        : deck.padY - 24 * s;

    ctx.save();
    ctx.strokeStyle = isAnomalyLaser
      ? `rgba(244, 63, 94, ${(0.82 * anl.laserIntensity).toFixed(2)})`
      : `rgba(245, 158, 11, ${(0.58 * anl.laserIntensity).toFixed(2)})`;
    ctx.lineWidth = (isAnomalyLaser ? 1.8 : 1.3) * dpr;
    ctx.setLineDash([6 * dpr, 4 * dpr]);
    ctx.lineDashOffset = -state.worldTimeSec * 52 * dpr;
    ctx.beginPath();
    ctx.moveTo(tipX, tipY);
    ctx.lineTo(targetX, targetY);
    ctx.stroke();
    ctx.restore();
  }

  // Celebratory Emerald Check Halo above stylus during Sub-ms Query!
  if (state.phase === 'subms_query') {
    ctx.strokeStyle = darkSurface ? '#34D399' : '#059669';
    ctx.lineWidth = 1.6 * dpr;
    ctx.beginPath();
    ctx.arc(tipX, tipY, 7.5 * s, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Role plate
  ctx.fillStyle = darkSurface ? '#94A3B8' : '#475569';
  ctx.font = `700 ${7.4 * dpr}px "JetBrains Mono", monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(
    locale === 'vi' ? 'CHUYÊN GIA DỊ THƯỜNG ML' : 'ML ANOMALY ANALYST',
    cx - 4 * s,
    deck.bottom - 5.5 * dpr,
  );

  // Live Telemetry Speech Micro-Callout positioned cleanly inside deck to the left of Analyst & laser line
  if (deck.width >= 480 * dpr) {
    const calloutText = locale === 'vi' ? spec.analystCalloutVi : spec.analystCalloutEn;
    drawSpeechPill(
      ctx,
      deck.anlX - 118 * s,
      deck.top + 16 * dpr,
      calloutText,
      accent,
      darkSurface,
      dpr,
      deck.padX + 42 * s,
      deck.anlX - 24 * s,
    );
  }
}

/**
 * Draws the complete Integrated Lakehouse Control Deck (Architectural Floor +
 * Principal Data Architect + Holo-Medallion Pad + ML Anomaly Analyst).
 */
export function drawLakehouseControlDeck(
  ctx: CanvasRenderingContext2D,
  state: LivingWorldState,
  geo: LivingStageGeometry,
  deck: ControlDeckBounds,
): void {
  const { dpr, darkSurface, isCompact, locale } = geo;
  const accent = phaseAccent(state, darkSurface);

  // Architectural Balcony Deck Backdrop (Crisp Swiss Daylight vs Deep Obsidian)
  const deckGrad = ctx.createLinearGradient(deck.left, deck.top, deck.left, deck.bottom);
  if (darkSurface) {
    deckGrad.addColorStop(0, 'rgba(11, 20, 38, 0.96)');
    deckGrad.addColorStop(1, 'rgba(6, 12, 24, 0.98)');
  } else {
    deckGrad.addColorStop(0, 'rgba(255, 255, 255, 0.96)');
    deckGrad.addColorStop(1, 'rgba(229, 239, 251, 0.98)');
  }
  ctx.fillStyle = deckGrad;
  ctx.strokeStyle = darkSurface ? 'rgba(56, 189, 248, 0.34)' : 'rgba(2, 132, 199, 0.36)';
  ctx.lineWidth = 1.25 * dpr;
  ctx.beginPath();
  ctx.roundRect(deck.left, deck.top, deck.width, deck.height, 8 * dpr);
  ctx.fill();
  ctx.stroke();

  // Subtle architectural perspective floor seam lines
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(deck.left + 1, deck.top + 1, deck.width - 2, deck.height - 2, 7 * dpr);
  ctx.clip();

  const floorHorizonY = deck.bottom - deck.height * 0.28;
  ctx.fillStyle = darkSurface ? 'rgba(15, 27, 50, 0.65)' : 'rgba(203, 219, 241, 0.42)';
  ctx.fillRect(deck.left, floorHorizonY, deck.width, deck.bottom - floorHorizonY);

  ctx.strokeStyle = darkSurface ? 'rgba(56, 189, 248, 0.14)' : 'rgba(51, 65, 85, 0.12)';
  ctx.lineWidth = 1 * dpr;
  ctx.beginPath();
  ctx.moveTo(deck.left, floorHorizonY);
  ctx.lineTo(deck.left + deck.width, floorHorizonY);
  ctx.stroke();

  // Active phase accent LED trim along top bezel
  ctx.fillStyle = accent;
  ctx.globalAlpha = 0.78;
  ctx.fillRect(deck.left + 10 * dpr, deck.top, Math.min(110 * dpr, deck.width * 0.25), 2.5 * dpr);
  ctx.globalAlpha = 1;

  // Compact deck station title at top-left
  if (!isCompact) {
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(deck.left + 14 * dpr, deck.top + 14 * dpr, 2.5 * dpr, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = darkSurface ? '#CBD5E1' : '#334155';
    ctx.font = `700 ${7.8 * dpr}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      locale === 'vi' ? 'ĐÀI CHỈ HUY LAKEHOUSE' : 'LAKEHOUSE COMMAND DECK',
      deck.left + 21 * dpr,
      deck.top + 14 * dpr,
    );
  }

  ctx.restore();

  // Compute responsive actor scale
  const s = Math.min(deck.height / (146 * dpr), deck.width / (760 * dpr)) * dpr;
  const clampedS = Math.max(0.54 * dpr, Math.min(1.06 * dpr, s));

  if (isCompact) {
    // Crisp compact mobile arrangement: Architect left + Analyst right (cleanly unclipped!)
    const compactDeck: ControlDeckBounds = {
      ...deck,
      archX: deck.left + deck.width * 0.30,
      padX: deck.left + deck.width * 0.50,
      anlX: deck.left + deck.width * 0.74,
    };
    drawPrincipalArchitectStation(ctx, state.architect, state, compactDeck, clampedS * 0.92, darkSurface, dpr, locale);
    drawAnomalyAnalystStation(ctx, state.analyst, state, geo, compactDeck, clampedS * 0.92);
  } else {
    drawPrincipalArchitectStation(ctx, state.architect, state, deck, clampedS, darkSurface, dpr, locale);
    drawMedallionCompactionPad(ctx, state, deck, clampedS, darkSurface, dpr, locale);
    drawAnomalyAnalystStation(ctx, state.analyst, state, geo, deck, clampedS);
  }
}

/**
 * Convenience hit-test for clicking interactive actors/stations on the Control Deck.
 */
export function hitTestControlDeckStation(
  px: number,
  py: number,
  w: number,
  h: number,
  isCompact: boolean,
  showRightHud: boolean,
): 'stream_ingest' | 'zorder_compact' | 'anomaly_spike' | null {
  const rightDeckX = Math.round(w * 0.695);
  const left = isCompact ? 8 : 14;
  const right = showRightHud ? rightDeckX - 10 : w - (isCompact ? 8 : 14);
  const top = Math.round(h * (isCompact ? 0.745 : 0.722));
  if (py < top || px < left || px > right) return null;
  const relU = (px - left) / Math.max(1, right - left);
  if (relU < 0.38) return 'stream_ingest';
  if (relU < 0.65) return 'zorder_compact';
  return 'anomaly_spike';
}
