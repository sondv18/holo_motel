// SPDX-License-Identifier: GPL-3.0-or-later
// Nội dung các tour của HOLO Motel. Chỉ là dữ liệu: câu tiếng Việt gốc (dịch ở ../i18n.en.ts) + tên data-tour.
// Thêm tour mới: viết một TourDef, thêm vào TOURS, gắn data-tour="..." vào JSX của màn tương ứng,
// thêm bản dịch tiếng Anh vào ../i18n.en.ts. onboarding.test.ts tự kiểm tra selector có trong mã nguồn.
// Nguyên tắc nội dung: sổ tạm trú chỉ để chủ nhà ghi nhận, không thay việc khai báo với cơ quan chức năng.
import type { ChecklistItemDef, JourneyDef, TourDef } from '../types.ts';

const welcome: TourDef = {
  id: 'welcome',
  title: 'Chào mừng đến HOLO Motel',
  screen: 'Tổng quan',
  summary: 'Làm quen menu, số liệu tổng quan và danh sách việc cần làm.',
  routes: ['/dashboard'],
  steps: [
    {
      // chỉ vào tiêu đề trang (không để hộp giữa màn hình): bộ chạy chờ trang Tổng quan vẽ xong rồi mới đếm
      // các bước có điều kiện (checklist, việc trong kỳ), bấm ❓ lúc trang còn đang tải không bỏ nhầm bước
      target: 'dash-head',
      route: '/dashboard',
      side: 'bottom',
      title: 'Chào mừng đến HOLO Motel',
      body: 'Hướng dẫn sẽ đi lần lượt qua các màn chính theo công việc hằng tháng của nhà trọ. Bấm "Tiếp" để xem, "Bỏ qua" để dừng; mở lại và tiếp tục bất cứ lúc nào ở mục Hướng dẫn.',
    },
    {
      target: ['nav-main', 'nav-mobile-menu'],
      title: 'Menu chính',
      body: 'Sơ đồ phòng, hợp đồng, chỉ số điện nước, hóa đơn, người thuê, bảo trì, báo cáo. Bạn chỉ thấy các màn mà tài khoản được phép dùng.',
      side: 'right',
    },
    {
      target: 'dash-stats',
      title: 'Số liệu tổng quan',
      body: 'Tỷ lệ lấp đầy, phòng trống, tiền đã lập hóa đơn trong tháng và công nợ (quá hạn, cọc đang giữ).',
      side: 'bottom',
    },
    {
      target: 'onb-checklist',
      optional: true,
      title: 'Việc cần làm để bắt đầu',
      body: 'Danh sách 6 việc tự đánh dấu khi bạn làm xong (tính từ dữ liệu nhà trọ). Bấm một việc để được hướng dẫn từng bước.',
      side: 'bottom',
    },
    {
      target: 'dash-todo',
      optional: true,
      title: 'Việc trong kỳ',
      body: 'Phòng chưa chốt chỉ số, hợp đồng chưa có hóa đơn, hóa đơn quá hạn, hợp đồng sắp hết hạn. Bấm một dòng để đi tới màn cần làm.',
      side: 'top',
    },
    {
      target: 'onb-help',
      title: 'Cần trợ giúp?',
      body: 'Nút ❓ ở góc màn hình mở hướng dẫn từ màn đang xem đến hết, hoặc chỉ màn đó. Trang Hướng dẫn trong menu cho xem lại toàn bộ hoặc tiếp tục từ chỗ dừng.',
      side: 'left',
    },
  ],
};

const storeInfo: TourDef = {
  id: 'store-info',
  title: 'Cài đặt nhà trọ',
  screen: 'Cài đặt',
  summary: 'Tên, địa chỉ in trên hóa đơn, tài khoản nhận chuyển khoản, dữ liệu mẫu.',
  routes: ['/settings'],
  perms: ['settings.manage'],
  steps: [
    {
      target: 'settings-shop',
      route: '/settings',
      title: 'Thông tin nhà trọ',
      body: 'Điền tên, địa chỉ, số điện thoại. Các thông tin này hiện trên hóa đơn gửi người thuê. Bấm "Lưu thay đổi" sau khi sửa.',
      side: 'bottom',
    },
    {
      target: 'settings-demo',
      optional: true,
      title: 'Dùng thử với dữ liệu mẫu',
      body: 'Chưa khai báo phòng nào thì có thể tạo dữ liệu mẫu (2 tòa, 15 phòng, hợp đồng, hóa đơn) để xem phần mềm chạy thế nào trước khi nhập dữ liệu thật.',
      side: 'top',
    },
    {
      target: 'settings-print',
      optional: true,
      title: 'In hóa đơn',
      body: 'Chọn khổ giấy và lời chào cuối hóa đơn. Hóa đơn tháng cũng in được khổ A5 / A4 từ màn Hóa đơn.',
      side: 'top',
    },
    {
      target: 'settings-tabs',
      title: 'Giao diện và tài khoản',
      body: 'Thẻ Giao diện để đổi ngôn ngữ, chế độ tối, màu chủ đạo, menu ngang hoặc dọc và bật / tắt hướng dẫn. Thẻ Tài khoản để đổi mật khẩu.',
      side: 'bottom',
    },
  ],
};

const venue: TourDef = {
  id: 'venue',
  title: 'Nhà, phòng và giá',
  screen: 'Nhà & phòng',
  summary: 'Khai báo tòa, tầng, phòng, giá thuê, dịch vụ tháng và giá điện nước.',
  routes: ['/rooms'],
  perms: ['venue.manage'],
  steps: [
    {
      target: 'rooms-tabs',
      route: '/rooms',
      title: 'Ba phần cần khai báo',
      body: 'Tòa, tầng, phòng (giá thuê, tiền cọc, số người tối đa); Dịch vụ tính theo phòng, theo người hoặc theo số lượng (rác, Internet, gửi xe); Giá điện nước cố định hoặc bậc thang, nước khoán theo người.',
      side: 'bottom',
    },
    {
      target: 'rooms-add-building',
      optional: true,
      title: 'Thêm tòa nhà',
      body: 'Bắt đầu bằng tòa nhà, rồi thêm tầng và phòng trong từng tòa. Đổi giá phòng chỉ áp dụng cho hợp đồng lập sau, hợp đồng đang thuê giữ giá đã ký.',
      side: 'left',
    },
  ],
};

const roomMap: TourDef = {
  id: 'map',
  title: 'Sơ đồ phòng',
  screen: 'Sơ đồ phòng',
  summary: 'Trạng thái từng phòng, lập hợp đồng cho phòng trống.',
  routes: ['/map'],
  perms: ['room.view'],
  steps: [
    {
      target: 'map-legend',
      route: '/map',
      optional: true,
      title: 'Trạng thái phòng',
      body: 'Trống, sắp vào ở, đang thuê, sắp hết hạn, báo trả phòng, bảo trì. Bấm một trạng thái để chỉ hiện các phòng đó.',
      side: 'bottom',
    },
    {
      target: 'map-rooms',
      optional: true,
      title: 'Ô phòng',
      body: 'Mỗi ô hiện người thuê, số người, hạn hợp đồng và số tiền còn nợ. Bấm phòng đang thuê để mở hợp đồng; bấm phòng trống để lập hợp đồng.',
      side: 'top',
    },
    {
      target: 'map-new-contract',
      optional: true,
      title: 'Lập hợp đồng thuê',
      body: 'Chọn phòng, người thuê và người ở cùng, giá thuê, tiền cọc, kỳ thanh toán, dịch vụ và chỉ số điện nước đầu kỳ. Máy chặn hai hợp đồng trùng thời gian trên cùng một phòng.',
      side: 'left',
    },
  ],
};

const contracts: TourDef = {
  id: 'contracts',
  title: 'Hợp đồng thuê',
  screen: 'Hợp đồng',
  summary: 'Tìm hợp đồng, gia hạn, đổi giá, chuyển phòng, thanh lý và hoàn cọc.',
  routes: ['/contracts'],
  perms: ['room.view'],
  steps: [
    {
      target: 'contracts-filter',
      route: '/contracts',
      title: 'Tìm và lọc',
      body: 'Tìm theo tên, số điện thoại, số giấy tờ, phòng hoặc mã hợp đồng; lọc đang thuê, sắp vào, sắp hết hạn, còn nợ, đã thanh lý.',
      side: 'bottom',
    },
    {
      target: 'contracts-list',
      optional: true,
      title: 'Chi tiết hợp đồng',
      body: 'Bấm một hợp đồng để thu cọc, gia hạn, đổi giá thuê, sửa dịch vụ, báo trả phòng, chuyển phòng, ghi nhận tạm trú của người ở, hoặc thanh lý: trừ hư hỏng, cấn trừ cọc, hoàn phần dư (xem trước rồi mới chốt).',
      side: 'top',
    },
    {
      target: 'contracts-export',
      optional: true,
      title: 'Xuất Excel',
      body: 'Tải danh sách hợp đồng về máy để lưu trữ hoặc gửi kế toán.',
      side: 'left',
    },
  ],
};

const meters: TourDef = {
  id: 'meters',
  title: 'Chốt chỉ số điện nước',
  screen: 'Chỉ số điện nước',
  summary: 'Ghi số điện, số nước hằng tháng cho cả dãy phòng, có ảnh đồng hồ.',
  routes: ['/meters'],
  perms: ['meter.read'],
  steps: [
    {
      target: 'meters-filter',
      route: '/meters',
      title: 'Kỳ, tòa và ngày ghi',
      body: 'Chọn tháng cần chốt, lọc theo tòa và ngày đi ghi số. Dòng trên cùng cho biết đã chốt bao nhiêu phòng.',
      side: 'bottom',
    },
    {
      target: 'meters-sheet',
      optional: true,
      title: 'Ghi số mới',
      body: 'Nhập số điện, số nước mới cho từng phòng; ô trống hiện số lần trước. Bấm biểu tượng máy ảnh để chụp ảnh đồng hồ làm bằng chứng. Số nhỏ hơn số cũ sẽ bị chặn.',
      side: 'top',
    },
    {
      target: 'meters-save',
      title: 'Lưu một lần',
      body: 'Bấm "Lưu" để ghi tất cả các số vừa nhập. Sau khi chốt xong, sang màn Hóa đơn để lập hóa đơn tháng.',
      side: 'left',
    },
  ],
};

const invoices: TourDef = {
  id: 'invoices',
  title: 'Hóa đơn tháng và thu tiền',
  screen: 'Hóa đơn',
  summary: 'Lập hóa đơn tháng hàng loạt, thu tiền, nhắc nợ, in hóa đơn, phí chung.',
  routes: ['/invoices'],
  perms: ['room.view'],
  steps: [
    {
      target: 'invoices-tabs',
      route: '/invoices',
      title: 'Hóa đơn và phí chung',
      body: 'Thẻ Phí chung để ghi các khoản chung của tòa (điện hành lang, vệ sinh...) và chia cho các phòng theo phòng, theo người hoặc theo diện tích.',
      side: 'bottom',
    },
    {
      target: 'invoices-generate',
      optional: true,
      title: 'Lập hóa đơn tháng',
      body: 'Một lần bấm lập hóa đơn cho mọi hợp đồng trong kỳ: tiền phòng, điện nước theo chỉ số, dịch vụ, phí chung, khoản phát sinh. Mỗi hợp đồng mỗi kỳ chỉ có một hóa đơn; phòng chưa chốt chỉ số sẽ được báo.',
      side: 'left',
    },
    {
      target: 'invoices-filter',
      title: 'Lọc hóa đơn',
      body: 'Chọn kỳ, trạng thái (chưa thu, thu một phần, quá hạn...), tòa, hoặc tìm theo phòng, tên, mã.',
      side: 'bottom',
    },
    {
      target: 'invoices-list',
      optional: true,
      title: 'Thu tiền, nhắc nợ, in',
      body: 'Bấm một hóa đơn để thu tiền (thu từng phần được), chép tin nhắn nhắc tiền phòng, in hóa đơn, điều chỉnh có lý do hoặc hủy hóa đơn chưa thu.',
      side: 'top',
    },
  ],
};

const tenants: TourDef = {
  id: 'tenants',
  title: 'Người thuê',
  screen: 'Người thuê',
  summary: 'Danh sách người đứng hợp đồng và người ở cùng, sổ ghi nhận tạm trú.',
  routes: ['/tenants'],
  perms: ['room.view'],
  steps: [
    {
      target: 'tenants-search',
      route: '/tenants',
      title: 'Tìm người thuê',
      body: 'Tìm theo tên, số điện thoại hoặc số giấy tờ.',
      side: 'bottom',
    },
    {
      target: 'tenants-list',
      optional: true,
      title: 'Hồ sơ và tạm trú',
      body: 'Mỗi người kèm hợp đồng đang ở. Cột tạm trú trong hợp đồng chỉ để chủ nhà ghi nhận đã thông báo lưu trú hay chưa; không thay việc khai báo với cơ quan chức năng.',
      side: 'top',
    },
  ],
};

const maintenance: TourDef = {
  id: 'maintenance',
  title: 'Bảo trì phòng',
  screen: 'Bảo trì',
  summary: 'Phiếu báo hỏng theo phòng, trạng thái, chi phí.',
  routes: ['/maintenance'],
  perms: ['room.view'],
  steps: [
    {
      target: 'maint-new',
      route: '/maintenance',
      optional: true,
      title: 'Báo hỏng',
      body: 'Ghi phòng, nội dung hỏng, ghi chú. Có thể tính chi phí sửa cho người thuê.',
      side: 'left',
    },
    {
      target: 'maint-filter',
      title: 'Theo dõi phiếu',
      body: 'Xem phiếu chưa xong, đang xử lý hoặc tất cả. Bấm một phiếu để cập nhật trạng thái và chi phí.',
      side: 'bottom',
    },
  ],
};

const reports: TourDef = {
  id: 'reports',
  title: 'Báo cáo và ca thu tiền',
  screen: 'Báo cáo',
  summary: 'Lấp đầy, doanh thu, công nợ theo kỳ; ca thu tiền; nhật ký thao tác.',
  routes: ['/reports'],
  perms: ['report.view'],
  steps: [
    {
      target: 'reports-tabs',
      route: '/reports',
      title: 'Báo cáo, ca, nhật ký',
      body: 'Báo cáo kỳ; Ca thu tiền để mở ca, đóng ca, đối soát tiền mặt; Nhật ký ai sửa, ai hủy, ai giảm giá kèm lý do.',
      side: 'bottom',
    },
    {
      target: 'reports-filter',
      title: 'Chọn khoảng kỳ',
      body: 'Chọn từ kỳ đến kỳ cần xem.',
      side: 'bottom',
    },
    {
      target: 'reports-stats',
      optional: true,
      title: 'Số liệu tổng',
      body: 'Đã lập hóa đơn, thực thu, cọc thu / hoàn, công nợ hiện tại. Bên dưới là số liệu theo kỳ, theo tòa và công nợ theo người thuê.',
      side: 'bottom',
    },
    {
      target: 'reports-export',
      title: 'Xuất sổ thu chi',
      body: 'Tải sổ thu chi trong khoảng kỳ đã chọn về máy (Excel / CSV).',
      side: 'bottom',
    },
  ],
};

// Chưa có tour "Có gì mới": 0.1.0 là bản đầu tiên. Bản sau thêm TourDef với whatsNewVersion (xem docs/onboarding.md).
export const TOURS: TourDef[] = [welcome, storeInfo, venue, roomMap, contracts, meters, invoices, tenants, maintenance, reports];

/**
 * Hành trình đầy đủ theo thứ tự công việc của nhà trọ: cài đặt → nhà, phòng, giá → lập hợp đồng (sơ đồ phòng)
 * → quản lý hợp đồng → chốt chỉ số điện nước → hóa đơn tháng và thu tiền → báo cáo. Màn không có quyền thì tự bỏ qua
 * (nhân viên: Tổng quan → Sơ đồ phòng → Hợp đồng → Chỉ số điện nước → Hóa đơn).
 */
export const FULL_JOURNEY: JourneyDef = {
  id: 'journey-full',
  title: 'Hướng dẫn đầy đủ',
  summary: 'Đi lần lượt qua các màn chính, từ cài đặt nhà trọ, khai báo phòng, lập hợp đồng, chốt điện nước tới lập hóa đơn và xem báo cáo.',
  tourIds: ['welcome', 'store-info', 'venue', 'map', 'contracts', 'meters', 'invoices', 'reports'],
  autoStartRoles: ['owner'],
};
export const JOURNEYS: JourneyDef[] = [FULL_JOURNEY];

/** Checklist người mới (chỉ hiện cho chủ nhà, xem CHECKLIST_PERM). */
export const CHECKLIST: ChecklistItemDef[] = [
  { id: 'store-info', title: 'Điền thông tin nhà trọ', tourId: 'store-info', fact: 'storeInfo' },
  { id: 'rooms', title: 'Khai báo tòa, tầng, phòng', tourId: 'venue', fact: 'hasRoom' },
  { id: 'first-contract', title: 'Lập hợp đồng đầu tiên', tourId: 'map', fact: 'hasContract' },
  { id: 'meters', title: 'Chốt chỉ số điện nước', tourId: 'meters', events: ['visit:/meters'] },
  { id: 'first-invoice', title: 'Lập hóa đơn tháng đầu tiên', tourId: 'invoices', fact: 'hasInvoice' },
  { id: 'reports', title: 'Xem báo cáo', tourId: 'reports', events: ['visit:/reports'] },
];

/** Quyền cần có để thấy checklist người mới (chủ nhà). */
export const CHECKLIST_PERM = 'settings.manage';
