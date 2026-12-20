// SPDX-License-Identifier: GPL-3.0-or-later
// Giao diện tính ngày / kỳ theo múi giờ của cơ sở, không theo máy đang mở.
// Test chạy với TZ=UTC; cơ sở ở Việt Nam (UTC+7) => lỗi cũ (dùng giờ máy) lệch 7 tiếng.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setZone, zonedDay } from './zone.ts';
import { dayIso, fmtDateTime, monthStartMs, todayIso } from './format.ts';
import { thisMonth } from './motel.ts';

const VN = 'Asia/Ho_Chi_Minh';
// 31/12/2026 23:30 giờ Việt Nam = 16:30 UTC
const T = Date.UTC(2026, 11, 31, 16, 30);

beforeEach(() => setZone(VN));
afterEach(() => {
  setZone(undefined);
  vi.useRealTimers();
});

describe('múi giờ của cơ sở', () => {
  it('ngày nghiệp vụ: 23:30 VN vẫn là ngày 31, 00:30 VN đã là ngày 1 tháng sau', () => {
    expect(zonedDay(T)).toBe('2026-12-31');
    expect(zonedDay(T + 60 * 60_000)).toBe('2027-01-01');
  });

  it('hôm nay, ngày mặc định, kỳ tháng, đầu tháng theo giờ cơ sở', () => {
    vi.useFakeTimers();
    vi.setSystemTime(T + 60 * 60_000); // 00:30 ngày 1/1/2027 giờ VN, còn là 17:30 ngày 31/12 theo UTC
    expect(todayIso()).toBe('2027-01-01');
    expect(dayIso(30)).toBe('2027-01-31');
    expect(dayIso(-1)).toBe('2026-12-31');
    expect(thisMonth()).toBe('2027-01');
    expect(monthStartMs()).toBe(Date.UTC(2026, 11, 31, 17, 0));
  });

  it('hiển thị giờ theo giờ cơ sở', () => {
    expect(fmtDateTime(T)).toContain('23:30');
    expect(fmtDateTime(T)).toContain('31/12/2026');
  });
});
