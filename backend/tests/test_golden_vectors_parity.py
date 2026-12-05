"""Wave 11+12 Shared Golden Vectors Parity & OLAP Lakehouse FastAPI Tests.

Verifies bit-for-bit parity against tests/golden_vectors.json shared identically
with the TypeScript Vitest frontend suite.
"""

from __future__ import annotations

import json
import math
import sys
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

REPO_ROOT = Path(__file__).resolve().parents[2]
BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from nexus_api.lakehouse import SqlGuardViolationError, validate_readonly_sql  # noqa: E402
from nexus_api.main import create_app  # noqa: E402
from nexus_api.olap_engine import (  # noqa: E402
    DEFAULT_PARQUET_ROW_GROUPS,
    compute_columnar_compression,
    compute_iceberg_snapshot_diff,
    evaluate_parquet_zorder_pruning,
    evaluate_zscore_anomalies,
    generate_deterministic_500k_column,
    run_olap_histogram_f32,
    run_vectorized_hash_join,
    sanitize_finite_rows,
)

GOLDEN_PATH = REPO_ROOT / "tests" / "golden_vectors.json"
GOLDEN: dict[str, Any] = json.loads(GOLDEN_PATH.read_text(encoding="utf-8"))


@pytest.fixture()
def client() -> TestClient:
    return TestClient(create_app(db_path=":memory:"))


def test_golden_vectors_file_exists_and_matches_repo_metadata() -> None:
    assert GOLDEN_PATH.exists()
    assert GOLDEN["repo"] == "nexus-lake"
    assert GOLDEN["schema_version"] == "1.0.0"


@pytest.mark.parametrize("case", GOLDEN["parquet_zorder_pruning"]["cases"], ids=lambda c: c["name"])
def test_parquet_zorder_pruning_matches_golden_vector(case: dict[str, Any]) -> None:
    pred = case["predicate"]
    res = evaluate_parquet_zorder_pruning(
        GOLDEN["parquet_zorder_pruning"]["row_groups"],
        pred["min_latency_ms"],
        pred["max_latency_ms"],
        pred["min_revenue_usd"],
        pred["max_revenue_usd"],
    )
    exp = case["expected"]
    assert res["total_row_groups"] == exp["total_row_groups"]
    assert res["scanned_row_groups"] == exp["scanned_row_groups"]
    assert res["pruned_row_groups"] == exp["pruned_row_groups"]
    assert res["pruning_ratio"] == exp["pruning_ratio"]
    assert res["scanned_rows"] == exp["scanned_rows"]
    assert res["pruned_rows"] == exp["pruned_rows"]
    assert res["scanned_rows"] + res["pruned_rows"] == res["total_rows"]


def test_parquet_zorder_pruning_handles_inverted_predicate_bounds() -> None:
    normal = evaluate_parquet_zorder_pruning(DEFAULT_PARQUET_ROW_GROUPS, 430, 960, 2600, 6450)
    inverted = evaluate_parquet_zorder_pruning(DEFAULT_PARQUET_ROW_GROUPS, 960, 430, 6450, 2600)
    assert normal["pruning_ratio"] == inverted["pruning_ratio"]
    assert normal["scanned_rows"] == inverted["scanned_rows"]


def test_olap_500k_64bin_histogram_exact_conservation_and_parity() -> None:
    spec = GOLDEN["olap_histogram_500k"]
    rows = generate_deterministic_500k_column(spec["row_count"], spec["seed"])
    assert len(rows) == 500_000
    res = run_olap_histogram_f32(rows, spec["min_val"], spec["max_val"], spec["bin_count"])
    assert res["bin_count"] == 64
    assert res["total_binned"] == 500_000
    assert res["dropped_non_finite"] == 0
    assert sum(res["bins"]) == spec["expected_total_binned"]
    assert res["bins"] == spec["expected_bins"]


def test_olap_histogram_nan_and_infinity_sanitizer_conservation() -> None:
    sample = GOLDEN["olap_histogram_500k"]["nan_guard_sample"]
    raw = list(sample["finite_values"]) + [math.nan, math.inf, -math.inf]
    assert len(raw) == sample["raw_length"]
    clean, dropped = sanitize_finite_rows(raw)
    assert len(clean) == sample["expected_total_binned"]
    assert dropped == sample["expected_dropped_non_finite"]
    res = run_olap_histogram_f32(raw, 0.0, 1000.0, 64)
    assert res["total_binned"] == sample["expected_total_binned"]
    assert res["dropped_non_finite"] == sample["expected_dropped_non_finite"]
    assert res["total_binned"] + res["dropped_non_finite"] == len(raw)


def test_olap_histogram_zero_bin_guard_returns_empty_safely() -> None:
    res = run_olap_histogram_f32([10.0, 20.0, 30.0], 0.0, 100.0, 0)
    assert res["bins"] == []
    assert res["total_binned"] == 0


def test_vectorized_hash_join_matches_golden_vector_and_conserves_rows() -> None:
    spec = GOLDEN["vectorized_hash_join"]
    res = run_vectorized_hash_join(spec["orders"], spec["stores"])
    assert res == spec["expected"]
    assert res["matched_rows"] + res["unmatched_rows"] == res["left_rows"]


def test_vectorized_hash_join_empty_inputs_safe() -> None:
    res = run_vectorized_hash_join([], [])
    assert res["matched_rows"] == 0
    assert res["unmatched_rows"] == 0
    assert res["total_matched_gmv_usd"] == 0.0


def test_zscore_anomaly_spike_sample_matches_golden_vector() -> None:
    spec = GOLDEN["zscore_anomaly_detection"]["spike_sample"]
    res = evaluate_zscore_anomalies(spec["values"], spec["threshold"])
    assert res == spec["expected"]
    assert res["anomaly_count"] == 2
    assert res["anomaly_indices"] == [15, 16]


def test_zscore_anomaly_zero_variance_guard_emits_zero_nan() -> None:
    spec = GOLDEN["zscore_anomaly_detection"]["zero_variance_sample"]
    res = evaluate_zscore_anomalies(spec["values"], spec["threshold"])
    assert res == spec["expected"]
    assert res["std"] == 0.0
    assert res["anomaly_count"] == 0
    assert res["max_z_score"] == 0.0


def test_zscore_anomaly_seeded_10k_slice_matches_golden_vector() -> None:
    spec = GOLDEN["zscore_anomaly_detection"]["seeded_10k_slice"]
    rows = generate_deterministic_500k_column(spec["row_count"], spec["seed"])
    res = evaluate_zscore_anomalies(rows, spec["threshold"])
    assert res["mean"] == spec["expected_mean"]
    assert res["std"] == spec["expected_std"]
    assert res["anomaly_count"] == spec["expected_anomaly_count"]
    assert res["anomaly_rate_pct"] == spec["expected_anomaly_rate_pct"]


def test_zscore_anomaly_empty_input_safe() -> None:
    res = evaluate_zscore_anomalies([], 2.5)
    assert res["count"] == 0
    assert res["anomaly_count"] == 0


def test_iceberg_time_travel_diff_matches_golden_vector() -> None:
    spec = GOLDEN["iceberg_time_travel_diff"]
    diff = compute_iceberg_snapshot_diff(spec["from_snapshot"], spec["to_snapshot"])
    assert diff == spec["expected"]
    assert diff["net_row_delta"] == 50_000
    assert "part-0005-na-east-cdc.parquet" in diff["added_files"]
    assert "part-0004-eu-central.parquet" in diff["deleted_files"]


def test_iceberg_time_travel_diff_detects_modified_checksum_file() -> None:
    snap_a = {
        "snapshot_id": "v1",
        "files": [{"file_id": "f1.parquet", "row_count": 100, "byte_size": 1000, "checksum": "a"}],
    }
    snap_b = {
        "snapshot_id": "v2",
        "files": [{"file_id": "f1.parquet", "row_count": 120, "byte_size": 1150, "checksum": "b"}],
    }
    diff = compute_iceberg_snapshot_diff(snap_a, snap_b)
    assert diff["modified_files"] == ["f1.parquet"]
    assert diff["net_row_delta"] == 20
    assert diff["net_byte_delta"] == 150


def test_columnar_compression_ratio_matches_golden_vector() -> None:
    spec = GOLDEN["columnar_compression"]
    res = compute_columnar_compression(spec["columns"])
    exp = spec["expected"]
    assert res["total_raw_bytes"] == exp["total_raw_bytes"]
    assert res["total_compressed_bytes"] == exp["total_compressed_bytes"]
    assert res["compression_ratio"] == exp["compression_ratio"]
    assert res["space_savings_pct"] == exp["space_savings_pct"]
    assert res["compression_ratio"] > 4.0


@pytest.mark.parametrize("sql", GOLDEN["sql_ast_readonly_guard"]["allowed"])
def test_golden_readonly_sql_ast_allows_valid_queries(sql: str) -> None:
    cleaned = validate_readonly_sql(sql)
    assert len(cleaned) > 0


@pytest.mark.parametrize("sql", GOLDEN["sql_ast_readonly_guard"]["blocked"])
def test_golden_readonly_sql_ast_blocks_mutating_queries(sql: str) -> None:
    with pytest.raises(SqlGuardViolationError):
        validate_readonly_sql(sql)


@pytest.mark.parametrize("case", GOLDEN["medallion_conservation"]["cases"])
def test_medallion_row_conservation_golden_invariant(case: dict[str, Any]) -> None:
    assert case["bronze_raw"] == case["silver_clean"] + case["silver_deduped"]
    assert case["silver_clean"] == case["gold_mart"] + case["dlq_quarantined"]
    assert case["gold_corrupted"] == 0


def test_api_olap_parquet_pruning_endpoint_matches_golden(client: TestClient) -> None:
    whale = GOLDEN["parquet_zorder_pruning"]["cases"][1]
    resp = client.post("/api/v1/olap/parquet-pruning", json=whale["predicate"])
    assert resp.status_code == 200
    body = resp.json()
    assert body["pruning_ratio"] == whale["expected"]["pruning_ratio"]
    assert body["scanned_row_groups"] == whale["expected"]["scanned_row_groups"]
    assert body["pruned_row_groups"] == whale["expected"]["pruned_row_groups"]


def test_api_olap_histogram_500k_endpoint_conserves_rows(client: TestClient) -> None:
    resp = client.post(
        "/api/v1/olap/histogram-500k",
        json={"row_count": 25_000, "seed": 20261205, "bin_count": 64, "min_val": 0.0, "max_val": 1000.0},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["bin_count"] == 64
    assert body["total_binned"] == 25_000
    assert sum(body["bins"]) == 25_000


def test_api_olap_iceberg_diff_endpoint_matches_golden(client: TestClient) -> None:
    spec = GOLDEN["iceberg_time_travel_diff"]
    resp = client.post(
        "/api/v1/olap/iceberg-diff",
        json={"from_snapshot": spec["from_snapshot"], "to_snapshot": spec["to_snapshot"]},
    )
    assert resp.status_code == 200
    assert resp.json() == spec["expected"]


def test_api_olap_iceberg_diff_endpoint_rejects_missing_snapshots(client: TestClient) -> None:
    resp = client.post("/api/v1/olap/iceberg-diff", json={"from_snapshot": {}})
    assert resp.status_code == 400
