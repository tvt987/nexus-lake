"""Deterministic Wave 11+12 Lakehouse OLAP Engine (Python FastAPI Mirror).

Implements exact bit-level / mathematical parity with the TypeScript frontend:
  - Parquet Z-Order Min/Max Row-Group Pruning
  - Vectorized Hash-Join with strict row conservation
  - 64-Bin IEEE-754 float32 OLAP Histogram (matching NEXUS_OLAP_BIN_WGSL & runOlapHistogramCpu)
  - Z-Score Anomaly Detection with zero-variance guard
  - Apache Iceberg Snapshot Time-Travel Manifest Diff
  - Columnar Arrow/Parquet Compression Ratio
  - Medallion Row Conservation (Bronze == Silver + Deduped, Silver == Gold + DLQ)
"""

from __future__ import annotations

import math
import struct
from typing import Any

from pydantic import BaseModel, Field


def f32(val: float) -> float:
    """Rounds a Python float to exact IEEE-754 binary32 precision (matches JS Math.fround)."""
    return struct.unpack("<f", struct.pack("<f", float(val)))[0]


def _clamp_finite(val: float, fallback: float, lo: float, hi: float) -> float:
    if not math.isfinite(val):
        return fallback
    return lo if val < lo else hi if val > hi else val


def generate_deterministic_500k_column(
    row_count: int = 500_000, seed: int = 20261205
) -> list[float]:
    """Deterministic SplitMix32 500K latency column matching buildDeterministic500kColumn()."""
    safe_count = max(1, min(500_000, int(row_count)))
    state = seed & 0xFFFFFFFF
    scale = 1.0 / 4294967296.0
    out: list[float] = [0.0] * safe_count

    for i in range(safe_count):
        # 3 SplitMix32 draws per row (exact 32-bit unsigned arithmetic matching JS Math.imul)
        state = (state + 0x9E3779B9) & 0xFFFFFFFF
        z = state
        z = ((z ^ (z >> 16)) * 0x85EBCA6B) & 0xFFFFFFFF
        z = ((z ^ (z >> 13)) * 0xC2B2AE35) & 0xFFFFFFFF
        r0 = (z ^ (z >> 16)) * scale

        state = (state + 0x9E3779B9) & 0xFFFFFFFF
        z = state
        z = ((z ^ (z >> 16)) * 0x85EBCA6B) & 0xFFFFFFFF
        z = ((z ^ (z >> 13)) * 0xC2B2AE35) & 0xFFFFFFFF
        r1 = (z ^ (z >> 16)) * scale

        state = (state + 0x9E3779B9) & 0xFFFFFFFF
        z = state
        z = ((z ^ (z >> 16)) * 0x85EBCA6B) & 0xFFFFFFFF
        z = ((z ^ (z >> 13)) * 0xC2B2AE35) & 0xFFFFFFFF
        r2 = (z ^ (z >> 16)) * scale

        if r0 < 0.056:
            lat = 480.0 + (r1 + r2) * 245.0
        elif r0 < 0.088:
            lat = 445.0 + (r1 + r2) * 180.0
        elif r0 < 0.245:
            lat = 155.0 + (r1 + r2) * 145.0
        else:
            lat = 18.0 + r1 * r2 * 195.0 + r1 * 32.0

        clamped = 0.0 if lat < 0.0 else 1000.0 if lat > 1000.0 else lat
        out[i] = f32(clamped)

    return out


def sanitize_finite_rows(raw_rows: list[float]) -> tuple[list[float], int]:
    """Drops NaN and +/-Inf values so sum(bins) + dropped == len(raw_rows)."""
    clean: list[float] = []
    dropped = 0
    for v in raw_rows:
        if isinstance(v, (int, float)) and math.isfinite(v):
            clean.append(f32(v))
        else:
            dropped += 1
    return clean, dropped


def run_olap_histogram_f32(
    raw_rows: list[float],
    min_val: float = 0.0,
    max_val: float = 1000.0,
    bin_count: int = 64,
) -> dict[str, Any]:
    """Exact IEEE-754 float32 histogram matching NEXUS_OLAP_BIN_WGSL & runOlapHistogramCpu."""
    safe_bins = max(0, min(1024, int(bin_count)))
    clean, dropped = sanitize_finite_rows(raw_rows)
    if safe_bins == 0:
        return {
            "bins": [],
            "bin_count": 0,
            "total_binned": 0,
            "dropped_non_finite": dropped,
        }

    lo = f32(_clamp_finite(min_val, 0.0, -1e9, 1e9))
    hi_raw = _clamp_finite(max_val, lo + 1.0, -1e9, 1e9)
    hi = hi_raw if hi_raw > lo else lo + 1e-6
    inv_w = f32(safe_bins / max(1e-6, hi - lo))

    bins = [0] * safe_bins
    max_bin = safe_bins - 1
    for v in clean:
        scaled = math.floor(f32(f32(v - lo) * inv_w))
        idx = 0 if scaled < 0 else max_bin if scaled > max_bin else scaled
        bins[idx] += 1

    return {
        "bins": bins,
        "bin_count": safe_bins,
        "total_binned": sum(bins),
        "dropped_non_finite": dropped,
        "min_val": lo,
        "max_val": hi,
    }


DEFAULT_PARQUET_ROW_GROUPS: tuple[dict[str, Any], ...] = (
    {"id": "RG-00", "z_order_band": 0, "min_latency_ms": 8, "max_latency_ms": 95, "min_revenue_usd": 14, "max_revenue_usd": 820, "row_count": 31250, "raw_bytes": 6_250_000, "parquet_bytes": 1_180_000},
    {"id": "RG-01", "z_order_band": 1, "min_latency_ms": 12, "max_latency_ms": 115, "min_revenue_usd": 780, "max_revenue_usd": 1650, "row_count": 31250, "raw_bytes": 6_250_000, "parquet_bytes": 1_210_000},
    {"id": "RG-02", "z_order_band": 2, "min_latency_ms": 85, "max_latency_ms": 195, "min_revenue_usd": 25, "max_revenue_usd": 1120, "row_count": 31250, "raw_bytes": 6_250_000, "parquet_bytes": 1_195_000},
    {"id": "RG-03", "z_order_band": 3, "min_latency_ms": 95, "max_latency_ms": 240, "min_revenue_usd": 1050, "max_revenue_usd": 2450, "row_count": 31250, "raw_bytes": 6_250_000, "parquet_bytes": 1_240_000},
    {"id": "RG-04", "z_order_band": 4, "min_latency_ms": 20, "max_latency_ms": 160, "min_revenue_usd": 2200, "max_revenue_usd": 3950, "row_count": 31250, "raw_bytes": 6_250_000, "parquet_bytes": 1_260_000},
    {"id": "RG-05", "z_order_band": 5, "min_latency_ms": 155, "max_latency_ms": 310, "min_revenue_usd": 300, "max_revenue_usd": 1750, "row_count": 31250, "raw_bytes": 6_250_000, "parquet_bytes": 1_220_000},
    {"id": "RG-06", "z_order_band": 6, "min_latency_ms": 175, "max_latency_ms": 365, "min_revenue_usd": 1600, "max_revenue_usd": 3100, "row_count": 31250, "raw_bytes": 6_250_000, "parquet_bytes": 1_275_000},
    {"id": "RG-07", "z_order_band": 7, "min_latency_ms": 260, "max_latency_ms": 425, "min_revenue_usd": 650, "max_revenue_usd": 2400, "row_count": 31250, "raw_bytes": 6_250_000, "parquet_bytes": 1_290_000},
    {"id": "RG-08", "z_order_band": 8, "min_latency_ms": 290, "max_latency_ms": 465, "min_revenue_usd": 2300, "max_revenue_usd": 4100, "row_count": 31250, "raw_bytes": 6_250_000, "parquet_bytes": 1_310_000},
    {"id": "RG-09", "z_order_band": 9, "min_latency_ms": 435, "max_latency_ms": 620, "min_revenue_usd": 220, "max_revenue_usd": 1250, "row_count": 31250, "raw_bytes": 6_250_000, "parquet_bytes": 1_235_000},
    {"id": "RG-10", "z_order_band": 10, "min_latency_ms": 560, "max_latency_ms": 845, "min_revenue_usd": 420, "max_revenue_usd": 1780, "row_count": 31250, "raw_bytes": 6_250_000, "parquet_bytes": 1_255_000},
    {"id": "RG-11", "z_order_band": 11, "min_latency_ms": 430, "max_latency_ms": 640, "min_revenue_usd": 2600, "max_revenue_usd": 4450, "row_count": 31250, "raw_bytes": 6_250_000, "parquet_bytes": 1_330_000},
    {"id": "RG-12", "z_order_band": 12, "min_latency_ms": 580, "max_latency_ms": 785, "min_revenue_usd": 3200, "max_revenue_usd": 5250, "row_count": 31250, "raw_bytes": 6_250_000, "parquet_bytes": 1_345_000},
    {"id": "RG-13", "z_order_band": 13, "min_latency_ms": 640, "max_latency_ms": 880, "min_revenue_usd": 4100, "max_revenue_usd": 5900, "row_count": 31250, "raw_bytes": 6_250_000, "parquet_bytes": 1_360_000},
    {"id": "RG-14", "z_order_band": 14, "min_latency_ms": 740, "max_latency_ms": 960, "min_revenue_usd": 4600, "max_revenue_usd": 6450, "row_count": 31250, "raw_bytes": 6_250_000, "parquet_bytes": 1_370_000},
    {"id": "RG-15", "z_order_band": 15, "min_latency_ms": 810, "max_latency_ms": 985, "min_revenue_usd": 5100, "max_revenue_usd": 6480, "row_count": 31250, "raw_bytes": 6_250_000, "parquet_bytes": 1_385_000},
)


def evaluate_parquet_zorder_pruning(
    row_groups: list[dict[str, Any]] | tuple[dict[str, Any], ...],
    min_latency_ms: float,
    max_latency_ms: float,
    min_revenue_usd: float,
    max_revenue_usd: float,
) -> dict[str, Any]:
    """Evaluates Parquet Z-Order min/max Zone-Map pruning across row groups."""
    lo_lat = min(min_latency_ms, max_latency_ms)
    hi_lat = max(min_latency_ms, max_latency_ms)
    lo_rev = min(min_revenue_usd, max_revenue_usd)
    hi_rev = max(min_revenue_usd, max_revenue_usd)

    scanned_groups = 0
    pruned_groups = 0
    total_rows = 0
    scanned_rows = 0
    pruned_rows = 0
    groups_out: list[dict[str, Any]] = []

    for rg in row_groups:
        rc = int(rg["row_count"])
        total_rows += rc
        lat_disjoint = rg["max_latency_ms"] < lo_lat or rg["min_latency_ms"] > hi_lat
        rev_disjoint = rg["max_revenue_usd"] < lo_rev or rg["min_revenue_usd"] > hi_rev
        pruned = lat_disjoint or rev_disjoint
        if pruned:
            pruned_groups += 1
            pruned_rows += rc
        else:
            scanned_groups += 1
            scanned_rows += rc
        groups_out.append(
            {
                "id": rg["id"],
                "z_order_band": rg["z_order_band"],
                "pruned": pruned,
                "row_count": rc,
            }
        )

    total_groups = len(row_groups)
    pruning_ratio = round(pruned_groups / total_groups, 4) if total_groups > 0 else 0.0
    row_pruning_ratio = round(pruned_rows / total_rows, 4) if total_rows > 0 else 0.0

    return {
        "total_row_groups": total_groups,
        "scanned_row_groups": scanned_groups,
        "pruned_row_groups": pruned_groups,
        "pruning_ratio": pruning_ratio,
        "total_rows": total_rows,
        "scanned_rows": scanned_rows,
        "pruned_rows": pruned_rows,
        "row_pruning_ratio": row_pruning_ratio,
        "groups": groups_out,
    }


def run_vectorized_hash_join(
    orders: list[dict[str, Any]],
    stores: list[dict[str, Any]],
) -> dict[str, Any]:
    """Vectorized build-probe hash-join strictly conserving matched + unmatched == left_rows."""
    dim_map = {s["store_key"]: s for s in stores}
    matched = 0
    unmatched = 0
    total_gmv = 0.0
    region_gmv: dict[str, float] = {}

    for order in orders:
        dim = dim_map.get(order["store_key"])
        if dim is not None:
            matched += 1
            amt = float(order["amount_usd"])
            total_gmv += amt
            reg = str(dim["region"])
            region_gmv[reg] = round(region_gmv.get(reg, 0.0) + amt, 2)
        else:
            unmatched += 1

    return {
        "left_rows": len(orders),
        "right_rows": len(stores),
        "matched_rows": matched,
        "unmatched_rows": unmatched,
        "total_matched_gmv_usd": round(total_gmv, 2),
        "region_gmv_usd": region_gmv,
    }


def evaluate_zscore_anomalies(
    values: list[float],
    threshold: float = 2.5,
) -> dict[str, Any]:
    """Population Z-score anomaly detector with zero-variance guard (0 NaN)."""
    n = len(values)
    if n == 0:
        return {
            "count": 0,
            "mean": 0.0,
            "std": 0.0,
            "threshold": threshold,
            "anomaly_count": 0,
            "anomaly_rate_pct": 0.0,
            "anomaly_indices": [],
            "max_z_score": 0.0,
        }

    mean = sum(values) / n
    var = sum((v - mean) ** 2 for v in values) / n
    std = math.sqrt(var)

    indices: list[int] = []
    max_z = 0.0
    if std > 1e-12:
        for idx, v in enumerate(values):
            z = (v - mean) / std
            if z > max_z:
                max_z = z
            if z >= threshold:
                indices.append(idx)

    return {
        "count": n,
        "mean": round(mean, 4),
        "std": round(std, 4),
        "threshold": threshold,
        "anomaly_count": len(indices),
        "anomaly_rate_pct": round((len(indices) / n) * 100.0, 2),
        "anomaly_indices": indices,
        "max_z_score": round(max_z, 4),
    }


def compute_iceberg_snapshot_diff(
    from_snap: dict[str, Any],
    to_snap: dict[str, Any],
) -> dict[str, Any]:
    """Computes Apache Iceberg Snapshot Time-Travel Manifest Diff."""
    from_map = {f["file_id"]: f for f in from_snap["files"]}
    to_map = {f["file_id"]: f for f in to_snap["files"]}

    added: list[str] = []
    deleted: list[str] = []
    modified: list[str] = []
    unchanged: list[str] = []

    for fid, f in to_map.items():
        prev = from_map.get(fid)
        if prev is None:
            added.append(fid)
        elif prev["checksum"] != f["checksum"] or prev["row_count"] != f["row_count"]:
            modified.append(fid)
        else:
            unchanged.append(fid)

    for fid in from_map:
        if fid not in to_map:
            deleted.append(fid)

    added.sort()
    deleted.sort()
    modified.sort()
    unchanged.sort()

    from_rows = sum(int(f["row_count"]) for f in from_snap["files"])
    to_rows = sum(int(f["row_count"]) for f in to_snap["files"])
    from_bytes = sum(int(f["byte_size"]) for f in from_snap["files"])
    to_bytes = sum(int(f["byte_size"]) for f in to_snap["files"])

    return {
        "from_snapshot_id": from_snap["snapshot_id"],
        "to_snapshot_id": to_snap["snapshot_id"],
        "added_files": added,
        "deleted_files": deleted,
        "modified_files": modified,
        "unchanged_files": unchanged,
        "from_row_count": from_rows,
        "to_row_count": to_rows,
        "net_row_delta": to_rows - from_rows,
        "net_byte_delta": to_bytes - from_bytes,
    }


def compute_columnar_compression(columns: list[dict[str, Any]]) -> dict[str, Any]:
    """Computes Arrow/Parquet columnar compression ratio & space savings percentage."""
    total_raw = 0
    total_comp = 0
    detailed: list[dict[str, Any]] = []
    for col in columns:
        raw = max(0, int(col["raw_bytes"]))
        comp = max(1, int(col["compressed_bytes"]))
        total_raw += raw
        total_comp += comp
        ratio = round(raw / comp, 4)
        savings = round((1.0 - comp / raw) * 100.0, 2) if raw > 0 else 0.0
        detailed.append(
            {
                "column": col["column"],
                "encoding": col["encoding"],
                "raw_bytes": raw,
                "compressed_bytes": comp,
                "ratio": ratio,
                "savings_pct": savings,
            }
        )

    comp_ratio = round(total_raw / total_comp, 4) if total_comp > 0 else 0.0
    savings_pct = round((1.0 - total_comp / total_raw) * 100.0, 2) if total_raw > 0 else 0.0
    return {
        "total_raw_bytes": total_raw,
        "total_compressed_bytes": total_comp,
        "compression_ratio": comp_ratio,
        "space_savings_pct": savings_pct,
        "columns": detailed,
    }


class ParquetPruningRequest(BaseModel):
    min_latency_ms: float = Field(default=430.0, ge=0.0, le=1000.0)
    max_latency_ms: float = Field(default=960.0, ge=0.0, le=1000.0)
    min_revenue_usd: float = Field(default=2600.0, ge=0.0, le=6500.0)
    max_revenue_usd: float = Field(default=6450.0, ge=0.0, le=6500.0)


class Histogram500kRequest(BaseModel):
    row_count: int = Field(default=500_000, ge=100, le=500_000)
    seed: int = Field(default=20261205)
    bin_count: int = Field(default=64, ge=4, le=256)
    min_val: float = Field(default=0.0)
    max_val: float = Field(default=1000.0)
