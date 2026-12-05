import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildDeterministic500kColumn,
  computeOlapHistogram500k,
  runOlapHistogramCpu,
  sanitizeFiniteFloat32Rows,
} from '../engine/olapHistogramCompute';
import {
  computeColumnarCompression,
  computeIcebergSnapshotDiff,
  DEFAULT_COLUMNAR_COMPRESSION_SPEC,
  DEFAULT_ICEBERG_SNAPSHOTS,
  DEFAULT_PARQUET_ROW_GROUPS,
  evaluateParquetZOrderPruning,
  evaluateZScoreAnomalies,
  runVectorizedHashJoin,
  type ColumnCompressionInput,
  type HashJoinOrderRow,
  type HashJoinStoreRow,
  type IcebergSnapshot,
  type ParquetRowGroupMeta,
} from '../engines/parquetIcebergEngine';
import {
  createInitialMedallionPipelineState,
  createOlapPointCloudIndex,
  stepMedallionCdcPipeline,
  validateOlapReadOnlySql,
} from '../engines/olapBrushPipelineEngine';

const GOLDEN_PATH = path.resolve(__dirname, '../../../tests/golden_vectors.json');
const GOLDEN = JSON.parse(fs.readFileSync(GOLDEN_PATH, 'utf-8'));

describe('Shared Golden Vectors Cross-Stack Parity (FE Vitest <-> FastAPI Pytest)', () => {
  it('loads tests/golden_vectors.json with matching schema_version and repo slug', () => {
    expect(GOLDEN.schema_version).toBe('1.0.0');
    expect(GOLDEN.repo).toBe('nexus-lake');
    expect(DEFAULT_PARQUET_ROW_GROUPS).toHaveLength(16);
  });

  it('matches Parquet Z-order min/max row-group pruning ratios across all 4 golden predicates', () => {
    const rgs: ParquetRowGroupMeta[] = GOLDEN.parquet_zorder_pruning.row_groups.map((r: any) => ({
      id: r.id,
      zOrderBand: r.z_order_band,
      minLatencyMs: r.min_latency_ms,
      maxLatencyMs: r.max_latency_ms,
      minRevenueUsd: r.min_revenue_usd,
      maxRevenueUsd: r.max_revenue_usd,
      rowCount: r.row_count,
      rawBytes: r.raw_bytes,
      parquetBytes: r.parquet_bytes,
    }));

    for (const c of GOLDEN.parquet_zorder_pruning.cases) {
      const res = evaluateParquetZOrderPruning(rgs, {
        minLatencyMs: c.predicate.min_latency_ms,
        maxLatencyMs: c.predicate.max_latency_ms,
        minRevenueUsd: c.predicate.min_revenue_usd,
        maxRevenueUsd: c.predicate.max_revenue_usd,
      });
      expect(res.totalRowGroups).toBe(c.expected.total_row_groups);
      expect(res.scannedRowGroups).toBe(c.expected.scanned_row_groups);
      expect(res.prunedRowGroups).toBe(c.expected.pruned_row_groups);
      expect(res.pruningRatio).toBe(c.expected.pruning_ratio);
      expect(res.scannedRows).toBe(c.expected.scanned_rows);
      expect(res.prunedRows).toBe(c.expected.pruned_rows);
      expect(res.scannedRows + res.prunedRows).toBe(res.totalRows);
      expect(res.totalRows).toBe(500_000);
    }
  });

  it('matches default Parquet Row Groups identically against golden_vectors.json', () => {
    const whale = GOLDEN.parquet_zorder_pruning.cases.find((c: any) => c.name === 'whale_anomalies');
    const res = evaluateParquetZOrderPruning(DEFAULT_PARQUET_ROW_GROUPS, {
      minLatencyMs: whale.predicate.min_latency_ms,
      maxLatencyMs: whale.predicate.max_latency_ms,
      minRevenueUsd: whale.predicate.min_revenue_usd,
      maxRevenueUsd: whale.predicate.max_revenue_usd,
    });
    expect(res.pruningRatio).toBe(0.625);
    expect(res.prunedRowGroups).toBe(10);
    expect(res.scannedRowGroups).toBe(6);
  });

  it('matches 500,000-row 64-bin OLAP histogram bit-for-bit with Python IEEE-754 float32 mirror', async () => {
    const spec = GOLDEN.olap_histogram_500k;
    const rows = buildDeterministic500kColumn(spec.row_count, spec.seed);
    expect(rows.length).toBe(500_000);

    const res = await computeOlapHistogram500k(rows, {
      minVal: spec.min_val,
      maxVal: spec.max_val,
      binCount: spec.bin_count,
      preferWebGpu: false,
    });
    expect(res.totalBinned).toBe(spec.expected_total_binned);
    expect(res.droppedNonFinite).toBe(0);
    expect(Array.from(res.bins)).toEqual(spec.expected_bins);
    expect(res.bins.reduce((a, b) => a + b, 0)).toBe(500_000);
  });

  it('conserves finite + dropped non-finite rows in golden nan_guard_sample', () => {
    const sample = GOLDEN.olap_histogram_500k.nan_guard_sample;
    const raw = new Float32Array([
      ...sample.finite_values,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
    ]);
    expect(raw.length).toBe(sample.raw_length);
    const { clean, droppedNonFinite } = sanitizeFiniteFloat32Rows(raw);
    expect(droppedNonFinite).toBe(sample.expected_dropped_non_finite);
    const bins = runOlapHistogramCpu(clean, {
      minVal: 0,
      invBinWidth: 64 / 1000,
      binCount: 64,
    });
    const total = bins.reduce((a, b) => a + b, 0);
    expect(total).toBe(sample.expected_total_binned);
    expect(total + droppedNonFinite).toBe(raw.length);
  });

  it('matches vectorized hash-join matched/unmatched counts and per-region GMV', () => {
    const spec = GOLDEN.vectorized_hash_join;
    const orders: HashJoinOrderRow[] = spec.orders.map((o: any) => ({
      orderId: o.order_id,
      storeKey: o.store_key,
      amountUsd: o.amount_usd,
    }));
    const stores: HashJoinStoreRow[] = spec.stores.map((s: any) => ({
      storeKey: s.store_key,
      region: s.region,
      tier: s.tier,
    }));

    const res = runVectorizedHashJoin(orders, stores);
    expect(res.leftRows).toBe(spec.expected.left_rows);
    expect(res.rightRows).toBe(spec.expected.right_rows);
    expect(res.matchedRows).toBe(spec.expected.matched_rows);
    expect(res.unmatchedRows).toBe(spec.expected.unmatched_rows);
    expect(res.matchedRows + res.unmatchedRows).toBe(res.leftRows);
    expect(res.totalMatchedGmvUsd).toBe(spec.expected.total_matched_gmv_usd);
    expect(res.regionGmvUsd).toEqual(spec.expected.region_gmv_usd);
  });

  it('matches Z-score anomaly threshold, spike indices, and zero-variance guard', () => {
    const spike = GOLDEN.zscore_anomaly_detection.spike_sample;
    const spikeRes = evaluateZScoreAnomalies(spike.values, spike.threshold);
    expect(spikeRes.count).toBe(spike.expected.count);
    expect(spikeRes.mean).toBeCloseTo(spike.expected.mean, 4);
    expect(spikeRes.std).toBeCloseTo(spike.expected.std, 4);
    expect(spikeRes.anomalyCount).toBe(spike.expected.anomaly_count);
    expect(spikeRes.anomalyRatePct).toBe(spike.expected.anomaly_rate_pct);
    expect(spikeRes.anomalyIndices).toEqual(spike.expected.anomaly_indices);
    expect(spikeRes.maxZScore).toBeCloseTo(spike.expected.max_z_score, 4);

    const flat = GOLDEN.zscore_anomaly_detection.zero_variance_sample;
    const flatRes = evaluateZScoreAnomalies(flat.values, flat.threshold);
    expect(flatRes.std).toBe(0);
    expect(flatRes.anomalyCount).toBe(0);
    expect(flatRes.anomalyIndices).toEqual([]);
    expect(flatRes.maxZScore).toBe(0);
    expect(Number.isNaN(flatRes.maxZScore)).toBe(false);
  });

  it('matches Z-score anomaly metrics on the deterministic 10K seeded slice', () => {
    const slice = GOLDEN.zscore_anomaly_detection.seeded_10k_slice;
    const rows = buildDeterministic500kColumn(slice.row_count, slice.seed);
    const res = evaluateZScoreAnomalies(rows, slice.threshold);
    expect(res.mean).toBeCloseTo(slice.expected_mean, 3);
    expect(res.std).toBeCloseTo(slice.expected_std, 3);
    expect(res.anomalyCount).toBe(slice.expected_anomaly_count);
    expect(res.anomalyRatePct).toBe(slice.expected_anomaly_rate_pct);
  });

  it('matches Apache Iceberg snapshot time-travel diff (v1 -> v2)', () => {
    const spec = GOLDEN.iceberg_time_travel_diff;
    const mapSnap = (s: any): IcebergSnapshot => ({
      snapshotId: s.snapshot_id,
      version: s.version,
      timestampUtc: '2026-12-05T00:00:00Z',
      summary: 'golden',
      files: s.files.map((f: any) => ({
        fileId: f.file_id,
        partition: f.partition,
        rowCount: f.row_count,
        byteSize: f.byte_size,
        checksum: f.checksum,
      })),
    });

    const diff = computeIcebergSnapshotDiff(mapSnap(spec.from_snapshot), mapSnap(spec.to_snapshot));
    expect(diff.fromSnapshotId).toBe(spec.expected.from_snapshot_id);
    expect(diff.toSnapshotId).toBe(spec.expected.to_snapshot_id);
    expect(diff.addedFiles).toEqual(spec.expected.added_files);
    expect(diff.deletedFiles).toEqual(spec.expected.deleted_files);
    expect(diff.modifiedFiles).toEqual(spec.expected.modified_files);
    expect(diff.unchangedFiles).toEqual(spec.expected.unchanged_files);
    expect(diff.fromRowCount).toBe(spec.expected.from_row_count);
    expect(diff.toRowCount).toBe(spec.expected.to_row_count);
    expect(diff.netRowDelta).toBe(spec.expected.net_row_delta);
    expect(diff.netByteDelta).toBe(spec.expected.net_byte_delta);

    // Also verify default UI snapshots match v1 -> v2 golden delta
    const uiDiff = computeIcebergSnapshotDiff(
      DEFAULT_ICEBERG_SNAPSHOTS[0],
      DEFAULT_ICEBERG_SNAPSHOTS[1],
    );
    expect(uiDiff.netRowDelta).toBe(spec.expected.net_row_delta);
    expect(uiDiff.netByteDelta).toBe(spec.expected.net_byte_delta);
  });

  it('matches columnar compression ratio (4.2534x) and space savings (76.49%)', () => {
    const spec = GOLDEN.columnar_compression;
    const cols: ColumnCompressionInput[] = spec.columns.map((c: any) => ({
      column: c.column,
      encoding: c.encoding,
      rawBytes: c.raw_bytes,
      compressedBytes: c.compressed_bytes,
    }));
    const res = computeColumnarCompression(cols);
    expect(res.totalRawBytes).toBe(spec.expected.total_raw_bytes);
    expect(res.totalCompressedBytes).toBe(spec.expected.total_compressed_bytes);
    expect(res.compressionRatio).toBe(spec.expected.compression_ratio);
    expect(res.spaceSavingsPct).toBe(spec.expected.space_savings_pct);

    const uiComp = computeColumnarCompression(DEFAULT_COLUMNAR_COMPRESSION_SPEC);
    expect(uiComp.compressionRatio).toBe(spec.expected.compression_ratio);
    expect(uiComp.spaceSavingsPct).toBe(spec.expected.space_savings_pct);
  });

  it('matches SQL AST read-only guard on all allowed and blocked golden queries', () => {
    for (const sql of GOLDEN.sql_ast_readonly_guard.allowed) {
      const r = validateOlapReadOnlySql(sql);
      expect(r.allowed, `Expected allowed: ${sql}`).toBe(true);
    }
    for (const sql of GOLDEN.sql_ast_readonly_guard.blocked) {
      const r = validateOlapReadOnlySql(sql);
      expect(r.allowed, `Expected blocked: ${sql}`).toBe(false);
    }
  });

  it('enforces Medallion Bronze -> Silver -> Gold + DLQ conservation with 0 corrupt Gold rows', () => {
    for (const c of GOLDEN.medallion_conservation.cases) {
      expect(c.bronze_raw).toBe(c.silver_clean + c.silver_deduped);
      expect(c.silver_clean).toBe(c.gold_mart + c.dlq_quarantined);
      expect(c.gold_corrupted).toBe(0);
    }

    // Live CDC simulation invariance under Surge + Schema Drift
    const idx = createOlapPointCloudIndex(100_000, 42);
    let state = createInitialMedallionPipelineState(100_000);
    state = { ...state, streamingMode: 'SURGE', schemaDriftActive: true };
    for (let step = 0; step < 5; step += 1) {
      const prev = state;
      state = stepMedallionCdcPipeline(prev, idx, { tickMs: 650 }).nextState;
      expect(state.goldCorruptedRows).toBe(0);
      expect(state.bronzeRawRows).toBe(state.silverCleanedRows + state.silverDedupedRows);
      const dSilver = state.silverCleanedRows - prev.silverCleanedRows;
      const dGold = state.goldMartRows - prev.goldMartRows;
      const dDlq = state.quarantineDlqRows - prev.quarantineDlqRows;
      expect(dSilver).toBe(dGold + dDlq);
    }
  });
});
