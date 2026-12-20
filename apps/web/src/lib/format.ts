// SPDX-License-Identifier: GPL-3.0-or-later
import { addDays, zonedToMs } from '@motel/shared';
import { getLang } from './i18n.ts';
import { zone, zonedDay } from './zone.ts';

export const loc = () => (getLang() === 'en' ? 'en-US' : 'vi-VN');

/** Bỏ dấu âm của số 0 (vd. -0 khi đảo dấu một khoản 0 đ, hoặc số âm rất nhỏ làm tròn về 0) để không hiện "-0 ₫". */
const noNegZero = (n: number, digits = 0) => {
  const f = 10 ** digits;
  const r = Math.round(n * f) / f;
  return r === 0 ? 0 : r;
};
export const fmtNum = (n: number) => new Intl.NumberFormat(loc()).format(noNegZero(n, 3));
/** Tiền đồng: 70.000 ₫ (lưu số nguyên đồng). */
export const fmtVnd = (n: number) => new Intl.NumberFormat(loc(), { style: 'currency', currency: 'VND', maximumFractionDigits: 0 }).format(noNegZero(n));
export const fmtUsd = (n: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: n < 1 ? 4 : 2 }).format(n);
export const fmtDateTime = (ms: number | null | undefined) =>
  ms ? new Intl.DateTimeFormat(loc(), { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: zone() }).format(ms) : '';
export const fmtDate = (iso: string | null | undefined) => {
  if (!iso) return '';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
};

/** "5 phút trước" */
export function fmtAgo(ms: number): string {
  const s = Math.round((Date.now() - ms) / 1000);
  const rtf = new Intl.RelativeTimeFormat(loc(), { numeric: 'auto' });
  if (s < 60) return rtf.format(-s, 'second');
  if (s < 3600) return rtf.format(-Math.round(s / 60), 'minute');
  if (s < 86400) return rtf.format(-Math.round(s / 3600), 'hour');
  if (s < 30 * 86400) return rtf.format(-Math.round(s / 86400), 'day');
  return fmtDateTime(ms);
}

/** Ngày hôm nay theo múi giờ của cơ sở (không theo máy đang mở, không theo UTC), dạng yyyy-mm-dd. */
export const todayIso = (): string => zonedDay(Date.now());

/** Hôm nay + n ngày (giờ cơ sở). */
export const dayIso = (n = 0): string => (n ? addDays(todayIso(), n) : todayIso());

/** Đầu tháng hiện tại (00:00 ngày 1 giờ cơ sở), mili-giây UTC. */
export function monthStartMs(): number {
  const [y, m] = todayIso().split('-').map(Number);
  return zonedToMs(y!, m!, 1, 0, 0, zone());
}
