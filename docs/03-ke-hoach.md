# 03 · Kế hoạch xây dựng — HOLO Motel

Nguyên tắc:
- **Dựng từ khuôn HOLO**: sao chép **HOLO Hotel**, giữ đăng nhập, phân quyền, i18n, giao diện sáng / tối
  & màu, launcher Windows, bộ cài, Docker, CI, sao lưu, sơ đồ phòng theo tòa / tầng; thay lõi đặt phòng
  ngắn ngày bằng lõi **hợp đồng thuê tháng — chỉ số điện nước — hóa đơn tháng — tiền**.
- Hàm tính tiền thuần (`packages/shared/src/billing.ts`) dùng chung máy chủ và giao diện; kiểm tra chống
  trùng phòng (`assertRoomFree`) luôn trong `ctx.db.tx`.
- **Mỗi giai đoạn kết thúc bằng một bản dùng được.** Test đặt tên theo mã BR trong `02-dac-ta.md`.
- Giấy phép & miễn trừ bắt buộc theo khuôn: `MIEN-TRU-TRACH-NHIEM.md`, `DIEU-KHOAN-BO-SUNG.md`,
  `SECURITY.md`, ô đồng ý ở màn Thiết lập lần đầu.

## Tên

| | Giá trị |
|---|---|
| Tên hiển thị | HOLO Motel |
| Tên kỹ thuật (exe, thư mục dữ liệu, registry, mutex) | `MotelHoloAI` |
| Repo | GitHub `sondv18/holo_motel` (thư mục máy `D:/ai_code/holo_motel`) |
| Thư mục dữ liệu Windows | `%LOCALAPPDATA%\MotelHoloAI\data` (file `motel.db`) |
| Tiền tố biến môi trường | `MT_` (`MT_DATA_DIR`, `MT_WEB_DIR`, `MT_PORT`, `MT_MODE`, `MT_ALLOW_LAN`, `MT_PUBLIC_HOSTS`, `MT_SECRET`) |
| Khóa localStorage | `mt.` |
| Cookie phiên | `mtsid` |
| Gói | `@motel/shared`, `@motel/web`, `@motel/server` |
| Cổng mặc định | 48070 (Vite dev 5250) |
| Ảnh Docker | `ghcr.io/sondv18/holo_motel` |

> Đã phát hành thì **không đổi tên kỹ thuật** (thư mục dữ liệu, exe, registry) — máy đã cài sẽ mất dữ
> liệu. Chỉ đổi tên hiển thị.

## Giai đoạn 0 — Dựng khung (xong)
- Sao chép HOLO Hotel (không lấy node_modules, release, .git, dữ liệu) → đổi tên theo bảng trên; bỏ đặt
  phòng, lịch, buồng phòng, minibar, chính sách giờ.
- Vai trò owner / manager / accountant / staff và bảng quyền mục 9 `02-dac-ta.md`.
- Migration `0001_init` (khuôn) + `0002_venue`, `0003_contracts`, `0004_billing`.
- Favicon, biểu tượng đăng nhập theo ngành; phiên bản 0.1.0 ở 4 `package.json`.

## Giai đoạn 1 — Lõi hợp đồng & hóa đơn tháng → bản 0.1 (xong)

| STT | Màn hình | Ghi chú |
|---|---|---|
| 1 | Sơ đồ phòng | theo tòa / tầng, trạng thái suy ra (BR-04), nợ / quá hạn, lập hợp đồng từ phòng trống |
| 2 | Hợp đồng | danh sách tìm không dấu, lọc trạng thái / tòa, xuất Excel; lập hợp đồng (người ở, cọc, dịch vụ, chỉ số đầu có ảnh) |
| 3 | Chi tiết hợp đồng | người ở & tạm trú, giá theo hiệu lực, chỉ số, hóa đơn, sổ tiền, phát sinh; gia hạn, đổi giá, kỳ thu & dịch vụ, báo trả, chuyển phòng, thu cọc, thanh lý có xem trước, hủy |
| 4 | Chốt chỉ số điện nước | theo kỳ / tòa, chỉ số lần trước, cảnh báo giảm, ảnh đồng hồ, sửa có lý do |
| 5 | Hóa đơn | lập hàng loạt theo kỳ (chống trùng), lọc, xuất Excel, thu từng phần, hoàn, điều chỉnh, hủy, in, chép tin nhắc nợ; phí chung |
| 6 | Người thuê | danh bạ, sửa thông tin, hợp đồng của từng người |
| 7 | Bảo trì | phiếu báo hỏng, trạng thái, chi phí, tính cho người thuê |
| 8 | Tổng quan | lấp đầy, tiền tháng, công nợ, việc cần làm (BR-24) |
| 9 | Báo cáo & ca | báo cáo kỳ, ca thu tiền & đối soát, nhật ký, sổ thu chi CSV |
| 10 | Nhà & phòng | tòa / tầng / phòng, bảo trì, dịch vụ, biểu giá điện nước & thiết lập hóa đơn |
| 11 | Nhân viên, Cài đặt | kế thừa khuôn; dữ liệu mẫu |

**Xong khi:** typecheck, lint, test, build qua; một tháng của nhà trọ chạy trọn trên dữ liệu mẫu ở cổng
48070: lập hợp đồng có cọc, chốt chỉ số, lập hóa đơn cả tòa, thu từng phần, nhắc nợ quá hạn, đổi giá,
chuyển phòng, phí chung, thanh lý cấn trừ cọc và hoàn dư, đóng ca.

## Giai đoạn 2 → bản 0.2
1. **Phân quyền theo tòa** (nhân viên chỉ thấy tòa được giao), quản lý nhiều chủ / nhiều khu.
2. Thay đồng hồ giữa kỳ (chỉ số cuối đồng hồ cũ + đầu đồng hồ mới), đồng hồ tổng & chia điện chung.
3. In hợp đồng theo mẫu, biên bản bàn giao (tài sản trong phòng, ảnh), phiếu thu K80.
4. Gửi nhắc nợ / hóa đơn qua Zalo OA, SMS, email; mã VietQR theo số tiền; cổng xem hóa đơn cho người thuê.
5. Đặt cọc giữ phòng trước khi ký (phiếu giữ chỗ có hạn), danh sách chờ.
6. Tài sản trong phòng (điều hòa, nóng lạnh…) và lịch bảo dưỡng; nhà cung cấp sửa chữa.
7. Xuất danh sách người ở phục vụ chủ nhà tự khai báo lưu trú (không gửi tự động).

## Giai đoạn 3 → bản 1.0
- Nhiều chi nhánh trên VPS, phân quyền theo chi nhánh; báo cáo hợp nhất.
- Hóa đơn điện tử, kết nối ngân hàng đối soát chuyển khoản.
- Hướng dẫn sử dụng, video; chạy thử ở nhà trọ thật ít nhất một kỳ hóa đơn; phát hành `v1.0.0`:
  Setup.exe, portable.zip, Docker, `install.sh`.
