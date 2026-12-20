// SPDX-License-Identifier: GPL-3.0-or-later
// Nhãn, màu và tiện ích dùng chung cho các màn nhà trọ.
import type { ContractPhase, InvoiceStatus, LedgerMethod, RoomStatus } from '@motel/shared';
import { api } from './api.ts';
import { dayIso } from './format.ts';

export const ROOM_STATUS: Record<RoomStatus, { label: string; box: string; dot: string }> = {
  vacant: { label: 'Trống', box: 'border-emerald-300 bg-emerald-50 hover:border-emerald-400', dot: 'bg-emerald-500' },
  upcoming: { label: 'Sắp vào ở', box: 'border-sky-300 bg-sky-50 hover:border-sky-400', dot: 'bg-sky-500' },
  occupied: { label: 'Đang thuê', box: 'border-brand-400 bg-brand-50 hover:border-brand-500', dot: 'bg-brand-500' },
  expiring: { label: 'Sắp hết hạn', box: 'border-amber-400 bg-amber-50 hover:border-amber-500', dot: 'bg-amber-500' },
  leaving: { label: 'Báo trả phòng', box: 'border-violet-300 bg-violet-50 hover:border-violet-400', dot: 'bg-violet-500' },
  maintenance: { label: 'Bảo trì', box: 'border-slate-300 bg-slate-100 opacity-80', dot: 'bg-slate-400' },
};

export const PHASE_COLOR: Record<ContractPhase, string> = {
  upcoming: 'blue',
  active: 'brand',
  expiring: 'amber',
  overdue: 'red',
  ended: 'slate',
  cancelled: 'red',
};

export const INVOICE_COLOR: Record<InvoiceStatus, string> = { unpaid: 'amber', partial: 'blue', paid: 'emerald', void: 'slate' };

export const METHOD_LABELS: Record<LedgerMethod, string> = { cash: 'Tiền mặt', transfer: 'Chuyển khoản', card: 'Thẻ', deposit: 'Cấn trừ cọc', offset: 'Bù trừ' };
export const LEDGER_KIND_LABELS: Record<string, string> = { deposit_in: 'Thu cọc', deposit_out: 'Hoàn / cấn trừ cọc', payment: 'Thu tiền', refund: 'Hoàn tiền' };

const p2 = (n: number) => String(n).padStart(2, '0');
/** Ngày hôm nay (giờ cơ sở) + n ngày, dạng yyyy-mm-dd. */
export { dayIso };
export const thisMonth = () => dayIso().slice(0, 7);
export function shiftMonth(ym: string, n: number): string {
  const [y, m] = ym.split('-').map(Number);
  const k = y! * 12 + (m! - 1) + n;
  return `${Math.floor(k / 12)}-${p2((k % 12) + 1)}`;
}
/** Cộng tháng vào ngày (giữ ngày, kẹp cuối tháng), trừ 1 ngày: ngày hết hạn của hợp đồng n tháng. */
export function endAfterMonths(start: string, n: number): string {
  const [y, m, d] = start.split('-').map(Number);
  const last = new Date(y!, m! - 1 + n + 1, 0).getDate();
  const t = new Date(y!, m! - 1 + n, Math.min(d!, last) - 1);
  return `${t.getFullYear()}-${p2(t.getMonth() + 1)}-${p2(t.getDate())}`;
}
/** Phiếu bảo trì: chỉ hiện ô "Tính chi phí cho người thuê" khi máy chủ sẽ nhận (cần quyền lập phát sinh invoice.create). */
export const canChargeTenant = (o: { rented: boolean; charged: boolean; cost: number; canInvoice: boolean }) => o.canInvoice && o.rented && !o.charged && o.cost > 0;
export const fmtMonth = (ym: string) => `${ym.slice(5, 7)}/${ym.slice(0, 4)}`;

/** Thu nhỏ ảnh (cạnh dài 1280px, JPEG) rồi tải lên; trả id ảnh. */
export async function uploadPhoto(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((ok, bad) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = () => bad(new Error('Không đọc được ảnh'));
      i.src = url;
    });
    const scale = Math.min(1, 1280 / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.round(img.width * scale);
    c.height = Math.round(img.height * scale);
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    const dataUrl = c.toDataURL('image/jpeg', 0.8);
    return (await api.post<{ id: string }>('/photos', { dataUrl })).id;
  } finally {
    URL.revokeObjectURL(url);
  }
}
export const photoUrl = (id: string) => `/api/v1/photos/${id}`;
