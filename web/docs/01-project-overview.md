# 01 — Tổng Quan Dự Án / Project Overview: NEXUS LAKE v7.0

> **Tác giả / Author:** Trương Văn Tình (`tvt987` · TVT Studio)  
> **Phiên bản / Edition:** NEXUS LAKE v7.0 Studio (`web` v6.0.0 · FastAPI Backend v5.0.0 · MCP Lakehouse Server v1.0.0)  
> **Miền bài toán / Domain:** Real-Time OLAP Data Lakehouse, Columnar Analytics (DuckDB-WASM + Apache Arrow), Parquet Z-Order Pruning, Apache Iceberg Time-Travel & Medallion CDC Governance

---

## 1. Bài Toán Thực Tế / Real-World Domain Problem

### Tiếng Việt
Các doanh nghiệp bán lẻ đa chi nhánh (như hệ thống 700+ siêu thị và nền tảng SaaS thương mại) xử lý hàng trăm nghìn giao dịch POS, lượt quy đổi voucher và luồng thanh toán mỗi giờ thường đối mặt với 4 điểm nghẽn chí mạng:

1. **Độ trễ phân tích OLAP cao & chi phí hạ tầng lớn:** Các truy vấn `GROUP BY`, `PERCENTILE_CONT` (P95/P99 latency) hay quét cụm bất thường trên 100.000 - 500.000 dòng thường tốn hàng giây trên kho dữ liệu truyền thống hoặc khóa cứng luồng giao diện người dùng (main thread) nếu xử lý ở trình duyệt.
2. **Mất kết nối giữa trực quan hóa và câu lệnh SQL:** Nhà phân tích nhìn thấy cụm bất thường trên biểu đồ phân tán (ví dụ: đơn hàng giá trị cao bị trễ thanh toán `430-960ms` hoặc bot săn voucher), nhưng vẫn phải viết lại mệnh đề `WHERE` bằng tay, dễ sai lệch điều kiện lọc và mất thời gian điều tra.
3. **Rủi ro dữ liệu bẩn (Schema Drift) lọt vào tầng Gold:** Khi luồng Kafka CDC tăng đột biến (`+10,000+ rows/sec`) hoặc có sự cố `NULL store_id`, trùng mã voucher hay độ trễ CDC 45 phút, dữ liệu sai lệch có thể làm hỏng bảng KPI doanh thu nếu thiếu cổng cách ly `dbt-test` Quarantine Gate.
4. **Rủi ro bảo mật khi mở SQL cho người dùng & AI Agent:** Cung cấp truy vấn SQL tự do hoặc kết nối LLM/MCP dễ phát sinh SQL Injection, thực thi đa lệnh (`; DROP TABLE`), hoặc rò rỉ dữ liệu qua hàm đọc tệp/HTTP ngoài.

### English
Multi-store retail enterprises (such as 700+ store POS networks and commercial SaaS platforms) ingesting hundreds of thousands of settlement events, voucher redemptions, and regional transactions encounter four production bottlenecks:

1. **High OLAP Latency & Compute Cost:** Running `GROUP BY`, P95/P99 latency percentiles, and anomaly clustering across 100,000 to 500,000 rows either incurs cloud warehouse round-trips or freezes the browser main thread if computed naively.
2. **Disconnected Visual Exploration & SQL Authoring:** Analysts spot visual anomaly clusters (such as high-ticket Whale settlement spikes at `430-960ms` or coordinated Voucher Bot micro-bursts), yet must manually re-encode range predicates into SQL queries.
3. **Unchecked Schema Drift Contaminating Gold Marts:** During Kafka CDC traffic surges (`+10,000+ rows/sec`), malformed payloads (`NULL store_id`, duplicate voucher keys, or CDC lag) corrupt downstream revenue marts unless intercepted by a deterministic `dbt-test` Quarantine Gate.
4. **Ad-Hoc & Agentic SQL Security Risks:** Exposing ad-hoc SQL notebooks or AI/MCP tools without defense-in-depth AST validation and database engine sandboxing invites DDL/DML mutations, stacked injection, and external I/O exfiltration.

---

## 2. Mục Tiêu Hệ Thống & Năng Lực Chủ Lực / System Goals & Flagship Capabilities

**NEXUS LAKE v7.0** giải quyết đồng bộ cả 4 bài toán bằng kiến trúc full-stack Lakehouse monorepo hoàn chỉnh:

| Khả Năng Chủ Lực / Capability | Triển Khai Thực Tế Trong Mã Nguồn / Grounded Implementation | Giá Trị Đo Lường / Measurable Outcome |
| :--- | :--- | :--- |
| **WebGL2-Hybrid 100K-500K OLAP Stage** | `InteractiveOlapStage.tsx` + `olapBrushPipelineEngine.ts` + `olapHistogramCompute.ts` | Quét chỉ mục không gian CSR 32x32 dưới `<5ms`, phân tầng 64-bin cho **500.000 dòng** (WebGPU WGSL hoặc CPU-Vector `Math.fround`) |
| **Direct Lasso Brush-to-SQL Compiler** | Kéo chọn Box / Freehand Polygon trên biểu đồ -> `compileBrushToSql()` -> chuyển thẳng sang `SqlNotebookPanel` | Tự động biên dịch SQL tham số hóa truy vấn `gold_transactions` kèm chốt chặn AST Read-Only |
| **Parquet Z-Order Pruning & Iceberg Diff** | `parquetIcebergEngine.ts` + `backend/nexus_api/olap_engine.py` đối chiếu `tests/golden_vectors.json` | Cắt tỉa **62.5%** Row Group cho cụm Whale Anomalies (`10 / 16 RG` bỏ qua), tỉ lệ nén cột **4.2534x** (`76.49%` tiết kiệm dung lượng), kiểm toán Iceberg Snapshot `v1 -> v2 -> v3` |
| **Streaming Medallion CDC & Quarantine Gate** | Mô phỏng `Kafka -> Bronze -> Silver -> dbt-test Gate -> Gold + DLQ` cùng `DataQualityContractLab.tsx` | Bảo toàn toán học `Bronze = Silver + Deduped`, `Silver = Gold + DLQ`, duy trì tuyệt đối **0 dòng Gold bị hỏng** kể cả khi tiêm Schema Drift |
| **In-Browser DuckDB-WASM + Arrow IPC** | `duckdbEngine.ts` chạy trong Web Worker tự lưu trữ (`?url` bundle) + bộ dự phòng `FALLBACK-OLAP` | Sổ tay SQL đa ô (Data Grid, SVG Chart, Pivot Matrix, `EXPLAIN` Plan) hoạt động 100% offline, Zero CDN |
| **Full-Stack FastAPI & MCP Server** | `backend/nexus_api/` (Python 3.12 FastAPI + SQLite `set_authorizer`) & `packages/mcp-lakehouse-server` (Stdio + Streamable HTTP JSON-RPC 2.0) | 9 REST API endpoints + 4 công cụ MCP (`lakehouse_query`, `lakehouse_schema`, `detect_anomalies`, `export_report`) có phân quyền scope & SHA-256 checksum |
| **Offline CRDT Multiplayer & NL-to-SQL** | `CrdtMultiplayerLab.tsx` (`yjs` Y.Doc qua `BroadcastChannel`) + `nlToSqlEngine.ts` (VI/EN) + `AguiCopilotDock.tsx` | Hợp nhất chỉnh sửa SQL khi ngắt mạng không mất dữ liệu & dịch câu hỏi tự nhiên Tiếng Việt/Anh sang SQL |

---

## 3. Thế Giới Sống 3D/Canvas Lakehouse / Living World Command Actors

Ngay bên dưới vùng biểu đồ phân tán 2D trên sân khấu chính (`InteractiveOlapStage.tsx`), động cơ **Wave 18 Living Data Lakehouse Command World** (`lakehouseLivingWorld.ts` + `lakehouseLivingRenderer.ts`) vận hành một trung tâm chỉ huy Lakehouse sống động ở **60 FPS** không cấp phát bộ nhớ trên từng khung hình (zero-allocation):

- **Principal Data Architect (Trạm Trái — `stream_ingest`):** Ngồi tại bàn điều khiển hai màn hình Parquet/Iceberg với chuyển động thở, gật đầu, chớp mắt theo chu kỳ tự nhiên (`computeBlinkOpen`), gõ bàn phím theo nhịp tải pha hoạt động và phát thẻ trạng thái thời gian thực (ví dụ: `CDC +5.4K/s · BRONZE OK`, `SIMD 0.8ms · GOLD VERIFIED`).
- **Holo-Medallion Compaction Pad (Trạm Giữa — `zorder_compact`):** Bệ nén phân vùng hiển thị dòng chuyển đổi `Bronze -> Silver -> Gold`, đón nhận lượt tiếp liệu bổ nhào (dive delivery) từ tàu dữ liệu CDC và phát sóng gợn (ripple pulse) khi nén Parquet Z-Order.
- **ML Anomaly Analyst (Trạm Phải — `anomaly_spike`):** Đứng cầm máy tính bảng phân tích và bút tia laser đo từ xa; khi phát hiện cụm bất thường cá voi (`Z > 2.5`), cánh tay xoay tự động về góc `-2.08 rad` chiếu tia laser khóa trực tiếp vào cụm Whale Anomalies trên đồ thị.
- **3 Tàu Nạp Dữ Liệu CDC (`DataShuttleAgent`):** Di chuyển dọc đường ống Medallion trên cùng, đổi màu khoang hàng theo tầng `Bronze -> Silver -> Gold`; riêng Shuttle #1 thực hiện quỹ đạo đường cong Bezier bổ nhào xuống Compaction Pad trong pha `Stream Ingest`.
- **2 Drone Nén & Cảnh Giới (`CompactionDroneAgent`):** Tự động chuyển đổi 4 đội hình theo pha hoạt cảnh: tuần tra (`patrol`), chiếu tia nén vào bệ & lưới Parquet (`compact`), bay vòng khóa cụm dị thường (`sentinel`), và hộ tống tia quét SIMD xác minh tầng Gold (`verify`).

---

## 4. Giá Trị Kinh Doanh & ROI Kỹ Thuật / Business & Engineering ROI

### Tiếng Việt
- **Giảm thời gian điều tra sự cố (MTTR):** Kéo chọn trực tiếp bằng Lasso -> sinh SQL -> chạy trong DuckDB-WASM rút ngắn chu trình điều tra gian lận voucher/độ trễ thanh toán từ hàng chục phút xuống dưới **10 giây**.
- **Chứng minh chất lượng dữ liệu có thể kiểm toán:** 12 hợp đồng `dbt-test` / Great Expectations tạo trực tiếp tệp `schema.yml` chuẩn dbt v2, giúp nhóm Data Platform kiểm thử Chaos trước khi đưa lên production.
- **Triển khai linh hoạt VPC & Air-Gapped:** Toàn bộ `.wasm` của DuckDB tự lưu trữ cục bộ, không gọi CDN ngoài, đi kèm `Dockerfile`, `nginx.conf` và `docker-compose.yml` (`web` + `api` + `postgres:16-alpine` + `minio`) sẵn sàng đóng gói bàn giao doanh nghiệp.

### English
- **Accelerated Incident MTTR:** Direct Lasso-to-SQL dispatch compresses voucher abuse and latency-spike triage from minutes of manual query drafting into a sub-10-second interactive loop.
- **Auditable Data Trust:** Twelve deterministic `dbt-test` / Great Expectations contracts evaluate chaos scenarios live and export production-ready dbt v2 `schema.yml` manifests.
- **VPC & Air-Gapped Readiness:** Self-hosted DuckDB-WASM assets, strict CSP headers (`nginx.conf`), zero external JS CDN dependencies, and a full `docker-compose.yml` stack (`web`, `api`, `postgres:16-alpine`, `minio`) enable immediate enterprise deployment.
