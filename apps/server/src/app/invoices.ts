// SPDX-License-Identifier: GPL-3.0-or-later
// Hóa đơn: dựng dòng tiền (tiền phòng theo kỳ, dịch vụ, điện nước theo chỉ số, phí chung, phát sinh),
// lập hóa đơn tháng hàng loạt chống trùng, điều chỉnh có lịch sử, hủy hóa đơn chưa thu, khoản phát sinh,
// phân bổ phí chung. Xem docs/02-dac-ta.md mục 4–5.
import type { z } from 'zod';
import {
  addDays,
  allocate,
  lastDay,
  monthOf,
  normalizeSearch,
  prorate,
  rentCoverage,
  rentFor,
  utilityCost,
  type AdjustInput,
  type ChargeInput,
  type GenerateInput,
  type GenerateResultDto,
  type InvoiceDto,
  type InvoiceKind,
  type InvoiceLineDto,
  type InvoiceListItemDto,
  type InvoiceQuery,
  type RentStep,
  type SharedCostDto,
  type SharedCostInput,
  type UtilityTariff,
  type VoidInput,
} from '@motel/shared';
import type { Actor, AppContext } from '../core/context.ts';
import type { Row } from '../db/database.ts';
import { badRequest, conflict, notFound } from '../core/errors.ts';
import { uuidv7 } from '../core/ids.ts';
import { requirePerm } from './perm.ts';
import { markKey, newCode, seenKey, today, userName } from './common.ts';
import { INV_SELECT, adjustmentsOf, invoiceListItem, ledgerOf, paidOfInvoice, totalsOf } from './ledger.ts';

const fmtD = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
const fmtN = (n: number) => n.toLocaleString('vi-VN');

export function loadContract(ctx: AppContext, id: string): Row {
  const c = ctx.db.get<Row>('SELECT * FROM contracts WHERE id = ?', id);
  if (!c) throw notFound('Hợp đồng');
  return c;
}

export const rentSteps = (ctx: AppContext, contractId: string): RentStep[] =>
  ctx.db.all<Row>('SELECT effective_from, rent FROM contract_rents WHERE contract_id = ? ORDER BY effective_from, created_at', contractId).map((r) => ({ from: r.effective_from, rent: r.rent }));

export const peopleOf = (ctx: AppContext, contractId: string): number =>
  (ctx.db.get<Row>('SELECT COUNT(*) AS n FROM occupants WHERE contract_id = ? AND to_date IS NULL', contractId)!.n as number) ?? 0;

interface Built {
  lines: InvoiceLineDto[];
  rentFrom: string | null;
  rentTo: string | null;
  paidThrough: string | null;
  readingIds: string[];
  chargeIds: string[];
  warnings: string[];
}

/** Tiền phòng + dịch vụ theo tháng (và nước theo người) cho khoảng [from, to]; `sign` -1 = hoàn trừ. */
function periodicLines(ctx: AppContext, c: Row, from: string, to: string, sign: 1 | -1): InvoiceLineDto[] {
  const lines: InvoiceLineDto[] = [];
  const rent = rentFor(from, to, rentSteps(ctx, c.id));
  for (const p of rent.parts) {
    lines.push({
      kind: sign > 0 ? 'rent' : 'credit',
      name: sign > 0 ? 'Tiền phòng' : 'Hoàn tiền phòng đã thu trước',
      detail: `${fmtD(p.from)}–${fmtD(p.to)} · ${p.months} tháng × ${fmtN(p.rent)}`,
      qty: p.months,
      unitPrice: p.rent,
      amount: sign * p.amount,
    });
  }
  const people = peopleOf(ctx, c.id);
  const svc = ctx.db.all<Row>('SELECT * FROM contract_services WHERE contract_id = ? ORDER BY rowid', c.id);
  const months = Math.round(prorate(1_000_000, from, to).amount / 10_000) / 100;
  for (const s of svc) {
    const n = s.charge_by === 'person' ? people : s.charge_by === 'qty' ? s.qty : 1;
    if (n <= 0) continue;
    const amount = prorate(s.price * n, from, to).amount;
    if (!amount) continue;
    const who = s.charge_by === 'person' ? ` × ${n} người` : s.charge_by === 'qty' ? ` × ${n}${s.unit ? ' ' + s.unit : ''}` : '';
    lines.push({ kind: sign > 0 ? 'service' : 'credit', name: sign > 0 ? s.name : `Hoàn ${s.name}`, detail: `${months} tháng${who}`, qty: months, unitPrice: s.price * n, amount: sign * amount });
  }
  const tw = (JSON.parse(c.tariff_json) as { water: UtilityTariff }).water;
  if (tw.mode === 'person' && people > 0) {
    const amount = prorate(tw.price * people, from, to).amount;
    if (amount) lines.push({ kind: sign > 0 ? 'water' : 'credit', name: sign > 0 ? 'Nước (theo người)' : 'Hoàn tiền nước', detail: `${months} tháng × ${people} người`, qty: months, unitPrice: tw.price * people, amount: sign * amount });
  }
  return lines;
}

/** Điện / nước theo các chỉ số chưa tính tiền của hợp đồng (cộng dồn qua các phòng nếu chuyển phòng — BR-17). */
function utilityLines(ctx: AppContext, c: Row, b: Built): void {
  const tariffs = JSON.parse(c.tariff_json) as { electric: UtilityTariff; water: UtilityTariff };
  for (const kind of ['electric', 'water'] as const) {
    const t = tariffs[kind];
    if (t.mode === 'person') continue;
    const all = ctx.db.all<Row>('SELECT m.*, r.name AS room_name FROM meter_readings m JOIN rooms r ON r.id = m.room_id WHERE m.contract_id = ? AND m.kind = ? ORDER BY m.read_on, m.created_at', c.id, kind);
    let units = 0;
    const parts: string[] = [];
    for (let k = 0; k < all.length; k++) {
      const r = all[k]!;
      if (r.type === 'open' || r.invoice_id) continue;
      const prev = [...all.slice(0, k)].reverse().find((x) => x.room_id === r.room_id);
      if (!prev) continue;
      units += r.value - prev.value;
      parts.push(`${fmtN(prev.value)} → ${fmtN(r.value)}${c.room_id !== r.room_id || parts.length ? ` (P.${r.room_name})` : ''}`);
      b.readingIds.push(r.id);
    }
    const label = kind === 'electric' ? 'Điện' : 'Nước';
    if (!parts.length) {
      b.warnings.push(`Chưa chốt chỉ số ${kind === 'electric' ? 'điện' : 'nước'}`);
      continue;
    }
    const cost = utilityCost(units, t);
    const unit = kind === 'electric' ? 'kWh' : 'm³';
    const priceText = t.mode === 'tiered' ? 'giá bậc thang' : `${fmtN(t.price)}/${unit}`;
    b.lines.push({ kind, name: label, detail: `${parts.join('; ')} = ${fmtN(units)} ${unit} · ${priceText}`, qty: units, unitPrice: t.mode === 'flat' ? t.price : 0, amount: cost.amount });
  }
}

function pendingLines(ctx: AppContext, c: Row, b: Built): void {
  for (const ch of ctx.db.all<Row>('SELECT * FROM contract_charges WHERE contract_id = ? AND invoice_id IS NULL AND voided = 0 ORDER BY created_at', c.id)) {
    b.lines.push({ kind: ch.kind, name: ch.name, detail: ch.note, qty: 1, unitPrice: ch.amount, amount: ch.amount });
    b.chargeIds.push(ch.id);
  }
}

/** Dòng hóa đơn tháng kỳ `period` (BR-06..BR-11). */
export function buildMonthly(ctx: AppContext, c: Row, period: string): Built {
  const b: Built = { lines: [], rentFrom: null, rentTo: null, paidThrough: c.rent_paid_through, readingIds: [], chargeIds: [], warnings: [] };
  const cov = rentCoverage(period, c.start_date, c.rent_paid_through, c.cycle_months);
  if (cov) {
    b.lines.push(...periodicLines(ctx, c, cov.from, cov.to, 1));
    b.rentFrom = cov.from;
    b.rentTo = cov.to;
    b.paidThrough = cov.to;
  }
  utilityLines(ctx, c, b);
  pendingLines(ctx, c, b);
  return b;
}

/** Dòng hóa đơn thanh lý đến ngày trả phòng `date` (BR-18). */
export function buildFinal(ctx: AppContext, c: Row, date: string, refundUnusedRent: boolean, damages: { name: string; amount: number }[]): Built {
  const b: Built = { lines: [], rentFrom: null, rentTo: null, paidThrough: date, readingIds: [], chargeIds: [], warnings: [] };
  const paid = c.rent_paid_through as string | null;
  if (!paid || paid < date) {
    const from = paid ? addDays(paid, 1) : c.start_date;
    b.lines.push(...periodicLines(ctx, c, from, date, 1));
    b.rentFrom = from;
    b.rentTo = date;
  } else if (paid > date && refundUnusedRent) {
    b.lines.push(...periodicLines(ctx, c, addDays(date, 1), paid, -1));
  }
  utilityLines(ctx, c, b);
  pendingLines(ctx, c, b);
  for (const d of damages) b.lines.push({ kind: 'damage', name: d.name, detail: 'Hư hỏng khi trả phòng', qty: 1, unitPrice: d.amount, amount: d.amount });
  return b;
}

/** Ghi hóa đơn + dòng, đánh dấu chỉ số / phát sinh đã tính, cập nhật ngày đã thu tiền phòng tới. */
export function insertInvoice(ctx: AppContext, actor: Actor, c: Row, kind: InvoiceKind, period: string, b: Built, note = ''): string {
  const id = uuidv7();
  const issued = today(ctx);
  const subtotal = b.lines.reduce((n, l) => n + l.amount, 0);
  ctx.db.run(
    `INSERT INTO invoices(id, code, contract_id, kind, period, issued_on, due_date, rent_from, rent_to, prev_paid_through, subtotal, note, created_by, created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    id, newCode(ctx, 'HD'), c.id, kind, period, issued, addDays(issued, c.due_days), b.rentFrom, b.rentTo, c.rent_paid_through, subtotal, note, actor.userId, ctx.now(),
  );
  b.lines.forEach((l, k) => {
    ctx.db.run('INSERT INTO invoice_lines(id, invoice_id, kind, name, detail, qty, unit_price, amount, sort) VALUES (?,?,?,?,?,?,?,?,?)', uuidv7(), id, l.kind, l.name, l.detail, l.qty, l.unitPrice, l.amount, k);
  });
  for (const r of b.readingIds) ctx.db.run('UPDATE meter_readings SET invoice_id = ? WHERE id = ?', id, r);
  for (const ch of b.chargeIds) ctx.db.run('UPDATE contract_charges SET invoice_id = ? WHERE id = ?', id, ch);
  if (b.paidThrough !== c.rent_paid_through) ctx.db.run('UPDATE contracts SET rent_paid_through = ?, updated_at = ? WHERE id = ?', b.paidThrough, ctx.now(), c.id);
  ctx.audit(actor, 'invoice.create', 'invoice', id, { contractId: c.id, kind, period, subtotal });
  return id;
}

/**
 * Lập hóa đơn tháng hàng loạt (BR-09): mỗi hợp đồng mỗi kỳ một hóa đơn; đã có thì bỏ qua; gửi lại cùng
 * clientKey không tạo thêm (BR-14).
 */
export function generate(ctx: AppContext, actor: Actor, i: z.infer<typeof GenerateInput>): GenerateResultDto {
  requirePerm(actor, 'invoice.create');
  const res: GenerateResultDto = { period: i.period, created: [], skipped: [], warnings: [] };
  ctx.db.tx(() => {
    const prev = seenKey(ctx, 'generate', i.clientKey);
    if (prev) {
      Object.assign(res, JSON.parse(prev));
      return;
    }
    const list = ctx.db.all<Row>(
      `SELECT c.*, r.name AS room_name, f.building_id FROM contracts c JOIN rooms r ON r.id = c.room_id JOIN floors f ON f.id = r.floor_id
       WHERE c.status = 'active' ORDER BY f.sort, r.sort, r.name COLLATE NOCASE`,
    );
    for (const c of list) {
      if (i.buildingId && c.building_id !== i.buildingId) continue;
      if (i.contractIds && !i.contractIds.includes(c.id)) continue;
      if (c.start_date > lastDay(i.period)) {
        res.skipped.push({ roomName: c.room_name, reason: 'Hợp đồng chưa bắt đầu' });
        continue;
      }
      if (ctx.db.get("SELECT 1 FROM invoices WHERE contract_id = ? AND period = ? AND kind = 'monthly' AND voided = 0", c.id, i.period)) {
        res.skipped.push({ roomName: c.room_name, reason: 'Đã có hóa đơn kỳ này' });
        continue;
      }
      const b = buildMonthly(ctx, c, i.period);
      for (const w of b.warnings) res.warnings.push({ roomName: c.room_name, message: w });
      if (!b.lines.length) {
        res.skipped.push({ roomName: c.room_name, reason: 'Không có khoản nào cần thu' });
        continue;
      }
      const id = insertInvoice(ctx, actor, c, 'monthly', i.period, b);
      const inv = ctx.db.get<Row>('SELECT code, subtotal FROM invoices WHERE id = ?', id)!;
      res.created.push({ id, code: inv.code, roomName: c.room_name, total: inv.subtotal });
    }
    markKey(ctx, 'generate', i.clientKey, JSON.stringify(res));
  });
  ctx.notify('invoices', 'contracts', 'rooms');
  return res;
}

// ---------- đọc
export function getInvoice(ctx: AppContext, id: string): InvoiceDto {
  const i = ctx.db.get<Row>(`${INV_SELECT} WHERE i.id = ?`, id);
  if (!i) throw notFound('Hóa đơn');
  const base = invoiceListItem(ctx, i);
  const c = loadContract(ctx, i.contract_id);
  return {
    ...base,
    lines: ctx.db.all<Row>('SELECT * FROM invoice_lines WHERE invoice_id = ? ORDER BY sort', id).map((l) => ({ kind: l.kind, name: l.name, detail: l.detail, qty: l.qty, unitPrice: l.unit_price, amount: l.amount })),
    subtotal: i.subtotal,
    adjustments: ctx.db
      .all<Row>('SELECT a.*, u.full_name FROM invoice_adjustments a LEFT JOIN users u ON u.id = a.created_by WHERE a.invoice_id = ? ORDER BY a.created_at', id)
      .map((a) => ({ id: a.id, amount: a.amount, reason: a.reason, createdAt: a.created_at, userName: a.full_name ?? '' })),
    payments: ledgerOf(ctx, 'invoice', id),
    rentFrom: i.rent_from,
    rentTo: i.rent_to,
    rentParts: i.rent_from && i.rent_to ? rentFor(i.rent_from, i.rent_to, rentSteps(ctx, c.id)).parts : [],
    voidReason: i.void_reason,
    note: i.note,
    createdAt: i.created_at,
    createdByName: userName(ctx, i.created_by),
  };
}

export function listInvoices(ctx: AppContext, actor: Actor, q: z.infer<typeof InvoiceQuery>): InvoiceListItemDto[] {
  requirePerm(actor, 'room.view');
  const where: string[] = [];
  const args: (string | number)[] = [];
  if (q.period) {
    where.push('i.period = ?');
    args.push(q.period);
  }
  if (q.buildingId) {
    where.push('f.building_id = ?');
    args.push(q.buildingId);
  }
  if (q.q) {
    where.push('(c.search_text LIKE ? OR i.code LIKE ?)');
    args.push(`%${normalizeSearch(q.q)}%`, `%${q.q.toUpperCase()}%`);
  }
  if (q.status === 'void') where.push('i.voided = 1');
  else if (q.status) where.push('i.voided = 0');
  const rows = ctx.db.all<Row>(`${INV_SELECT} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY i.period DESC, i.created_at DESC LIMIT ?`, ...args, q.limit);
  const d = today(ctx);
  let list = rows.map((r) => invoiceListItem(ctx, r, d));
  if (q.status === 'open') list = list.filter((x) => x.balance > 0);
  else if (q.status === 'overdue') list = list.filter((x) => x.overdue);
  else if (q.status && q.status !== 'void') list = list.filter((x) => x.status === q.status);
  return list;
}

// ---------- điều chỉnh / hủy (BR-13)
export function adjustInvoice(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof AdjustInput>): InvoiceDto {
  requirePerm(actor, 'price.override');
  ctx.db.tx(() => {
    const inv = ctx.db.get<Row>('SELECT * FROM invoices WHERE id = ?', id);
    if (!inv) throw notFound('Hóa đơn');
    if (inv.voided) throw conflict('INVOICE_VOID', 'Hóa đơn đã hủy');
    const total = inv.subtotal + adjustmentsOf(ctx, id) + i.amount;
    if (total < 0 && inv.kind !== 'final') throw badRequest('Điều chỉnh làm hóa đơn âm');
    if (total < paidOfInvoice(ctx, id) && i.amount < 0) throw badRequest('Điều chỉnh giảm làm hóa đơn nhỏ hơn số đã thu, hoàn tiền trước');
    ctx.db.run('INSERT INTO invoice_adjustments(id, invoice_id, amount, reason, created_by, created_at) VALUES (?,?,?,?,?,?)', uuidv7(), id, i.amount, i.reason, actor.userId, ctx.now());
    ctx.audit(actor, 'invoice.adjust', 'invoice', id, { ...i, contractId: inv.contract_id });
  });
  ctx.notify('invoices', 'contracts');
  return getInvoice(ctx, id);
}

/** Hủy hóa đơn tháng chưa thu, có lý do: trả chỉ số / phát sinh / ngày đã thu tiền phòng về như trước để lập lại. */
export function voidInvoice(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof VoidInput>): InvoiceDto {
  requirePerm(actor, 'invoice.void');
  ctx.db.tx(() => {
    const inv = ctx.db.get<Row>('SELECT * FROM invoices WHERE id = ?', id);
    if (!inv) throw notFound('Hóa đơn');
    if (inv.voided) return;
    if (inv.kind !== 'monthly') throw conflict('INVOICE_LOCKED', 'Hóa đơn thanh lý / phí hủy không hủy được, dùng điều chỉnh');
    if (ctx.db.get('SELECT 1 FROM payments WHERE invoice_id = ?', id)) throw conflict('INVOICE_PAID', 'Hóa đơn đã có khoản thu, hoàn tiền / điều chỉnh thay vì hủy');
    const c = loadContract(ctx, inv.contract_id);
    if (c.status !== 'active') throw conflict('CONTRACT_CLOSED', 'Hợp đồng đã thanh lý');
    if (inv.rent_to) {
      if (c.rent_paid_through !== inv.rent_to) throw conflict('INVOICE_NOT_LAST', 'Hủy hóa đơn mới hơn của hợp đồng trước');
      ctx.db.run('UPDATE contracts SET rent_paid_through = ?, updated_at = ? WHERE id = ?', inv.prev_paid_through, ctx.now(), c.id);
    }
    ctx.db.run('UPDATE meter_readings SET invoice_id = NULL WHERE invoice_id = ?', id);
    ctx.db.run('UPDATE contract_charges SET invoice_id = NULL WHERE invoice_id = ?', id);
    ctx.db.run('UPDATE invoices SET voided = 1, void_reason = ?, voided_by = ?, voided_at = ? WHERE id = ?', i.reason, actor.userId, ctx.now(), id);
    ctx.audit(actor, 'invoice.void', 'invoice', id, { reason: i.reason, contractId: c.id, total: totalsOf(ctx, inv).total });
  });
  ctx.notify('invoices', 'contracts', 'rooms');
  return getInvoice(ctx, id);
}

// ---------- khoản phát sinh
export function addCharge(ctx: AppContext, actor: Actor, contractId: string, i: z.infer<typeof ChargeInput>): { id: string } {
  requirePerm(actor, 'invoice.create');
  let id = '';
  ctx.db.tx(() => {
    const ex = ctx.db.get<Row>('SELECT id FROM contract_charges WHERE client_key = ?', i.clientKey);
    if (ex) {
      id = ex.id;
      return;
    }
    const c = loadContract(ctx, contractId);
    if (c.status !== 'active') throw conflict('CONTRACT_CLOSED', 'Hợp đồng không còn hiệu lực');
    id = uuidv7();
    ctx.db.run('INSERT INTO contract_charges(id, contract_id, client_key, kind, name, amount, note, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?)', id, contractId, i.clientKey, i.kind, i.name, i.amount, i.note, actor.userId, ctx.now());
    ctx.audit(actor, 'charge.add', 'contract', contractId, { name: i.name, amount: i.amount });
  });
  ctx.notify('contracts');
  return { id };
}

export function voidCharge(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof VoidInput>): { ok: true } {
  requirePerm(actor, 'invoice.create');
  ctx.db.tx(() => {
    const ch = ctx.db.get<Row>('SELECT * FROM contract_charges WHERE id = ?', id);
    if (!ch) throw notFound('Khoản phát sinh');
    if (ch.invoice_id) throw conflict('CHARGE_BILLED', 'Khoản đã vào hóa đơn, điều chỉnh hóa đơn thay vì xóa');
    ctx.db.run('UPDATE contract_charges SET voided = 1, void_reason = ? WHERE id = ?', i.reason, id);
    ctx.audit(actor, 'charge.void', 'contract', ch.contract_id, { name: ch.name, amount: ch.amount, reason: i.reason });
  });
  ctx.notify('contracts');
  return { ok: true };
}

// ---------- phí chung (BR-11)
/** Phân bổ phí chung của tòa cho các hợp đồng đang ở, thành khoản chờ đưa vào hóa đơn kế tiếp. */
export function addSharedCost(ctx: AppContext, actor: Actor, i: z.infer<typeof SharedCostInput>): SharedCostDto {
  requirePerm(actor, 'invoice.create');
  let id = '';
  ctx.db.tx(() => {
    const ex = ctx.db.get<Row>('SELECT id FROM shared_costs WHERE client_key = ?', i.clientKey);
    if (ex) {
      id = ex.id;
      return;
    }
    const d = today(ctx);
    const list = ctx.db.all<Row>(
      `SELECT c.id, c.code, r.area FROM contracts c JOIN rooms r ON r.id = c.room_id JOIN floors f ON f.id = r.floor_id
       WHERE c.status = 'active' AND c.start_date <= ? AND f.building_id = ? ORDER BY f.sort, r.sort, r.name COLLATE NOCASE`,
      d,
      i.buildingId,
    );
    if (!list.length) throw badRequest('Tòa chưa có hợp đồng đang ở để phân bổ');
    const weights = list.map((c) => (i.method === 'room' ? 1 : i.method === 'person' ? peopleOf(ctx, c.id) : c.area));
    if (weights.reduce((n, w) => n + w, 0) <= 0) throw badRequest(i.method === 'area' ? 'Các phòng chưa khai báo diện tích' : 'Không có người ở để phân bổ');
    const parts = allocate(i.amount, weights);
    id = uuidv7();
    ctx.db.run('INSERT INTO shared_costs(id, client_key, building_id, name, amount, method, note, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?)', id, i.clientKey, i.buildingId, i.name, i.amount, i.method, i.note, actor.userId, ctx.now());
    list.forEach((c, k) => {
      if (!parts[k]) return;
      ctx.db.run(
        "INSERT INTO contract_charges(id, contract_id, client_key, kind, name, amount, note, shared_cost_id, created_by, created_at) VALUES (?,?,?,'shared',?,?,?,?,?,?)",
        uuidv7(), c.id, `${i.clientKey}:${k}`, i.name, parts[k]!, `Phân bổ ${i.method === 'room' ? 'theo phòng' : i.method === 'person' ? `theo người (${weights[k]})` : `theo diện tích (${weights[k]} m²)`}`, id, actor.userId, ctx.now(),
      );
    });
    ctx.audit(actor, 'shared.create', 'shared_cost', id, { ...i, contracts: list.length });
  });
  ctx.notify('contracts');
  return listSharedCosts(ctx, actor).find((s) => s.id === id)!;
}

export function listSharedCosts(ctx: AppContext, actor: Actor): SharedCostDto[] {
  requirePerm(actor, 'room.view');
  return ctx.db.all<Row>('SELECT s.*, b.name AS building_name FROM shared_costs s JOIN buildings b ON b.id = s.building_id WHERE s.voided = 0 ORDER BY s.created_at DESC LIMIT 100').map((s) => ({
    id: s.id,
    buildingId: s.building_id,
    buildingName: s.building_name,
    name: s.name,
    amount: s.amount,
    method: s.method,
    note: s.note,
    createdAt: s.created_at,
    allocations: ctx.db
      .all<Row>('SELECT ch.amount, ch.invoice_id, c.code, r.name AS room_name FROM contract_charges ch JOIN contracts c ON c.id = ch.contract_id JOIN rooms r ON r.id = c.room_id WHERE ch.shared_cost_id = ? AND ch.voided = 0', s.id)
      .map((a) => ({ contractCode: a.code, roomName: a.room_name, amount: a.amount, billed: !!a.invoice_id })),
  }));
}

/** Xóa phí chung chưa đưa vào hóa đơn nào (BR-11). */
export function voidSharedCost(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof VoidInput>): { ok: true } {
  requirePerm(actor, 'invoice.create');
  ctx.db.tx(() => {
    const s = ctx.db.get<Row>('SELECT * FROM shared_costs WHERE id = ?', id);
    if (!s) throw notFound('Phí chung');
    if (ctx.db.get('SELECT 1 FROM contract_charges WHERE shared_cost_id = ? AND invoice_id IS NOT NULL', id)) throw conflict('SHARED_BILLED', 'Phí chung đã vào hóa đơn, không xóa được');
    ctx.db.run('UPDATE contract_charges SET voided = 1, void_reason = ? WHERE shared_cost_id = ?', i.reason, id);
    ctx.db.run('UPDATE shared_costs SET voided = 1 WHERE id = ?', id);
    ctx.audit(actor, 'shared.void', 'shared_cost', id, { reason: i.reason, amount: s.amount });
  });
  ctx.notify('contracts');
  return { ok: true };
}

export { monthOf };
