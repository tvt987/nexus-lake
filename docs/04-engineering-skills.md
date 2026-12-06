# 04 — Kỹ Năng Kỹ Thuật Đã Dùng / Engineering Skills Matrix

> **Góc nhìn năng lực / Competency Lens:** Bản đồ chi tiết các kỹ năng **Principal / Solution Architect & Senior Full-Stack Data Engineer** được chứng minh trực tiếp bằng mã nguồn thực thi, kiểm thử tự động và quy chuẩn vận hành trong dự án **NEXUS LAKE v7.0**.

---

## 1. Ma Trận Năng Lực Tổng Hợp / Core Competency Matrix

| Trụ Cột Kỹ Năng / Pillar | Kỹ Thuật Cụ Thể Đã Áp Dụng / Demonstrated Skills | Bằng Chứng Trong Mã Nguồn / Codebase Evidence |
| :--- | :--- | :--- |
| **Kiến Trúc Hệ Thống & Data Platform** | Thiết kế Medallion Lakehouse (`Bronze -> Silver -> Gold + DLQ`), kiểm chứng đồ thị DAG bằng thuật toán **Kahn Topological Sort**, lưu trữ ADR chính thức, đặc tả OpenAPI 3.1, tách biên rõ ràng giữa Frontend Worker, FastAPI Backend và MCP Server | `docs/ADR-001-*.md`, `docs/ADR-002-*.md`, `docs/openapi.yaml`, `backend/nexus_api/lakehouse.py`, `web/src/engines/lineageGraphEngine.ts` |
| **Thuật Toán, Toán Học & Cấu Trúc Dữ Liệu** | Chỉ mục không gian **CSR 32x32**, thuật toán cắt đa giác ray-casting (`queryOlapPolygonLasso`), bộ sinh ngẫu nhiên xác định **SplitMix32 / Mulberry32**, thống kê phân vị P50/P95/P99 & Z-Score chống chia 0, chiếu phối cảnh 3D (`yaw/pitch/zoom`), đường cong **Quadratic Bezier** & hàm giảm chấn mũ (`expDamp`) | `web/src/engines/olapBrushPipelineEngine.ts`, `web/src/engines/parquetIcebergEngine.ts`, `web/src/engines/lakehouseLivingWorld.ts`, `backend/nexus_api/olap_engine.py` |
| **Đồ Họa GPU, WebGPU & Kỹ Thuật Hiệu Năng** | Viết shader **WebGL2 GLSL ES 3.00** và **WebGPU WGSL Compute** (`@workgroup_size(256)`, `atomicAdd`), kiểm chứng tĩnh bố cục bộ nhớ uniform 16-byte/32-byte, mô hình **Structure-of-Arrays (TypedArrays)**, zero-allocation animation loop, phát hiện SwiftShader và kiểm soát `rAF` theo trạng thái hiển thị | `web/src/engine/wgslShaders.ts`, `web/src/engine/wgslContractValidator.ts`, `web/src/engine/olapHistogramCompute.ts`, `web/src/components/InteractiveOlapStage.tsx`, `web/src/engine/studioMotion.ts` |
| **Kỹ Thuật Dữ Liệu & Chất Lượng Dữ Liệu** | Tích hợp **DuckDB-WASM** + **Apache Arrow IPC** trong Web Worker, cắt tỉa **Parquet Z-Order Zone-Map**, **Vectorized Hash-Join**, **Apache Iceberg Snapshot Diff**, động cơ 12 hợp đồng **`dbt-test` / Great Expectations** kèm Chaos Fault Injection & sinh `schema.yml` | `web/src/engine/duckdbEngine.ts`, `web/src/engines/dataQualityEngine.ts`, `backend/nexus_api/quality_contracts.py`, `web/src/engines/ingestionEngine.ts` |
| **Bảo Mật Ứng Dụng & AI Agentic Engineering** | Tuân thủ **OWASP Strict CSP** (loại bỏ `'unsafe-eval'` qua Vite Rollup plugin), tường lửa SQL Read-Only 2 lớp (Lexical AST + SQLite `set_authorizer`), zero XSS (`0 dangerouslySetInnerHTML`), xây dựng **MCP Server JSON-RPC 2.0** (Stdio + Streamable HTTP, Zod schema, RBAC scopes, SHA-256 audit) và **AG-UI Copilot** | `web/vite.config.ts`, `nginx.conf`, `packages/mcp-lakehouse-server/src/mcpServer.ts`, `packages/mcp-lakehouse-server/src/sqlGuardrail.ts`, `web/src/engine/aguiCopilot.ts` |
| **Hệ Thống Phân Tán & Đồng Bộ Trạng Thái** | Đồng bộ cộng tác đa người dùng ngoại tuyến bằng **CRDT (`Yjs Y.Doc`)** qua `BroadcastChannel`, kiểm chứng hội tụ nhị phân không mất dữ liệu khi phân mảnh mạng, lưu bền vững sổ tay cục bộ qua **IndexedDB** | `web/src/engine/crdtCollaboration.ts`, `web/src/components/CrdtMultiplayerLab.tsx`, `web/src/engine/storageIdb.ts` |
| **Kiểm Thử Chéo Ngăn Xếp & CI/CD** | Đối soát đồng nhất toán học **bit-for-bit IEEE-754 float32** giữa TypeScript (`Math.fround`) và Python (`struct.pack("<f")`) qua **Golden Vectors**, kiểm thử đơn vị Vitest + Pytest, Playwright E2E đa thiết bị (`1440x900` & `390x844`), Docker Compose 4 dịch vụ và GitHub Actions CI/CD | `tests/golden_vectors.json`, `web/src/__tests__/goldenVectorsParity.test.ts`, `backend/tests/test_golden_vectors_parity.py`, `docker-compose.yml`, `.github/workflows/ci-and-deploy.yml` |

---

## 2. Phân Tích Chuyên Sâu Các Quyết Định Kiến Trúc Khó / Deep Architectural Decisions

### 1. Đồng Nhất Số Học IEEE-754 Float32 Xuyên Ngăn Xếp (Cross-Stack Parity)
- **Thách thức:** Khi chạy cùng thuật toán gom 64 bin cho 500.000 dòng trên 3 môi trường (WebGPU WGSL `f32`, TypeScript CPU fallback `number` 64-bit, và Python FastAPI `float` 64-bit), sai số làm tròn ở ranh giới bin có thể khiến tổng số lượng tại một số bin lệch nhau 1-2 dòng.
- **Giải pháp đã triển khai:**
  - Ép chuẩn phép toán về **IEEE-754 binary32** đồng nhất: `Math.fround` ở TypeScript (`runOlapHistogramCpu`) và `struct.unpack("<f", struct.pack("<f", val))[0]` ở Python (`olap_engine.py`), cùng PRNG **SplitMix32** thực hiện đúng phép nhân 32-bit không dấu (`Math.imul` vs `& 0xFFFFFFFF`).
  - Khóa cứng toàn bộ 64 bin đầu ra trên 500.000 dòng vào tệp `tests/golden_vectors.json` và chạy kiểm thử tự động ở cả `web/src/__tests__/goldenVectorsParity.test.ts` lẫn `backend/tests/test_golden_vectors_parity.py`.

### 2. Chống Lỗi Tràn Số Âm `u32` & Kiểm Định Tĩnh Shader WGSL Trước Khi Chạy
- **Thách thức:** Trong JavaScript, biểu thức `(-1) >>> 0` tạo ra `4294967295`; nếu truyền thẳng vào uniform buffer của WebGPU sẽ gây lỗi truy cập biên GPU. Tương tự, khai báo `vec3<f32>` sai căn lề 16-byte trong `struct` uniform WGSL sẽ làm sai lệch hoàn toàn dữ liệu trên card đồ họa.
- **Giải pháp đã triển khai:**
  - Viết hàm `clampUint()` kẹp biên hữu hạn TRƯỚC phép dịch bit không dấu và xác minh bằng bộ test biên trong `wgslContract.test.ts`.
  - Xây dựng trình phân tích tĩnh `wgslContractValidator.ts` kiểm tra tự động: căn lề 16-byte của uniform struct, cấm `vec3<f32>` trong uniform, cấm `f64`, cấm vòng lặp `while (true)`, cấm `eval`, và đối chiếu chính xác từng `@group`/`@binding` cùng `@workgroup_size(256)`.

### 3. Kiến Trúc Strict CSP Không Đánh Đổi Tính Năng Cột Apache Arrow
- **Thách thức:** `apache-arrow` bản gốc gọi `new Function(...)` trong `builder/valid.mjs` để tạo hàm kiểm tra giá trị null, khiến ứng dụng bị chặn ngay lập tức nếu bật `Content-Security-Policy` chuẩn doanh nghiệp không có `'unsafe-eval'`.
- **Giải pháp đã triển khai:**
  - Thay vì hạ cấp bảo mật CSP, dự án cài một Vite build plugin tùy chỉnh (`cspSafeApacheArrowPlugin` trong `web/vite.config.ts`, ghi nhận trong `ADR-001`) thay thế duy nhất module `valid.mjs` bằng hàm closure `Set` + xử lý `NaN` ở bước biên dịch. Kết quả: vẫn dùng đầy đủ sức mạnh Arrow IPC nhị phân mà đạt **0 vi phạm CSP**.

### 4. Thiết Kế UI/UX Tối Ưu Tốc Độ Tải & Kỷ Luật Không Chồng Lấn
- **Tối ưu T=0:** Tách Rollup `manualChunks` theo tầng (`react`, `icons`, `olap-hero`, `workbench-deep`, `project-docs`, `vendor-duckdb`, `vendor-arrow`, `vendor-table`) kết hợp trì hoãn `+220ms` cho phần dưới nếp gấp và tải theo yêu cầu (`React.lazy`) cho trình đọc tài liệu.
- **Tương tác cuộn tự nhiên (Rule 12):** Không tạo bẫy cuộn `overflow-y-auto` lồng nhau ở bố cục trang chính; cuộn chuột trên sân khấu 3D chỉ zoom khi giữ phím bổ trợ (`Ctrl/Cmd/Alt + Scroll`), đảm bảo trải nghiệm cuộn mượt trên cả desktop và di động.
- **Trình đọc tài liệu React JSX thuần túy:** Phân tích Markdown trực tiếp sang cây JSX (headings, lists, tables, fenced code, inline styles, TOC jump, Copy Markdown), không kéo thêm thư viện ngoài và không sử dụng `dangerouslySetInnerHTML`.

---

## 3. Tiêu Chuẩn Kiểm Chứng & Kỷ Luật Chất Lượng / Verification Rigor

Dự án áp dụng nguyên tắc **Zero-Proxy Verification** — mọi chức năng chỉ được xem là hoàn tất khi vượt qua đồng thời 4 cổng kiểm định tự động:

1. **Cổng 1 — Unit & Contract Tests (Frontend + MCP):**
   - `web/`: Hơn 20 bộ kiểm thử Vitest bao phủ OLAP spatial index, Brush-to-SQL AST guard, WGSL kernel contracts, Golden Vectors parity, Parquet/Iceberg, Data Quality, Medallion Lineage DAG, CRDT convergence, Living World 4 pha và bộ kiểm thử tài liệu `projectDocs.test.ts`.
   - `packages/mcp-lakehouse-server/`: 3 bộ Vitest kiểm thử SQL AST guard, JSON-RPC 2.0 và Streamable HTTP server.
2. **Cổng 2 — Backend Integration & Security Tests:**
   - `backend/tests/`: Pytest kiểm thử đầy đủ API FastAPI, tấn công SQL injection (`DROP`, `ATTACH`, `PRAGMA`, stacked `;`), bộ lập hồ sơ CSV, 12 hợp đồng chất lượng và đối soát Golden Vectors.
3. **Cổng 3 — Strict TypeScript & Production Bundle Build:**
   - `tsc -b && vite build` yêu cầu `0` lỗi biên dịch, `0` biến thừa (`noUnusedLocals`, `noUnusedParameters`) và kiểm soát kích thước chunk.
4. **Cổng 4 — Visual & Runtime E2E QA (Playwright Desktop `1440x900` + Mobile `390x844`):**
   - Kiểm tra trực tiếp trên bản build thực tế (`dist/`) dưới trình kết xuất SwiftShader: `0` lỗi console/pageerror, `0px` tràn ngang (horizontal overflow) ở cả desktop lẫn mobile, xác minh hoạt động của bộ chuyển tab và kiểm tra bằng mắt trực tiếp ảnh chụp màn hình.
