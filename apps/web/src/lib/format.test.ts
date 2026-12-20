// SPDX-License-Identifier: GPL-3.0-or-later
// Định dạng tiền / số: số 0 không mang dấu âm (vd. tiền thối / chênh lệch ca bằng 0).
import { describe, expect, it } from 'vitest';
import { fmtNum, fmtVnd } from './format.ts';

const plain = (s: string) => s.replace(/\s/g, ' '); // Intl dùng khoảng trắng không ngắt

describe('fmtVnd / fmtNum', () => {
  it('số 0 âm hiện như 0', () => {
    expect(plain(fmtVnd(-0))).toBe('0 ₫');
    expect(plain(fmtVnd(-0.4))).toBe('0 ₫');
    expect(fmtVnd(-0)).not.toContain('-');
    expect(fmtNum(-0)).toBe('0');
    expect(fmtNum(-0.0001)).toBe('0');
  });

  it('số âm thật vẫn giữ dấu âm, số dương không đổi', () => {
    expect(plain(fmtVnd(-50000))).toBe('-50.000 ₫');
    expect(plain(fmtVnd(730000))).toBe('730.000 ₫');
    expect(fmtNum(1234.5)).toBe('1.234,5');
  });
});
