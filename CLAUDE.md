# HOLO Motel — ghi chú cho Claude

- Phần mềm quản lý nhà trọ, chung cư mini. Lõi: **nhà & phòng — hợp đồng thuê tháng — chỉ số điện nước & hóa đơn tháng — tiền & ca**. Nghiệp vụ và mã quy tắc BR-01..BR-24 ở `docs/02-dac-ta.md`; test đặt tên theo mã BR (`tests/motel.test.ts`, `packages/shared/src/shared.test.ts`).
- Tính tiền là hàm thuần trong `packages/shared/src/billing.ts` (`rentFor`, `rentCoverage`, `utilityCost`, `allocate`), dùng chung máy chủ và giao diện. Giá thuê theo ngày hiệu lực ở `contract_rents`; biểu giá điện nước chốt vào `contracts.tariff_json`, dịch vụ chốt vào `contract_services` (BR-20).
- Chống trùng phòng: `assertRoomFree` (`apps/server/src/app/contracts.ts`), luôn gọi trong `ctx.db.tx` (BEGIN IMMEDIATE). Mỗi hợp đồng mỗi kỳ một hóa đơn tháng: chỉ mục duy nhất `idx_invoices_period`.
- `contracts.rent_paid_through` là mốc tiền phòng đã lập hóa đơn; hủy hóa đơn trả lại bằng `invoices.prev_paid_through` và nhả chỉ số / khoản phát sinh (`invoice_id = NULL`).
- Thanh lý: `settle` trong `app/money.ts` chạy trong giao dịch; xem trước chạy cùng mã rồi ném `Rollback` để hoàn tác.
- Trạng thái phòng / hợp đồng / hóa đơn suy ra (`roomMap`, `phaseOf`, `totalsOf`), không lưu tay. Hóa đơn đã lập không sửa dòng: điều chỉnh bằng `invoice_adjustments`.
- Thao tác ghi tiền / tạo chứng từ có `clientKey` chống gửi trùng (`seenKey` / `markKey`). Sửa / hủy / giảm giá phải có lý do và `ctx.audit`.
- Tạm trú chỉ là sổ ghi nội bộ (`occupants.notice_*`), không gửi đi đâu, không thay khai báo với cơ quan chức năng.
- Monorepo pnpm: `apps/server` (Fastify 5 + node:sqlite), `apps/web` (React 19 + Vite 7 + Tailwind 4), `packages/shared` (alias `@motel/shared`). Dựng từ khuôn HOLO Hotel. Tiền tố env `MT_`, cổng 48070 (Vite 5250), localStorage `mt.`, cookie `mtsid`.
- Node 26 portable trên máy dev: `export PATH="/d/ai_code/pos_local/.tools/node:$PATH"` (dạng `D:/` không chạy trong Git Bash); dùng `pnpm exec`, không dùng npx.
- Kiểm tra trước khi commit: `pnpm typecheck && pnpm lint && pnpm test && pnpm build`.
- Giao diện tiếng Việt qua `t()`; câu mới phải có bản tiếng Anh: `node scripts/i18n.mjs missing out.json` rồi `merge out.json "Nhóm"`. Nhãn động (`t(BIEN[...])`) và thông báo lỗi máy chủ không được test i18n bắt: tự thêm vào `packages/shared/src/i18n/en.ts`; lỗi máy chủ có tham số khớp theo mẫu `{x}`.
- Mọi route API nằm trong `apps/server/src/http/routes.ts`; kiểm quyền bằng `requirePerm` (`app/perm.ts`) theo bảng quyền `packages/shared/src/roles.ts`.
- Tiền lưu số nguyên đồng. Thời gian lưu mili-giây UTC; ngày nghiệp vụ `YYYY-MM-DD`, kỳ `YYYY-MM`, theo múi giờ cơ sở (`today(ctx)`).
- Migration chỉ thêm mới trong `db/migrations.ts`, không sửa migration đã phát hành.
- Máy chủ đọc `index.html` một lần lúc khởi động: build lại web thì phải khởi động lại máy chủ.
- Không font-weight 800; không nhúng khóa / mật khẩu mặc định. Tài liệu sản phẩm: `docs/`.
