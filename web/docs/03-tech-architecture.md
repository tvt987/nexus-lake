# 03 — Công Nghệ Bên Trong / Tech Stack & Architecture

> **Phạm vi / Scope:** Bóc tách chính xác từng phiên bản công nghệ, kiến trúc phân rã module, động cơ đồ họa/tính toán 60 FPS, cơ chế tương thích SwiftShader, bảo mật OWASP Strict CSP và hệ sinh thái Backend + MCP trong kho mã nguồn `nexus-lake`.

---

## 1. Bảng Công Nghệ Chính Xác / Exact Technology Stack

### Frontend Studio (`web/package.json` — `nexus-lake-web@6.0.0`)

| Thành Phần / Layer | Thư Viện / Công Cụ | Phiên Bản Thực Tế | Vai Trò Kiến Trúc / Architectural Role |
| :--- | :--- | :--- | :--- |
| **UI Runtime** | `react`, `react-dom` | `^19.0.0` | Giao diện phân rã lazy-loaded, `createPortal` cho modal/docs |
| **Ngôn ngữ & Build** | `typescript`, `vite`, `@vitejs/plugin-react` | `^5.7.3`, `^6.1.0`, `^4.3.4` | Strict TS (`ES2022`), Rollup `manualChunks`, compile-time AST transform |
| **Styling** | `tailwindcss`, `@tailwindcss/vite` | `^4.0.6` | Design tokens CSS variables cho Daylight Paper (`light`) & Obsidian (`dark`) |
| **In-Browser OLAP** | `@duckdb/duckdb-wasm`, `apache-arrow` | `^1.29.0`, `^17.0.0` | Truy vấn SQL cột chạy trong Web Worker, nạp dữ liệu nhị phân Arrow IPC |
| **Bảng & Ảo Hóa** | `@tanstack/react-table`, `@tanstack/react-virtual` | `^8.21.2`, `^3.13.0` | Kết xuất hàng trăm nghìn dòng kết quả SQL không nghẽn DOM |
| **CRDT Đồng Bộ** | `yjs` | `^13.6.24` | Đồng bộ đa bản sao ngoại tuyến (`Y.Doc` + `BroadcastChannel`) |
| **Biểu Tượng** | `lucide-react` | `^0.475.0` | Vector SVG sạch, thay thế hoàn toàn UI emoji |
| **Kiểm Thử** | `vitest`, `jsdom` | `^3.0.6`, `^26.0.0` | Kiểm thử đơn vị, hợp đồng WGSL, đối soát Golden Vectors |

### Backend API & MCP & Hạ Tầng (`backend/`, `packages/`, root)

| Thành Phần / Service | Công Nghệ & Phiên Bản | Vị Trí Mã Nguồn | Chức Năng Thực Tế |
| :--- | :--- | :--- | :--- |
| **Analytical REST API** | Python 3.12, `fastapi >=0.115.0`, `uvicorn[standard] >=0.32.0`, `pydantic >=2.9.0` | `backend/nexus_api/` | 9 endpoints: `/health`, `/api/v1/catalog/lineage`, `/catalog/refresh`, `/sql/execute`, `/ingest/profile-csv`, `/quality/evaluate-contracts`, `/olap/parquet-pruning`, `/olap/histogram-500k`, `/olap/iceberg-diff` |
| **Backend Tests** | `pytest >=8.3.0`, `httpx >=0.27.0` | `backend/tests/` | Kiểm thử SQLi guard, CSV profiler, Quality contracts & Golden Vector parity |
| **MCP Lakehouse Server** | Node.js 22, TypeScript `^5.7.3`, `zod ^3.24.2` | `packages/mcp-lakehouse-server/` | Máy chủ JSON-RPC 2.0 độc lập hỗ trợ cả `stdio` và Streamable HTTP với 4 công cụ có RBAC scope |
| **Production Stack** | `nginx` (`nginx.conf`), `postgres:16-alpine`, `minio/minio` | `docker-compose.yml`, `Dockerfile` | Reverse proxy `/api/*`, MIME `application/wasm`, bộ đệm cache 1 năm cho `/assets/` |

---

## 2. Kiến Trúc Tổng Thể & Phân Tách Chunk / Modular Architecture & Code Splitting

```text
+-----------------------------------------------------------------------------+
| nexus-lake/web (React 19 + Vite 6 + Strict CSP)                             |
|                                                                             |
|  [T=0 Eager Shell <= 4 chunks]                                              |
|    index.js + react.js + icons.js + olap-hero.js                            |
|      - TopBar.tsx (Single-row nav, Scale, CDC, Docs Launcher, Theme/Locale) |
|      - InteractiveOlapStage.tsx (WebGL2-Hybrid 100K/500K + Living World)    |
|                                                                             |
|  [T+220ms Deferred Chunk: workbench-deep.js + vendor-duckdb/arrow/table]    |
|    - WorkbenchDeepDeck.tsx -> SQL Notebook, Data Quality, Lineage ERD,      |
|      Ingest Profiler, Cohorts, CRDT Lab, AG-UI Copilot, Architecture        |
|                                                                             |
|  [On-Demand Lazy Chunk: project-docs.js]                                    |
|    - ProjectDocsDrawer.tsx + 4 standalone docs/*.md?raw                     |
+-----------------------------------------------------------------------------+
           | HTTP /api/v1/* (Nginx Proxy)         | JSON-RPC 2.0 (Stdio/HTTP)
           v                                      v
+-------------------------------------+   +-----------------------------------+
| backend/nexus_api (FastAPI v5.0.0)  |   | packages/mcp-lakehouse-server     |
|  - lakehouse.py (SQLite authorizer) |   |  - mcpServer.ts (Zod + scopes)    |
|  - olap_engine.py (IEEE-754 mirror) |   |  - sqlGuardrail.ts (AST guard)    |
|  - quality_contracts.py (12 rules)  |   |  - datasetEngine.ts (SHA-256)     |
+-------------------------------------+   +-----------------------------------+
```

### Quy Tắc Tải Nhanh T=0 (Rule 5 & Rollup `manualChunks`)
Trong `web/vite.config.ts` và `web/src/App.tsx`:
- Sân khấu chính (`InteractiveOlapStage` + `olapBrushPipelineEngine` + `parquetIcebergEngine` + `lakehouseLivingWorld` + `lakehouseLivingRenderer` + `olapHistogramCompute` + `wgslShaders`) được đóng gói riêng vào chunk `olap-hero`.
- Toàn bộ bàn làm việc phía dưới nếp gấp (`WorkbenchDeepDeck` và các phòng lab phụ) được trì hoãn `+220ms` (`deepReady`) hoặc nạp ngay khi người dùng tương tác, giúp lần tải đầu giữ gọn số lượng chunk tối ưu.
- Trình đọc tài liệu (`ProjectDocsDrawer.tsx` cùng 4 tệp `docs/*.md?raw`) được tách vào chunk `project-docs` và chỉ tải theo yêu cầu (`React.lazy` + mount có điều kiện khi `docsOpen === true`), không làm tăng dung lượng tải ban đầu dù chỉ 1 byte.

---

## 3. Các Động Cơ Tính Toán & Kết Xuất Thực Tế / Real Engines Inside

### A. Chỉ Mục Không Gian CSR 32x32 & Brush-to-SQL (`olapBrushPipelineEngine.ts`)
- Tổng hợp định tính (deterministic via `mulberry32`) 100.000 - 250.000 điểm giao dịch vào các mảng phẳng Structure-of-Arrays (`Float32Array` cho `revenueUsd`, `latencyMs`, `riskScore`, `normX/Y/Z`; `Uint8Array` cho `regionIdx`, `tierIdx`, `isAnomaly`, `selectedMask`) kèm vùng đệm vòng `OLAP_STREAM_RESERVE = 32,000` cho bản ghi CDC trực tiếp (không gây tràn bộ nhớ).
- Xây dựng chỉ mục lưới không gian **Compressed Sparse Row (CSR) 32x32** (`bucketOffsets: Int32Array`, `bucketPointIndices: Int32Array`) giúp truy vấn khung Lasso hình chữ nhật và đa giác tự do đạt độ khớp 100% với quét tuyến tính trong thời gian `<5ms`.
- `compileBrushToSql()` chỉ chấp nhận vùng từ danh sách trắng (`OLAP_REGIONS`) và đưa toàn bộ SQL qua bộ kiểm tra AST chỉ đọc (`validateOlapReadOnlySql`) trước khi trả về.

### B. Tính Toán Song Tầng WebGPU WGSL & CPU-Vector 500K Dòng (`olapHistogramCompute.ts` & `wgslShaders.ts`)
- Định nghĩa 2 compute kernel WGSL được kiểm chứng tĩnh bằng `wgslContractValidator.ts`:
  1. `ANOMALY_COMPUTE_WGSL` (`@workgroup_size(256)`, `FilterUniforms` 32 byte, 4 bindings).
  2. `NEXUS_OLAP_BIN_WGSL` (`@workgroup_size(256)`, `OlapBinUniforms` 16 byte, 3 bindings, `atomicAdd(&bins[clamped], 1u)`, bảo vệ chia 0 với `u.binCount == 0u`).
- Chạy hoàn toàn theo sự kiện (event-driven), **không bao giờ gọi bên trong `requestAnimationFrame`**.
- Tự động khử `NaN`/`+-Infinity` (`sanitizeFiniteFloat32Rows`), chặn bẫy tràn số nguyên âm sang `u32` bằng cách kẹp biên TRƯỚC phép dịch bit (`clampUint`), và dự phòng mượt sang `runOlapHistogramCpu` sử dụng `Math.fround` khớp từng bit với `struct.unpack("<f", struct.pack("<f", val))` bên Python (`backend/nexus_api/olap_engine.py`).

### C. Parquet Z-Order Pruning, Hash-Join & Iceberg Diff (`parquetIcebergEngine.ts`)
- Đánh giá cắt tỉa 16 Parquet Row Groups (`RG-00`..`RG-15`, tổng 500.000 dòng) bằng điều kiện rời nhau trên Zone-Map `[minLatencyMs..maxLatencyMs]` và `[minRevenueUsd..maxRevenueUsd]`.
- Tính tỷ lệ nén cột thực tế trên 6 cột (`ZSTD_DICT`, `RLE_DELTA`, `PLAIN_ZSTD`, `BITPACKED`) đạt `4.2534x` (`76.49%` tiết kiệm dung lượng).
- So sánh manifest Apache Iceberg (`v1 -> v2 -> v3`) xác định chính xác danh sách tệp thêm, xóa, sửa đổi, giữ nguyên và chênh lệch dòng/byte. Toàn bộ kết quả được khóa chéo giữa Frontend Vitest và Backend Pytest thông qua tệp `tests/golden_vectors.json`.

### D. DuckDB-WASM Web Worker & Apache Arrow IPC (`duckdbEngine.ts`)
- Nhập tĩnh các tệp `.wasm` và `.worker.js` bằng Vite `?url` (xem `docs/ADR-001-DuckDB-WASM-Worker-Isolation.md`), truyền dữ liệu cột qua luồng nhị phân Arrow IPC (`tableToIPC -> insertArrowFromIPCStream`) thay vì chuỗi CSV, giúp tăng tốc nạp trên `6x` và chạy 100% không phụ thuộc CDN ngoài.

---

## 4. Chiến Lược 60 FPS & Chống Giật SwiftShader / 60 FPS & SwiftShader Anti-Lag Strategy

Sân khấu kết xuất kết hợp một offscreen **WebGL2 GLSL ES 3.00** scatter shader (`HERO_WEBGL2_VS` / `HERO_WEBGL2_FS`) với lớp **Canvas2D High-DPI** (`InteractiveOlapStage.tsx` + `lakehouseLivingRenderer.ts`) theo bộ kỷ luật chống lag nghiêm ngặt:

1. **0 PointLights / 0 Shadow Maps / 0 `shadowBlur` Spam:** Toàn bộ hình khối 3D OLAP Cube và nhân vật Living World sử dụng phép chiếu phối cảnh toán học nhẹ (`project3dCubePoint`) và gradient phẳng đã tiền tính, tuyệt đối không dùng nguồn sáng điểm động hay đổ bóng mờ nặng GPU trên mỗi frame.
2. **Không `backdrop-filter`:** Mọi HUD pill, hộp thoại modal và trình đọc Docs dùng nền bán trong suốt phẳng (`bg-slate-950/75`, `bg-white/95`), tránh hoàn toàn nút thắt tổng hợp (compositor stall) trên trình kết xuất phần mềm SwiftShader/llvmpipe.
3. **Zero-Allocation Frame Loop & Software GPU Detection:** `detectSoftwareWebGl()` phát hiện SwiftShader/Mesa/llvmpipe để phân tầng hiển thị (`balanced-swiftshader` vs `high-gpu`). `stepLivingWorld()` cập nhật toàn bộ 3 tàu CDC, 2 drone, 8 sóng ripple và động học 2 nhân vật ngay tại chỗ (in-place mutation), 0 cấp phát đối tượng mới mỗi frame, kẹp `dt <= 0.05s` (`MAX_FRAME_DT_SEC`).
4. **Ngắt Hoàn Toàn Vòng Lặp Khi Ẩn Hoặc Đọc Tài Liệu (`0% GPU`):** Hàm `shouldRunRafLoop(isDocumentHidden, isStageVisible, isUserPaused, isExternalBgPaused)` kết hợp `document.visibilitychange`, `IntersectionObserver`, nút Pause (`Space`) và sự kiện tùy chỉnh `tvt:pause-bg-webgl`. Khi người dùng mở **Docs Reader**, vòng lặp `requestAnimationFrame` hủy ngay lập tức.
5. **Đồng Hồ Đo Hiệu Năng Thống Nhất Bỏ Qua Warmup (Rule 14):** `createUnifiedPerfClock({ skipFirstN: 3 })` bỏ qua 3 khung hình biên dịch shader lạnh đầu tiên, làm mượt EMA thời gian CPU và tính đồng nhất `FPS` lẫn `ms` từ cùng một mẫu (trần tối đa `60 FPS`, cập nhật DOM mỗi `500ms` qua ref trực tiếp không gọi `setState`).
6. **Chính Sách Khởi Tạo WebGL Sạch:** Khởi tạo WebGL2 với `preserveDrawingBuffer: false`, giải phóng đầy đủ VAO, VBO, Shader Program trong cleanup unmount.

---

## 5. Bảo Mật OWASP Strict CSP & Tường Lửa SQL 2 Lớp / Security & Strict CSP

- **Strict Content-Security-Policy** (đồng nhất trong `web/index.html` và `nginx.conf`):
  ```text
  default-src 'self';
  script-src 'self' 'wasm-unsafe-eval' blob:;
  style-src 'self' 'unsafe-inline';
  font-src 'self' data:;
  img-src 'self' data: blob: https://img.vietqr.io;
  connect-src 'self' data: blob:;
  worker-src 'self' blob:;
  object-src 'none';
  base-uri 'self';
  ```
- **Loại bỏ `'unsafe-eval'` triệt để bằng Vite Plugin:** `cspSafeApacheArrowPlugin()` trong `web/vite.config.ts` viết lại `apache-arrow/builder/valid.mjs` ngay lúc biên dịch, thay thế `new Function(...)` bằng closure `Set` thuần JS.
- **Zero XSS Sink:** Tuyệt đối không sử dụng `dangerouslySetInnerHTML`, `innerHTML`, hay `eval` ở bất kỳ thành phần nào — bao gồm cả trình đọc Markdown `ProjectDocsDrawer.tsx` (kết xuất 100% bằng cây phần tử React JSX và chỉ cho phép giao thức liên kết an toàn `https://`, `http://`, `#`).
- **Tường Lửa SQL Read-Only 2 Lớp (ADR-002):**
  - *Lớp 1 (Frontend, Backend & MCP):* Bộ phân tách từ vựng loại bỏ chú thích `--` / `/* */`, ẩn chuỗi ký tự để tránh dương tính giả, chặn đa lệnh `;` và khóa mọi từ khóa DDL/DML/I/O (`DROP`, `DELETE`, `UPDATE`, `INSERT`, `ALTER`, `ATTACH`, `PRAGMA`, `COPY`, `LOAD_EXTENSION`).
  - *Lớp 2 (Backend SQLite C-Engine Sandbox):* `conn.set_authorizer(_sqlite_readonly_authorizer)` chặn tận máy ảo C mọi opcode ghi/đính kèm/tải tiện ích, giới hạn cứng `max_rows <= 1000`.
