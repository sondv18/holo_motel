// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import {
  addMonths,
  allocate,
  daysInMonth,
  monthFraction,
  normalizeSearch,
  permissionsOf,
  prorate,
  rentCoverage,
  rentFor,
  roleCan,
  tieredCost,
  tiersValid,
  translate,
  utilityCost,
} from './index.ts';

describe('shared', () => {
  it('chuẩn hóa tìm kiếm tiếng Việt', () => {
    expect(normalizeSearch('  Đường  Phố Hà Nội ')).toBe('duong pho ha noi');
  });

  it('BR-21 quyền theo vai trò (đặc tả mục 9)', () => {
    expect(roleCan('owner', 'settings.manage')).toBe(true);
    expect(roleCan('manager', 'payment.refund')).toBe(true);
    expect(roleCan('manager', 'settings.manage')).toBe(false);
    expect(roleCan('accountant', 'invoice.create')).toBe(true);
    expect(roleCan('accountant', 'contract.terminate')).toBe(false);
    expect(roleCan('staff', 'meter.read')).toBe(true);
    expect(roleCan('staff', 'payment.refund')).toBe(false);
    expect(permissionsOf('staff')).toEqual(['room.view', 'tenant.manage', 'meter.read', 'maintenance.update', 'payment.collect', 'shift.manage']);
  });

  it('dịch câu có tham số', () => {
    expect(translate('vi', 'Xin chào {name}', { name: 'An' })).toBe('Xin chào An');
  });

  it('tiện ích tháng', () => {
    expect(addMonths('2026-12', 1)).toBe('2027-01');
    expect(addMonths('2027-01', -1)).toBe('2026-12');
    expect(daysInMonth('2028-02')).toBe(29);
  });
});

describe('tính tiền nhà trọ (docs/02-dac-ta.md mục 4)', () => {
  it('BR-06 tháng đủ đúng giá tháng, ngày lẻ theo tỷ lệ số ngày của tháng', () => {
    expect(prorate(3_000_000, '2026-12-01', '2026-12-31').amount).toBe(3_000_000);
    expect(prorate(3_100_000, '2026-12-17', '2026-12-31').amount).toBe(1_500_000); // 15/31
    expect(prorate(2_800_000, '2027-02-01', '2027-02-14').amount).toBe(1_400_000); // 14/28
    // qua hai tháng: lẻ + đủ
    expect(prorate(3_100_000, '2026-12-17', '2027-01-31').amount).toBe(1_500_000 + 3_100_000);
    expect(monthFraction('2026-12-01', '2027-01-31')).toBe(2);
  });

  it('BR-15 giá thuê đổi theo ngày hiệu lực, tách đoạn', () => {
    const steps = [
      { from: '2026-01-01', rent: 3_000_000 },
      { from: '2027-01-16', rent: 3_100_000 },
    ];
    const r = rentFor('2027-01-01', '2027-01-31', steps);
    expect(r.parts.map((p) => p.rent)).toEqual([3_000_000, 3_100_000]);
    expect(r.amount).toBe(Math.round((3_000_000 * 15) / 31) + Math.round((3_100_000 * 16) / 31));
  });

  it('BR-07 điện bậc thang lũy tiến và giá cố định', () => {
    const tiers = [
      { upTo: 50, price: 1_984 },
      { upTo: 100, price: 2_050 },
      { upTo: null, price: 2_380 },
    ];
    expect(tiersValid(tiers)).toBe(true);
    expect(tiersValid([{ upTo: null, price: 1 }, { upTo: 5, price: 2 }])).toBe(false);
    expect(tieredCost(120, tiers).amount).toBe(50 * 1_984 + 50 * 2_050 + 20 * 2_380);
    expect(tieredCost(30, tiers).parts).toHaveLength(1);
    expect(utilityCost(120, { mode: 'flat', price: 3_500, tiers: [] }).amount).toBe(420_000);
    expect(utilityCost(5, { mode: 'person', price: 100_000, tiers: [] }).amount).toBe(0);
  });

  it('BR-10 kỳ thanh toán: tháng đầu từ ngày vào, kỳ 3 tháng thu trước cả kỳ', () => {
    expect(rentCoverage('2026-12', '2026-12-17', null, 1)).toEqual({ from: '2026-12-17', to: '2026-12-31' });
    expect(rentCoverage('2027-01', '2026-12-17', '2026-12-31', 1)).toEqual({ from: '2027-01-01', to: '2027-01-31' });
    expect(rentCoverage('2026-12', '2026-12-17', null, 3)).toEqual({ from: '2026-12-17', to: '2027-02-28' });
    // đã thu trước tới hết tháng 2 thì kỳ tháng 1, 2 không thu tiền phòng
    expect(rentCoverage('2027-01', '2026-12-17', '2027-02-28', 3)).toBeNull();
    expect(rentCoverage('2027-03', '2026-12-17', '2027-02-28', 3)).toEqual({ from: '2027-03-01', to: '2027-05-31' });
  });

  it('BR-11 phân bổ phí chung, phần lẻ dồn vào phần đầu', () => {
    expect(allocate(100_000, [1, 1, 1])).toEqual([33_334, 33_333, 33_333]);
    expect(allocate(90_000, [2, 1])).toEqual([60_000, 30_000]);
    expect(allocate(1000, [])).toEqual([]);
  });
});
