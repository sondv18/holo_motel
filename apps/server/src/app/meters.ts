// SPDX-License-Identifier: GPL-3.0-or-later
// Chỉ số đồng hồ điện nước: chốt đầu (nhận / chuyển đến), chốt tháng, chốt cuối (chuyển đi / trả phòng),
// ảnh đồng hồ, sửa chỉ số chưa tính tiền (có lý do). Chỉ số không được giảm (BR-05).
import type { z } from 'zod';
import { lastDay, monthOf, type MeterSheetDto, type PhotoInput, type ReadingBatchInput, type ReadingDto, type ReadingEditInput } from '@motel/shared';
import type { Actor, AppContext } from '../core/context.ts';
import type { Row } from '../db/database.ts';
import { badRequest, conflict, forbidden, notFound } from '../core/errors.ts';
import { uuidv7 } from '../core/ids.ts';
import { requirePerm } from './perm.ts';
import { roleCan } from '@motel/shared';
import { markKey, seenKey } from './common.ts';

export type Kind = 'electric' | 'water';

export const readingDto = (r: Row): ReadingDto => ({
  id: r.id,
  roomId: r.room_id,
  roomName: r.room_name ?? '',
  contractId: r.contract_id,
  kind: r.kind,
  type: r.type,
  value: r.value,
  readOn: r.read_on,
  photoId: r.photo_id,
  note: r.note,
  invoiceId: r.invoice_id,
  createdAt: r.created_at,
  userName: r.user_name ?? '',
});

/** Chỉ số gần nhất của đồng hồ (phòng + loại) trước một thời điểm. */
export function lastReading(ctx: AppContext, roomId: string, kind: Kind, excludeId = ''): Row | undefined {
  return ctx.db.get<Row>('SELECT * FROM meter_readings WHERE room_id = ? AND kind = ? AND id <> ? ORDER BY read_on DESC, created_at DESC LIMIT 1', roomId, kind, excludeId);
}

/** Ghi một chỉ số (trong transaction gọi ngoài). Kiểm chỉ số không giảm, ngày không lùi (BR-05). */
export function addReading(
  ctx: AppContext,
  actor: Actor,
  r: { roomId: string; contractId: string | null; kind: Kind; type: 'open' | 'monthly' | 'close'; value: number; readOn: string; photoId: string | null; note: string },
): string {
  const last = lastReading(ctx, r.roomId, r.kind);
  const label = r.kind === 'electric' ? 'điện' : 'nước';
  if (last) {
    if (r.readOn < last.read_on) throw conflict('READING_DATE', `Ngày chốt ${label} trước ngày chốt gần nhất (${last.read_on})`);
    if (r.value < last.value) throw conflict('READING_DECREASE', `Chỉ số ${label} mới (${r.value}) nhỏ hơn chỉ số gần nhất (${last.value})`, { last: last.value });
  }
  if (r.photoId && !ctx.db.get('SELECT 1 FROM photos WHERE id = ?', r.photoId)) throw badRequest('Ảnh không tồn tại');
  const id = uuidv7();
  ctx.db.run(
    'INSERT INTO meter_readings(id, room_id, contract_id, kind, type, value, read_on, photo_id, note, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
    id, r.roomId, r.contractId, r.kind, r.type, r.value, r.readOn, r.photoId, r.note, actor.userId, ctx.now(),
  );
  return id;
}

/** Hợp đồng đang ở của phòng tại ngày `day`. */
function contractOn(ctx: AppContext, roomId: string, day: string): Row | undefined {
  return ctx.db.get<Row>("SELECT * FROM contracts WHERE room_id = ? AND status = 'active' AND start_date <= ? ORDER BY start_date DESC LIMIT 1", roomId, day);
}

const tariffOf = (c: Row) => JSON.parse(c.tariff_json) as { water: { mode: string } };

/** Màn chốt chỉ số tháng: phòng đang thuê + chỉ số gần nhất + chỉ số đã chốt trong kỳ. */
export function meterSheet(ctx: AppContext, actor: Actor, period: string, buildingId: string | null): MeterSheetDto {
  requirePerm(actor, 'meter.read');
  const end = lastDay(period);
  const rooms = ctx.db.all<Row>(
    `SELECT r.id, r.name, b.name AS building_name, b.id AS building_id FROM rooms r JOIN floors f ON f.id = r.floor_id JOIN buildings b ON b.id = f.building_id
     WHERE r.active = 1 ORDER BY b.sort, b.name, f.sort, r.sort, r.name COLLATE NOCASE`,
  );
  const rows: MeterSheetDto['rows'] = [];
  for (const r of rooms) {
    if (buildingId && r.building_id !== buildingId) continue;
    const c = ctx.db.get<Row>(
      "SELECT c.*, t.full_name FROM contracts c JOIN tenants t ON t.id = c.tenant_id WHERE c.room_id = ? AND c.status = 'active' AND c.start_date <= ? ORDER BY c.start_date DESC LIMIT 1",
      r.id,
      end,
    );
    if (!c) continue;
    const side = (kind: Kind) => {
      const cur = ctx.db.get<Row>(
        "SELECT m.*, u.full_name AS user_name FROM meter_readings m LEFT JOIN users u ON u.id = m.created_by WHERE m.room_id = ? AND m.kind = ? AND m.contract_id = ? AND m.type = 'monthly' AND substr(m.read_on, 1, 7) = ? ORDER BY m.created_at DESC LIMIT 1",
        r.id,
        kind,
        c.id,
        period,
      );
      const last = cur ? ctx.db.get<Row>('SELECT * FROM meter_readings WHERE room_id = ? AND kind = ? AND id <> ? AND (read_on < ? OR (read_on = ? AND created_at < ?)) ORDER BY read_on DESC, created_at DESC LIMIT 1', r.id, kind, cur.id, cur.read_on, cur.read_on, cur.created_at) : lastReading(ctx, r.id, kind);
      return { last: last ? (last.value as number) : null, lastOn: (last?.read_on as string) ?? '', current: cur ? readingDto({ ...cur, room_name: r.name }) : null };
    };
    rows.push({
      roomId: r.id,
      roomName: r.name,
      buildingName: r.building_name,
      contractId: c.id,
      contractCode: c.code,
      tenantName: c.full_name,
      waterByPerson: tariffOf(c).water.mode === 'person',
      electric: side('electric'),
      water: side('water'),
    });
  }
  return { period, rows };
}

/** Chốt chỉ số tháng hàng loạt. Đã có chỉ số tháng của kỳ thì bỏ qua (sửa bằng nút sửa). */
export function saveReadings(ctx: AppContext, actor: Actor, i: z.infer<typeof ReadingBatchInput>): { saved: number; skipped: { roomId: string; kind: Kind; reason: string }[] } {
  requirePerm(actor, 'meter.read');
  const skipped: { roomId: string; kind: Kind; reason: string }[] = [];
  let saved = 0;
  ctx.db.tx(() => {
    const prev = seenKey(ctx, 'readings', i.clientKey);
    if (prev) {
      saved = Number(prev);
      return;
    }
    for (const it of i.items) {
      const c = contractOn(ctx, it.roomId, i.readOn);
      if (!c) {
        skipped.push({ roomId: it.roomId, kind: it.kind, reason: 'Phòng chưa có hợp đồng đang ở' });
        continue;
      }
      if (ctx.db.get("SELECT 1 FROM meter_readings WHERE contract_id = ? AND room_id = ? AND kind = ? AND type = 'monthly' AND substr(read_on, 1, 7) = ?", c.id, it.roomId, it.kind, monthOf(i.readOn))) {
        skipped.push({ roomId: it.roomId, kind: it.kind, reason: 'Đã chốt chỉ số tháng này' });
        continue;
      }
      addReading(ctx, actor, { roomId: it.roomId, contractId: c.id, kind: it.kind, type: 'monthly', value: it.value, readOn: i.readOn, photoId: it.photoId, note: it.note });
      saved++;
    }
    markKey(ctx, 'readings', i.clientKey, String(saved));
    ctx.audit(actor, 'meter.batch', null, null, { readOn: i.readOn, saved, skipped: skipped.length });
  });
  ctx.notify('contracts', 'invoices');
  return { saved, skipped };
}

/** Sửa chỉ số chưa tính tiền, có lý do; vẫn phải nằm giữa chỉ số trước và sau (BR-05). */
export function editReading(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof ReadingEditInput>): ReadingDto {
  requirePerm(actor, 'meter.read');
  ctx.db.tx(() => {
    const r = ctx.db.get<Row>('SELECT * FROM meter_readings WHERE id = ?', id);
    if (!r) throw notFound('Chỉ số');
    if (r.invoice_id) throw conflict('READING_BILLED', 'Chỉ số đã tính vào hóa đơn, hủy hóa đơn trước khi sửa');
    if (r.type !== 'monthly' && !roleCan(actor.role, 'price.override')) throw forbidden('Sửa chỉ số đầu / cuối cần quyền quản lý');
    const before = ctx.db.get<Row>('SELECT value FROM meter_readings WHERE room_id = ? AND kind = ? AND id <> ? AND (read_on < ? OR (read_on = ? AND created_at < ?)) ORDER BY read_on DESC, created_at DESC LIMIT 1', r.room_id, r.kind, id, r.read_on, r.read_on, r.created_at);
    const after = ctx.db.get<Row>('SELECT value FROM meter_readings WHERE room_id = ? AND kind = ? AND id <> ? AND (read_on > ? OR (read_on = ? AND created_at > ?)) ORDER BY read_on, created_at LIMIT 1', r.room_id, r.kind, id, r.read_on, r.read_on, r.created_at);
    if (before && i.value < before.value) throw conflict('READING_DECREASE', `Chỉ số nhỏ hơn chỉ số trước (${before.value})`);
    if (after && i.value > after.value) throw conflict('READING_DECREASE', `Chỉ số lớn hơn chỉ số sau (${after.value})`);
    ctx.db.run('UPDATE meter_readings SET value = ? WHERE id = ?', i.value, id);
    ctx.audit(actor, 'meter.edit', 'reading', id, { from: r.value, to: i.value, reason: i.reason, contractId: r.contract_id });
  });
  ctx.notify('contracts');
  return readingDto(ctx.db.get<Row>('SELECT m.*, r.name AS room_name FROM meter_readings m JOIN rooms r ON r.id = m.room_id WHERE m.id = ?', id)!);
}

// ---------- ảnh đồng hồ
const CAN_PHOTO = ['meter.read', 'contract.create', 'contract.edit', 'contract.terminate'] as const;
export function savePhoto(ctx: AppContext, actor: Actor, i: z.infer<typeof PhotoInput>): { id: string } {
  if (!CAN_PHOTO.some((p) => roleCan(actor.role, p))) throw forbidden();
  const m = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(i.dataUrl);
  if (!m) throw badRequest('Ảnh không hợp lệ');
  const buf = Buffer.from(m[2]!, 'base64');
  if (buf.length > 1_000_000) throw badRequest('Ảnh quá lớn (tối đa 1 MB)');
  const id = uuidv7();
  ctx.db.run('INSERT INTO photos(id, mime, data, created_by, created_at) VALUES (?,?,?,?,?)', id, m[1]!, buf, actor.userId, ctx.now());
  return { id };
}
export function getPhoto(ctx: AppContext, actor: Actor, id: string): { mime: string; data: Buffer } {
  requirePerm(actor, 'room.view');
  const r = ctx.db.get<Row>('SELECT mime, data FROM photos WHERE id = ?', id);
  if (!r) throw notFound('Ảnh');
  return { mime: r.mime, data: Buffer.from(r.data as Uint8Array) };
}
