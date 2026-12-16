// SPDX-License-Identifier: GPL-3.0-or-later
// Vai trò và quyền trong nhà trọ / chung cư mini (docs/02-dac-ta.md mục 9 Phân quyền).

export type SystemRole = 'owner' | 'manager' | 'accountant' | 'staff';
export const SYSTEM_ROLES: SystemRole[] = ['owner', 'manager', 'accountant', 'staff'];

export const ROLE_LABELS: Record<SystemRole, string> = {
  owner: 'Chủ nhà',
  manager: 'Quản lý',
  accountant: 'Kế toán',
  staff: 'Nhân viên vận hành',
};

/** Quyền. Giao diện ẩn/hiện theo quyền; máy chủ luôn kiểm lại. */
export type Permission =
  | 'room.view' // xem sơ đồ phòng, hợp đồng, người thuê, hóa đơn
  | 'tenant.manage' // hồ sơ người thuê, người ở cùng, ghi nhận tạm trú
  | 'contract.create' // lập hợp đồng
  | 'contract.edit' // gia hạn, đổi giá, chuyển phòng, điều khoản, báo trả phòng
  | 'contract.terminate' // thanh lý, hủy hợp đồng
  | 'meter.read' // chốt chỉ số điện nước
  | 'invoice.create' // lập hóa đơn tháng, phát sinh, phí chung
  | 'invoice.void' // hủy hóa đơn chưa thu
  | 'price.override' // điều chỉnh hóa đơn (giảm / tăng), sửa chỉ số đã ghi
  | 'payment.collect' // thu tiền, thu cọc
  | 'payment.refund' // hoàn cọc / hoàn tiền
  | 'payment.debt' // thanh lý còn nợ (ghi công nợ)
  | 'maintenance.update' // bảo trì phòng
  | 'shift.manage' // mở / đóng ca thu tiền của mình
  | 'report.view' // báo cáo, xuất Excel
  | 'audit.view' // nhật ký thao tác
  | 'venue.manage' // tòa, tầng, phòng, dịch vụ, biểu giá
  | 'settings.manage' // thông tin cơ sở
  | 'users.manage'; // tài khoản đăng nhập

const ALL: Permission[] = [
  'room.view',
  'tenant.manage',
  'contract.create',
  'contract.edit',
  'contract.terminate',
  'meter.read',
  'invoice.create',
  'invoice.void',
  'price.override',
  'payment.collect',
  'payment.refund',
  'payment.debt',
  'maintenance.update',
  'shift.manage',
  'report.view',
  'audit.view',
  'venue.manage',
  'settings.manage',
  'users.manage',
];

const MATRIX: Record<SystemRole, Permission[]> = {
  owner: ALL,
  manager: ALL.filter((p) => p !== 'settings.manage' && p !== 'users.manage'),
  accountant: ['room.view', 'meter.read', 'invoice.create', 'payment.collect', 'shift.manage', 'report.view', 'audit.view'],
  staff: ['room.view', 'tenant.manage', 'meter.read', 'maintenance.update', 'payment.collect', 'shift.manage'],
};

export function roleCan(role: SystemRole, p: Permission): boolean {
  return MATRIX[role]?.includes(p) ?? false;
}

export function permissionsOf(role: SystemRole): Permission[] {
  return [...(MATRIX[role] ?? [])];
}

export const isOwner = (r: SystemRole) => r === 'owner';
