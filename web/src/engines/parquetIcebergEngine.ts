/**
 * NEXUS LAKE v7.0 — Deterministic Lakehouse Parquet Z-Order Row-Group Pruning,
 * Vectorized Hash-Join, Z-Score Anomaly Detection, Apache Iceberg Snapshot
 * Time-Travel Diff & Columnar Compression Ratio Engine.
 *
 * Mirrors backend/nexus_api/olap_engine.py 1:1 against tests/golden_vectors.json.
 */

export interface ParquetRowGroupMeta {
  readonly id: string;
  readonly zOrderBand: number;
  readonly minLatencyMs: number;
  readonly maxLatencyMs: number;
  readonly minRevenueUsd: number;
  readonly maxRevenueUsd: number;
  readonly rowCount: number;
  readonly rawBytes: number;
  readonly parquetBytes: number;
}

export interface ParquetPredicate {
  readonly minLatencyMs: number;
  readonly maxLatencyMs: number;
  readonly minRevenueUsd: number;
  readonly maxRevenueUsd: number;
}

export interface ParquetRowGroupEval {
  readonly id: string;
  readonly zOrderBand: number;
  readonly pruned: boolean;
  readonly rowCount: number;
  readonly minLatencyMs: number;
  readonly maxLatencyMs: number;
  readonly minRevenueUsd: number;
  readonly maxRevenueUsd: number;
}

export interface ParquetPruningResult {
  readonly totalRowGroups: number;
  readonly scannedRowGroups: number;
  readonly prunedRowGroups: number;
  readonly pruningRatio: number;
  readonly totalRows: number;
  readonly scannedRows: number;
  readonly prunedRows: number;
  readonly rowPruningRatio: number;
  readonly groups: readonly ParquetRowGroupEval[];
}

export interface HashJoinOrderRow {
  readonly orderId: string;
  readonly storeKey: string;
  readonly amountUsd: number;
}

export interface HashJoinStoreRow {
  readonly storeKey: string;
  readonly region: string;
  readonly tier: string;
}

export interface HashJoinResult {
  readonly leftRows: number;
  readonly rightRows: number;
  readonly matchedRows: number;
  readonly unmatchedRows: number;
  readonly totalMatchedGmvUsd: number;
  readonly regionGmvUsd: Readonly<Record<string, number>>;
}

export interface ZScoreAnomalyResult {
  readonly count: number;
  readonly mean: number;
  readonly std: number;
  readonly threshold: number;
  readonly anomalyCount: number;
  readonly anomalyRatePct: number;
  readonly anomalyIndices: readonly number[];
  readonly maxZScore: number;
}

export interface IcebergManifestEntry {
  readonly fileId: string;
  readonly partition: string;
  readonly rowCount: number;
  readonly byteSize: number;
  readonly checksum: string;
}

export interface IcebergSnapshot {
  readonly snapshotId: string;
  readonly version: number;
  readonly timestampUtc: string;
  readonly summary: string;
  readonly files: readonly IcebergManifestEntry[];
}

export interface IcebergSnapshotDiff {
  readonly fromSnapshotId: string;
  readonly toSnapshotId: string;
  readonly addedFiles: readonly string[];
  readonly deletedFiles: readonly string[];
  readonly modifiedFiles: readonly string[];
  readonly unchangedFiles: readonly string[];
  readonly fromRowCount: number;
  readonly toRowCount: number;
  readonly netRowDelta: number;
  readonly netByteDelta: number;
}

export interface ColumnCompressionInput {
  readonly column: string;
  readonly encoding: 'ZSTD_DICT' | 'RLE_DELTA' | 'BITPACKED' | 'PLAIN_ZSTD';
  readonly rawBytes: number;
  readonly compressedBytes: number;
}

export interface ColumnarCompressionResult {
  readonly totalRawBytes: number;
  readonly totalCompressedBytes: number;
  readonly compressionRatio: number;
  readonly spaceSavingsPct: number;
  readonly columns: readonly (ColumnCompressionInput & {
    readonly ratio: number;
    readonly savingsPct: number;
  })[];
}

export const DEFAULT_PARQUET_ROW_GROUPS: readonly ParquetRowGroupMeta[] = [
  { id: 'RG-00', zOrderBand: 0, minLatencyMs: 8, maxLatencyMs: 95, minRevenueUsd: 14, maxRevenueUsd: 820, rowCount: 31250, rawBytes: 6_250_000, parquetBytes: 1_180_000 },
  { id: 'RG-01', zOrderBand: 1, minLatencyMs: 12, maxLatencyMs: 115, minRevenueUsd: 780, maxRevenueUsd: 1650, rowCount: 31250, rawBytes: 6_250_000, parquetBytes: 1_210_000 },
  { id: 'RG-02', zOrderBand: 2, minLatencyMs: 85, maxLatencyMs: 195, minRevenueUsd: 25, maxRevenueUsd: 1120, rowCount: 31250, rawBytes: 6_250_000, parquetBytes: 1_195_000 },
  { id: 'RG-03', zOrderBand: 3, minLatencyMs: 95, maxLatencyMs: 240, minRevenueUsd: 1050, maxRevenueUsd: 2450, rowCount: 31250, rawBytes: 6_250_000, parquetBytes: 1_240_000 },
  { id: 'RG-04', zOrderBand: 4, minLatencyMs: 20, maxLatencyMs: 160, minRevenueUsd: 2200, maxRevenueUsd: 3950, rowCount: 31250, rawBytes: 6_250_000, parquetBytes: 1_260_000 },
  { id: 'RG-05', zOrderBand: 5, minLatencyMs: 155, maxLatencyMs: 310, minRevenueUsd: 300, maxRevenueUsd: 1750, rowCount: 31250, rawBytes: 6_250_000, parquetBytes: 1_220_000 },
  { id: 'RG-06', zOrderBand: 6, minLatencyMs: 175, maxLatencyMs: 365, minRevenueUsd: 1600, maxRevenueUsd: 3100, rowCount: 31250, rawBytes: 6_250_000, parquetBytes: 1_275_000 },
  { id: 'RG-07', zOrderBand: 7, minLatencyMs: 260, maxLatencyMs: 425, minRevenueUsd: 650, maxRevenueUsd: 2400, rowCount: 31250, rawBytes: 6_250_000, parquetBytes: 1_290_000 },
  { id: 'RG-08', zOrderBand: 8, minLatencyMs: 290, maxLatencyMs: 465, minRevenueUsd: 2300, maxRevenueUsd: 4100, rowCount: 31250, rawBytes: 6_250_000, parquetBytes: 1_310_000 },
  { id: 'RG-09', zOrderBand: 9, minLatencyMs: 435, maxLatencyMs: 620, minRevenueUsd: 220, maxRevenueUsd: 1250, rowCount: 31250, rawBytes: 6_250_000, parquetBytes: 1_235_000 },
  { id: 'RG-10', zOrderBand: 10, minLatencyMs: 560, maxLatencyMs: 845, minRevenueUsd: 420, maxRevenueUsd: 1780, rowCount: 31250, rawBytes: 6_250_000, parquetBytes: 1_255_000 },
  { id: 'RG-11', zOrderBand: 11, minLatencyMs: 430, maxLatencyMs: 640, minRevenueUsd: 2600, maxRevenueUsd: 4450, rowCount: 31250, rawBytes: 6_250_000, parquetBytes: 1_330_000 },
  { id: 'RG-12', zOrderBand: 12, minLatencyMs: 580, maxLatencyMs: 785, minRevenueUsd: 3200, maxRevenueUsd: 5250, rowCount: 31250, rawBytes: 6_250_000, parquetBytes: 1_345_000 },
  { id: 'RG-13', zOrderBand: 13, minLatencyMs: 640, maxLatencyMs: 880, minRevenueUsd: 4100, maxRevenueUsd: 5900, rowCount: 31250, rawBytes: 6_250_000, parquetBytes: 1_360_000 },
  { id: 'RG-14', zOrderBand: 14, minLatencyMs: 740, maxLatencyMs: 960, minRevenueUsd: 4600, maxRevenueUsd: 6450, rowCount: 31250, rawBytes: 6_250_000, parquetBytes: 1_370_000 },
  { id: 'RG-15', zOrderBand: 15, minLatencyMs: 810, maxLatencyMs: 985, minRevenueUsd: 5100, maxRevenueUsd: 6480, rowCount: 31250, rawBytes: 6_250_000, parquetBytes: 1_385_000 },
];

export const DEFAULT_ICEBERG_SNAPSHOTS: readonly IcebergSnapshot[] = [
  {
    snapshotId: 'snap-20261205-v1',
    version: 1,
    timestampUtc: '2026-12-05T04:00:00Z',
    summary: 'Initial 500K Z-Order Parquet baseline',
    files: [
      { fileId: 'part-0001-apac-vn.parquet', partition: 'APAC-VN', rowCount: 150000, byteSize: 6_120_000, checksum: 'sha256:a101' },
      { fileId: 'part-0002-apac-sg.parquet', partition: 'APAC-SG', rowCount: 100000, byteSize: 4_080_000, checksum: 'sha256:b202' },
      { fileId: 'part-0003-na-west.parquet', partition: 'NA-WEST', rowCount: 120000, byteSize: 4_890_000, checksum: 'sha256:c303' },
      { fileId: 'part-0004-eu-central.parquet', partition: 'EU-CENTRAL', rowCount: 130000, byteSize: 5_210_000, checksum: 'sha256:d404' },
    ],
  },
  {
    snapshotId: 'snap-20261205-v2',
    version: 2,
    timestampUtc: '2026-12-05T05:15:00Z',
    summary: 'Kafka CDC Surge + NA-EAST append + EU-CENTRAL compaction',
    files: [
      { fileId: 'part-0001-apac-vn.parquet', partition: 'APAC-VN', rowCount: 150000, byteSize: 6_120_000, checksum: 'sha256:a101' },
      { fileId: 'part-0002-apac-sg.parquet', partition: 'APAC-SG', rowCount: 100000, byteSize: 4_080_000, checksum: 'sha256:b202' },
      { fileId: 'part-0003-na-west.parquet', partition: 'NA-WEST', rowCount: 120000, byteSize: 4_890_000, checksum: 'sha256:c303' },
      { fileId: 'part-0004-eu-central-v2.parquet', partition: 'EU-CENTRAL', rowCount: 142500, byteSize: 5_440_000, checksum: 'sha256:d499' },
      { fileId: 'part-0005-na-east-cdc.parquet', partition: 'NA-EAST', rowCount: 37500, byteSize: 1_510_000, checksum: 'sha256:e505' },
    ],
  },
  {
    snapshotId: 'snap-20261205-v3',
    version: 3,
    timestampUtc: '2026-12-05T06:00:00Z',
    summary: 'dbt Quarantine Rollback + Z-Order Re-cluster (0 corrupt Gold)',
    files: [
      { fileId: 'part-0001-apac-vn.parquet', partition: 'APAC-VN', rowCount: 150000, byteSize: 6_120_000, checksum: 'sha256:a101' },
      { fileId: 'part-0002-apac-sg.parquet', partition: 'APAC-SG', rowCount: 100000, byteSize: 4_080_000, checksum: 'sha256:b202' },
      { fileId: 'part-0003-na-west.parquet', partition: 'NA-WEST', rowCount: 120000, byteSize: 4_890_000, checksum: 'sha256:c303' },
      { fileId: 'part-0004-eu-central-v2.parquet', partition: 'EU-CENTRAL', rowCount: 142500, byteSize: 5_440_000, checksum: 'sha256:d499' },
      { fileId: 'part-0005-na-east-cdc.parquet', partition: 'NA-EAST', rowCount: 37500, byteSize: 1_510_000, checksum: 'sha256:e505' },
      { fileId: 'part-0006-gold-zorder.parquet', partition: 'APAC-VN', rowCount: 25000, byteSize: 980_000, checksum: 'sha256:f606' },
    ],
  },
];

export const DEFAULT_COLUMNAR_COMPRESSION_SPEC: readonly ColumnCompressionInput[] = [
  { column: 'tx_id', encoding: 'ZSTD_DICT', rawBytes: 9_000_000, compressedBytes: 2_340_000 },
  { column: 'region', encoding: 'RLE_DELTA', rawBytes: 4_500_000, compressedBytes: 180_000 },
  { column: 'amount_usd', encoding: 'PLAIN_ZSTD', rawBytes: 4_000_000, compressedBytes: 1_420_000 },
  { column: 'latency_ms', encoding: 'RLE_DELTA', rawBytes: 2_000_000, compressedBytes: 460_000 },
  { column: 'risk_score', encoding: 'PLAIN_ZSTD', rawBytes: 4_000_000, compressedBytes: 1_180_000 },
  { column: 'is_anomaly', encoding: 'BITPACKED', rawBytes: 500_000, compressedBytes: 62_500 },
];

/**
 * Evaluates Parquet Z-Order min/max Zone-Map pruning across Row Groups.
 * A row group is pruned iff its [min..max] bounding box is strictly disjoint from the predicate.
 */
export function evaluateParquetZOrderPruning(
  rowGroups: readonly ParquetRowGroupMeta[],
  predicate: ParquetPredicate,
): ParquetPruningResult {
  const minLat = Math.min(predicate.minLatencyMs, predicate.maxLatencyMs);
  const maxLat = Math.max(predicate.minLatencyMs, predicate.maxLatencyMs);
  const minRev = Math.min(predicate.minRevenueUsd, predicate.maxRevenueUsd);
  const maxRev = Math.max(predicate.minRevenueUsd, predicate.maxRevenueUsd);

  let scannedRowGroups = 0;
  let prunedRowGroups = 0;
  let totalRows = 0;
  let scannedRows = 0;
  let prunedRows = 0;

  const groups: ParquetRowGroupEval[] = rowGroups.map((rg) => {
    totalRows += rg.rowCount;
    const latDisjoint = rg.maxLatencyMs < minLat || rg.minLatencyMs > maxLat;
    const revDisjoint = rg.maxRevenueUsd < minRev || rg.minRevenueUsd > maxRev;
    const pruned = latDisjoint || revDisjoint;
    if (pruned) {
      prunedRowGroups += 1;
      prunedRows += rg.rowCount;
    } else {
      scannedRowGroups += 1;
      scannedRows += rg.rowCount;
    }
    return {
      id: rg.id,
      zOrderBand: rg.zOrderBand,
      pruned,
      rowCount: rg.rowCount,
      minLatencyMs: rg.minLatencyMs,
      maxLatencyMs: rg.maxLatencyMs,
      minRevenueUsd: rg.minRevenueUsd,
      maxRevenueUsd: rg.maxRevenueUsd,
    };
  });

  const totalRowGroups = rowGroups.length;
  const pruningRatio =
    totalRowGroups > 0 ? Number((prunedRowGroups / totalRowGroups).toFixed(4)) : 0;
  const rowPruningRatio = totalRows > 0 ? Number((prunedRows / totalRows).toFixed(4)) : 0;

  return {
    totalRowGroups,
    scannedRowGroups,
    prunedRowGroups,
    pruningRatio,
    totalRows,
    scannedRows,
    prunedRows,
    rowPruningRatio,
    groups,
  };
}

/**
 * Vectorized Hash-Join (build phase on dimension table, probe phase on fact orders).
 * Strictly conserves matchedRows + unmatchedRows === leftRows.length.
 */
export function runVectorizedHashJoin(
  orders: readonly HashJoinOrderRow[],
  stores: readonly HashJoinStoreRow[],
): HashJoinResult {
  const hashTable = new Map<string, HashJoinStoreRow>();
  for (const s of stores) {
    hashTable.set(s.storeKey, s);
  }

  let matchedRows = 0;
  let unmatchedRows = 0;
  let totalMatchedGmvUsd = 0;
  const regionGmv: Record<string, number> = {};

  for (const order of orders) {
    const dim = hashTable.get(order.storeKey);
    if (dim) {
      matchedRows += 1;
      totalMatchedGmvUsd += order.amountUsd;
      regionGmv[dim.region] = Number(((regionGmv[dim.region] ?? 0) + order.amountUsd).toFixed(2));
    } else {
      unmatchedRows += 1;
    }
  }

  return {
    leftRows: orders.length,
    rightRows: stores.length,
    matchedRows,
    unmatchedRows,
    totalMatchedGmvUsd: Number(totalMatchedGmvUsd.toFixed(2)),
    regionGmvUsd: regionGmv,
  };
}

/**
 * Deterministic Population Z-Score Anomaly Detector with zero-variance guard (0 NaN).
 */
export function evaluateZScoreAnomalies(
  values: readonly number[] | Float32Array,
  threshold = 2.5,
): ZScoreAnomalyResult {
  const n = values.length;
  if (n === 0) {
    return {
      count: 0,
      mean: 0,
      std: 0,
      threshold,
      anomalyCount: 0,
      anomalyRatePct: 0,
      anomalyIndices: [],
      maxZScore: 0,
    };
  }

  let sum = 0;
  for (let i = 0; i < n; i += 1) sum += values[i];
  const mean = sum / n;

  let varSum = 0;
  for (let i = 0; i < n; i += 1) {
    const d = values[i] - mean;
    varSum += d * d;
  }
  const std = Math.sqrt(varSum / n);

  const anomalyIndices: number[] = [];
  let maxZ = 0;
  if (std > 1e-12) {
    for (let i = 0; i < n; i += 1) {
      const z = (values[i] - mean) / std;
      if (z > maxZ) maxZ = z;
      if (z >= threshold) anomalyIndices.push(i);
    }
  }

  return {
    count: n,
    mean: Number(mean.toFixed(4)),
    std: Number(std.toFixed(4)),
    threshold,
    anomalyCount: anomalyIndices.length,
    anomalyRatePct: Number(((anomalyIndices.length / n) * 100).toFixed(2)),
    anomalyIndices,
    maxZScore: Number(maxZ.toFixed(4)),
  };
}

/**
 * Computes Apache Iceberg Snapshot Time-Travel Manifest Diff (fromSnap -> toSnap).
 */
export function computeIcebergSnapshotDiff(
  fromSnap: IcebergSnapshot,
  toSnap: IcebergSnapshot,
): IcebergSnapshotDiff {
  const fromMap = new Map(fromSnap.files.map((f) => [f.fileId, f]));
  const toMap = new Map(toSnap.files.map((f) => [f.fileId, f]));

  const addedFiles: string[] = [];
  const deletedFiles: string[] = [];
  const modifiedFiles: string[] = [];
  const unchangedFiles: string[] = [];

  for (const [id, f] of toMap.entries()) {
    const prev = fromMap.get(id);
    if (!prev) {
      addedFiles.push(id);
    } else if (prev.checksum !== f.checksum || prev.rowCount !== f.rowCount) {
      modifiedFiles.push(id);
    } else {
      unchangedFiles.push(id);
    }
  }
  for (const id of fromMap.keys()) {
    if (!toMap.has(id)) deletedFiles.push(id);
  }

  addedFiles.sort();
  deletedFiles.sort();
  modifiedFiles.sort();
  unchangedFiles.sort();

  const fromRowCount = fromSnap.files.reduce((acc, f) => acc + f.rowCount, 0);
  const toRowCount = toSnap.files.reduce((acc, f) => acc + f.rowCount, 0);
  const fromBytes = fromSnap.files.reduce((acc, f) => acc + f.byteSize, 0);
  const toBytes = toSnap.files.reduce((acc, f) => acc + f.byteSize, 0);

  return {
    fromSnapshotId: fromSnap.snapshotId,
    toSnapshotId: toSnap.snapshotId,
    addedFiles,
    deletedFiles,
    modifiedFiles,
    unchangedFiles,
    fromRowCount,
    toRowCount,
    netRowDelta: toRowCount - fromRowCount,
    netByteDelta: toBytes - fromBytes,
  };
}

/**
 * Computes Columnar Arrow/Parquet Compression Ratio and Space Savings %.
 */
export function computeColumnarCompression(
  columns: readonly ColumnCompressionInput[],
): ColumnarCompressionResult {
  let totalRawBytes = 0;
  let totalCompressedBytes = 0;
  const detailed = columns.map((c) => {
    const raw = Math.max(0, c.rawBytes);
    const comp = Math.max(1, c.compressedBytes);
    totalRawBytes += raw;
    totalCompressedBytes += comp;
    const ratio = Number((raw / comp).toFixed(4));
    const savingsPct = raw > 0 ? Number(((1 - comp / raw) * 100).toFixed(2)) : 0;
    return { ...c, ratio, savingsPct };
  });

  const compressionRatio =
    totalCompressedBytes > 0 ? Number((totalRawBytes / totalCompressedBytes).toFixed(4)) : 0;
  const spaceSavingsPct =
    totalRawBytes > 0 ? Number(((1 - totalCompressedBytes / totalRawBytes) * 100).toFixed(2)) : 0;

  return {
    totalRawBytes,
    totalCompressedBytes,
    compressionRatio,
    spaceSavingsPct,
    columns: detailed,
  };
}
