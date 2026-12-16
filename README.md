# HOLO Motel

Phần mềm quản lý **nhà trọ, chung cư mini**: sơ đồ phòng theo tòa / tầng, hợp đồng thuê tháng (người thuê, người ở cùng, cọc, kỳ thanh toán 1–12 tháng, giá theo ngày hiệu lực), chốt chỉ số điện nước có ảnh (giá cố định, bậc thang hoặc khoán theo người), dịch vụ tháng (rác, mạng, gửi xe), phí chung, hóa đơn tháng lập hàng loạt chống trùng, thu từng phần, công nợ và nhắc hạn, gia hạn, chuyển phòng, thanh lý cấn trừ cọc và hư hỏng, hoàn cọc, bảo trì, ca thu tiền, báo cáo lấp đầy và doanh thu. Chạy trên máy Windows không cần mạng (điện thoại trong nhà vào qua Wi-Fi) hoặc trên VPS gắn tên miền.

Giấy phép: GPL-3.0-or-later. Cùng khuôn với HOLO Hotel, HOLO Eat, HOLO POS và HOLO Content.

## Cách chủ nhà dùng

```
Khai báo nhà & phòng → lập hợp đồng (người ở, cọc, chỉ số đầu) → hằng tháng: chốt chỉ số
→ lập hóa đơn → thu tiền / nhắc nợ → báo trả phòng → thanh lý, cấn trừ cọc, hoàn dư
```

Lõi: nhà & phòng — hợp đồng — chỉ số & hóa đơn tháng — tiền & ca. Phần mềm chỉ **ghi nhận** việc thông báo lưu trú (tạm trú), không thay khai báo với cơ quan chức năng. Đặc tả và mã quy tắc BR: [docs/02-dac-ta.md](docs/02-dac-ta.md). Kế hoạch: [docs/03-ke-hoach.md](docs/03-ke-hoach.md).

## Trạng thái

Bản 0.1: đủ lõi hợp đồng & hóa đơn tháng (xem [docs/01-mo-ta-san-pham.md](docs/01-mo-ta-san-pham.md)); nhân viên & phân quyền (Chủ nhà / Quản lý / Kế toán / Nhân viên vận hành); nhật ký thao tác, xuất Excel, in hóa đơn, dữ liệu mẫu; giao diện sáng/tối, đổi màu, menu ngang/dọc, tiếng Việt/English; bản Windows (launcher, bộ cài), bản VPS (Docker + Caddy). Phân quyền theo tòa, thay đồng hồ, in hợp đồng, nhắc nợ qua Zalo/SMS: giai đoạn 2.

## Chạy khi phát triển

Cần Node 26 và pnpm 10.

```bash
pnpm install
pnpm dev          # máy chủ :48070 (tsx watch) + giao diện Vite :5250
pnpm typecheck && pnpm lint && pnpm test
pnpm build        # apps/web/dist + apps/server/dist/main.cjs
```

Chạy bản đã build:

```bash
MT_WEB_DIR=apps/web/dist node apps/server/dist/main.cjs
```

Mở trình duyệt tại địa chỉ máy chủ in ra, tạo tài khoản chủ nhà.

## Cài trên VPS

```bash
curl -fsSL https://raw.githubusercontent.com/sondv18/holo_motel/main/deploy/install.sh -o install.sh
sudo bash install.sh
```

Docker + Caddy (HTTPS tự động), sao lưu hằng ngày. Chi tiết: [docs/04-cai-dat-vps.md](docs/04-cai-dat-vps.md).

## Biến môi trường

| Biến | Ý nghĩa | Mặc định |
|---|---|---|
| `MT_DATA_DIR` | Thư mục dữ liệu (`motel.db`, `secret.key`, log) | `%LOCALAPPDATA%\MotelHoloAI\data` hoặc `~/.local/share/MotelHoloAI/data` |
| `MT_PORT` | Cổng | 48070 (chế độ máy tự tìm cổng trống) |
| `MT_WEB_DIR` | Thư mục giao diện đã build | — |
| `MT_SECRET` | Chuỗi bí mật để mã hóa thông tin nhạy cảm (nên đặt trên VPS); nếu trống tự sinh `secret.key` | — |
| `MT_MODE` | `desktop` hoặc `server` (VPS) | desktop |
| `MT_PUBLIC_HOSTS` | Tên miền được phép (chế độ server) | — |
| `MT_SETUP_TOKEN` | Mã bắt buộc khi tạo tài khoản chủ trên VPS | sinh ngẫu nhiên, in ra log và file `setup-token.txt` |
| `MT_HOST`, `MT_ALLOW_LAN` | Địa chỉ lắng nghe (server); cho máy khác trong LAN truy cập (desktop) | 127.0.0.1 ở desktop, 0.0.0.0 ở server |
| `MT_SECURE_COOKIE`, `MT_TRUST_PROXY` | Cookie chỉ qua HTTPS; IP proxy tin cậy (sau Caddy/Nginx) | 1; loopback,uniquelocal |
| `MT_BACKUP_DIR`, `MT_BACKUP_KEEP` | Thư mục sao lưu hằng ngày; số bản giữ lại | `<dữ liệu>/backups`; 14 |

## Cấu trúc

```
apps/server     Fastify 5 + node:sqlite, API /api/v1
apps/web        React 19 + Vite + Tailwind 4 + TanStack Query
packages/shared Kiểu dữ liệu, Zod, vai trò/quyền, bản dịch
tests           Test API bằng vitest
docs            Mô tả, đặc tả, kế hoạch
```

Tài liệu chi tiết: [docs/README.md](docs/README.md).

## Miễn trừ trách nhiệm, điều khoản bổ sung, bảo mật

HOLO Motel được cung cấp **nguyên trạng, không có bảo hành**. Tác giả chỉ chịu trách nhiệm về bản phát hành chính thức tại kho mã này; **bản do người khác sửa đổi, đóng gói lại hoặc tải từ nguồn khác thuộc trách nhiệm của người sửa đổi, phân phối**, kể cả lỗi bảo mật do họ gây ra.

- [MIEN-TRU-TRACH-NHIEM.md](MIEN-TRU-TRACH-NHIEM.md): miễn trừ trách nhiệm (tiếng Việt, có tóm tắt tiếng Anh).
- [DIEU-KHOAN-BO-SUNG.md](DIEU-KHOAN-BO-SUNG.md): điều khoản bổ sung theo Điều 7 GPL-3 (bản sửa đổi phải ghi rõ, không dùng tên và thương hiệu HOLO, bồi hoàn).
- [SECURITY.md](SECURITY.md): cơ chế bảo mật và cách báo lỗ hổng (báo riêng, không mở issue công khai).

The additional terms under GPLv3 section 7 in `DIEU-KHOAN-BO-SUNG.md` apply to this program and all modified versions.
