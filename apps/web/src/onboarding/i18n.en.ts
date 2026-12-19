// SPDX-License-Identifier: GPL-3.0-or-later
// Bản dịch tiếng Anh của module Hướng dẫn. Khóa = câu tiếng Việt gốc (như packages/shared/src/i18n/en).
// Để riêng trong module để chép sang app HOLO khác chỉ cần chép cả thư mục onboarding/
const en: Record<string, string> = {
  // Giao diện chung
  'Hướng dẫn': 'Guide',
  'Hướng dẫn màn này': 'Guide for this screen',
  'Có gì mới': "What's new",
  'Tiếp': 'Next',
  'Trước': 'Back',
  'Xong': 'Done',
  'Đóng': 'Close',
  'Bước {current}/{total}': 'Step {current}/{total}',
  'Xem': 'Start',
  'Xem lại': 'Replay',
  'Đã xem': 'Viewed',
  'Có cập nhật': 'Updated',
  'Mới': 'New',
  'Tất cả hướng dẫn': 'All guides',
  'Hướng dẫn từng bước': 'Step-by-step guides',
  'Bấm "Xem" để được chỉ từng bước ngay trên màn hình. Chỉ liệt kê các màn tài khoản của bạn được dùng.':
    'Click "Start" for an on-screen walkthrough. Only screens your account can use are listed.',
  'Hiện lại hướng dẫn cho người mới': 'Show beginner guides again',
  'Đã bật lại hướng dẫn cho người mới.': 'Beginner guides are back on.',
  'Bật hướng dẫn và mẹo trên màn hình': 'Show on-screen guides and tips',
  'Tắt thì không tự hiện hướng dẫn, ẩn nút ❓ và danh sách việc cần làm. Lưu riêng trên máy này cho tài khoản của bạn.':
    'When off, guides no longer start on their own and the ❓ button and to-do list are hidden. Saved on this device for your account.',
  'Hướng dẫn đang tắt. Bật lại để dùng nút ❓ và danh sách việc cần làm.': 'Guides are turned off. Turn them on to use the ❓ button and the to-do list.',
  'Hướng dẫn đã bị tắt khi đóng gói phần mềm.': 'Guides were disabled when this build was made.',
  'Hướng dẫn nhanh (văn bản)': 'Quick guide (text)',
  'Bản hướng dẫn dạng chữ hiện có bằng tiếng Việt.': 'The text guide is currently available in Vietnamese only.',
  'Không mở được hướng dẫn trên màn này.': 'Could not open the guide on this screen.',
  'Màn này chưa có hướng dẫn từng bước. Xem tất cả hướng dẫn?': 'This screen has no walkthrough yet. See all guides?',
  // Checklist
  'Việc cần làm để bắt đầu': 'Getting started',
  'Bấm một việc để được hướng dẫn từng bước.': 'Click a task for a step-by-step walkthrough.',
  '{done}/{total} việc': '{done}/{total} tasks',
  'Thu gọn': 'Collapse',
  'Mở rộng': 'Expand',
  'Ẩn': 'Hide',
  'Hiện danh sách việc cần làm': 'Show the to-do list',
  'Đã ẩn danh sách việc cần làm. Mở lại ở trang Hướng dẫn.': 'To-do list hidden. Reopen it from the Guide page.',
  'Tuyệt vời! Bạn đã hoàn thành các bước bắt đầu.': 'Great! You have finished getting started.',
  'Điền thông tin nhà trọ': 'Fill in property details',
  'Khai báo tòa, tầng, phòng': 'Set up buildings, floors and rooms',
  'Lập hợp đồng đầu tiên': 'Create your first lease',
  'Chốt chỉ số điện nước': 'Record meter readings',
  'Lập hóa đơn tháng đầu tiên': 'Create your first monthly invoice',
  'Xem báo cáo': 'View reports',
  // Tour: Chào mừng
  'Chào mừng đến HOLO Motel': 'Welcome to HOLO Motel',
  'Tổng quan': 'Overview',
  'Làm quen menu, số liệu tổng quan và danh sách việc cần làm.': 'Get to know the menu, the overview figures and the to-do list.',
  'Hướng dẫn sẽ đi lần lượt qua các màn chính theo công việc hằng tháng của nhà trọ. Bấm "Tiếp" để xem, "Bỏ qua" để dừng; mở lại và tiếp tục bất cứ lúc nào ở mục Hướng dẫn.':
    'This guide walks through the main screens in the order of the monthly work of a boarding house. Click "Next" to continue, "Skip" to stop; reopen and continue anytime from the Guide menu.',
  'Menu chính': 'Main menu',
  'Sơ đồ phòng, hợp đồng, chỉ số điện nước, hóa đơn, người thuê, bảo trì, báo cáo. Bạn chỉ thấy các màn mà tài khoản được phép dùng.':
    'Room map, leases, meter readings, invoices, tenants, maintenance, reports. You only see the screens your account may use.',
  'Số liệu tổng quan': 'Overview figures',
  'Tỷ lệ lấp đầy, phòng trống, tiền đã lập hóa đơn trong tháng và công nợ (quá hạn, cọc đang giữ).':
    'Occupancy, vacant rooms, amount invoiced this month and receivables (overdue, deposits held).',
  'Danh sách 6 việc tự đánh dấu khi bạn làm xong (tính từ dữ liệu nhà trọ). Bấm một việc để được hướng dẫn từng bước.':
    'Six tasks that tick themselves off when done (based on your property data). Click a task for a step-by-step walkthrough.',
  'Việc trong kỳ': 'Tasks this period',
  'Phòng chưa chốt chỉ số, hợp đồng chưa có hóa đơn, hóa đơn quá hạn, hợp đồng sắp hết hạn. Bấm một dòng để đi tới màn cần làm.':
    'Rooms without meter readings, leases without an invoice, overdue invoices, leases about to expire. Click a line to go to the screen.',
  'Cần trợ giúp?': 'Need help?',
  'Nút ❓ ở góc màn hình mở hướng dẫn từ màn đang xem đến hết, hoặc chỉ màn đó. Trang Hướng dẫn trong menu cho xem lại toàn bộ hoặc tiếp tục từ chỗ dừng.':
    'The ❓ button in the corner opens the guide from the current screen to the end, or just that screen. The Guide page in the menu replays everything or continues where you left off.',
  // Tour: Cài đặt
  'Cài đặt nhà trọ': 'Property settings',
  'Cài đặt': 'Settings',
  'Tên, địa chỉ in trên hóa đơn, tài khoản nhận chuyển khoản, dữ liệu mẫu.': 'Name and address printed on invoices, bank account for transfers, sample data.',
  'Thông tin nhà trọ': 'Property details',
  'Điền tên, địa chỉ, số điện thoại. Các thông tin này hiện trên hóa đơn gửi người thuê. Bấm "Lưu thay đổi" sau khi sửa.':
    'Fill in the name, address and phone number. They appear on invoices sent to tenants. Click "Save changes" after editing.',
  'Dùng thử với dữ liệu mẫu': 'Try it with sample data',
  'Chưa khai báo phòng nào thì có thể tạo dữ liệu mẫu (2 tòa, 15 phòng, hợp đồng, hóa đơn) để xem phần mềm chạy thế nào trước khi nhập dữ liệu thật.':
    'Before any room is set up you can create sample data (2 buildings, 15 rooms, leases, invoices) to see how the software works before entering real data.',
  'In hóa đơn': 'Invoice printing',
  'Chọn khổ giấy và lời chào cuối hóa đơn. Hóa đơn tháng cũng in được khổ A5 / A4 từ màn Hóa đơn.':
    'Choose the paper size and the closing line of invoices. Monthly invoices can also be printed on A5 / A4 from the Invoices screen.',
  'Giao diện và tài khoản': 'Appearance and account',
  'Thẻ Giao diện để đổi ngôn ngữ, chế độ tối, màu chủ đạo, menu ngang hoặc dọc và bật / tắt hướng dẫn. Thẻ Tài khoản để đổi mật khẩu.':
    'The Appearance tab changes language, dark mode, accent colour, horizontal or vertical menu and turns the guide on / off. The Account tab changes your password.',
  // Tour: Nhà & phòng
  'Nhà, phòng và giá': 'Buildings, rooms and prices',
  'Nhà & phòng': 'Property & rooms',
  'Khai báo tòa, tầng, phòng, giá thuê, dịch vụ tháng và giá điện nước.': 'Set up buildings, floors, rooms, rent, monthly services and utility prices.',
  'Ba phần cần khai báo': 'Three things to set up',
  'Tòa, tầng, phòng (giá thuê, tiền cọc, số người tối đa); Dịch vụ tính theo phòng, theo người hoặc theo số lượng (rác, Internet, gửi xe); Giá điện nước cố định hoặc bậc thang, nước khoán theo người.':
    'Buildings, floors, rooms (rent, deposit, max occupants); Services charged per room, per person or per quantity (garbage, Internet, parking); Utility prices: flat or tiered, water per person.',
  'Thêm tòa nhà': 'Add a building',
  'Bắt đầu bằng tòa nhà, rồi thêm tầng và phòng trong từng tòa. Đổi giá phòng chỉ áp dụng cho hợp đồng lập sau, hợp đồng đang thuê giữ giá đã ký.':
    'Start with a building, then add floors and rooms in each building. A new room price only applies to leases created later; current leases keep the signed price.',
  // Tour: Sơ đồ phòng
  'Sơ đồ phòng': 'Room map',
  'Trạng thái từng phòng, lập hợp đồng cho phòng trống.': 'Status of every room, create leases for vacant rooms.',
  'Trạng thái phòng': 'Room status',
  'Trống, sắp vào ở, đang thuê, sắp hết hạn, báo trả phòng, bảo trì. Bấm một trạng thái để chỉ hiện các phòng đó.':
    'Vacant, moving in soon, rented, expiring, move-out notice, maintenance. Click a status to show only those rooms.',
  'Ô phòng': 'Room tiles',
  'Mỗi ô hiện người thuê, số người, hạn hợp đồng và số tiền còn nợ. Bấm phòng đang thuê để mở hợp đồng; bấm phòng trống để lập hợp đồng.':
    'Each tile shows the tenant, occupants, lease end date and amount owed. Click a rented room to open its lease; click a vacant room to create one.',
  'Lập hợp đồng thuê': 'Create a lease',
  'Chọn phòng, người thuê và người ở cùng, giá thuê, tiền cọc, kỳ thanh toán, dịch vụ và chỉ số điện nước đầu kỳ. Máy chặn hai hợp đồng trùng thời gian trên cùng một phòng.':
    'Choose the room, tenant and co-occupants, rent, deposit, billing cycle, services and opening meter readings. Overlapping leases on the same room are blocked.',
  // Tour: Hợp đồng
  'Hợp đồng thuê': 'Leases',
  'Hợp đồng': 'Leases',
  'Tìm hợp đồng, gia hạn, đổi giá, chuyển phòng, thanh lý và hoàn cọc.': 'Find leases, renew, change rent, transfer rooms, settle and refund deposits.',
  'Tìm và lọc': 'Search and filter',
  'Tìm theo tên, số điện thoại, số giấy tờ, phòng hoặc mã hợp đồng; lọc đang thuê, sắp vào, sắp hết hạn, còn nợ, đã thanh lý.':
    'Search by name, phone, ID number, room or lease code; filter rented, moving in, expiring, in debt, settled.',
  'Chi tiết hợp đồng': 'Lease details',
  'Bấm một hợp đồng để thu cọc, gia hạn, đổi giá thuê, sửa dịch vụ, báo trả phòng, chuyển phòng, ghi nhận tạm trú của người ở, hoặc thanh lý: trừ hư hỏng, cấn trừ cọc, hoàn phần dư (xem trước rồi mới chốt).':
    'Click a lease to collect the deposit, renew, change rent, edit services, record a move-out notice, transfer rooms, note residence registration of occupants, or settle: deduct damages, offset the deposit, refund the rest (preview before confirming).',
  'Xuất Excel': 'Export to Excel',
  'Tải danh sách hợp đồng về máy để lưu trữ hoặc gửi kế toán.': 'Download the lease list to keep or send to your accountant.',
  // Tour: Chỉ số điện nước
  'Chỉ số điện nước': 'Meter readings',
  'Ghi số điện, số nước hằng tháng cho cả dãy phòng, có ảnh đồng hồ.': 'Record monthly electricity and water readings for all rooms, with meter photos.',
  'Kỳ, tòa và ngày ghi': 'Period, building and reading date',
  'Chọn tháng cần chốt, lọc theo tòa và ngày đi ghi số. Dòng trên cùng cho biết đã chốt bao nhiêu phòng.':
    'Choose the month, filter by building and set the reading date. The line at the top shows how many rooms are done.',
  'Ghi số mới': 'Enter new readings',
  'Nhập số điện, số nước mới cho từng phòng; ô trống hiện số lần trước. Bấm biểu tượng máy ảnh để chụp ảnh đồng hồ làm bằng chứng. Số nhỏ hơn số cũ sẽ bị chặn.':
    'Enter the new electricity and water readings for each room; empty boxes show the previous reading. Click the camera icon to photograph the meter as proof. Readings lower than the previous one are rejected.',
  'Lưu một lần': 'Save in one go',
  'Bấm "Lưu" để ghi tất cả các số vừa nhập. Sau khi chốt xong, sang màn Hóa đơn để lập hóa đơn tháng.':
    'Click "Save" to record all readings entered. When done, go to the Invoices screen to create monthly invoices.',
  // Tour: Hóa đơn
  'Hóa đơn tháng và thu tiền': 'Monthly invoices and payments',
  'Hóa đơn': 'Invoices',
  'Lập hóa đơn tháng hàng loạt, thu tiền, nhắc nợ, in hóa đơn, phí chung.': 'Create monthly invoices in bulk, collect payments, send reminders, print invoices, shared costs.',
  'Hóa đơn và phí chung': 'Invoices and shared costs',
  'Thẻ Phí chung để ghi các khoản chung của tòa (điện hành lang, vệ sinh...) và chia cho các phòng theo phòng, theo người hoặc theo diện tích.':
    'The Shared costs tab records building-wide costs (corridor electricity, cleaning...) and splits them across rooms by room, by person or by area.',
  'Lập hóa đơn tháng': 'Create monthly invoices',
  'Một lần bấm lập hóa đơn cho mọi hợp đồng trong kỳ: tiền phòng, điện nước theo chỉ số, dịch vụ, phí chung, khoản phát sinh. Mỗi hợp đồng mỗi kỳ chỉ có một hóa đơn; phòng chưa chốt chỉ số sẽ được báo.':
    'One click creates invoices for every lease in the period: rent, utilities from readings, services, shared costs, extra charges. Each lease gets one invoice per period; rooms without readings are flagged.',
  'Lọc hóa đơn': 'Filter invoices',
  'Chọn kỳ, trạng thái (chưa thu, thu một phần, quá hạn...), tòa, hoặc tìm theo phòng, tên, mã.':
    'Choose the period, status (unpaid, partly paid, overdue...), building, or search by room, name, code.',
  'Thu tiền, nhắc nợ, in': 'Collect, remind, print',
  'Bấm một hóa đơn để thu tiền (thu từng phần được), chép tin nhắn nhắc tiền phòng, in hóa đơn, điều chỉnh có lý do hoặc hủy hóa đơn chưa thu.':
    'Click an invoice to collect payment (partial payments allowed), copy a rent reminder message, print it, adjust it with a reason or void an unpaid invoice.',
  // Tour: Người thuê
  'Người thuê': 'Tenants',
  'Danh sách người đứng hợp đồng và người ở cùng, sổ ghi nhận tạm trú.': 'Leaseholders and co-occupants, residence registration notes.',
  'Tìm người thuê': 'Find tenants',
  'Tìm theo tên, số điện thoại hoặc số giấy tờ.': 'Search by name, phone or ID number.',
  'Hồ sơ và tạm trú': 'Profiles and residence registration',
  'Mỗi người kèm hợp đồng đang ở. Cột tạm trú trong hợp đồng chỉ để chủ nhà ghi nhận đã thông báo lưu trú hay chưa; không thay việc khai báo với cơ quan chức năng.':
    'Each person is shown with their current lease. The residence registration column in the lease is only the landlord\'s own note; it does not replace declaring to the authorities.',
  // Tour: Bảo trì
  'Bảo trì phòng': 'Room maintenance',
  'Bảo trì': 'Maintenance',
  'Phiếu báo hỏng theo phòng, trạng thái, chi phí.': 'Repair tickets per room, status, cost.',
  'Báo hỏng': 'Report a fault',
  'Ghi phòng, nội dung hỏng, ghi chú. Có thể tính chi phí sửa cho người thuê.': 'Record the room, the fault and notes. The repair cost can be charged to the tenant.',
  'Theo dõi phiếu': 'Track tickets',
  'Xem phiếu chưa xong, đang xử lý hoặc tất cả. Bấm một phiếu để cập nhật trạng thái và chi phí.': 'See open, in-progress or all tickets. Click a ticket to update its status and cost.',
  // Tour: Báo cáo
  'Báo cáo và ca thu tiền': 'Reports and cash shifts',
  'Báo cáo': 'Reports',
  'Lấp đầy, doanh thu, công nợ theo kỳ; ca thu tiền; nhật ký thao tác.': 'Occupancy, revenue, receivables by period; cash shifts; audit log.',
  'Báo cáo, ca, nhật ký': 'Reports, shifts, log',
  'Báo cáo kỳ; Ca thu tiền để mở ca, đóng ca, đối soát tiền mặt; Nhật ký ai sửa, ai hủy, ai giảm giá kèm lý do.':
    'Period report; Cash shifts to open, close and reconcile cash; Audit log of who edited, voided or discounted, with reasons.',
  'Chọn khoảng kỳ': 'Choose the periods',
  'Chọn từ kỳ đến kỳ cần xem.': 'Choose the period range to view.',
  'Số liệu tổng': 'Totals',
  'Đã lập hóa đơn, thực thu, cọc thu / hoàn, công nợ hiện tại. Bên dưới là số liệu theo kỳ, theo tòa và công nợ theo người thuê.':
    'Invoiced, collected, deposits in / out, current receivables. Below: figures by period, by building and receivables by tenant.',
  'Xuất sổ thu chi': 'Export cash book',
  'Tải sổ thu chi trong khoảng kỳ đã chọn về máy (Excel / CSV).': 'Download the cash book for the selected periods (Excel / CSV).',
  // Hành trình
  'Hướng dẫn đầy đủ': 'Complete walkthrough',
  'Đi lần lượt qua các màn chính, từ cài đặt nhà trọ, khai báo phòng, lập hợp đồng, chốt điện nước tới lập hóa đơn và xem báo cáo.':
    'Goes through the main screens in order, from property settings, rooms and leases to meter readings, invoices and reports.',
  'Tiếp: {screen} →': 'Next: {screen} →',
  'Màn {screen}/{screens} · Bước {current}/{total}': 'Screen {screen}/{screens} · Step {current}/{total}',
  'Bỏ qua': 'Skip',
  'Dừng hướng dẫn': 'Stop the guide',
  'Xem toàn bộ từ đầu': 'Start from the beginning',
  'Tiếp tục từ chỗ dừng': 'Continue where you left off',
  'Đang dừng ở: {screen}': 'Stopped at: {screen}',
  'Từ màn này đến hết': 'From this screen to the end',
  'Chỉ màn này': 'This screen only',
  'Hướng dẫn theo từng màn': 'Guides by screen',
  'Xem lại một màn riêng lẻ.': 'Replay a single screen.',
  'Chạy liền mạch qua {n} màn; màn tài khoản của bạn không dùng sẽ tự bỏ qua.': 'Runs through {n} screens in one go; screens your account cannot use are skipped.',
};

export default en;
