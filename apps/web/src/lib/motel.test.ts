// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { canChargeTenant } from './motel.ts';

describe('phiếu bảo trì: tính chi phí cho người thuê', () => {
  const base = { rented: true, charged: false, cost: 200_000, canInvoice: true };
  it('hiện khi phòng có người thuê, có chi phí, chưa tính, có quyền lập phát sinh', () => {
    expect(canChargeTenant(base)).toBe(true);
  });
  it('ẩn với tài khoản không có quyền lập phát sinh (lỗi cũ: nhân viên vận hành bật được rồi máy chủ báo lỗi)', () => {
    expect(canChargeTenant({ ...base, canInvoice: false })).toBe(false);
  });
  it('ẩn khi phòng trống, chi phí 0 hoặc đã tính', () => {
    expect(canChargeTenant({ ...base, rented: false })).toBe(false);
    expect(canChargeTenant({ ...base, cost: 0 })).toBe(false);
    expect(canChargeTenant({ ...base, charged: true })).toBe(false);
  });
});
