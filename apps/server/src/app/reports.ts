// SPDX-License-Identifier: GPL-3.0-or-later
// Báo cáo: tổng quan hôm nay (lấp đầy, phòng trống, nợ, quá hạn, sắp hết hạn, chỉ số chưa chốt), báo cáo kỳ
// (doanh thu theo khoản, thực thu, công nợ, lấp đầy theo tháng, theo tòa), xuất CSV (mở bằng Excel).
import {
  addDays,
  addMonths,
  dayTimeToMs,
  daysBetween,
  daysInMonth,
  firstDay,
  lastDay,
  monthsBetween,
  type DashboardDto,
  type ReportDto,
} from '@motel/shared';
import type { Actor, AppContext } from '../core/context.ts';
import type { Row } from '../db/database.ts';
import { badRequest } from '../core/errors.ts';
import { requirePerm } from './perm.ts';
import { getBilling, today, tz } from './common.ts';
import { INV_SELECT, depositHeld, invoiceListItem, totalsOf } from './ledger.ts';
import { CONTRACT_SELECT, contractListItem } from './contracts.ts';

const cell = (v: unknown) => {
  const s = v == null ? '' : String(v);
  // Chống chèn công thức khi mở bằng Excel.
  const safe = /^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s) ? `'${s}` : s;
  return /[",\n;]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};
export function toCsv(header: string[], rows: unknown[][]): string {
  return '﻿' + [header, ...rows].map((r) => r.map(cell).join(',')).join('\r\n');
}

const monthRange = (ctx: AppContext, ym: string) => {
  const zone = tz(ctx);
  return [dayTimeToMs(firstDay(ym), '00:00', zone), dayTimeToMs(addDays(lastDay(ym), 1), '00:00', zone)] as const;
};

export function dashboard(ctx: AppContext, actor: Actor): DashboardDto {
  requirePerm(actor, 'room.view');
  const d = today(ctx);
  const period = d.slice(0, 7);
  const soon = addDays(d, getBilling(ctx).expiringDays);
  const rooms = ctx.db.all<Row>('SELECT r.*, b.name AS building_name FROM rooms r JOIN floors f ON f.id = r.floor_id JOIN buildings b ON b.id = f.building_id WHERE r.active = 1 ORDER BY b.sort, f.sort, r.sort, r.name COLLATE NOCASE');
  const active = ctx.db.all<Row>(`${CONTRACT_SELECT} WHERE c.status = 'active' ORDER BY c.end_date`);
  const occupiedRooms = new Set(active.filter((c) => c.start_date <= d).map((c) => c.room_id));
  const upcomingRooms = new Set(active.filter((c) => c.start_date > d).map((c) => c.room_id));
  const people = (ctx.db.get<Row>("SELECT COUNT(*) AS n FROM occupants o JOIN contracts c ON c.id = o.contract_id WHERE c.status = 'active' AND c.start_date <= ? AND o.to_date IS NULL", d)!.n as number) ?? 0;
  const [ms, me] = monthRange(ctx, period);
  const invoicedThisMonth = ctx.db.all<Row>("SELECT * FROM invoices WHERE voided = 0 AND period = ?", period).reduce((n, i) => n + totalsOf(ctx, i, d).total, 0);
  const collectedThisMonth =
    (ctx.db.get<Row>("SELECT COALESCE(SUM(CASE WHEN kind IN ('refund','deposit_out') THEN -amount ELSE amount END),0) AS n FROM payments WHERE method IN ('cash','transfer','card') AND created_at >= ? AND created_at < ?", ms, me)!.n as number) ?? 0;
  const openInv = ctx.db.all<Row>(`${INV_SELECT} WHERE i.voided = 0 ORDER BY i.due_date`).map((r) => invoiceListItem(ctx, r, d)).filter((x) => x.balance > 0);
  const overdue = openInv.filter((x) => x.overdue);
  // Phòng đang thuê chưa chốt chỉ số tháng này (điện).
  const missingReadings = active.filter(
    (c) => c.start_date <= d && c.start_date.slice(0, 7) < period && !ctx.db.get("SELECT 1 FROM meter_readings WHERE contract_id = ? AND kind = 'electric' AND substr(read_on, 1, 7) = ?", c.id, period),
  ).length;
  const invoicesMissing = active.filter((c) => c.start_date <= lastDay(period) && !ctx.db.get("SELECT 1 FROM invoices WHERE contract_id = ? AND period = ? AND voided = 0", c.id, period)).length;
  const lastOut = new Map<string, string>();
  for (const r of ctx.db.all<Row>("SELECT room_id, MAX(COALESCE(to_date, '')) AS d FROM contract_rooms GROUP BY room_id")) if (r.d) lastOut.set(r.room_id, r.d);
  const vacant = rooms.filter((r) => !occupiedRooms.has(r.id));
  return {
    today: d,
    period,
    roomsTotal: rooms.length,
    occupied: occupiedRooms.size,
    vacant: vacant.filter((r) => !r.maintenance && !upcomingRooms.has(r.id)).length,
    maintenance: rooms.filter((r) => r.maintenance && !occupiedRooms.has(r.id)).length,
    upcoming: upcomingRooms.size,
    occupancy: rooms.length ? Math.round((occupiedRooms.size / rooms.length) * 1000) / 10 : 0,
    people,
    invoicedThisMonth,
    collectedThisMonth,
    debtTotal: openInv.reduce((n, x) => n + x.balance, 0),
    overdueTotal: overdue.reduce((n, x) => n + x.balance, 0),
    depositHeld: active.reduce((n, c) => n + depositHeld(ctx, c.id), 0),
    missingReadings,
    invoicesMissing,
    openTickets: (ctx.db.get<Row>("SELECT COUNT(*) AS n FROM tickets WHERE status IN ('open','doing')")!.n as number) ?? 0,
    expiring: active.filter((c) => c.start_date <= d && (c.end_date <= soon || c.planned_move_out)).slice(0, 30).map((c) => contractListItem(ctx, c, d)),
    overdueInvoices: overdue.slice(0, 30),
    vacantRooms: vacant.filter((r) => !r.maintenance && !upcomingRooms.has(r.id)).map((r) => ({ id: r.id, name: r.name, buildingName: r.building_name, rent: r.rent, since: lastOut.get(r.id) ?? null })),
  };
}

/** Số ngày phòng có người thuê trong tháng (để tính tỷ lệ lấp đầy theo tháng). */
function occupiedDays(ctx: AppContext, ym: string): number {
  const a = firstDay(ym);
  const b = lastDay(ym);
  let n = 0;
  for (const h of ctx.db.all<Row>("SELECT cr.from_date, cr.to_date, c.status FROM contract_rooms cr JOIN contracts c ON c.id = cr.contract_id WHERE c.status <> 'cancelled' AND cr.from_date <= ? AND (cr.to_date IS NULL OR cr.to_date >= ?)", b, a)) {
    const s = h.from_date > a ? h.from_date : a;
    const e = h.to_date && h.to_date < b ? h.to_date : b;
    if (e >= s) n += daysBetween(s, e) + 1;
  }
  return n;
}

export function report(ctx: AppContext, actor: Actor, from: string, to: string): ReportDto {
  requirePerm(actor, 'report.view');
  if (to < from) throw badRequest('Kỳ cuối phải sau kỳ đầu');
  if (monthsBetween(from, to) > 36) throw badRequest('Tối đa 36 tháng');
  const d = today(ctx);
  const roomsTotal = (ctx.db.get<Row>('SELECT COUNT(*) AS n FROM rooms WHERE active = 1')!.n as number) ?? 0;
  const invs = ctx.db.all<Row>("SELECT * FROM invoices WHERE voided = 0 AND period >= ? AND period <= ?", from, to);
  const byKind: Record<string, number> = {};
  let adjustments = 0;
  let invoiced = 0;
  for (const i of invs) {
    for (const l of ctx.db.all<Row>('SELECT kind, amount FROM invoice_lines WHERE invoice_id = ?', i.id)) byKind[l.kind] = (byKind[l.kind] ?? 0) + l.amount;
    const t = totalsOf(ctx, i, d);
    adjustments += t.total - i.subtotal;
    invoiced += t.total;
  }
  const [ms] = monthRange(ctx, from);
  const [, me] = monthRange(ctx, to);
  const pays = ctx.db.all<Row>("SELECT kind, method, amount, created_at FROM payments WHERE method IN ('cash','transfer','card') AND created_at >= ? AND created_at < ?", ms, me);
  const byMethod: Record<string, number> = {};
  let collected = 0;
  let refunded = 0;
  let depositIn = 0;
  let depositOut = 0;
  for (const p of pays) {
    if (p.kind === 'payment') {
      collected += p.amount;
      byMethod[p.method] = (byMethod[p.method] ?? 0) + p.amount;
    } else if (p.kind === 'refund') {
      refunded += p.amount;
      byMethod[p.method] = (byMethod[p.method] ?? 0) - p.amount;
    } else if (p.kind === 'deposit_in') depositIn += p.amount;
    else depositOut += p.amount;
  }
  const months: ReportDto['months'] = [];
  for (let m = from; m <= to; m = addMonths(m, 1)) {
    const [a, b] = monthRange(ctx, m);
    const cap = roomsTotal * daysInMonth(m);
    months.push({
      period: m,
      occupancy: cap ? Math.round((occupiedDays(ctx, m) / cap) * 1000) / 10 : 0,
      invoiced: invs.filter((i) => i.period === m).reduce((n, i) => n + totalsOf(ctx, i, d).total, 0),
      collected:
        (ctx.db.get<Row>("SELECT COALESCE(SUM(CASE WHEN kind = 'refund' THEN -amount ELSE amount END),0) AS n FROM payments WHERE kind IN ('payment','refund') AND method IN ('cash','transfer','card') AND created_at >= ? AND created_at < ?", a, b)!.n as number) ?? 0,
    });
  }
  // Công nợ hiện tại theo hợp đồng.
  const debtMap = new Map<string, { contractId: string; code: string; roomName: string; tenantName: string; debt: number; oldestDue: string }>();
  for (const r of ctx.db.all<Row>(`${INV_SELECT} WHERE i.voided = 0 ORDER BY i.due_date`)) {
    const it = invoiceListItem(ctx, r, d);
    if (it.balance <= 0) continue;
    const cur = debtMap.get(it.contractId) ?? { contractId: it.contractId, code: it.contractCode, roomName: it.roomName, tenantName: it.tenantName, debt: 0, oldestDue: it.dueDate };
    cur.debt += it.balance;
    if (it.dueDate < cur.oldestDue) cur.oldestDue = it.dueDate;
    debtMap.set(it.contractId, cur);
  }
  const debtors = [...debtMap.values()].sort((a, b) => b.debt - a.debt);
  const byBuilding = ctx.db.all<Row>('SELECT * FROM buildings WHERE active = 1 ORDER BY sort, name').map((b) => {
    const rooms = ctx.db.all<Row>('SELECT r.id FROM rooms r JOIN floors f ON f.id = r.floor_id WHERE f.building_id = ? AND r.active = 1', b.id).map((r) => r.id as string);
    const cs = ctx.db.all<Row>(`SELECT c.id, c.room_id FROM contracts c JOIN rooms r ON r.id = c.room_id JOIN floors f ON f.id = r.floor_id WHERE f.building_id = ?`, b.id);
    const cids = new Set(cs.map((c) => c.id as string));
    return {
      buildingName: b.name,
      rooms: rooms.length,
      occupied: new Set(ctx.db.all<Row>(`SELECT c.room_id FROM contracts c JOIN rooms r ON r.id = c.room_id JOIN floors f ON f.id = r.floor_id WHERE f.building_id = ? AND c.status = 'active' AND c.start_date <= ?`, b.id, d).map((c) => c.room_id)).size,
      invoiced: invs.filter((i) => cids.has(i.contract_id)).reduce((n, i) => n + totalsOf(ctx, i, d).total, 0),
      debt: debtors.filter((x) => cids.has(x.contractId)).reduce((n, x) => n + x.debt, 0),
    };
  });
  return {
    from,
    to,
    months,
    byKind,
    adjustments,
    invoiced,
    collected,
    refunded,
    byMethod,
    depositIn,
    depositOut,
    outstanding: debtors.reduce((n, x) => n + x.debt, 0),
    byBuilding,
    debtors,
    newContracts: (ctx.db.get<Row>("SELECT COUNT(*) AS n FROM contracts WHERE status <> 'cancelled' AND substr(start_date,1,7) BETWEEN ? AND ?", from, to)!.n as number) ?? 0,
    endedContracts: (ctx.db.get<Row>("SELECT COUNT(*) AS n FROM contracts WHERE status = 'ended' AND substr(move_out_date,1,7) BETWEEN ? AND ?", from, to)!.n as number) ?? 0,
  };
}

// ---------- xuất CSV
const KIND_VI: Record<string, string> = { deposit_in: 'Thu cọc', deposit_out: 'Hoàn / cấn trừ cọc', payment: 'Thu tiền', refund: 'Hoàn tiền' };
const METHOD_VI: Record<string, string> = { cash: 'Tiền mặt', transfer: 'Chuyển khoản', card: 'Thẻ', deposit: 'Cấn trừ cọc', offset: 'Bù trừ' };

export function paymentsCsv(ctx: AppContext, actor: Actor, from: string, to: string): string {
  requirePerm(actor, 'report.view');
  const [ms] = monthRange(ctx, from);
  const [, me] = monthRange(ctx, to);
  const zone = tz(ctx);
  const rows = ctx.db.all<Row>(
    `SELECT p.*, c.code AS contract_code, i.code AS invoice_code, r.name AS room_name, t.full_name AS tenant_name, u.full_name FROM payments p
     JOIN contracts c ON c.id = p.contract_id JOIN rooms r ON r.id = c.room_id JOIN tenants t ON t.id = c.tenant_id
     LEFT JOIN invoices i ON i.id = p.invoice_id LEFT JOIN users u ON u.id = p.created_by
     WHERE p.created_at >= ? AND p.created_at < ? ORDER BY p.created_at`,
    ms,
    me,
  );
  const fmt = new Intl.DateTimeFormat('vi-VN', { timeZone: zone, dateStyle: 'short', timeStyle: 'short' });
  return toCsv(
    ['Thời gian', 'Số phiếu', 'Hợp đồng', 'Hóa đơn', 'Phòng', 'Người thuê', 'Loại', 'Hình thức', 'Số tiền', 'Ghi chú', 'Người ghi'],
    rows.map((p) => [fmt.format(p.created_at), p.code, p.contract_code, p.invoice_code ?? '', p.room_name, p.tenant_name, KIND_VI[p.kind] ?? p.kind, METHOD_VI[p.method] ?? p.method, p.kind === 'refund' || p.kind === 'deposit_out' ? -p.amount : p.amount, p.note, p.full_name ?? '']),
  );
}

export function invoicesCsv(ctx: AppContext, actor: Actor, period: string): string {
  requirePerm(actor, 'report.view');
  const d = today(ctx);
  const rows = ctx.db.all<Row>(`${INV_SELECT} WHERE i.period = ? ORDER BY b.sort, r.sort, r.name COLLATE NOCASE`, period);
  const kinds = ['rent', 'service', 'electric', 'water', 'shared', 'charge', 'damage', 'credit'];
  return toCsv(
    ['Số hóa đơn', 'Kỳ', 'Tòa', 'Phòng', 'Người thuê', 'Điện thoại', 'Tiền phòng', 'Dịch vụ', 'Điện', 'Nước', 'Phí chung', 'Phát sinh', 'Hư hỏng', 'Hoàn trừ', 'Điều chỉnh', 'Tổng', 'Đã thu', 'Còn nợ', 'Hạn trả', 'Trạng thái'],
    rows.map((r) => {
      const it = invoiceListItem(ctx, r, d);
      const by: Record<string, number> = {};
      for (const l of ctx.db.all<Row>('SELECT kind, amount FROM invoice_lines WHERE invoice_id = ?', r.id)) by[l.kind] = (by[l.kind] ?? 0) + l.amount;
      return [it.code, it.period, it.buildingName, it.roomName, it.tenantName, it.tenantPhone, ...kinds.map((k) => by[k] ?? 0), it.total - r.subtotal, it.total, it.paid, it.balance, it.dueDate, r.voided ? 'Đã hủy' : it.status];
    }),
  );
}

export function contractsCsv(ctx: AppContext, actor: Actor): string {
  requirePerm(actor, 'report.view');
  const d = today(ctx);
  const rows = ctx.db.all<Row>(`${CONTRACT_SELECT} ORDER BY c.status, b.sort, r.sort, r.name COLLATE NOCASE`);
  return toCsv(
    ['Số hợp đồng', 'Trạng thái', 'Tòa', 'Phòng', 'Người thuê', 'Điện thoại', 'Số người', 'Bắt đầu', 'Hết hạn', 'Ngày trả phòng', 'Giá thuê', 'Cọc đang giữ', 'Còn nợ'],
    rows.map((r) => {
      const c = contractListItem(ctx, r, d);
      return [c.code, c.phase, c.buildingName, c.roomName, c.tenantName, c.tenantPhone, c.people, c.startDate, c.endDate, c.moveOutDate ?? c.plannedMoveOut ?? '', c.rent, c.depositHeld, c.debt];
    }),
  );
}
