// SPDX-License-Identifier: GPL-3.0-or-later
// Lõi HỢP ĐỒNG THUÊ THÁNG: lập hợp đồng (người thuê + người ở cùng, cọc, kỳ thanh toán, dịch vụ, biểu giá
// chốt, chỉ số đầu), gia hạn, đổi giá theo hiệu lực, điều khoản, báo trả phòng, người ở cùng & ghi nhận tạm
// trú, chuyển phòng, hủy trước khi vào ở. Thanh lý ở money.ts. Xem docs/02-dac-ta.md.
import type { z } from 'zod';
import {
  addDays,
  normalizeSearch,
  type CancelContractInput,
  type ContractDto,
  type ContractInput,
  type ContractListItemDto,
  type ContractPhase,
  type ContractQuery,
  type MoveOutNoticeInput,
  type NoticeInput,
  type OccupantAddInput,
  type OccupantLeaveInput,
  type RenewInput,
  type RentChangeInput,
  type TermsInput,
  type TransferInput,
} from '@motel/shared';
import type { Actor, AppContext } from '../core/context.ts';
import type { Row } from '../db/database.ts';
import { badRequest, conflict, notFound } from '../core/errors.ts';
import { uuidv7 } from '../core/ids.ts';
import { requirePerm } from './perm.ts';
import { getBilling, markKey, newCode, seenKey, today, userName } from './common.ts';
import { activeContractsOfRoom, loadRoom } from './venue.ts';
import { upsertPerson } from './tenants.ts';
import { addReading, readingDto } from './meters.ts';
import { insertInvoice, loadContract, peopleOf } from './invoices.ts';
import { debtOf, depositHeld, INV_SELECT, invoiceListItem, ledgerOf, record } from './ledger.ts';

export { loadContract };

/** Trạng thái hiển thị suy ra từ ngày. */
export function phaseOf(ctx: AppContext, c: Row, d = today(ctx)): ContractPhase {
  if (c.status === 'ended') return 'ended';
  if (c.status === 'cancelled') return 'cancelled';
  if (c.start_date > d) return 'upcoming';
  if (c.end_date < d) return 'overdue';
  if (c.end_date <= addDays(d, getBilling(ctx).expiringDays)) return 'expiring';
  return 'active';
}

/**
 * Phòng nhận được hợp đồng từ ngày `from` (BR-01): mọi hợp đồng hiệu lực khác của phòng phải đã báo trả phòng
 * trước ngày đó. Phòng bảo trì không nhận (BR-03). Gọi trong transaction.
 */
export function assertRoomFree(ctx: AppContext, roomId: string, from: string, excludeId: string | null): void {
  const room = loadRoom(ctx, roomId);
  if (!room.active) throw badRequest('Phòng đã ngừng dùng');
  if (room.maintenance) throw conflict('ROOM_MAINTENANCE', 'Phòng đang bảo trì');
  for (const c of activeContractsOfRoom(ctx, roomId)) {
    if (c.id === excludeId) continue;
    if (!c.planned_move_out || c.planned_move_out >= from) throw conflict('ROOM_TAKEN', `Phòng đang có hợp đồng ${c.code}${c.planned_move_out ? ` (trả phòng ${c.planned_move_out})` : ''}`, { code: c.code });
  }
}

function assertPeople(ctx: AppContext, roomId: string, n: number): void {
  const max = loadRoom(ctx, roomId).max_people as number;
  if (n > max) throw conflict('TOO_MANY_PEOPLE', `Phòng tối đa ${max} người`);
}

function assertPhoto(ctx: AppContext, ids: string[]): void {
  if (getBilling(ctx).requirePhoto && !ids.length) throw badRequest('Cần chụp ảnh đồng hồ khi chốt chỉ số');
}

export function refreshSearch(ctx: AppContext, id: string): void {
  const c = loadContract(ctx, id);
  const room = ctx.db.get<Row>('SELECT name FROM rooms WHERE id = ?', c.room_id)?.name ?? '';
  const people = ctx.db.all<Row>('SELECT t.full_name, t.phone, t.id_no FROM occupants o JOIN tenants t ON t.id = o.tenant_id WHERE o.contract_id = ?', id).map((t) => `${t.full_name} ${t.phone} ${t.id_no}`);
  ctx.db.run('UPDATE contracts SET search_text = ? WHERE id = ?', normalizeSearch(`${c.code} ${room} ${people.join(' ')}`), id);
}

const services = (ctx: AppContext, list: { serviceId: string; qty: number }[]) =>
  list.map((s) => {
    const r = ctx.db.get<Row>('SELECT * FROM services WHERE id = ?', s.serviceId);
    if (!r) throw badRequest('Dịch vụ không tồn tại');
    return { r, qty: s.qty };
  });

function writeServices(ctx: AppContext, contractId: string, list: { serviceId: string; qty: number }[]): void {
  ctx.db.run('DELETE FROM contract_services WHERE contract_id = ?', contractId);
  for (const { r, qty } of services(ctx, list)) {
    ctx.db.run('INSERT INTO contract_services(id, contract_id, service_id, name, unit, price, charge_by, qty) VALUES (?,?,?,?,?,?,?,?)', uuidv7(), contractId, r.id, r.name, r.unit, r.price, r.charge_by, qty);
  }
}

// ---------- lập hợp đồng
export function createContract(ctx: AppContext, actor: Actor, i: z.infer<typeof ContractInput>): ContractDto {
  requirePerm(actor, 'contract.create');
  if (i.depositPaid) requirePerm(actor, 'payment.collect');
  let id = '';
  ctx.db.tx(() => {
    const ex = ctx.db.get<Row>('SELECT id FROM contracts WHERE client_key = ?', i.clientKey);
    if (ex) {
      id = ex.id;
      return;
    }
    if (i.endDate <= i.startDate) throw badRequest('Ngày hết hạn phải sau ngày bắt đầu');
    assertRoomFree(ctx, i.roomId, i.startDate, null);
    assertPeople(ctx, i.roomId, i.people.length);
    assertPhoto(ctx, i.openPhotoIds);
    if (i.depositPaid && i.depositPaid.amount > i.deposit) throw badRequest('Số cọc thu vượt số cọc theo hợp đồng');
    const billing = getBilling(ctx);
    if (billing.water.mode !== 'person' && i.openWater == null) throw badRequest('Nhập chỉ số nước đầu');
    const now = ctx.now();
    id = uuidv7();
    const ids = i.people.map((p) => upsertPerson(ctx, actor, p));
    if (new Set(ids).size !== ids.length) throw badRequest('Một người được nhập hai lần');
    ctx.db.run(
      `INSERT INTO contracts(id, code, client_key, status, room_id, tenant_id, start_date, end_date, deposit, cycle_months, due_days, tariff_json, note, created_by, created_at, updated_at)
       VALUES (?,?,?,'active',?,?,?,?,?,?,?,?,?,?,?,?)`,
      id, newCode(ctx, 'HT'), i.clientKey, i.roomId, ids[0]!, i.startDate, i.endDate, i.deposit, i.cycleMonths, i.dueDays ?? billing.dueDays,
      JSON.stringify({ electric: billing.electric, water: billing.water }), i.note, actor.userId, now, now,
    );
    ctx.db.run('INSERT INTO contract_rents(id, contract_id, effective_from, rent, reason, created_by, created_at) VALUES (?,?,?,?,?,?,?)', uuidv7(), id, i.startDate, i.rent, 'Giá ký hợp đồng', actor.userId, now);
    writeServices(ctx, id, i.services);
    ids.forEach((tid, k) => ctx.db.run('INSERT INTO occupants(id, contract_id, tenant_id, is_primary, from_date, created_at) VALUES (?,?,?,?,?,?)', uuidv7(), id, tid, k === 0, i.startDate, now));
    ctx.db.run('INSERT INTO contract_rooms(id, contract_id, room_id, from_date, reason, user_id) VALUES (?,?,?,?,?,?)', uuidv7(), id, i.roomId, i.startDate, 'Nhận phòng', actor.userId);
    const photo = i.openPhotoIds[0] ?? null;
    addReading(ctx, actor, { roomId: i.roomId, contractId: id, kind: 'electric', type: 'open', value: i.openElectric, readOn: i.startDate, photoId: photo, note: 'Chỉ số đầu' });
    if (i.openWater != null) addReading(ctx, actor, { roomId: i.roomId, contractId: id, kind: 'water', type: 'open', value: i.openWater, readOn: i.startDate, photoId: i.openPhotoIds[1] ?? photo, note: 'Chỉ số đầu' });
    if (i.depositPaid) record(ctx, actor, { clientKey: `${i.clientKey}:dep`, contractId: id, invoiceId: null, kind: 'deposit_in', method: i.depositPaid.method, amount: i.depositPaid.amount, note: 'Thu cọc khi ký hợp đồng' });
    refreshSearch(ctx, id);
    ctx.audit(actor, 'contract.create', 'contract', id, { roomId: i.roomId, rent: i.rent, deposit: i.deposit, start: i.startDate, end: i.endDate });
  });
  ctx.notify('contracts', 'rooms');
  return getContract(ctx, id);
}

// ---------- đọc
export function getContract(ctx: AppContext, id: string): ContractDto {
  const c = loadContract(ctx, id);
  const room = ctx.db.get<Row>('SELECT r.name, b.name AS building_name, b.id AS building_id FROM rooms r JOIN floors f ON f.id = r.floor_id JOIN buildings b ON b.id = f.building_id WHERE r.id = ?', c.room_id)!;
  const tenant = ctx.db.get<Row>('SELECT * FROM tenants WHERE id = ?', c.tenant_id)!;
  const steps = ctx.db.all<Row>('SELECT * FROM contract_rents WHERE contract_id = ? ORDER BY effective_from, created_at', id);
  const d = today(ctx);
  const cur = [...steps].reverse().find((s) => s.effective_from <= d) ?? steps[0]!;
  const debt = debtOf(ctx, id);
  return {
    id: c.id,
    code: c.code,
    status: c.status,
    phase: phaseOf(ctx, c, d),
    roomId: c.room_id,
    roomName: room.name,
    buildingId: room.building_id,
    buildingName: room.building_name,
    tenantId: c.tenant_id,
    tenantName: tenant.full_name,
    tenantPhone: tenant.phone,
    startDate: c.start_date,
    endDate: c.end_date,
    plannedMoveOut: c.planned_move_out,
    moveOutDate: c.move_out_date,
    rent: cur.rent,
    rentSteps: steps.map((s) => ({ from: s.effective_from, rent: s.rent, reason: s.reason, createdAt: s.created_at })),
    deposit: c.deposit,
    depositHeld: depositHeld(ctx, id),
    cycleMonths: c.cycle_months,
    dueDays: c.due_days,
    rentPaidThrough: c.rent_paid_through,
    tariffs: JSON.parse(c.tariff_json),
    services: ctx.db
      .all<Row>('SELECT * FROM contract_services WHERE contract_id = ? ORDER BY rowid', id)
      .map((s) => ({ serviceId: s.service_id, name: s.name, unit: s.unit, price: s.price, chargeBy: s.charge_by, qty: s.qty })),
    occupants: ctx.db
      .all<Row>('SELECT o.*, t.full_name, t.phone, t.id_type, t.id_no, t.dob, t.hometown FROM occupants o JOIN tenants t ON t.id = o.tenant_id WHERE o.contract_id = ? ORDER BY o.is_primary DESC, o.created_at', id)
      .map((o) => ({
        id: o.id,
        tenantId: o.tenant_id,
        fullName: o.full_name,
        phone: o.phone,
        idType: o.id_type,
        idNo: o.id_no,
        dob: o.dob,
        hometown: o.hometown,
        primary: !!o.is_primary,
        fromDate: o.from_date,
        toDate: o.to_date,
        noticeStatus: o.notice_status,
        noticeDate: o.notice_date,
        noticeNote: o.notice_note,
      })),
    roomHistory: ctx.db
      .all<Row>('SELECT cr.*, r.name FROM contract_rooms cr JOIN rooms r ON r.id = cr.room_id WHERE cr.contract_id = ? ORDER BY cr.from_date, cr.rowid', id)
      .map((h) => ({ roomName: h.name, fromDate: h.from_date, toDate: h.to_date, reason: h.reason })),
    readings: ctx.db
      .all<Row>('SELECT m.*, r.name AS room_name, u.full_name AS user_name FROM meter_readings m JOIN rooms r ON r.id = m.room_id LEFT JOIN users u ON u.id = m.created_by WHERE m.contract_id = ? ORDER BY m.read_on DESC, m.created_at DESC', id)
      .map(readingDto),
    charges: ctx.db
      .all<Row>('SELECT * FROM contract_charges WHERE contract_id = ? ORDER BY created_at DESC', id)
      .map((ch) => ({ id: ch.id, kind: ch.kind, name: ch.name, amount: ch.amount, note: ch.note, invoiceId: ch.invoice_id, voided: !!ch.voided, createdAt: ch.created_at })),
    invoices: ctx.db.all<Row>(`${INV_SELECT} WHERE i.contract_id = ? ORDER BY i.created_at DESC`, id).map((r) => invoiceListItem(ctx, r, d)),
    ledger: ledgerOf(ctx, 'contract', id),
    debt: debt.debt,
    note: c.note,
    cancelReason: c.cancel_reason,
    createdAt: c.created_at,
    createdByName: userName(ctx, c.created_by),
  };
}

export function contractListItem(ctx: AppContext, c: Row, d = today(ctx)): ContractListItemDto {
  const steps = ctx.db.all<Row>('SELECT effective_from, rent FROM contract_rents WHERE contract_id = ? ORDER BY effective_from, created_at', c.id);
  const cur = [...steps].reverse().find((s) => s.effective_from <= d) ?? steps[0];
  return {
    id: c.id,
    code: c.code,
    status: c.status,
    phase: phaseOf(ctx, c, d),
    roomName: c.room_name,
    buildingName: c.building_name,
    tenantName: c.tenant_name,
    tenantPhone: c.tenant_phone,
    people: peopleOf(ctx, c.id),
    startDate: c.start_date,
    endDate: c.end_date,
    plannedMoveOut: c.planned_move_out,
    moveOutDate: c.move_out_date,
    rent: cur?.rent ?? 0,
    depositHeld: depositHeld(ctx, c.id),
    debt: debtOf(ctx, c.id).debt,
  };
}

export const CONTRACT_SELECT = `SELECT c.*, r.name AS room_name, b.name AS building_name, b.id AS building_id, t.full_name AS tenant_name, t.phone AS tenant_phone
  FROM contracts c JOIN rooms r ON r.id = c.room_id JOIN floors f ON f.id = r.floor_id JOIN buildings b ON b.id = f.building_id JOIN tenants t ON t.id = c.tenant_id`;

export function listContracts(ctx: AppContext, actor: Actor, q: z.infer<typeof ContractQuery>): ContractListItemDto[] {
  requirePerm(actor, 'room.view');
  const where: string[] = [];
  const args: (string | number)[] = [];
  if (q.q) {
    where.push('c.search_text LIKE ?');
    args.push(`%${normalizeSearch(q.q)}%`);
  }
  if (q.buildingId) {
    where.push('b.id = ?');
    args.push(q.buildingId);
  }
  if (q.status === 'ended' || q.status === 'cancelled') where.push(`c.status = '${q.status}'`);
  else if (q.status) where.push("c.status = 'active'");
  const rows = ctx.db.all<Row>(`${CONTRACT_SELECT} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY c.status, b.sort, r.sort, r.name COLLATE NOCASE, c.start_date DESC LIMIT ?`, ...args, q.limit);
  const d = today(ctx);
  let list = rows.map((r) => contractListItem(ctx, r, d));
  if (q.status === 'upcoming') list = list.filter((c) => c.phase === 'upcoming');
  else if (q.status === 'expiring') list = list.filter((c) => c.phase === 'expiring' || c.phase === 'overdue');
  else if (q.status === 'debt') list = list.filter((c) => c.debt > 0);
  return list;
}

function loadActive(ctx: AppContext, id: string): Row {
  const c = loadContract(ctx, id);
  if (c.status !== 'active') throw conflict('CONTRACT_CLOSED', 'Hợp đồng không còn hiệu lực');
  return c;
}

// ---------- gia hạn (BR-16)
export function renew(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof RenewInput>): ContractDto {
  requirePerm(actor, 'contract.edit');
  ctx.db.tx(() => {
    const c = loadActive(ctx, id);
    if (i.endDate <= c.end_date) throw badRequest('Ngày hết hạn mới phải sau ngày hết hạn cũ');
    ctx.db.run('UPDATE contracts SET end_date = ?, updated_at = ? WHERE id = ?', i.endDate, ctx.now(), id);
    ctx.audit(actor, 'contract.renew', 'contract', id, { from: c.end_date, to: i.endDate, reason: i.reason });
  });
  ctx.notify('contracts', 'rooms');
  return getContract(ctx, id);
}

// ---------- đổi giá thuê theo hiệu lực (BR-15)
export function changeRent(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof RentChangeInput>): ContractDto {
  requirePerm(actor, 'contract.edit');
  ctx.db.tx(() => {
    const c = loadActive(ctx, id);
    if (i.effectiveFrom <= c.start_date) throw badRequest('Ngày hiệu lực phải sau ngày bắt đầu hợp đồng');
    if (c.rent_paid_through && i.effectiveFrom <= c.rent_paid_through) throw conflict('RENT_BILLED', `Tiền phòng đã lập hóa đơn tới ${c.rent_paid_through}, giá mới chỉ áp từ ngày sau đó`);
    ctx.db.run('DELETE FROM contract_rents WHERE contract_id = ? AND effective_from = ?', id, i.effectiveFrom);
    ctx.db.run('INSERT INTO contract_rents(id, contract_id, effective_from, rent, reason, created_by, created_at) VALUES (?,?,?,?,?,?,?)', uuidv7(), id, i.effectiveFrom, i.rent, i.reason, actor.userId, ctx.now());
    ctx.audit(actor, 'contract.rent', 'contract', id, i);
  });
  ctx.notify('contracts', 'rooms');
  return getContract(ctx, id);
}

// ---------- điều khoản: kỳ thanh toán, hạn trả, dịch vụ, áp biểu giá mới (BR-20)
export function setTerms(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof TermsInput>): ContractDto {
  requirePerm(actor, 'contract.edit');
  ctx.db.tx(() => {
    const c = loadActive(ctx, id);
    const before = { cycle: c.cycle_months, dueDays: c.due_days, services: ctx.db.all<Row>('SELECT name, price, qty FROM contract_services WHERE contract_id = ?', id), tariffs: JSON.parse(c.tariff_json) };
    const b = getBilling(ctx);
    ctx.db.run('UPDATE contracts SET cycle_months = ?, due_days = ?, tariff_json = ?, updated_at = ? WHERE id = ?', i.cycleMonths, i.dueDays, i.applyCurrentTariffs ? JSON.stringify({ electric: b.electric, water: b.water }) : c.tariff_json, ctx.now(), id);
    // Dịch vụ giữ nguyên giá đã chốt nếu vẫn chọn; dịch vụ mới lấy giá hiện hành.
    const keep = new Map(ctx.db.all<Row>('SELECT * FROM contract_services WHERE contract_id = ?', id).map((s) => [s.service_id, s]));
    writeServices(ctx, id, i.services);
    for (const s of i.services) {
      const old = keep.get(s.serviceId);
      if (old && !i.applyCurrentTariffs) ctx.db.run('UPDATE contract_services SET price = ?, name = ?, unit = ? WHERE contract_id = ? AND service_id = ?', old.price, old.name, old.unit, id, s.serviceId);
    }
    ctx.audit(actor, 'contract.terms', 'contract', id, { before, after: { cycle: i.cycleMonths, dueDays: i.dueDays, services: i.services, applyCurrentTariffs: i.applyCurrentTariffs }, reason: i.reason });
  });
  ctx.notify('contracts');
  return getContract(ctx, id);
}

// ---------- báo trả phòng
export function moveOutNotice(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof MoveOutNoticeInput>): ContractDto {
  requirePerm(actor, 'contract.edit');
  ctx.db.tx(() => {
    const c = loadActive(ctx, id);
    if (i.date && i.date < c.start_date) throw badRequest('Ngày trả phòng trước ngày bắt đầu');
    // Không làm chồng lên hợp đồng đã ký sau cho cùng phòng (BR-01).
    for (const o of activeContractsOfRoom(ctx, c.room_id)) {
      if (o.id !== id && o.start_date > c.start_date && (!i.date || i.date >= o.start_date)) throw conflict('ROOM_TAKEN', `Phòng đã có hợp đồng ${o.code} từ ${o.start_date}`);
    }
    ctx.db.run('UPDATE contracts SET planned_move_out = ?, updated_at = ? WHERE id = ?', i.date, ctx.now(), id);
    ctx.audit(actor, 'contract.notice', 'contract', id, { from: c.planned_move_out, to: i.date, reason: i.reason });
  });
  ctx.notify('contracts', 'rooms');
  return getContract(ctx, id);
}

// ---------- người ở cùng (BR-02, BR-23)
export function addOccupant(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof OccupantAddInput>): ContractDto {
  requirePerm(actor, 'tenant.manage');
  ctx.db.tx(() => {
    const c = loadActive(ctx, id);
    assertPeople(ctx, c.room_id, peopleOf(ctx, id) + 1);
    const tid = upsertPerson(ctx, actor, i.person);
    if (ctx.db.get('SELECT 1 FROM occupants WHERE contract_id = ? AND tenant_id = ? AND to_date IS NULL', id, tid)) throw conflict('OCCUPANT_EXISTS', 'Người này đang ở trong hợp đồng');
    ctx.db.run('INSERT INTO occupants(id, contract_id, tenant_id, is_primary, from_date, created_at) VALUES (?,?,?,0,?,?)', uuidv7(), id, tid, i.fromDate, ctx.now());
    refreshSearch(ctx, id);
    ctx.audit(actor, 'occupant.add', 'contract', id, { tenantId: tid, name: i.person.fullName, from: i.fromDate });
  });
  ctx.notify('contracts', 'rooms');
  return getContract(ctx, id);
}

export function leaveOccupant(ctx: AppContext, actor: Actor, occId: string, i: z.infer<typeof OccupantLeaveInput>): ContractDto {
  requirePerm(actor, 'tenant.manage');
  let cid = '';
  ctx.db.tx(() => {
    const o = ctx.db.get<Row>('SELECT * FROM occupants WHERE id = ?', occId);
    if (!o) throw notFound('Người ở');
    cid = o.contract_id;
    loadActive(ctx, cid);
    if (o.is_primary) throw conflict('PRIMARY_OCCUPANT', 'Người đứng hợp đồng không rời đi riêng được, hãy thanh lý hoặc lập hợp đồng mới');
    if (o.to_date) return;
    if (i.toDate < o.from_date) throw badRequest('Ngày đi trước ngày đến');
    ctx.db.run('UPDATE occupants SET to_date = ? WHERE id = ?', i.toDate, occId);
    ctx.audit(actor, 'occupant.leave', 'contract', cid, { occupantId: occId, to: i.toDate, reason: i.reason });
  });
  ctx.notify('contracts', 'rooms');
  return getContract(ctx, cid);
}

/** Ghi nhận đã thông báo tạm trú (chỉ là sổ ghi nội bộ, không thay khai báo với cơ quan chức năng — BR-23). */
export function setNotice(ctx: AppContext, actor: Actor, occId: string, i: z.infer<typeof NoticeInput>): ContractDto {
  requirePerm(actor, 'tenant.manage');
  let cid = '';
  ctx.db.tx(() => {
    const o = ctx.db.get<Row>('SELECT * FROM occupants WHERE id = ?', occId);
    if (!o) throw notFound('Người ở');
    cid = o.contract_id;
    if (i.status === 'recorded' && !i.date) throw badRequest('Nhập ngày đã thông báo');
    ctx.db.run('UPDATE occupants SET notice_status = ?, notice_date = ?, notice_note = ? WHERE id = ?', i.status, i.status === 'recorded' ? i.date : '', i.note, occId);
    ctx.audit(actor, 'occupant.notice', 'contract', cid, { occupantId: occId, ...i });
  });
  ctx.notify('contracts');
  return getContract(ctx, cid);
}

// ---------- chuyển phòng (BR-17)
export function transfer(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof TransferInput>): ContractDto {
  requirePerm(actor, 'contract.edit');
  ctx.db.tx(() => {
    if (seenKey(ctx, 'transfer', i.clientKey)) return;
    const c = loadActive(ctx, id);
    if (i.roomId === c.room_id) throw badRequest('Chọn phòng khác phòng đang ở');
    if (i.date < c.start_date) throw badRequest('Ngày chuyển trước ngày bắt đầu hợp đồng');
    assertRoomFree(ctx, i.roomId, i.date, id);
    assertPeople(ctx, i.roomId, peopleOf(ctx, id));
    assertPhoto(ctx, i.photoIds);
    const tw = (JSON.parse(c.tariff_json) as { water: { mode: string } }).water.mode;
    if (tw !== 'person' && (i.closeWater == null || i.openWater == null)) throw badRequest('Nhập chỉ số nước phòng cũ và phòng mới');
    const p = (k: number) => i.photoIds[k] ?? i.photoIds[0] ?? null;
    addReading(ctx, actor, { roomId: c.room_id, contractId: id, kind: 'electric', type: 'close', value: i.closeElectric, readOn: i.date, photoId: p(0), note: 'Chốt khi chuyển phòng' });
    if (i.closeWater != null) addReading(ctx, actor, { roomId: c.room_id, contractId: id, kind: 'water', type: 'close', value: i.closeWater, readOn: i.date, photoId: p(1), note: 'Chốt khi chuyển phòng' });
    addReading(ctx, actor, { roomId: i.roomId, contractId: id, kind: 'electric', type: 'open', value: i.openElectric, readOn: i.date, photoId: p(2), note: 'Chỉ số đầu khi chuyển đến' });
    if (i.openWater != null) addReading(ctx, actor, { roomId: i.roomId, contractId: id, kind: 'water', type: 'open', value: i.openWater, readOn: i.date, photoId: p(3), note: 'Chỉ số đầu khi chuyển đến' });
    if (i.newRent != null) {
      if (c.rent_paid_through && i.date <= c.rent_paid_through) throw conflict('RENT_BILLED', `Tiền phòng đã lập hóa đơn tới ${c.rent_paid_through}; đổi giá sau ngày đó hoặc điều chỉnh hóa đơn`);
      ctx.db.run('DELETE FROM contract_rents WHERE contract_id = ? AND effective_from = ?', id, i.date);
      ctx.db.run('INSERT INTO contract_rents(id, contract_id, effective_from, rent, reason, created_by, created_at) VALUES (?,?,?,?,?,?,?)', uuidv7(), id, i.date, i.newRent, `Chuyển phòng: ${i.reason}`, actor.userId, ctx.now());
    }
    ctx.db.run('UPDATE contract_rooms SET to_date = ? WHERE contract_id = ? AND to_date IS NULL', i.date, id);
    ctx.db.run('INSERT INTO contract_rooms(id, contract_id, room_id, from_date, reason, user_id) VALUES (?,?,?,?,?,?)', uuidv7(), id, i.roomId, i.date, i.reason, actor.userId);
    ctx.db.run('UPDATE contracts SET room_id = ?, planned_move_out = NULL, updated_at = ? WHERE id = ?', i.roomId, ctx.now(), id);
    refreshSearch(ctx, id);
    markKey(ctx, 'transfer', i.clientKey, id);
    ctx.audit(actor, 'contract.transfer', 'contract', id, { from: c.room_id, to: i.roomId, date: i.date, newRent: i.newRent, reason: i.reason });
  });
  ctx.notify('contracts', 'rooms');
  return getContract(ctx, id);
}

// ---------- hủy hợp đồng chưa vào ở (BR-22)
export function cancelContract(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof CancelContractInput>): ContractDto {
  requirePerm(actor, 'contract.terminate');
  if (i.refundAmount > 0) requirePerm(actor, 'payment.refund');
  ctx.db.tx(() => {
    const c = loadActive(ctx, id);
    if (ctx.db.get('SELECT 1 FROM invoices WHERE contract_id = ? AND voided = 0', id)) throw conflict('HAS_INVOICES', 'Hợp đồng đã có hóa đơn, dùng thanh lý');
    const held = depositHeld(ctx, id);
    if (i.refundAmount > held) throw badRequest('Số hoàn vượt số cọc đang giữ');
    const key = `cancel:${id}`;
    record(ctx, actor, { clientKey: `${key}:refund`, contractId: id, invoiceId: null, kind: 'deposit_out', method: i.refundMethod, amount: i.refundAmount, note: `Hoàn cọc khi hủy: ${i.reason}` });
    const kept = held - i.refundAmount;
    if (kept > 0) {
      const inv = insertInvoice(ctx, actor, c, 'forfeit', today(ctx).slice(0, 7), {
        lines: [{ kind: 'charge', name: 'Phí hủy hợp đồng (giữ cọc)', detail: i.reason, qty: 1, unitPrice: kept, amount: kept }],
        rentFrom: null,
        rentTo: null,
        paidThrough: c.rent_paid_through,
        readingIds: [],
        chargeIds: [],
        warnings: [],
      });
      record(ctx, actor, { clientKey: `${key}:keep`, contractId: id, invoiceId: null, kind: 'deposit_out', method: 'deposit', amount: kept, note: 'Cấn trừ cọc vào phí hủy' });
      record(ctx, actor, { clientKey: `${key}:apply`, contractId: id, invoiceId: inv, kind: 'payment', method: 'deposit', amount: kept, note: 'Cấn trừ từ cọc' });
    }
    ctx.db.run("UPDATE contracts SET status = 'cancelled', cancel_reason = ?, updated_at = ? WHERE id = ?", i.reason, ctx.now(), id);
    ctx.db.run('UPDATE occupants SET to_date = from_date WHERE contract_id = ? AND to_date IS NULL', id);
    ctx.db.run('UPDATE contract_rooms SET to_date = from_date WHERE contract_id = ? AND to_date IS NULL', id);
    ctx.audit(actor, 'contract.cancel', 'contract', id, { reason: i.reason, refund: i.refundAmount, kept });
  });
  ctx.notify('contracts', 'rooms', 'invoices', 'shifts');
  return getContract(ctx, id);
}
