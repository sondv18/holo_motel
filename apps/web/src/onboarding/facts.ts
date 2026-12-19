// SPDX-License-Identifier: GPL-3.0-or-later
// Dữ kiện cho checklist người mới, đọc từ API có sẵn (chỉ GET, không sửa server).
// Mỗi dữ kiện đọc riêng: lỗi/thiếu quyền => undefined (coi như chưa biết, việc đó chưa đánh dấu).
import { apiGet } from './adapter.ts';
import type { Facts, Viewer } from './types.ts';

async function safe<T>(fn: () => Promise<T>): Promise<T | undefined> {
  try {
    return await fn();
  } catch {
    return undefined;
  }
}

export async function loadFacts(v: Viewer): Promise<Facts> {
  const has = (p: string) => v.permissions.includes(p);
  const view = has('room.view');
  const [shop, rooms, contracts, invoices] = await Promise.all([
    safe(() => apiGet<{ phone?: string | null; address?: string | null }>('/shop')),
    safe(() => apiGet<unknown[]>('/rooms')),
    view ? safe(() => apiGet<unknown[]>('/contracts?limit=1')) : undefined,
    view ? safe(() => apiGet<unknown[]>('/invoices?limit=1')) : undefined,
  ]);
  return {
    storeInfo: shop ? !!(shop.phone?.trim() || shop.address?.trim()) : undefined,
    hasRoom: Array.isArray(rooms) ? rooms.length > 0 : undefined,
    hasContract: Array.isArray(contracts) ? contracts.length > 0 : undefined,
    hasInvoice: Array.isArray(invoices) ? invoices.length > 0 : undefined,
  };
}
