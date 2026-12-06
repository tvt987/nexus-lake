# 02 — Hướng Dẫn Sử Dụng / Interactive User Guide

> **Mục tiêu / Scope:** Hướng dẫn từng bước thao tác toàn bộ sân khấu OLAP 500K dòng, bộ đạo diễn 4 pha Thế Giới Sống (`Living World`), bộ công cụ Lasso Brush-to-SQL, khối 3D OLAP Cube, kiểm tra Parquet Z-Order / Iceberg Time-Travel và 7 phân hệ làm việc trong **NEXUS LAKE v7.0**.

---

## 1. Điều Khiển Thanh Tiêu Đề & Phím Tắt Toàn Cục / Top Bar & Global Shortcuts

Thanh điều hướng trên cùng (`TopBar.tsx`) gom toàn bộ điều khiển chính vào một hàng duy nhất, không chồng chéo:

- **7 Tab Phân Hệ Làm Việc (`1` - `7`):**
  1. `SQL Notebook` (`1`): Sổ tay SQL đa ô (Data Grid, SVG Chart, Pivot Matrix, `EXPLAIN` Plan) + thanh dịch câu hỏi tự nhiên NL-to-SQL + AG-UI Copilot.
  2. `Data Quality` (`2`): 12 hợp đồng `dbt-test` / Great Expectations, 4 nút tiêm lỗi Chaos, biểu đồ độ tươi 24 giờ và xuất `schema.yml`.
  3. `Schema Lineage` (`3`): Đồ thị SVG Medallion `Bronze -> Silver -> Gold`, phân tích phụ thuộc ngược/xuôi và bảng chi phí Materialized View.
  4. `Ingest & Profiler` (`4`): Kéo thả tệp `.csv` / `.json` cục bộ hoặc nạp nhanh 3 bộ dữ liệu mẫu doanh nghiệp, tự động phân tích kiểu cột & P95.
  5. `Cohorts` (`5`): Bản đồ nhiệt giữ chân khách hàng (Logo Retention %, Net Revenue Retention %, Expansion MRR) theo tháng (`M0-M6`) hoặc tuần (`W0-W6`).
  6. `CRDT Lab` (`6`): Hai phiên bản `Yjs Y.Doc` đồng bộ qua `BroadcastChannel` cho phép ngắt mạng, sửa xung đột SQL song song và hợp nhất lại.
  7. `Architecture` (`7`): Trình thanh tra kiến trúc, hiệu năng bộ nhớ và thông số kỹ thuật hệ thống.
- **Bộ Chọn Quy Mô Dữ Liệu (`100K` / `250K` / `500K`):** Đổi quy mô bộ dữ liệu giao dịch cột cục bộ ngay lập tức.
- **Nút `CDC` (`cdc-stream-toggle`):** Bật/tắt luồng nạp Kafka CDC mô phỏng `+5,000 tx/sec` vào bảng DuckDB-WASM.
- **Nút `Docs & Tech` (`project-docs-launcher`):** Mở Hồ Sơ Kỹ Thuật 4 tài liệu tương tác; tự động phát sự kiện `tvt:pause-bg-webgl` để đưa GPU nền về `0%` khi đọc.
- **Nút `EN / VI` (`L`) & `Theme · Light / Dark`:** Chuyển ngôn ngữ Anh/Việt và đổi tức thì (`0ms`) giữa giao diện sáng **Daylight Paper** (`#F8FAFC`) và tối **Obsidian Lakehouse** (`#090D16`).

### Bảng Phím Tắt Studio / Keyboard Shortcuts (`studioMotion.ts`)

| Phím / Key | Chức Năng (Tiếng Việt) | Action (English) |
| :--- | :--- | :--- |
| `1` - `7` | Chuyển nhanh giữa 7 tab làm việc | Switch across the 7 workspace tabs |
| `Space` | Tạm dừng / Tiếp tục sân khấu OLAP trực tiếp | Pause / Resume live OLAP stage loop |
| `R` | Đặt lại góc camera 3D Cube và xóa vùng chọn Lasso | Reset 3D Cube camera & clear Lasso brush |
| `L` | Đổi ngôn ngữ giao diện EN / VI | Toggle UI language (EN / VI) |
| `Ctrl+K` / `Cmd+K` | Mở bảng lệnh nhanh Command Palette | Open Quick Command Palette |
| `?` | Bật / Tắt bảng chú giải phím tắt | Toggle Studio Shortcuts overlay |
| `Esc` | Đóng mọi hộp thoại / thanh bên / trình đọc Docs | Close active modals, sidebar, or Docs Reader |

---

## 2. Thao Tác 4 Chế Độ Sân Khấu OLAP Chính / Operating the 4 Hero Stage Modes

Sân khấu trung tâm (`InteractiveOlapStage.tsx`) duy trì một `<canvas>` High-DPI duy nhất không bao giờ unmount khi chuyển chế độ:

### Chế Độ 1: `2D Scatter` (Phân Tán 2D — Mặc Định)
1. **Kéo chọn Lasso trực tiếp (Brush-to-SQL):**
   - Chọn công cụ `Box` (khung chữ nhật) hoặc `Lasso` (vẽ đa giác tự do) trên thanh công cụ sân khấu.
   - Kéo chuột trực tiếp lên vùng đồ thị phân tán (`Latency ms` trục ngang `0-1000ms` vs `Revenue USD` trục dọc `$0-$6,500`).
   - Ngay khi thả chuột, chỉ mục không gian CSR 32x32 quét tập điểm trong `<5ms`, tô sáng các điểm đã chọn, cập nhật bảng phân rã 5 khu vực (`APAC-VN`, `APAC-SG`, `NA-WEST`, `NA-EAST`, `EU-CENTRAL`) và tự động sinh câu lệnh SQL tham số hóa ở thanh **Live Brush-to-SQL** bên dưới.
2. **Nút Preset 1-Click:**
   - `Whale Anomalies` (`430-960ms`, `$2,600-$6,450`): Cô lập cụm đơn giá trị cao có độ trễ nghiêm trọng.
   - `Voucher Bots` (`440-810ms`, `$200-$1,750`): Bắt cụm lạm dụng mã khuyến mãi tần suất cao.
   - `Watch Band` (`170-420ms`, `$700-$3,600`): Kiểm tra vùng chuyển tiếp trước khi vi phạm SLA.
3. **Tương tác Cột Phân Tích Phải (trên màn hình `>= 900px`):**
   - Nhấn vào bất kỳ cột nào trong **64-Bin Histogram (500K rows)** để tự động tạo vùng lọc theo dải độ trễ của bin đó.
   - Nhấn vào bất kỳ ô nào trong lưới **4x4 Parquet Z-Order Minimap (`RG-00` .. `RG-15`)** để khóa bộ lọc theo đúng Zone-Map của Row Group đó.
4. **Chạy SQL vừa biên dịch:** Nhấn `Copy SQL` để sao chép hoặc `Run in SQL Editor` để nạp thẳng câu truy vấn vào một ô mới trong Sổ Tay SQL DuckDB-WASM và thực thi ngay.

### Chế Độ 2: `3D Cube View` (Khối 3D OLAP)
- **Xoay quỹ đạo (Orbit):** Giữ chuột trái và kéo để xoay khối 3D chiếu phối cảnh theo 3 trục `Latency (X) x Revenue (Y) x Risk Score (Z)`.
- **Thu phóng an toàn (Rule 12):** Giữ `Ctrl / Cmd / Alt + Cuộn chuột` hoặc dùng nút `+` / `-` trên thanh công cụ (cuộn chuột thường vẫn cuộn trang tự nhiên, không bao giờ khóa scroll).
- **Chọn cụm Beacon 3D:** Nhấn trực tiếp vào 1 trong 4 cụm đèn hiệu 3D hoặc các nút preset cụm trên thanh công cụ để xem chỉ số `POINTS`, `AVG REV`, `P99 LAT` và đồng bộ câu lệnh SQL.
- **Tự động xoay & Đặt lại:** Bật/tắt `Orbit ON / OFF` hoặc nhấn `Reset` (hoặc phím `R`).

### Chế Độ 3: `Parquet Z-Order` (Cụm Z-Order & Iceberg Time-Travel)
- Quan sát trực tiếp trạng thái **16 Parquet Row Groups (`RG-00`..`RG-15`)**: ô màu xanh/vàng là Row Group phải quét (`SCANNED`), ô mờ gạch là Row Group đã được cắt tỉa (`PRUNED`) nhờ Zone-Map `min/max`.
- Nhấn vào từng thẻ Row Group để lọc theo phạm vi của nhóm đó, hoặc thử các nút preset (`Whale Anomalies` cắt tỉa ngay `62.5%` số Row Group).
- Nhấn nút **`Iceberg Diff: v1 -> v2 (+50K)` / `v1 -> v3 (+75K)`** (hoặc click trực tiếp vào thẻ Iceberg bên dưới) để so sánh các tệp Parquet thêm mới, chỉnh sửa, không đổi và chênh lệch số dòng/byte giữa các snapshot Apache Iceberg.
- Nhấn **`Z-Score >= 2.5` / `2.0`** để kích hoạt lại bộ tính toán 500K-row Histogram theo ngưỡng phát hiện dị thường mới.

### Chế Độ 4: `Medallion CDC` (Luồng Dữ Liệu Medallion)
- Nhấn vào từng trạm (`Kafka`, `Bronze`, `Silver`, `dbt Gate`, `DLQ`, `Gold`) trên canvas để kiểm tra luồng dữ liệu.
- Nhấn **`Surge CDC`** ở thanh trên sân khấu để tăng tốc luồng Kafka lên chế độ `SURGE` (`> +10K rows/sec`) và quan sát các điểm live mới đổ vào đồ thị.
- Nhấn **`Inject Drift`** để tiêm dữ liệu sai lược đồ: cổng `dbt-test` lập tức chuyển sang trạng thái `INTERCEPTING_DRIFT`, chuyển hướng 100% bản ghi lỗi sang hàng đợi cách ly **DLQ** và giữ cột **GOLD CORRUPT = 0**.

---

## 3. Điều Khiển 4 Pha Đạo Diễn Thế Giới Sống / Living World Activity Director

Thanh **Live Choreography** (`living-director-bar`) nằm ngay dưới sân khấu canvas cho phép bạn kiểm soát kịch bản hoạt động của toàn bộ trung tâm điều khiển Lakehouse (nhân vật, tàu dữ liệu CDC và drone):

| Pha / Phase | Ký Hiệu & Thời Lượng | Diễn Biến Trên Sân Khấu / Stage Choreography | Cách Kích Hoạt Nhanh / Quick Trigger |
| :--- | :--- | :--- | :--- |
| **1. Stream Ingest** (`Nạp Luồng CDC`) | Cyan · `7.5s` | 3 tàu CDC chạy tốc độ cao (`1.32x`), Shuttle #1 bổ nhào theo cung Bezier giao kiện Bronze xuống Compaction Pad; Architect gõ nhịp nhanh (`CDC +5.4K/s`). | Nút `Stream Ingest` hoặc click trạm **Architect** bên trái Control Deck |
| **2. Z-Order Compact** (`Nén Z-Order`) | Amber · `7.5s` | 2 Drone tiến vào Compaction Pad và lưới Parquet bật tia nén cường độ cao (`0.92`); đường cong Morton Z-Order phát sáng nối các Row Group. | Nút `Z-Order Compact` hoặc click **Compaction Pad** ở giữa Control Deck |
| **3. Anomaly Spike** (`Đỉnh Dị Thường`) | Rose · `7.5s` | 2 Drone chuyển sang quỹ đạo cảnh giới (`sentinel`) bao quanh cụm Whale Anomalies; ML Analyst xoay tay bật tia laser khóa mục tiêu (`Z > 2.5`). | Nút `Anomaly Spike` hoặc click trạm **ML Analyst** bên phải Control Deck |
| **4. Sub-ms Query** (`Truy Vấn Sub-ms`) | Emerald · `7.5s` | Tia quét vector SIMD màu ngọc lục bảo quét ngang toàn bộ đồ thị cùng 2 Drone hộ tống; cả 2 chuyên gia xác nhận đạt chuẩn (`SIMD 0.8ms · GOLD VERIFIED`). | Nút `Sub-ms Query` trên thanh Choreography |

- **Chế độ Auto-Cycle:** Mặc định `Auto-Cycle: ON` tự động luân chuyển mượt qua đủ 4 pha (mỗi pha `7.5 giây`). Khi bạn chọn thủ công một pha hoặc nhấn trực tiếp vào trạm trên Control Deck, `Auto-Cycle` tự động tắt để giữ cố định pha bạn muốn quan sát; nhấn `Auto-Cycle: OFF` để bật lại vòng tuần hoàn.

---

## 4. Quy Trình Nghiệp Vụ Cốt Lõi Dưới Nếp Gấp / Core Below-the-Fold Workflows

1. **Khám phá danh mục & Tìm kiếm ngữ nghĩa:** Nhấn nút mở rộng ở thanh rail trái `44px` (`sidebar-expand-toggle`) để mở Danh Mục Lakehouse (`272px`), tìm kiếm bảng/truy vấn bằng **128-D Local Vector Search**, hoặc quản lý sổ tay lưu trong **IndexedDB**.
2. **Viết & Chạy SQL Đa Ô:** Trong tab `SQL Notebook`, dùng thanh **NL-to-SQL** (gõ câu hỏi tiếng Việt hoặc tiếng Anh rồi nhấn `Compile & Run`), thêm nhiều ô SQL, chuyển chế độ xem từng ô giữa `Data Grid` (TanStack Virtual), `SVG Chart`, `Pivot Matrix`, và `EXPLAIN Plan`, sau đó xuất kết quả ra **CSV UTF-8 BOM** hoặc **JSON**.
3. **Kiểm thử Chaos & Xuất dbt `schema.yml`:** Mở tab `Data Quality`, kích hoạt các nút Chaos (*Inject 1.8% Null `store_id`*, *Inject Duplicate Voucher Redemptions*, *Simulate 45-Min Kafka CDC Lag*), theo dõi **Overall Data Trust Score** biến thiên và sao chép/tải tệp `schema.yml`.
4. **Nạp tệp CSV/JSON cục bộ:** Mở tab `Ingest & Profiler`, kéo thả tệp `.csv` hoặc `.json` từ máy tính (xử lý 100% cục bộ không gửi ra ngoài) để tự động suy luận kiểu dữ liệu, phát hiện cột null/outlier và truy vấn ngay bằng DuckDB-WASM.
5. **Thử nghiệm đồng bộ Offline CRDT:** Mở tab `CRDT Lab`, nhấn `Sever Network Link (Offline)`, chỉnh sửa SQL đồng thời ở Peer Sài Gòn và Peer San Francisco, rồi nhấn `Reconnect & Sync CRDT` để kiểm chứng hội tụ nhị phân Yjs không xung đột.
