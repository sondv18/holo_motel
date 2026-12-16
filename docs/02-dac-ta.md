# 02 · Đặc tả nghiệp vụ và kỹ thuật — HOLO Motel

Tiền lưu **số nguyên đồng**. Thời gian lưu **mili-giây UTC**; ngày nghiệp vụ (ngày vào ở, ngày lập hóa
đơn, hạn trả, ngày của báo cáo, mã chứng từ trong ngày) tính theo **múi giờ của cơ sở** (Cài đặt → Cơ
sở; để trống thì theo máy chủ). Ngày nghiệp vụ lưu dạng `YYYY-MM-DD`, kỳ hóa đơn dạng `YYYY-MM`.

Nguyên tắc giữ từ khuôn HOLO: máy chủ **luôn tự tính tiền** (không tin số giao diện gửi lên); giá thuê,
biểu giá điện nước và dịch vụ **chốt (snapshot)** vào hợp đồng; mỗi thao tác tạo chứng từ / ghi tiền có
`clientKey` chống gửi trùng; mọi thao tác sửa / hủy / giảm giá ghi **người, thời điểm, lý do** vào nhật
ký (`audit_log`); chứng từ đã lập không sửa, chỉ điều chỉnh bằng chứng từ liên kết.

Mã quy tắc **BR-xx** dùng làm tên test (`tests/motel.test.ts`, `packages/shared/src/shared.test.ts`).

---

## 1. Nhà & phòng
- **Tòa nhà** (`buildings`): `name`, `address`, `sort`, `active`.
- **Tầng** (`floors`): `building_id`, `name`, `sort`, `active`.
- **Phòng** (`rooms`): `floor_id`, `name`, `area` (m², 1 chữ số lẻ), `rent` (giá niêm yết / tháng),
  `deposit` (cọc gợi ý), `max_people`, `note`, `active`, `maintenance` + `maintenance_note`. Không ngừng
  dùng phòng đang có hợp đồng hiệu lực. Giá niêm yết chỉ là gợi ý khi lập hợp đồng.
- **Dịch vụ** (`services`): rác, mạng, gửi xe, máy giặt…; `price` / tháng, `charge_by`:
  `room` (mỗi phòng), `person` (mỗi người đang ở), `qty` (theo số lượng ghi trong hợp đồng, vd. số xe);
  `default_on` (tự chọn khi lập hợp đồng mới).
- **Biểu giá điện nước & thiết lập hóa đơn** (cài đặt `billing`): điện và nước mỗi loại một biểu
  `mode`: `flat` (giá cố định / kWh hoặc m³), `tiered` (bậc thang lũy tiến, mỗi bậc `upTo` tăng dần, bậc
  cuối không giới hạn), `person` (nước khoán theo người / tháng; điện không được khoán theo người).
  `dueDays` (hạn trả sau ngày lập, mặc định 5), `expiringDays` (nhắc sắp hết hạn, mặc định 30),
  `requirePhoto` (bắt buộc ảnh đồng hồ khi nhận / chuyển / trả phòng).

## 2. Người thuê & hợp đồng
- **Người** (`tenants`): họ tên, SĐT, loại & số giấy tờ (CCCD / hộ chiếu / khác), ngày sinh, giới tính,
  quê quán / thường trú, nghề nghiệp. Một người có thể ở nhiều hợp đồng theo thời gian (API nhận `id`
  người đã có hoặc thông tin người mới); sửa họ tên / số giấy tờ / SĐT ghi nhật ký.
- **Hợp đồng** (`contracts`, mã `HTyymmdd-nnn`): `room_id`, `tenant_id` (người đứng hợp đồng),
  `start_date`, `end_date`, `rent` (giá hiện hành), `deposit`, `cycle_months` (1 / 2 / 3 / 6 / 12),
  `due_days`, `tariff_json` (biểu giá điện nước chốt khi lập), `rent_paid_through` (tiền phòng đã lập
  hóa đơn tới ngày), `planned_move_out` (báo trả phòng), `move_out_date`, `status`
  (`active` / `ended` / `cancelled`), `note`.
- **Giá thuê theo ngày hiệu lực** (`contract_rents`): mỗi lần đổi giá thêm một bậc `from` + `rent` + lý do.
- **Dịch vụ của hợp đồng** (`contract_services`): giá, cách tính, số lượng chốt khi lập.
- **Người ở** (`occupants`): người đứng hợp đồng + người ở cùng, `from_date` / `to_date`; ghi nhận
  **thông báo lưu trú (tạm trú)**: `notice_status` (`none` / `recorded`), `notice_date`, `notice_note`.
- **Lịch sử phòng** (`contract_rooms`): mỗi lần chuyển phòng đóng dòng cũ, mở dòng mới.
- Trạng thái hiển thị (suy ra): **Sắp vào ở** (chưa tới ngày vào), **Đang thuê**, **Sắp hết hạn**
  (còn ≤ `expiringDays` ngày), **Quá hạn hợp đồng** (đã qua ngày hết hạn mà chưa thanh lý),
  **Đã thanh lý**, **Đã hủy**.

## 3. Chỉ số điện nước (`meter_readings`)
- Mỗi chỉ số: phòng, hợp đồng, loại (`electric` / `water`), kiểu (`open` khi nhận phòng, `monthly` khi
  chốt tháng, `close` khi trả / chuyển phòng), giá trị, ngày ghi, ảnh đồng hồ (tùy chọn), người ghi,
  `invoice_id` (đã tính vào hóa đơn nào).
- Màn **Chốt chỉ số** liệt kê phòng đang thuê, chỉ số lần trước; nhập nhiều phòng một lần, mỗi kỳ mỗi
  phòng mỗi loại một chỉ số `monthly`.
- Ảnh đồng hồ: giao diện thu nhỏ (cạnh dài 1280px, JPEG) rồi gửi; máy chủ nhận tối đa 1 MB, lưu trong
  cơ sở dữ liệu (`photos`).

## 4. Tính tiền (hàm thuần trong `@motel/shared` — `billing.ts`)
- **Tiền phòng một khoảng ngày** `rentFor(from, to, steps)`: tách theo từng tháng lịch và theo bậc giá
  hiệu lực; tháng đủ tính đúng giá tháng; tháng lẻ tính `round(giá × số ngày / số ngày của tháng)`.
- **Kỳ thanh toán** `rentCoverage(period, start, paidThrough, cycle)`: hóa đơn kỳ `period` thu tiền phòng
  (và dịch vụ) từ ngày sau `rent_paid_through` (hoặc ngày vào ở) đến hết tháng cuối của kỳ `cycle`
  tháng; nếu đã thu trước thì không có dòng tiền phòng. Điện nước, phí chung, phát sinh vẫn hằng tháng.
- **Dịch vụ**: tính như tiền phòng theo số ngày của khoảng; `person` nhân số người đang ở, `qty` nhân
  số lượng.
- **Điện nước** `utilityCost(units, tariff)`: `flat` = số dùng × giá; `tiered` = lũy tiến từng bậc;
  `person` = số người đang ở × giá / tháng. Số dùng = cộng dồn chênh lệch các chỉ số chưa tính tiền
  (kể cả qua chuyển phòng).
- **Phí chung** `allocate(amount, weights)`: chia theo phòng (đều), theo số người hoặc theo diện tích;
  làm tròn đồng, phần lẻ dồn vào phần đầu.

## 5. Hóa đơn & tiền
- **Hóa đơn** (`invoices`, mã `HDyymmdd-nnn`): `kind` `monthly` (hóa đơn tháng), `final` (thanh lý),
  `forfeit` (phí hủy hợp đồng); `period`, `issued_on`, `due_date`, khoảng tiền phòng `rent_from` /
  `rent_to`, `prev_paid_through` (để hoàn lại khi hủy), `subtotal`, `voided` + lý do.
  Dòng (`invoice_lines`): `rent`, `service`, `electric`, `water`, `shared`, `charge`, `damage`,
  `credit` (hoàn trừ, số âm).
- **Điều chỉnh** (`invoice_adjustments`): số âm / dương + lý do + người + thời điểm. Tổng = `subtotal`
  + điều chỉnh.
- **Khoản phát sinh** (`contract_charges`): phát sinh / hư hỏng / phần phí chung; chờ đến hóa đơn kế
  tiếp; bỏ khoản chưa vào hóa đơn phải có lý do.
- **Sổ tiền** (`payments`, phiếu thu `PT…` / phiếu chi `PC…`): `deposit_in` (thu cọc),
  `deposit_out` (hoàn / cấn trừ cọc), `payment` (thu hóa đơn), `refund` (hoàn tiền hóa đơn); hình thức
  `cash`, `transfer`, `card`, `deposit` (cấn trừ cọc), `offset` (bù trừ giữa hóa đơn); gắn ca đang mở.
- Trạng thái hóa đơn suy ra: **Chưa thu**, **Thu một phần**, **Đã thu đủ**, **Đã hủy**; **quá hạn** khi
  còn nợ và đã qua hạn trả. Cọc đang giữ = thu cọc − hoàn / cấn trừ cọc.

## 6. Ca thu tiền (`shifts`)
Mở ca (tiền mặt đầu ca) → các phiếu thu / chi tiền mặt của người đó cộng vào ca → đóng ca: đếm tiền mặt,
lệch phải ghi lý do; báo cáo ròng theo hình thức.

## 7. Quy tắc nghiệp vụ
| Mã | Quy tắc |
|---|---|
| BR-01 | Một phòng tại một thời điểm chỉ có **một hợp đồng hiệu lực**. Hợp đồng mới chỉ được bắt đầu sau ngày báo trả phòng (`planned_move_out`) của hợp đồng đang ở, hoặc sau ngày bắt đầu đã định của hợp đồng sắp vào. Kiểm tra trong giao dịch `BEGIN IMMEDIATE`. |
| BR-02 | Số người đang ở (kể cả thêm người ở cùng) không vượt **số người tối đa** của phòng. |
| BR-03 | Phòng **bảo trì** hoặc ngừng dùng không lập / chuyển hợp đồng mới vào; hợp đồng đang ở không bị ảnh hưởng. |
| BR-04 | Trạng thái phòng **suy ra**, không lưu tay: Bảo trì › Báo trả phòng › Sắp hết hạn › Đang thuê › Sắp vào ở › Trống. |
| BR-05 | Chỉ số đồng hồ **không giảm** so với chỉ số trước, ngày ghi không trước ngày ghi trước; mỗi kỳ một chỉ số tháng (gửi lại thì bỏ qua); sửa chỉ số phải có lý do, không sửa chỉ số đã tính vào hóa đơn; sửa chỉ số đầu / cuối cần quyền quản lý. Bật `requirePhoto` thì chỉ số đầu / cuối bắt buộc ảnh. |
| BR-06 | Tiền phòng tháng đủ đúng giá tháng; tháng lẻ tính theo **tỷ lệ số ngày** của tháng đó. |
| BR-07 | Điện nước tính theo **biểu giá đã chốt** của hợp đồng: cố định, bậc thang lũy tiến hoặc khoán theo người. |
| BR-08 | Dịch vụ tính theo phòng / theo người đang ở / theo số lượng, giá chốt trong hợp đồng. |
| BR-09 | Mỗi hợp đồng mỗi kỳ **một hóa đơn tháng** (chỉ mục duy nhất trên `contract_id, period` khi chưa hủy); lập hàng loạt bỏ qua hợp đồng đã có. |
| BR-10 | Kỳ thanh toán n tháng: hóa đơn đầu kỳ thu trước tiền phòng & dịch vụ cả kỳ; tháng đầu tính từ ngày vào ở; điện nước vẫn hằng tháng. |
| BR-11 | Phí chung chia cho các hợp đồng đang ở của tòa theo phòng / người / diện tích, phần lẻ dồn vào phần đầu; vào hóa đơn kỳ tới; đã vào hóa đơn thì không hủy. |
| BR-12 | Thu **từng phần**, nhiều lần, nhiều hình thức; không thu vượt số còn nợ; trạng thái hóa đơn suy ra. |
| BR-13 | Hóa đơn đã lập không sửa dòng: điều chỉnh bằng chứng từ có lý do (không làm tổng âm hoặc nhỏ hơn số đã thu); hoàn tiền có lý do. **Hủy** chỉ hóa đơn tháng chưa thu, là hóa đơn mới nhất của hợp đồng; hủy thì trả lại chỉ số, khoản phát sinh và ngày đã thu tiền phòng để lập lại. |
| BR-14 | Lập hợp đồng, lập hóa đơn, thu / hoàn tiền, thu cọc, thêm phát sinh, phí chung, chuyển phòng, thanh lý có `clientKey`: gửi lại (mất mạng, bấm hai lần) không tạo chứng từ thứ hai. |
| BR-15 | Đổi giá thuê theo **ngày hiệu lực**: các ngày trước giữ giá cũ; không đổi cho khoảng tiền phòng đã lập hóa đơn. |
| BR-16 | Gia hạn: ngày hết hạn mới phải sau ngày cũ; có lý do, ghi nhật ký. |
| BR-17 | Chuyển phòng: phòng mới phải trống; chốt chỉ số cuối phòng cũ và đầu phòng mới (cùng ngày); điện nước kỳ đó cộng dồn hai phòng; giữ lịch sử phòng; có thể đổi giá thuê từ ngày chuyển. |
| BR-18 | Thanh lý: chốt chỉ số cuối; hóa đơn thanh lý gồm tiền phòng đến ngày trả (hoặc **hoàn trừ** tiền phòng đã thu sau ngày trả), điện nước, phát sinh, hư hỏng; bù trừ hóa đơn âm vào nợ; **cấn trừ cọc** vào các hóa đơn còn nợ (cũ trước); thu thêm hoặc **hoàn phần cọc dư**. Còn thiếu thì phải có quyền ghi nợ (`payment.debt`) và lý do. Xem trước chạy đúng mã thanh lý rồi hoàn tác. |
| BR-19 | Đóng ca: tiền mặt đếm được lệch với sổ phải ghi lý do. |
| BR-20 | Biểu giá điện nước và giá dịch vụ **chốt vào hợp đồng**; đổi thiết lập chỉ áp cho hợp đồng mới, hoặc khi chủ động áp biểu giá hiện hành cho hợp đồng (có lý do). |
| BR-21 | Máy chủ kiểm quyền theo vai trò cho mọi thao tác (không tin giao diện). |
| BR-22 | **Hủy hợp đồng** chỉ khi chưa vào ở và chưa có hóa đơn nào; hoàn một phần hoặc toàn bộ cọc, phần cọc giữ lại thành hóa đơn **phí hủy** đã thu bằng cọc. |
| BR-23 | **Thông báo lưu trú (tạm trú)** chỉ là sổ ghi nội bộ (đã / chưa ghi nhận, ngày, ghi chú) để chủ nhà theo dõi; phần mềm **không gửi** thông tin cho cơ quan nào và không thay việc khai báo với Công an / VNeID. Ghi nhận đã thông báo phải có ngày. |
| BR-24 | Nhắc việc: hóa đơn quá hạn, hợp đồng sắp / quá hạn, phòng chưa chốt chỉ số, hợp đồng chưa có hóa đơn kỳ này, phiếu bảo trì chưa xong hiện ở **Tổng quan**; danh sách có bộ lọc Còn nợ / Quá hạn; chép tin nhắc nợ để gửi qua tin nhắn. |

## 8. Bảo trì (`tickets`)
Báo hỏng theo phòng: nội dung, ghi chú, trạng thái **Mới báo / Đang xử lý / Đã xong / Đã hủy**, chi phí;
có thể **tính chi phí cho người thuê** (thành khoản phát sinh của hợp đồng đang ở, cần quyền
`invoice.create`). Đánh dấu phòng bảo trì riêng ở Nhà & phòng (BR-03).

## 9. Phân quyền
| Vai trò | Quyền |
|---|---|
| Chủ nhà (owner) | toàn quyền |
| Quản lý (manager) | như chủ, trừ cài đặt và tài khoản |
| Kế toán (accountant) | xem phòng, chốt chỉ số, lập hóa đơn, thu tiền, ca, báo cáo, nhật ký |
| Nhân viên vận hành (staff) | xem phòng, quản lý người ở & tạm trú, chốt chỉ số, bảo trì, thu tiền, ca |

Quyền: `room.view`, `tenant.manage`, `contract.create`, `contract.edit`, `contract.terminate`,
`meter.read`, `invoice.create`, `invoice.void`, `price.override` (điều chỉnh hóa đơn),
`payment.collect`, `payment.refund`, `payment.debt` (thanh lý còn nợ), `maintenance.update`,
`shift.manage`, `report.view`, `audit.view`, `venue.manage`, `settings.manage`, `users.manage`.
**Phân quyền theo tòa / chi nhánh** để giai đoạn 2.

## 10. Báo cáo
- **Tổng quan**: lấp đầy, số người ở, phòng trống / sắp vào / bảo trì, đã lập hóa đơn và đã thu trong
  tháng, công nợ, quá hạn, cọc đang giữ, việc cần làm (BR-24), danh sách hóa đơn quá hạn, hợp đồng sắp
  hết hạn, phòng trống.
- **Báo cáo kỳ** (từ kỳ – đến kỳ, tối đa 36 tháng): lấp đầy / đã lập / đã thu theo tháng, cơ cấu hóa đơn
  theo loại dòng, thực thu theo hình thức, hoàn tiền, cọc thu / hoàn, công nợ theo người thuê, theo tòa,
  hợp đồng mới / thanh lý.
- Xuất Excel (CSV UTF-8): hợp đồng, hóa đơn theo kỳ, sổ thu chi theo khoảng kỳ.
- Nhật ký thao tác (chủ, quản lý, kế toán).

## 11. Kiểm soát chung
- Người / thời điểm / lý do cho mọi sửa, hủy, điều chỉnh, đổi giá, gia hạn, rời đi, sửa chỉ số.
- Chứng từ liên kết: hóa đơn ↔ dòng ↔ điều chỉnh ↔ phiếu thu chi; chỉ số ↔ hóa đơn; phát sinh ↔ hóa đơn.
- Chống gửi trùng (`clientKey`, bảng `idempotency`) — BR-14.
- Tìm kiếm không dấu (tên, SĐT, số giấy tờ, phòng, mã), lọc, xuất Excel; sao lưu hằng ngày (kế thừa
  khuôn); đối soát cuối ca (BR-19) và cuối kỳ (báo cáo kỳ).
- Giao diện tiếng Việt / English, sáng / tối.

## 12. API chính (`/api/v1`)
| Nhóm | Đường dẫn |
|---|---|
| Nhà & phòng | `GET/POST /buildings`, `PUT /buildings/:id`, `GET/POST /floors`, `PUT /floors/:id`, `GET/POST /rooms`, `PUT /rooms/:id`, `POST /rooms/:id/maintenance`, `GET/POST /services`, `PUT /services/:id`, `GET/PUT /billing`, `GET /map` |
| Người thuê | `GET /tenants?q=`, `GET/PUT /tenants/:id` |
| Hợp đồng | `GET /contracts?q=&status=&buildingId=`, `GET /contracts/export`, `POST /contracts`, `GET /contracts/:id`, `POST /contracts/:id/{renew,rent,terms,move-out-notice,occupants,transfer,cancel,deposit,charges,terminate/preview,terminate}`, `POST /occupants/:id/{leave,notice}`, `POST /charges/:id/void` |
| Chỉ số | `GET /meters?period=&buildingId=`, `POST /meters`, `PUT /readings/:id`, `POST /photos`, `GET /photos/:id` |
| Hóa đơn | `GET /invoices?period=&status=&buildingId=&q=`, `GET /invoices/export?period=`, `POST /invoices/generate`, `GET /invoices/:id`, `POST /invoices/:id/{adjust,void,payments,refunds}`, `GET/POST /shared-costs`, `POST /shared-costs/:id/void` |
| Bảo trì | `GET /tickets?status=`, `POST /tickets`, `PUT /tickets/:id` |
| Ca, báo cáo | `GET /shifts/current`, `GET /shifts`, `POST /shifts/{open,close}`, `GET /dashboard`, `GET /reports/summary?from=&to=`, `GET /reports/payments.csv`, `GET /audit` |
| Khác (khuôn) | thiết lập, đăng nhập, tài khoản, cơ sở, sao lưu, `POST /demo/seed`, `GET /events` (SSE) |
