# ADD_UI.md — Quyết định tích hợp giao diện After-Sales & Feedback Service (Service 5)

Tài liệu này ghi nhận chi tiết toàn bộ các quyết định bổ sung, chỉnh sửa và loại bỏ trên giao diện (`apps/stepstyle-app`) khi tích hợp `services/user-services/after-sales-service` (cổng `8005`) vào hệ thống StepStyle.

---

## 1. Nguyên tắc cô lập dịch vụ & cơ sở dữ liệu

- **Chỉ tích hợp đúng service `after-sales-service` (`http://localhost:8005/api/v1`)**:
  - Tạo module client riêng `apps/stepstyle-app/src/services/afterSalesService.js` chỉ gọi các endpoint thuộc `after-sales-service`.
  - Các trang/component mới (`Rating.jsx`, `AfterSales.jsx`, `admin/AfterSales.jsx`) **tuyệt đối không gọi sang các microservice khác** (`auth-services`, `order-services`, `loyalty-services`, `catalog_search_service`, `admin-services/*`).
  - Khi người dùng đi từ trang `Order.jsx` (vốn đã tải đơn hàng của chính họ) sang `/rating` hoặc `/after-sales`, ngữ cảnh nhẹ (`ma_nguoi_dung`, danh sách đơn và sản phẩm trong đơn) được truyền qua `location.state` và lưu tạm trong `sessionStorage` theo từng tài khoản đăng nhập để không phát sinh thêm kết nối sang service khác.
- **Chỉ sử dụng đúng 2 bảng thuộc `after-sales-service` trong `stepstyle_db`**:
  - `danhgia` (`ma_danh_gia`, `ma_nguoi_dung`, `ma_san_pham`, `ma_don_hang`, `so_sao`, `noi_dung`, `ngay_tao`, `ngay_cap_nhat`).
  - `yeucauhaumai` (`ma_yeu_cau`, `ma_nguoi_dung`, `ma_don_hang`, `ma_bien_the`, `ma_bien_the_moi`, `loai_yeu_cau`, `ly_do`, `trang_thai`, `phan_hoi_nhan_vien`, `ngay_tao`, `ngay_cap_nhat`).
  - Không thêm/sửa bất kỳ bảng nào khác trong database và không sửa code của bất kỳ backend service nào khác.

---

## 2. Điều chỉnh kỹ thuật bắt buộc trong `after-sales-service`

| Vấn đề phát hiện | Quyết định xử lý | File thay đổi |
| :--- | :--- | :--- |
| `after-sales-service` đã khai báo biến môi trường `CORS_ORIGINS` trong `.env.example` và `docker-compose.yml`, nhưng chưa đăng ký CORS middleware trong Django `settings.py` nên trình duyệt bị chặn CORS khi gọi từ frontend (`localhost:5173` / `5174`). | Thêm middleware thuần Django `CorsMiddleware` (không cài thêm thư viện ngoài, không nối service khác) đọc `CORS_ORIGINS`, hỗ trợ preflight `OPTIONS` và các header `X-User-Id`, `X-User-Role`. | `services/user-services/after-sales-service/src/config/middleware.py`, `src/config/settings.py` |

---

## 3. Các phần THỪA trên giao diện cũ đã loại bỏ

| Màn hình cũ | Thành phần thừa | Lý do loại bỏ |
| :--- | :--- | :--- |
| `apps/stepstyle-app/src/pages/Rating.jsx` | Ô tải ảnh đánh giá (`<input type="file" id="upload-image" name="images" />`). | Bảng `danhgia` và API `POST/PUT /api/v1/reviews` của `after-sales-service` **không có cột lưu ảnh**; giữ lại ô upload sẽ đánh lừa người dùng vì ảnh không bao giờ được gửi hay lưu xuống DB. |
| `apps/stepstyle-app/src/pages/Rating.jsx` | Dữ liệu tĩnh hardcode (`5.0`, ảnh Unsplash cố định, thanh 5 sao `100%`, các mức 4–1 sao `0%`, SVG sao tĩnh không click được và trùng `id="star"`). | Thay toàn bộ bằng dữ liệu thật từ `GET /api/v1/reviews/summary` và component `<StarRating />` tương tác 1–5 sao. |
| `apps/stepstyle-app/src/pages/Product-Detail.jsx` | Nút lọc **`Có ảnh`** ở thanh lọc đánh giá. | Không có cột ảnh trong bảng `danhgia` và API `GET /api/v1/reviews` không hỗ trợ lọc theo ảnh. |
| `apps/stepstyle-app/src/pages/Product-Detail.jsx` | Điểm đánh giá hardcode `4.8` dưới tên sản phẩm và 1 đánh giá giả tĩnh (*"2 years ago — Nguyễn Văn A"*), cùng option sắp xếp bị đặt nhầm value `price_desc` / `price_asc`. | Thay bằng điểm trung bình & số lượng đánh giá thật từ `GET /api/v1/reviews/summary` và danh sách đánh giá thật từ `GET /api/v1/reviews`; chuẩn hóa option sắp xếp thành `newest` / `highest` / `lowest`. |
| Giao diện quản trị Admin (quyết định không thêm) | Nút kiểm duyệt trạng thái đánh giá (`APPROVED` / `HIDDEN`) và nút Admin sửa/xóa đánh giá. | Tuân thủ đúng **DEC-13** (chỉ chính chủ được `PUT`/`DELETE` đánh giá, kể cả `ADMIN` bị trả `403`) và **DEC-14** (bảng `danhgia` đã loại bỏ hoàn toàn cột `trang_thai` và luồng kiểm duyệt). |

---

## 4. Các phần THIẾU trên giao diện đã bổ sung mới

### 4.1. Module API Client & Component dùng chung
- **`apps/stepstyle-app/src/services/afterSalesService.js`**:
  - Bọc trọn vẹn 100% endpoint `/api/v1/reviews*` và `/api/v1/requests*` kèm header `X-User-Id` / `X-User-Role`, bộ chuẩn hóa thông báo lỗi tiếng Việt (`afterSalesErrorMessage`), metadata cho `loai_yeu_cau` (`EXCHANGE`, `RETURN`, `SUPPORT`), `trang_thai` (`PENDING`, `APPROVED`, `REJECTED`, `COMPLETED`, `CANCELLED`), và state machine `ADMIN_NEXT_STATUSES`.
- **`apps/stepstyle-app/src/components/aftersales/StarRating.jsx`**:
  - Component hiển thị và chọn số sao (1–5) tương tác kèm nhãn mức độ hài lòng, dùng thống nhất ở cả User và Admin UI.

### 4.2. Hoàn thiện trang Đánh giá (`apps/stepstyle-app/src/pages/Rating.jsx` — `/rating`)
- Hỗ trợ chuyển đổi giữa nhiều sản phẩm trong cùng một đơn hàng đã giao (`DELIVERED`) khi đi từ `/order`, đồng thời hiển thị badge **Đã đánh giá X★** / **Chưa đánh giá**.
- Tự động phát hiện nếu `(ma_don_hang, ma_san_pham)` đã có đánh giá của chính chủ để chuyển sang chế độ **Chỉnh sửa (`PUT /api/v1/reviews/{id}`)** và cho phép **Xóa đánh giá (`DELETE /api/v1/reviews/{id}`)** thay vì để người dùng gửi trùng bị `409 Conflict`.
- Bổ sung biểu đồ phân bổ 5 → 1 sao thật (`rating_breakdown`) có thể bấm để lọc danh sách đánh giá bên dưới.
- Bổ sung khối nhập thủ công `ma_nguoi_dung`, `ma_don_hang`, `ma_san_pham` kèm nút quay lại `/order` khi người dùng truy cập trực tiếp `/rating` không đi qua trang Đơn hàng.
- Thêm nút chuyển nhanh sang `/after-sales` nếu khách cần đổi size / trả hàng / hỗ trợ cho đơn đó.

### 4.3. Hoàn thiện khu vực Đánh giá trên Chi tiết sản phẩm (`apps/stepstyle-app/src/pages/Product-Detail.jsx` — `/detail/:id`)
- Hiển thị điểm trung bình (`avg_rating`), tổng số đánh giá (`review_count`), và khung phân bổ 5 → 1 sao thật từ `GET /api/v1/reviews/summary?ma_san_pham={id}`.
- Bổ sung tùy chọn **"Tất cả số sao"** vào bộ lọc sao (bản cũ thiếu, bị ép mặc định `5 sao`), tìm kiếm theo từ khóa/mã đơn, sắp xếp mới nhất / sao cao nhất / sao thấp nhất.
- Cho phép chính chủ (khớp `ma_nguoi_dung` trong phiên) **sửa** (`PUT`) hoặc **xóa** (`DELETE`) đánh giá của chính mình trực tiếp trên trang chi tiết sản phẩm.
- Bổ sung nút dẫn **"Viết đánh giá từ Đơn hàng của tôi"** (`/order`) để phù hợp quy tắc xác minh đơn `DELIVERED`.

### 4.4. Bổ sung mới hoàn toàn trang Hậu mãi & Đổi trả cho khách hàng (`apps/stepstyle-app/src/pages/AfterSales.jsx` — `/after-sales`)
Hệ thống trước đây **chưa có bất kỳ màn hình nào** cho luồng `yeucauhaumai`. Đã tạo mới trang `/after-sales` gồm 2 tab:
1. **Tab `Yêu cầu hậu mãi`**:
   - **Form tạo yêu cầu (`POST /api/v1/requests`)**: chọn `loai_yeu_cau` (`EXCHANGE`, `RETURN`, `SUPPORT`), chọn đơn hàng (`ma_don_hang`) & biến thể trong đơn (`ma_bien_the`), ô nhập `ma_bien_the_moi` **chỉ hiển thị khi chọn `EXCHANGE`** (tự động reset về `null` nếu đổi sang `RETURN`/`SUPPORT`, kiểm tra khác `ma_bien_the`), nhập `ly_do`.
   - **Danh sách yêu cầu của tôi (`GET /api/v1/requests?ma_nguoi_dung=...`)**: lọc theo loại và trạng thái, hiển thị nổi bật hộp **Phản hồi từ Quản trị viên (`phan_hoi_nhan_vien`)**.
   - **Thao tác theo đúng state machine**:
     - **Chỉnh sửa (`PUT /api/v1/requests/{id}`)** qua modal khi `trang_thai === 'PENDING'`.
     - **Hủy yêu cầu (`POST /api/v1/requests/{id}/cancel`)** khi `trang_thai === 'PENDING'`.
     - **Xóa (`DELETE /api/v1/requests/{id}`)** khi `trang_thai === 'PENDING'` hoặc `'CANCELLED'`.
2. **Tab `Đánh giá của tôi`**:
   - Liệt kê tất cả đánh giá của chính người dùng (`GET /api/v1/reviews?ma_nguoi_dung=...`), lọc theo số sao, cho phép sửa (`PUT`) và xóa (`DELETE`) nhanh.

### 4.5. Tích hợp điểm vào từ Đơn hàng & Thanh điều hướng (`Order.jsx`, `NavBar.jsx`, `App.jsx`)
- **`Order.jsx`**:
  - Gọi `afterSalesService` để hiển thị trạng thái đã đánh giá (`Đã đánh giá X★`) trên từng sản phẩm của đơn `DELIVERED` và badge trạng thái yêu cầu hậu mãi mới nhất ngay trên tiêu đề đơn hàng.
  - Bổ sung nút **`Đổi / Trả`** cạnh từng sản phẩm của đơn `DELIVERED` và nút **`Yêu cầu đổi / trả hàng`** ở cuối đơn `DELIVERED`.
  - Bổ sung nút **`Yêu cầu hỗ trợ`** (`SUPPORT`) cho các đơn `PENDING`, `PROCESSING`, `SHIPPED` (đúng quy tắc **DEC-03**: `SUPPORT` không yêu cầu `DELIVERED`).
  - Bổ sung nút **`Hậu mãi & Đổi trả`** (kèm số lượng yêu cầu) ở đầu trang `/order`.
- **`NavBar.jsx` & `App.jsx`**:
  - Đăng ký route `/after-sales` trong `App.jsx`.
  - Thêm mục **"Hậu mãi & Đổi trả"** trong menu tài khoản desktop & mobile drawer của `NavBar.jsx`; tự động xóa ngữ cảnh hậu mãi tạm trong `sessionStorage` khi đăng xuất.

### 4.6. Bổ sung mới hoàn toàn tab Quản trị Hậu mãi & Đánh giá (`apps/stepstyle-app/src/pages/admin/AfterSales.jsx` + `Admin.jsx`)
Admin Hub trước đây **chưa có giao diện** để gọi endpoint `PUT /api/v1/requests/{id}/process` (`X-User-Role: ADMIN`). Đã bổ sung tab **`Hậu mãi & Đánh giá`** vào sidebar `Admin.jsx`:
1. **Mục `Yêu cầu hậu mãi`**:
   - 5 thẻ KPI theo trạng thái (`PENDING`, `APPROVED`, `COMPLETED`, `REJECTED`, `CANCELLED`) bấm để lọc nhanh.
   - Bộ lọc theo `loai_yeu_cau`, `trang_thai`, `ma_don_hang`, `ma_nguoi_dung`.
   - Modal xử lý tuân thủ chặt **State Machine**:
     - `PENDING` → chọn `APPROVED` hoặc `REJECTED` + nhập `phan_hoi_nhan_vien` (`PUT /api/v1/requests/{id}/process`), hoặc `Hủy` (`POST .../cancel`) / `Xóa` (`DELETE`).
     - `APPROVED` → chọn `COMPLETED` hoặc `REJECTED` + nhập `phan_hoi_nhan_vien`.
     - `CANCELLED` → cho phép `Xóa` (`DELETE`).
     - `COMPLETED` / `REJECTED` → chỉ xem (read-only).
2. **Mục `Đánh giá sản phẩm` (Read-only)**:
   - Lọc theo `ma_san_pham`, `ma_don_hang`, `ma_nguoi_dung`, `so_sao`.
   - Khi lọc theo `ma_san_pham`, hiển thị thêm thẻ thống kê trung bình & phân bổ 1–5 sao từ `GET /api/v1/reviews/summary`.

---

## 5. Bảng đối chiếu 100% API của `after-sales-service` với UI

| API Endpoint (`after-sales-service`) | Màn hình UI sử dụng |
| :--- | :--- |
| `GET /api/v1/reviews` | `Product-Detail.jsx`, `Rating.jsx`, `Order.jsx`, `AfterSales.jsx` (tab Đánh giá của tôi), `admin/AfterSales.jsx` |
| `GET /api/v1/reviews/summary` | `Product-Detail.jsx`, `Rating.jsx`, `admin/AfterSales.jsx` |
| `POST /api/v1/reviews` | `Rating.jsx` |
| `PUT /api/v1/reviews/{id}` | `Rating.jsx`, `Product-Detail.jsx` (chính chủ), `AfterSales.jsx` (chính chủ) |
| `DELETE /api/v1/reviews/{id}` | `Rating.jsx`, `Product-Detail.jsx` (chính chủ), `AfterSales.jsx` (chính chủ) |
| `GET /api/v1/requests` | `AfterSales.jsx`, `Order.jsx`, `admin/AfterSales.jsx` |
| `POST /api/v1/requests` | `AfterSales.jsx` (vào trực tiếp hoặc từ `Order.jsx`) |
| `PUT /api/v1/requests/{id}` | `AfterSales.jsx` (modal chỉnh sửa khi `PENDING`) |
| `POST /api/v1/requests/{id}/cancel` | `AfterSales.jsx`, `admin/AfterSales.jsx` |
| `PUT /api/v1/requests/{id}/process` | `admin/AfterSales.jsx` (header `X-User-Role: ADMIN`) |
| `DELETE /api/v1/requests/{id}` | `AfterSales.jsx`, `admin/AfterSales.jsx` |

---

## 6. Chuẩn hóa trải nghiệm & ngôn ngữ hiển thị cho khách hàng

- **Loại bỏ toàn bộ mã kỹ thuật & chuỗi ENUM khỏi giao diện khách hàng (`Rating.jsx`, `AfterSales.jsx`, `Product-Detail.jsx`):**
  - Bỏ hoàn toàn các chuỗi như `DELIVERED`, `EXCHANGE`, `RETURN`, `SUPPORT`, `PENDING`, `ORDER-...`, `Khách hàng #...`, `SP #...`, `Biến thể #...`, `Mã đánh giá #...`, `` `danhgia` ``, `After-Sales Service (cổng 8005)`.
  - Thay bằng tiếng Việt tự nhiên, định dạng rõ ràng (xuống dòng, in đậm các ý quan trọng) kèm bản đồ chuyển hóa lỗi kỹ thuật sang thông báo thân thiện trong `afterSalesErrorMessage`.
  - Trên danh sách đánh giá sản phẩm: hiển thị tên tài khoản đang đăng nhập kèm nhãn **`Của bạn`** đối với đánh giá chính chủ, và **`Khách hàng đã mua hàng`** kèm nhãn **`✓ Đã mua hàng`** cho các đánh giá khác (vẫn giữ nguyên nguyên tắc chỉ đọc bảng `danhgia`, không join chéo bảng `nguoidung`).
- **Tự động nhận diện tài khoản đang đăng nhập & chọn trực tiếp sản phẩm đã giao thành công:**
  - Gỡ bỏ hoàn toàn các ô nhập/chọn **Mã người dùng**, **Mã đơn hàng**, **Mã sản phẩm**, **Mã biến thể muốn đổi sang** khỏi giao diện khách hàng.
  - `ma_nguoi_dung` được lấy tự động theo phiên tài khoản đang đăng nhập, **không hiển thị ra màn hình và không cho phép chỉnh sửa**.
  - Ở trang **Đánh giá sản phẩm (`/rating`)**: tự động hiển thị danh sách **sản phẩm thuộc các đơn hàng đã giao thành công** của người dùng (kèm hình ảnh, tên sản phẩm, size, màu sắc, ngày mua và nhãn `Đã đánh giá X★` / `Chưa đánh giá`) để khách chọn trực tiếp sản phẩm cần đánh giá.
  - Ở trang **Hậu mãi & Đổi trả (`/after-sales`)**: tự động lọc danh sách đơn hàng & sản phẩm đủ điều kiện theo loại yêu cầu (chỉ đơn **Giao thành công** cho Đổi hàng / Trả hàng; mọi đơn hoạt động cho Hỗ trợ đơn hàng), hiển thị bằng tên sản phẩm và ngày đặt thay vì mã số nội bộ.
  - Ở tab **Đánh giá của tôi**: hiển thị hình ảnh và tên sản phẩm thực tế thay vì `Sản phẩm #...` / `Đơn ORDER-...`.

