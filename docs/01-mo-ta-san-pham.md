# 01 · Mô tả sản phẩm — HOLO Motel

**HOLO Motel** là phần mềm quản lý **nhà trọ, chung cư mini, căn hộ dịch vụ cho thuê tháng** của chủ
nhà quy mô nhỏ – vừa (một đến vài tòa, vài chục đến vài trăm phòng). Chạy trên một máy Windows không cần
mạng (điện thoại trong nhà vào qua Wi-Fi) hoặc trên VPS gắn tên miền để chủ nhà xem từ xa.

Mục tiêu: chủ nhà **không còn sổ tay và bảng tính**: biết ngay phòng nào trống, ai đang ở, hợp đồng nào
sắp hết, cuối tháng chốt điện nước bằng điện thoại, bấm một lần ra hóa đơn cả tòa, thu từng phần, biết ai
còn nợ, trả phòng tính đúng tiền và hoàn cọc minh bạch.

## Khác biệt cốt lõi so với khách sạn (HOLO Hotel)
| HOLO Hotel | HOLO Motel |
|---|---|
| Đặt phòng ngắn ngày, giá giờ / đêm / ngày | **Hợp đồng thuê tháng**, giá tháng, kỳ thanh toán 1–12 tháng |
| Khách lưu trú theo lượt | **Người thuê + người ở cùng**, ở nhiều tháng, ra vào giữa kỳ |
| Minibar, dịch vụ theo lần | **Điện nước theo chỉ số** (giá cố định / bậc thang / khoán người), dịch vụ tháng (rác, mạng, gửi xe), **phí chung** |
| Thu khi trả phòng | **Hóa đơn tháng** tự lập hàng loạt, thu từng phần, **công nợ**, nhắc hạn |
| Hủy / không đến giữ cọc | **Cọc** giữ suốt hợp đồng; **thanh lý** cấn trừ cọc, hư hỏng, hoàn phần dư |
| Buồng phòng sạch / bẩn | **Bảo trì** theo phiếu, có thể tính chi phí cho người thuê |

Giữ từ khuôn Hotel: sơ đồ phòng theo tòa / tầng, trạng thái phòng suy ra, chống trùng trong giao dịch,
giá chốt vào chứng từ, `clientKey`, nhật ký, ca thu tiền, báo cáo, i18n, sáng / tối, launcher, VPS.

## Bốn lõi nghiệp vụ
1. **Nhà & phòng** — tòa, tầng, phòng (diện tích, giá thuê, cọc, số người tối đa), dịch vụ, biểu giá
   điện nước.
2. **Hợp đồng** — người thuê & người ở cùng, ngày vào / hết hạn, cọc, kỳ thanh toán, giá theo ngày hiệu
   lực, gia hạn, báo trả phòng, chuyển phòng, thanh lý, hủy trước khi vào ở; ghi nhận thông báo tạm trú.
3. **Chỉ số & hóa đơn** — chốt chỉ số có ảnh, lập hóa đơn tháng chống trùng, phí chung, khoản phát sinh,
   điều chỉnh có lịch sử, hủy hóa đơn chưa thu.
4. **Tiền & ca** — thu từng phần nhiều hình thức, hoàn tiền, cọc, công nợ, ca & đối soát tiền mặt,
   báo cáo.

## Quy trình
```
Khai báo nhà & phòng → lập hợp đồng (người ở, cọc, chỉ số đầu) → hằng tháng: chốt chỉ số
→ lập hóa đơn → thu tiền / nhắc nợ → (gia hạn, đổi giá, chuyển phòng, thêm / bớt người ở)
→ báo trả phòng → thanh lý: chỉ số cuối, hư hỏng, cấn trừ cọc, hoàn dư
```

## Trạng thái phòng (suy ra, không lưu tay — BR-04)
**Trống**, **Sắp vào ở** (hợp đồng chưa tới ngày vào), **Đang thuê**, **Sắp hết hạn**, **Báo trả phòng**,
**Bảo trì**. Ô phòng trên sơ đồ hiện người thuê, số người, ngày hết hạn, số tiền còn nợ / quá hạn.

## Thông báo lưu trú (tạm trú)
Phần mềm có cột **ghi nhận** đã / chưa thông báo lưu trú cho từng người ở, kèm ngày và ghi chú, để chủ
nhà tự theo dõi. Phần mềm **không gửi** dữ liệu cho cơ quan nào và **không thay** việc thông báo lưu trú
với Công an cấp xã hoặc qua VNeID / Cổng dịch vụ công theo quy định (BR-23).

## Phạm vi theo giai đoạn
- **0.1 (bản này):** toàn bộ lõi trên; vai trò Chủ nhà / Quản lý / Kế toán / Nhân viên vận hành;
  tổng quan & nhắc việc; báo cáo kỳ; xuất Excel; in hóa đơn A5 / A4; dữ liệu mẫu; tiếng Việt / English.
- **0.2:** phân quyền theo tòa, thay đồng hồ giữa kỳ, in hợp đồng & biên bản bàn giao, gửi nhắc nợ qua
  Zalo / SMS, mã VietQR trên hóa đơn, cổng xem hóa đơn cho người thuê, đặt cọc giữ phòng trước khi ký.
- **1.0:** nhiều chi nhánh trên VPS, hóa đơn điện tử, hướng dẫn sử dụng, chạy thử tại nhà trọ thật.
