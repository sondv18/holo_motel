// SPDX-License-Identifier: GPL-3.0-or-later
// Menu theo quyền: vai trò có quyền thao tác ở một màn thì phải thấy mục menu của màn đó.
import { describe, expect, it } from 'vitest';
import { SYSTEM_ROLES, roleCan, type SystemRole } from '@motel/shared';
import { canSee } from './nav.ts';

const can = (r: SystemRole) => (p: Parameters<typeof roleCan>[1]) => roleCan(r, p);

describe('menu theo quyền', () => {
  it('nhân viên vận hành (có quyền mở / đóng ca) thấy mục Báo cáo & ca', () => {
    // lỗi cũ: mục chỉ hiện với report.view nên nhân viên không vào được màn mở / đóng ca
    expect(canSee('/reports', can('staff'))).toBe(true);
  });

  it('mọi vai trò có shift.manage hoặc report.view đều vào được màn Báo cáo & ca', () => {
    for (const r of SYSTEM_ROLES) {
      expect(canSee('/reports', can(r))).toBe(roleCan(r, 'shift.manage') || roleCan(r, 'report.view'));
    }
  });

  it('mục quản trị vẫn ẩn với vai trò không có quyền', () => {
    expect(canSee('/rooms', can('staff'))).toBe(false);
    expect(canSee('/users', can('manager'))).toBe(false);
    expect(canSee('/users', can('owner'))).toBe(true);
    expect(canSee('/guide', can('staff'))).toBe(true);
  });
});
