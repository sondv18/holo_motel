// SPDX-License-Identifier: GPL-3.0-or-later
// Múi giờ của cơ sở cho giao diện. Máy chủ tính ngày nghiệp vụ (ngày ghi chỉ số, ngày thu tiền, kỳ hóa đơn,
// hạn hợp đồng) theo múi giờ của cơ sở (`today(ctx)`); giao diện dùng cùng múi giờ đó, không dùng múi giờ của
// máy đang mở (mở bản VPS từ máy ở múi giờ khác thì ngày mặc định, kỳ tháng, giờ hiển thị không lệch).
import { localDay } from '@motel/shared';

let ZONE: string | undefined;

/** Đặt múi giờ (từ /setup/status). Trống = múi giờ của máy đang mở. */
export function setZone(tz: string | null | undefined) {
  ZONE = tz || undefined;
}
export const zone = () => ZONE;

/** Ngày yyyy-mm-dd theo giờ cơ sở. */
export const zonedDay = (ms: number) => localDay(ms, ZONE);
