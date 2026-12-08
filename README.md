# StepStyle 👟 — Hệ thống Thương mại Điện tử Bán Giày (Microservices)

Hệ thống bán giày trực tuyến xây dựng theo kiến trúc **Microservices**, kết hợp **React (Vite + Tailwind CSS)** cho giao diện Storefront & Admin với các dịch vụ độc lập cho **Xác thực (Auth)**, **Phân hệ Khách hàng (User Services)** và **Phân hệ Quản trị (Admin Services)**.

---

## 1. Công nghệ sử dụng

- **Frontend (`apps/stepstyle-app`):** React 19, Vite, Tailwind CSS, React Router DOM, Axios, Chart.js
- **Auth Service:** Bun / Node.js, TypeScript, Express, Better Auth, MongoDB (RS256 JWT + JWKS, RBAC)
- **User Services:**
  - **Catalog & Search Service:** Java 17, Spring Boot 3, Spring Data JPA, Flyway, Springdoc OpenAPI, MySQL (`stepstyle_catalog`)
  - **Order & Checkout Service:** PHP 8.2, Laravel, L5-Swagger, MySQL (`stepstyle_db`) — Thanh toán **COD**
  - **Loyalty & Profile Service:** Python 3.11+, FastAPI, SQLAlchemy (async), MySQL (`stepstyle_db`)
  - **After-Sales & Feedback Service:** Python 3.13, Django REST Framework, `drf-spectacular`, MySQL (`stepstyle_db`)
- **Admin Services:** Python 3.11+, FastAPI, SQLAlchemy, MySQL (`stepstyle_db`)
- **Hạ tầng:** Docker Compose, MySQL 8.4, MongoDB 7, Mailpit (SMTP test), Nginx (serve Frontend trên Docker)

---

## 2. Danh sách Services, Cổng (Port) & Đường dẫn Swagger UI

### Giao diện & Xác thực

| Thành phần | Container | URL truy cập | Swagger / API Docs |
| :--- | :--- | :--- | :--- |
| **Frontend (Docker)** | `stepstyle-frontend` | `http://localhost:5175` | Trang khách: `/home`, `/products` · Trang Admin: `/admin/login` |
| **Frontend (Local Dev)** | *(Vite)* | `http://localhost:5173` | Trang khách: `/home`, `/products` · Trang Admin: `/admin/login` |
| **Auth Service** | `auth-service` | `http://localhost:4000` | Spec: [`openapi/auth-api.openapi.yaml`](./openapi/auth-api.openapi.yaml) · Health: `http://localhost:4000/health` · JWKS: `http://localhost:4000/.well-known/jwks.json` |

### User Services (Phân hệ Khách hàng)

| Service | Container | Base URL | Đường dẫn Swagger UI | OpenAPI Schema |
| :--- | :--- | :--- | :--- | :--- |
| **Order & Checkout Service** *(Giỏ hàng, Đặt hàng COD)* | `laravel-checkout-service` | `http://localhost:8000` | **`http://localhost:8000/api/documentation`** | `http://localhost:8000/docs/api-docs.json` |
| **Loyalty & Profile Service** *(Hồ sơ, Avatar, Sổ địa chỉ, Hạng VIP)* | `loyalty-service` | `http://localhost:8002` | **`http://localhost:8002/docs`** | `http://localhost:8002/openapi.json` |
| **After-Sales & Feedback Service** *(Đổi/trả hàng, Đánh giá sản phẩm)* | `after-sales-service` | `http://localhost:8005` | **`http://localhost:8005/api/docs/`** | `http://localhost:8005/api/schema/` |
| **Catalog & Search Service** *(Danh mục, Tìm kiếm lọc đa tiêu chí, Xếp hạng)* | `stepstyle-catalog-service` | `http://localhost:8083` | **`http://localhost:8083/swagger-ui/index.html`** | `http://localhost:8083/v3/api-docs` |

### Admin Services (Phân hệ Quản trị)

| Service | Container | Base URL | Đường dẫn Swagger UI | OpenAPI Schema |
| :--- | :--- | :--- | :--- | :--- |
| **System Config Service** *(Cấu hình cửa hàng, Vận chuyển, Thanh toán)* | `system-config-service` | `http://localhost:4004` | **`http://localhost:4004/docs`** | `http://localhost:4004/openapi.json` |
| **User Management Service** *(Quản lý tài khoản & phân quyền)* | `user-service` | `http://localhost:4005` | **`http://localhost:4005/docs`** | `http://localhost:4005/openapi.json` |
| **Reporting & Analytics Service** *(Báo cáo doanh thu & thống kê)* | `reporting-service` | `http://localhost:4006` | **`http://localhost:4006/docs`** | `http://localhost:4006/openapi.json` |
| **Admin Order Service** *(Quản lý & xử lý đơn hàng Admin)* | `order-service` | `http://localhost:4007` | **`http://localhost:4007/docs`** | `http://localhost:4007/openapi.json` |
| **Admin Product Service** *(Service sản phẩm phụ trợ)* | `admin-product-service` | `http://localhost:4008` | **`http://localhost:4008/docs`** | `http://localhost:4008/openapi.json` |

### Hạ tầng (Infrastructure)

| Thành phần | Container | Địa chỉ | Ghi chú |
| :--- | :--- | :--- | :--- |
| **MySQL 8.4** | `stepstyle-mysql` | `localhost:3307` (`3306` nội bộ) | User: `root` · Pass: `root` · DB: `stepstyle_db` & `stepstyle_catalog` |
| **MongoDB 7** | `auth-mongodb` | `localhost:27017` | Database `auth-db` cho `auth-service` |
| **Mailpit** | `auth-mailpit` | `http://localhost:8025` (Web UI) | SMTP test trên cổng `1025` |

---

## 3. Hướng dẫn cài đặt & chạy bằng Docker (Khuyên dùng)

### Yêu cầu
- Đã cài đặt và mở **Docker Desktop** (hỗ trợ Docker Compose v2).

### Bước 1: Clone dự án & khởi chạy toàn bộ hệ thống (gồm cả Frontend)
Mở Terminal tại thư mục gốc `StepStyle` và chạy:

```bash
docker compose up -d --build
```

Lệnh trên sẽ tự động build và khởi động **14 containers** (MySQL, MongoDB, Mailpit, Auth, 4 User Services, 5 Admin Services và Frontend Nginx), đồng thời tự chạy các SQL init/migration cho `stepstyle_db` và `stepstyle_catalog`.

### Bước 2: Kiểm tra trạng thái container
```bash
docker compose ps
```
Đợi các service (đặc biệt là `stepstyle-mysql`, `auth-service`, `stepstyle-catalog-service`, `stepstyle-frontend`) chuyển sang trạng thái `Up (healthy)`.

### Bước 3: Truy cập ứng dụng
- **Trang mua sắm (Khách hàng):** `http://localhost:5175`
- **Trang quản trị (Admin):** `http://localhost:5175/admin/login`
- **Hộp thư test (Mailpit):** `http://localhost:8025`

### Các lệnh Docker hữu ích
```bash
# Cập nhật & build lại riêng Frontend sau khi sửa code UI
docker compose up -d --build --no-deps frontend

# Cập nhật & build lại một Backend Service bất kỳ (ví dụ: catalog-service hoặc checkout-service)
docker compose up -d --build --no-deps catalog-service

# Xem log của một container
docker logs -f stepstyle-catalog-service

# Dừng toàn bộ hệ thống (giữ lại dữ liệu DB)
docker compose down

# Dừng và xóa sạch volume DB để khởi tạo lại dữ liệu từ đầu
docker compose down -v
```

---

## 4. Hướng dẫn cài đặt & chạy Local (Development)

### Yêu cầu môi trường
- **Node.js** ≥ 20 & **npm** (Frontend)
- **Bun** ≥ 1.1 (Auth Service)
- **Java 17** & **Maven 3.9+** (Catalog & Search Service)
- **PHP 8.2+** & **Composer** (Order & Checkout Service)
- **Python 3.11+** & `pip` (Loyalty, After-Sales, các Admin Services)
- **MySQL 8.x** và **MongoDB 7.x**

### Bước 1: Chuẩn bị Database & Mailpit
Cách nhanh nhất là chỉ bật hạ tầng bằng Docker (MySQL cổng `3307`, MongoDB cổng `27017`, Mailpit cổng `1025/8025`):

```bash
docker compose up -d mysql mongodb mailpit
```

> Nếu dùng MySQL cài trực tiếp trên máy (cổng `3306`), hãy tạo 2 database `stepstyle_db` và `stepstyle_catalog`, import lần lượt:
> 1. `services/user-services/catalog_search_service/init-db.sql`
> 2. `services/admin-services/system-config-service/StepStyle-v2.sql`
> 3. `services/user-services/after-sales-service/migrations/001_after_sales.sql`

### Bước 2: Chạy Auth Service (`:4000`)
```bash
bun install
# Tạo file .env từ services/auth-services/.env.example nếu chưa có
bun run dev
```
- Lần chạy đầu sẽ tự sinh cặp khóa RS256 và công bố JWKS tại `http://localhost:4000/.well-known/jwks.json`.

### Bước 3: Chạy các User Services

Mở mỗi service ở một cửa sổ Terminal riêng (đảm bảo biến môi trường trỏ đúng MySQL `127.0.0.1:3307` hoặc `3306` và `JWKS_URL=http://localhost:4000/.well-known/jwks.json`):

**1. Catalog & Search Service (`:8083`)**
```bash
cd services/user-services/catalog_search_service
mvn spring-boot:run -Dspring-boot.run.arguments="--server.port=8083 --spring.datasource.url=jdbc:mysql://127.0.0.1:3307/stepstyle_catalog?createDatabaseIfNotExist=true&useUnicode=true&characterEncoding=UTF-8&useSSL=false&allowPublicKeyRetrieval=true&serverTimezone=Asia/Ho_Chi_Minh"
```

**2. Order & Checkout Service (`:8000`)**
```bash
cd services/user-services/order-services
composer install
cp .env.example .env
php artisan key:generate
php artisan migrate
php artisan l5-swagger:generate
php artisan serve --host=0.0.0.0 --port=8000
```

**3. Loyalty & Profile Service (`:8002`)**
```bash
cd services/user-services/loyalty-services
python -m venv .venv
# Windows PowerShell: .\.venv\Scripts\Activate.ps1  |  Linux/macOS: source .venv/bin/activate
pip install -e .
$env:PYTHONPATH="src"; uvicorn loyalty.main:app --host 0.0.0.0 --port 8002 --reload
```

**4. After-Sales & Feedback Service (`:8005`)**
```bash
cd services/user-services/after-sales-service
python -m venv .venv
# Windows PowerShell: .\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
$env:PYTHONPATH="src"; python src/manage.py runserver 0.0.0.0:8005
```

### Bước 4: Chạy các Admin Services (`:4004` – `:4008`)

Mỗi service cài dependencies từ `requirements.txt` hoặc `pyproject.toml` và chạy trong môi trường ảo tương ứng:

```bash
# 1. System Config Service (:4004)
cd services/admin-services/system-config-service
pip install -e .
$env:PYTHONPATH="src"; uvicorn systemconfig.main:app --host 0.0.0.0 --port 4004 --reload

# 2. User Management Service (:4005)
cd services/admin-services/user-service
pip install -e .
$env:PYTHONPATH="src"; uvicorn user.main:app --host 0.0.0.0 --port 4005 --reload

# 3. Reporting Service (:4006)
cd services/admin-services/reporting-service/reporting-service
pip install -r requirements.txt
python -m reporting.main

# 4. Admin Order Service (:4007)
cd services/admin-services/order-service
pip install -e .
$env:PYTHONPATH="src"; uvicorn order.main:app --host 0.0.0.0 --port 4007 --reload

# 5. Admin Product Service (:4008 - phụ trợ)
cd services/admin-services/product-service
pip install -r requirements.txt
uvicorn main:app --host 0.0.0.0 --port 4008 --reload
```

> **Lưu ý trên Linux/macOS:** thay `$env:PYTHONPATH="src";` bằng `PYTHONPATH=src`.

### Bước 5: Chạy Frontend (`:5173`)
```bash
cd apps/stepstyle-app
npm install --workspaces=false
```

Kiểm tra file `apps/stepstyle-app/.env`:
```env
VITE_ADMIN_API_URL=http://localhost:4004/api/admin
VITE_CUSTOMER_ORDER_API_URL=http://localhost:8000/api
VITE_ADMIN_ORDER_API_URL=http://localhost:4007/api/v1
VITE_CATALOG_API_URL=http://localhost:8083
```

Khởi chạy dev server:
```bash
npm run dev
```
Truy cập tại: **`http://localhost:5173`**

---

## 5. Tài khoản mặc định & Luồng hoạt động chính

### Tài khoản Admin mặc định
- **URL đăng nhập:** `/admin/login` (`http://localhost:5175/admin/login` trên Docker hoặc `http://localhost:5173/admin/login` trên Local)
- **Email:** `admin@gmail.com`
- **Mật khẩu:** `1234`

### Luồng khách hàng (Storefront)
1. **Đăng ký / Đăng nhập (`/register`, `/login`):** Gọi `auth-service` (`:4000`) cấp cặp RS256 Access Token (15 phút) + Refresh Token (7 ngày, tự động xoay vòng).
2. **Tìm kiếm & Khám phá giày (`/home`, `/products`, `/detail/:id`):** Gọi `catalog_search_service` (`:8083`) hỗ trợ lọc theo từ khóa, danh mục, thương hiệu, size, màu sắc, khoảng giá, tồn kho; mặc định ưu tiên hiển thị theo `rankingScore,desc` (số sao + lượt đánh giá + lượt bán).
3. **Giỏ hàng & Thanh toán COD (`/cart`, `/checkout`):**
   - Quản lý giỏ hàng & đặt hàng COD qua `laravel-checkout-service` (`:8000`) với `Idempotency-Key`, tự động kiểm tra/trừ tồn kho và cập nhật `soldCount` sang `catalog_search_service`.
   - Hiển thị đối tác vận chuyển và ngưỡng miễn phí vận chuyển đồng bộ trực tiếp từ cài đặt Admin (`system-config-service` `:4004`).
4. **Hồ sơ, Avatar, Sổ địa chỉ & Gói VIP (`/profile`):** Kết nối `loyalty-service` (`:8002`); khi đổi ảnh đại diện trong hồ sơ sẽ đồng bộ hiển thị ngay lập tức lên thanh `NavBar`.
5. **Theo dõi đơn hàng, Đánh giá & Hậu mãi (`/order`, `/rating`, `/after-sales`):** Xác nhận đã nhận hàng trên `order-services`, sau đó gửi đánh giá sản phẩm hoặc yêu cầu đổi/trả/hỗ trợ qua `after-sales-service` (`:8005`, tự đồng bộ lại `avgRating`/`reviewCount`/`rankingScore` sang `catalog_search_service`).

### Luồng quản trị (Admin)
- **Tổng quan & Báo cáo (`/admin`, `/admin/reports`):** Lấy dữ liệu thống kê từ `reporting-service` (`:4006`) và `user-service` (`:4005`).
- **Quản lý sản phẩm (`/admin/products`):** CRUD sản phẩm, biến thể (SKU, size, màu, tồn kho), danh mục & thương hiệu trực tiếp trên `catalog_search_service` (`:8083`) có xác thực JWT Admin.
- **Quản lý đơn hàng (`/admin/orders`):** Xem, tạo và cập nhật trạng thái đơn hàng qua `order-service` (`:4007`).
- **Quản lý tài khoản (`/admin/users`):** Quản trị người dùng và phân quyền qua `user-service` (`:4005`) đồng bộ `auth-service` (`:4000`).
- **Quản lý hậu mãi (`/admin/after-sales`):** Duyệt / từ chối / hoàn tất yêu cầu đổi trả và xem danh sách đánh giá qua `after-sales-service` (`:8005`).
- **Cài đặt hệ thống (`/admin/settings`):** Bật/tắt đối tác vận chuyển, cấu hình phí ship & thông tin cửa hàng qua `system-config-service` (`:4004`) — thay đổi phản ánh trực tiếp lên trang thanh toán của khách.

---

## 6. Cấu trúc thư mục

```text
StepStyle/
├── apps/
│   └── stepstyle-app/                  # Frontend React + Vite + Tailwind (Storefront & Admin)
├── docker/                             # Dockerfile cho Auth Service
├── openapi/                            # OpenAPI spec cho Auth Service
├── packages/
│   ├── auth-types/                     # Shared RBAC constants & JWKS verifier
│   └── auth-express/                   # Middleware xác thực cho Express
├── services/
│   ├── auth-services/                  # Auth Service (Bun + Express + Better Auth + MongoDB) :4000
│   ├── user-services/
│   │   ├── catalog_search_service/     # Spring Boot Catalog, Search & Ranking :8083
│   │   ├── order-services/             # Laravel Cart & Checkout (COD) :8000
│   │   ├── loyalty-services/           # FastAPI Profile, Avatar, Addresses & VIP :8002
│   │   └── after-sales-service/        # Django DRF Reviews & Return/Exchange :8005
│   └── admin-services/
│       ├── system-config-service/      # FastAPI Store & Shipping Settings :4004
│       ├── user-service/               # FastAPI User Management :4005
│       ├── reporting-service/          # FastAPI Revenue & Analytics :4006
│       ├── order-service/              # FastAPI Admin Order Management :4007
│       └── product-service/            # FastAPI Legacy/Auxiliary Product Service :4008
├── docker-compose.yml                  # Điều phối toàn bộ 14 containers
└── README.md
```
