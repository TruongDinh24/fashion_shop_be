# HANDOVER – Cài đặt và chạy FashionShop API trên Windows

Tài liệu dành cho người nhận project, chạy trên **Windows 10/11**. PostgreSQL được cài và quản lý hoàn toàn bằng **pgAdmin** (giao diện), không cần gõ lệnh SQL trong terminal. Làm lần lượt từ trên xuống dưới.

## 1. Tổng quan

- Stack: Node.js 22, Express 5, TypeScript, PostgreSQL 17 (Drizzle ORM), zod, pino, JWT.
- Module: `auth`, `health`, `products`, `catalog`, `cart`, `orders`, `admin-products`, `admin-catalog`, `admin-orders`, `admin-uploads` (Cloudinary), `admin-product-import` (Excel).
- API chạy ở `http://localhost:3000/api/v1`. Giá là số nguyên VND, catalog tiếng Việt.

## 2. Cài phần mềm

| Phần mềm             | Phiên bản | Cách cài                                                 |
| -------------------- | --------- | -------------------------------------------------------- |
| Git                  | bất kỳ    | https://git-scm.com/download/win                         |
| Node.js              | 22.x      | https://nodejs.org (chọn bản 22 LTS), hoặc `nvm-windows` |
| PostgreSQL + pgAdmin | 17        | Mục 3                                                    |

Kiểm tra Node: mở PowerShell, gõ `node -v` (phải ra `v22.x.x`) và `npm -v`.

## 3. Cài PostgreSQL và pgAdmin (bằng giao diện)

### 3.1 Cài đặt

1. Tải installer Windows của PostgreSQL 17 tại https://www.postgresql.org/download/windows/ (nút "Download the installer", của EDB).
2. Chạy installer, bấm Next qua các bước. Tại bước **Select Components**, giữ tích đủ: _PostgreSQL Server_, _pgAdmin 4_, _Command Line Tools_. (_Stack Builder_ có thể bỏ.)
3. Tại bước **Password**: đặt mật khẩu cho tài khoản siêu quản trị `postgres`. **Ghi nhớ mật khẩu này.**
4. Tại bước **Port**: giữ `5432`.
5. Các bước còn lại giữ mặc định, bấm Finish. PostgreSQL tự chạy như một Windows Service.

### 3.2 Mở pgAdmin và kết nối server

1. Mở **pgAdmin 4** từ Start menu. Lần đầu nó hỏi _master password_ (mật khẩu bảo vệ pgAdmin, đặt tuỳ ý).
2. Ở cây bên trái, mở **Servers**, bấm **PostgreSQL 17**, nhập mật khẩu `postgres` ở bước 3.1. Tích _Save Password_ cho tiện.
3. Thấy node **Databases** bung ra là đã kết nối.

### 3.3 Tạo user (role) cho app

1. Chuột phải **Login/Group Roles** > **Create** > **Login/Group Role...**
2. Tab **General**: _Name_ = `fashionshop`.
3. Tab **Definition**: _Password_ = `fashionshop` (hoặc mật khẩu riêng của bạn, nhớ nó cho mục 5).
4. Tab **Privileges**: bật **Can login?** = Yes. Các quyền khác để mặc định.
5. Bấm **Save**.

### 3.4 Tạo database

1. Chuột phải **Databases** > **Create** > **Database...**
2. Tab **General**: _Database_ = `fashionshop`, _Owner_ = `fashionshop`.
3. Bấm **Save**.

> **Owner phải là `fashionshop`**: lúc migrate, app tạo schema `drizzle` và các extension `pgcrypto`, `unaccent`. Extension thuộc loại _trusted_ từ PostgreSQL 13+ nên chủ sở hữu database tự tạo được.

**Chỉ khi cần chạy integration test:** làm thêm một lần nữa với role `fashionshop_test` (password `fashionshop_test`) và database `fashionshop_test` (owner `fashionshop_test`).

### 3.5 Kiểm tra database

1. Chuột phải database `fashionshop` > **Query Tool**.
2. Gõ `SELECT 1;` rồi bấm nút Run (hoặc F5). Ra kết quả `1` là xong.

Sau khi chạy migrate ở mục 6, quay lại pgAdmin: mở `fashionshop` > **Schemas** > **public** > **Tables** (chuột phải > _Refresh_) sẽ thấy các bảng `users`, `products`, `orders`, ...

## 4. Lấy code và cài thư viện

Trong PowerShell:

```powershell
git clone <repo-url> FashionShop_BE
cd FashionShop_BE
npm install
```

## 5. Tạo file `.env`

Repo **không có** `.env.example` (README nhắc nhưng file không tồn tại). Tạo file tên đúng là `.env` ở thư mục gốc project (cạnh `package.json`) với nội dung sau:

```dotenv
NODE_ENV=development
PORT=3000
HOST=0.0.0.0
LOG_LEVEL=info

# Origin của front-end, phân tách bằng dấu phẩy (rỗng = tắt CORS)
CORS_ORIGINS=http://localhost:5173

# Khớp với role/database tạo ở mục 3 (sửa nếu bạn dùng mật khẩu khác)
DATABASE_URL=postgres://fashionshop:fashionshop@localhost:5432/fashionshop
# Chỉ cho integration test, KHÔNG được trùng DATABASE_URL
TEST_DATABASE_URL=postgres://fashionshop_test:fashionshop_test@localhost:5432/fashionshop_test

# BẮT BUỘC, tối thiểu 32 ký tự
JWT_SECRET=thay-bang-chuoi-ngau-nhien-it-nhat-32-ky-tu
JWT_EXPIRES_IN=1h

# Cloudinary (upload ảnh sản phẩm): đặt đủ 3 biến hoặc bỏ hết
# CLOUDINARY_CLOUD_NAME=
# CLOUDINARY_API_KEY=
# CLOUDINARY_API_SECRET=
```

Lưu ý:

- Mật khẩu có ký tự đặc biệt (`@`, `:`, `/`, `#`, `%`) phải được mã hoá URL trong `DATABASE_URL` (vd `@` thành `%40`). Dùng mật khẩu chỉ gồm chữ và số cho đỡ rắc rối.
- Notepad hay thêm đuôi `.txt` khi lưu. Chọn _Save as type: All files_ và đặt tên `.env`, hoặc tạo file bằng VS Code.
- `JWT_SECRET`: chuỗi ngẫu nhiên >= 32 ký tự. Sinh nhanh trong PowerShell:
  ```powershell
  node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
  ```
- Cloudinary: lấy 3 giá trị ở dashboard cloudinary.com (Settings > API Keys). Đặt thiếu một biến thì app từ chối khởi động. Không đặt thì app vẫn chạy, riêng upload ảnh trả `503 STORAGE_NOT_CONFIGURED`.

Biến môi trường đầy đủ (nguồn chuẩn: `src/config/env.schema.ts`):

| Biến                                                    | Mặc định         | Ghi chú                               |
| ------------------------------------------------------- | ---------------- | ------------------------------------- |
| `NODE_ENV`                                              | `development`    | `development` / `test` / `production` |
| `PORT`                                                  | `3000`           |                                       |
| `HOST`                                                  | `0.0.0.0`        |                                       |
| `LOG_LEVEL`                                             | `info`           |                                       |
| `CORS_ORIGINS`                                          | rỗng             | danh sách phân tách dấu phẩy          |
| `RATE_LIMIT_WINDOW_MS` / `RATE_LIMIT_MAX`               | `900000` / `100` |                                       |
| `DATABASE_URL`                                          | **bắt buộc**     | `postgres://user:pass@host:port/db`   |
| `DB_POOL_MAX`                                           | `10`             |                                       |
| `DB_SSL`                                                | `false`          |                                       |
| `DB_VERIFY_ON_BOOT`                                     | `true`           | ping DB lúc khởi động, lỗi thì thoát  |
| `JWT_SECRET`                                            | **bắt buộc**     | >= 32 ký tự                           |
| `JWT_EXPIRES_IN`                                        | `1h`             |                                       |
| `AUTH_RATE_LIMIT_WINDOW_MS` / `AUTH_RATE_LIMIT_MAX`     | `900000` / `20`  |                                       |
| `IMPORT_RATE_LIMIT_WINDOW_MS` / `IMPORT_RATE_LIMIT_MAX` | `900000` / `30`  |                                       |
| `CLOUDINARY_*` (3 biến)                                 | không đặt        | tất cả hoặc không biến nào            |

## 6. Migrate, seed, chạy

Trong PowerShell, ở thư mục project:

```powershell
npm run db:migrate
npm run db:seed
npm run dev
```

- `db:migrate`: tạo bảng và extension trong database `fashionshop`.
- `db:seed`: nạp ~20 sản phẩm mẫu (chạy lại an toàn, bị chặn khi `NODE_ENV=production`).
- `dev`: chạy server, tự reload khi sửa code. Giữ cửa sổ này mở.

Kiểm tra (mở **PowerShell thứ hai** hoặc dán URL vào trình duyệt):

- http://localhost:3000/api/v1/health/live
- http://localhost:3000/api/v1/health/ready (thành công nghĩa là đã nối được DB)
- http://localhost:3000/api/v1/products?limit=5
- http://localhost:3000/api/v1/catalog/filters

## 7. Tạo tài khoản admin

API không tự tạo admin (đăng ký luôn ra `customer`). Làm 2 bước:

**Bước 1: đăng ký tài khoản.** Dùng Postman/Thunder Client, hoặc PowerShell:

```powershell
Invoke-RestMethod -Method Post -Uri http://localhost:3000/api/v1/auth/register -ContentType 'application/json' -Body '{"email":"admin@example.com","password":"MatKhauManh123!","fullName":"Shop Admin"}'
```

**Bước 2: nâng quyền bằng pgAdmin.** Chuột phải database `fashionshop` > **Query Tool**, chạy:

```sql
UPDATE users SET role = 'admin' WHERE email = 'admin@example.com';
```

Bấm Run (F5). Kết quả `UPDATE 1` là thành công. Sau đó đăng nhập `POST /api/v1/auth/login`, lấy `accessToken`, gửi header `Authorization: Bearer <token>` cho các route `/api/v1/admin/*`. Quyền đọc từ DB mỗi request nên không cần đăng nhập lại.

Muốn xem hoặc sửa dữ liệu khác: pgAdmin > `fashionshop` > Schemas > public > Tables > chuột phải bảng > **View/Edit Data** > **All Rows**.

## 8. Lệnh hay dùng

| Lệnh                                    | Tác dụng                                                                         |
| --------------------------------------- | -------------------------------------------------------------------------------- |
| `npm run dev`                           | chạy dev, auto-reload                                                            |
| `npm run build` rồi `npm start`         | build ra `dist/` và chạy bản build                                               |
| `npm run typecheck`                     | kiểm tra type                                                                    |
| `npm run lint` / `npm run format:check` | ESLint / Prettier                                                                |
| `npm run test:unit`                     | unit test, **không cần DB**                                                      |
| `npm run test:integration`              | cần database test (mục 3.4)                                                      |
| `npm run test:coverage`                 | ngưỡng 80%, cần DB                                                               |
| `npm run db:generate`                   | sinh migration từ thay đổi schema (nhớ commit)                                   |
| `npm run seed:images`                   | thay ảnh sản phẩm bằng ảnh thật qua Cloudinary (cần API chạy, Cloudinary, admin) |

Integration test chạy migration và xoá dữ liệu bảng `users` (CASCADE) mỗi test. **Không bao giờ** trỏ `TEST_DATABASE_URL` vào database có dữ liệu thật.

## 9. Xử lý lỗi thường gặp

| Triệu chứng                                                           | Nguyên nhân / cách xử lý                                                                                                             |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| App thoát ngay lúc khởi động, in lỗi config                           | `.env` sai. Đọc tên biến trong thông báo (thường `JWT_SECRET` < 32 ký tự hoặc thiếu `DATABASE_URL`)                                  |
| Lỗi liên quan `CLOUDINARY_*`                                          | Đặt thiếu: đặt đủ 3 biến hoặc xoá hết                                                                                                |
| `password authentication failed`                                      | Sai mật khẩu role. Trong pgAdmin: chuột phải role `fashionshop` > Properties > Definition để đặt lại, rồi sửa `DATABASE_URL`         |
| `ECONNREFUSED` / app thoát vì DB không tới được                       | Service PostgreSQL chưa chạy. Mở `services.msc`, tìm `postgresql-x64-17`, bấm Start. Kiểm tra port là 5432                           |
| `database "fashionshop" does not exist`                               | Chưa tạo database (mục 3.4) hoặc tên khác với `.env`                                                                                 |
| `permission denied` khi migrate (tạo schema `drizzle` hoặc extension) | Owner của database không phải `fashionshop`. pgAdmin: chuột phải database > Properties > General > Owner > chọn `fashionshop` > Save |
| Port 3000 bị chiếm                                                    | Đổi `PORT` trong `.env`                                                                                                              |
| Upload ảnh trả `503 STORAGE_NOT_CONFIGURED`                           | Chưa cấu hình Cloudinary (mục 5)                                                                                                     |
| FE bị chặn CORS                                                       | Thêm origin của FE vào `CORS_ORIGINS`, khởi động lại app                                                                             |
| `test:integration` lỗi kết nối                                        | Chưa tạo database/role test hoặc chưa đặt `TEST_DATABASE_URL`                                                                        |
| `429 Too Many Requests`                                               | Rate limit; nới `RATE_LIMIT_*` / `AUTH_RATE_LIMIT_*` trong `.env` khi dev                                                            |
| `npm` / `node` không nhận lệnh                                        | Mở lại PowerShell sau khi cài Node, hoặc kiểm tra biến `PATH`                                                                        |

## 10. Bảo mật

- Không commit `.env`, `CLOUDINARY_API_SECRET`, `JWT_SECRET`. Gửi secret qua kênh riêng, không qua chat chung.
- Mỗi máy nên có `JWT_SECRET` riêng.
- Đổi mật khẩu mặc định `fashionshop` nếu máy truy cập được từ mạng ngoài.

## 11. Tài liệu thêm

- `README.md`: danh sách endpoint, ví dụ import Excel, upload ảnh.
- `CLAUDE.md`: kiến trúc chi tiết, quy ước code.
- `docs/*-handoff.md` (cart, orders, catalog, admin-*, import): hợp đồng API cho front-end. Thư mục bị gitignore, hãy copy tay từ máy gốc.
