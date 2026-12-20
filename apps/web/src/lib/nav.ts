// SPDX-License-Identifier: GPL-3.0-or-later
// Quyền thấy từng mục menu (docs/02-dac-ta.md mục Phân quyền). Có MỘT trong các quyền là thấy mục đó.
import type { Permission } from '@motel/shared';

export const NAV_NEED: Record<string, Permission[]> = {
  '/map': ['room.view'],
  '/contracts': ['room.view'],
  '/meters': ['meter.read'],
  '/invoices': ['room.view'],
  '/tenants': ['room.view'],
  '/maintenance': ['room.view'],
  '/dashboard': ['room.view'],
  // màn "Báo cáo & ca": báo cáo kỳ cần report.view, tab Ca thu tiền cần shift.manage (nhân viên vận hành)
  '/reports': ['report.view', 'shift.manage'],
  '/rooms': ['venue.manage'],
  '/users': ['users.manage'],
};

export const canSee = (to: string, can: (p: Permission) => boolean) => {
  const need = NAV_NEED[to];
  return !need?.length || need.some((p) => can(p));
};
