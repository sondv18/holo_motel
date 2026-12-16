// SPDX-License-Identifier: GPL-3.0-or-later
// Tòa, tầng, phòng, dịch vụ, biểu giá điện nước & thiết lập lập hóa đơn, bảo trì phòng, sơ đồ phòng.
import type { z } from 'zod';
import {
  addDays,
  tiersValid,
  type BillingSettings,
  type BillingSettingsInput,
  type BuildingDto,
  type BuildingInput,
  type FloorDto,
  type FloorInput,
  type MaintenanceFlagInput,
  type MapRoomDto,
  type RoomDto,
  type RoomInput,
  type RoomMapDto,
  type RoomStatus,
  type ServiceDto,
  type ServiceInput,
} from '@motel/shared';
import type { Actor, AppContext } from '../core/context.ts';
import type { Row } from '../db/database.ts';
import { badRequest, conflict, notFound } from '../core/errors.ts';
import { uuidv7 } from '../core/ids.ts';
import { requirePerm } from './perm.ts';
import { getBilling, today } from './common.ts';
import { debtOf } from './ledger.ts';

const buildingDto = (r: Row): BuildingDto => ({ id: r.id, name: r.name, address: r.address, sort: r.sort, active: !!r.active });
const floorDto = (r: Row): FloorDto => ({ id: r.id, buildingId: r.building_id, name: r.name, sort: r.sort, active: !!r.active });
export const roomDto = (r: Row): RoomDto => ({
  id: r.id,
  floorId: r.floor_id,
  buildingId: r.building_id,
  name: r.name,
  area: r.area,
  rent: r.rent,
  deposit: r.deposit,
  maxPeople: r.max_people,
  note: r.note,
  sort: r.sort,
  active: !!r.active,
  maintenance: !!r.maintenance,
  maintenanceNote: r.maintenance_note,
});
export const serviceDto = (r: Row): ServiceDto => ({ id: r.id, name: r.name, unit: r.unit, price: r.price, chargeBy: r.charge_by, defaultOn: !!r.default_on, sort: r.sort, active: !!r.active });

const ROOM_SELECT = 'SELECT r.*, f.building_id FROM rooms r JOIN floors f ON f.id = r.floor_id';

// ---------- tòa
export function listBuildings(ctx: AppContext): BuildingDto[] {
  return ctx.db.all<Row>('SELECT * FROM buildings ORDER BY active DESC, sort, name COLLATE NOCASE').map(buildingDto);
}
export function saveBuilding(ctx: AppContext, actor: Actor, id: string | null, i: z.infer<typeof BuildingInput>): BuildingDto {
  requirePerm(actor, 'venue.manage');
  const now = ctx.now();
  const bid = id ?? uuidv7();
  ctx.db.tx(() => {
    if (id) {
      if (!ctx.db.run('UPDATE buildings SET name=?, address=?, sort=?, active=?, updated_at=? WHERE id=?', i.name, i.address, i.sort, i.active, now, id).changes) throw notFound('Tòa nhà');
    } else ctx.db.run('INSERT INTO buildings(id, name, address, sort, active, created_at, updated_at) VALUES (?,?,?,?,?,?,?)', bid, i.name, i.address, i.sort, i.active, now, now);
    ctx.audit(actor, id ? 'building.update' : 'building.create', 'building', bid, i);
  });
  ctx.notify('rooms');
  return buildingDto(ctx.db.get<Row>('SELECT * FROM buildings WHERE id = ?', bid)!);
}

// ---------- tầng
export function listFloors(ctx: AppContext): FloorDto[] {
  return ctx.db.all<Row>('SELECT * FROM floors ORDER BY active DESC, sort, name COLLATE NOCASE').map(floorDto);
}
export function saveFloor(ctx: AppContext, actor: Actor, id: string | null, i: z.infer<typeof FloorInput>): FloorDto {
  requirePerm(actor, 'venue.manage');
  if (!ctx.db.get('SELECT 1 FROM buildings WHERE id = ?', i.buildingId)) throw badRequest('Tòa nhà không tồn tại');
  const now = ctx.now();
  const fid = id ?? uuidv7();
  ctx.db.tx(() => {
    if (id) {
      if (!ctx.db.run('UPDATE floors SET building_id=?, name=?, sort=?, active=?, updated_at=? WHERE id=?', i.buildingId, i.name, i.sort, i.active, now, id).changes) throw notFound('Tầng');
    } else ctx.db.run('INSERT INTO floors(id, building_id, name, sort, active, created_at, updated_at) VALUES (?,?,?,?,?,?,?)', fid, i.buildingId, i.name, i.sort, i.active, now, now);
    ctx.audit(actor, id ? 'floor.update' : 'floor.create', 'floor', fid, i);
  });
  ctx.notify('rooms');
  return floorDto(ctx.db.get<Row>('SELECT * FROM floors WHERE id = ?', fid)!);
}

// ---------- phòng
export function listRooms(ctx: AppContext): RoomDto[] {
  return ctx.db.all<Row>(`${ROOM_SELECT} ORDER BY r.active DESC, r.sort, r.name COLLATE NOCASE`).map(roomDto);
}
export function loadRoom(ctx: AppContext, id: string): Row {
  const r = ctx.db.get<Row>(`${ROOM_SELECT} WHERE r.id = ?`, id);
  if (!r) throw notFound('Phòng');
  return r;
}

/** Hợp đồng đang hiệu lực (đang ở hoặc sắp vào) của phòng. */
export const activeContractsOfRoom = (ctx: AppContext, roomId: string) => ctx.db.all<Row>("SELECT * FROM contracts WHERE room_id = ? AND status = 'active' ORDER BY start_date", roomId);

/** Giá thuê / cọc niêm yết chỉ là gợi ý cho hợp đồng mới; hợp đồng đã có giữ giá đã chốt (BR-20). */
export function saveRoom(ctx: AppContext, actor: Actor, id: string | null, i: z.infer<typeof RoomInput>): RoomDto {
  requirePerm(actor, 'venue.manage');
  if (!ctx.db.get('SELECT 1 FROM floors WHERE id = ?', i.floorId)) throw badRequest('Tầng không tồn tại');
  const now = ctx.now();
  const rid = id ?? uuidv7();
  const area = Math.round(i.area * 10) / 10;
  ctx.db.tx(() => {
    if (id) {
      loadRoom(ctx, id);
      if (!i.active && activeContractsOfRoom(ctx, id).length) throw conflict('ROOM_HAS_CONTRACT', 'Phòng đang có hợp đồng, chưa ngừng dùng được');
      ctx.db.run('UPDATE rooms SET floor_id=?, name=?, area=?, rent=?, deposit=?, max_people=?, note=?, sort=?, active=?, updated_at=? WHERE id=?', i.floorId, i.name, area, i.rent, i.deposit, i.maxPeople, i.note, i.sort, i.active, now, id);
    } else {
      ctx.db.run(
        'INSERT INTO rooms(id, floor_id, name, area, rent, deposit, max_people, note, sort, active, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
        rid, i.floorId, i.name, area, i.rent, i.deposit, i.maxPeople, i.note, i.sort, i.active, now, now,
      );
    }
    ctx.audit(actor, id ? 'room.update' : 'room.create', 'room', rid, i);
  });
  ctx.notify('rooms');
  return roomDto(loadRoom(ctx, rid));
}

/** Bật / tắt bảo trì phòng: phòng bảo trì không lập hợp đồng mới, không chuyển đến (BR-03). */
export function setMaintenance(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof MaintenanceFlagInput>): RoomDto {
  requirePerm(actor, 'maintenance.update');
  ctx.db.tx(() => {
    loadRoom(ctx, id);
    if (i.on && !i.note) throw badRequest('Nhập lý do bảo trì');
    ctx.db.run('UPDATE rooms SET maintenance = ?, maintenance_note = ?, updated_at = ? WHERE id = ?', i.on, i.on ? i.note : '', ctx.now(), id);
    ctx.audit(actor, 'room.maintenance', 'room', id, i);
  });
  ctx.notify('rooms');
  return roomDto(loadRoom(ctx, id));
}

// ---------- dịch vụ
export function listServices(ctx: AppContext): ServiceDto[] {
  return ctx.db.all<Row>('SELECT * FROM services ORDER BY active DESC, sort, name COLLATE NOCASE').map(serviceDto);
}
/** Đổi giá dịch vụ chỉ áp cho hợp đồng mới hoặc khi áp lại điều khoản (BR-20). */
export function saveService(ctx: AppContext, actor: Actor, id: string | null, i: z.infer<typeof ServiceInput>): ServiceDto {
  requirePerm(actor, 'venue.manage');
  const now = ctx.now();
  const sid = id ?? uuidv7();
  ctx.db.tx(() => {
    if (id) {
      if (!ctx.db.run('UPDATE services SET name=?, unit=?, price=?, charge_by=?, default_on=?, sort=?, active=?, updated_at=? WHERE id=?', i.name, i.unit, i.price, i.chargeBy, i.defaultOn, i.sort, i.active, now, id).changes)
        throw notFound('Dịch vụ');
    } else {
      ctx.db.run('INSERT INTO services(id, name, unit, price, charge_by, default_on, sort, active, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)', sid, i.name, i.unit, i.price, i.chargeBy, i.defaultOn, i.sort, i.active, now, now);
    }
    ctx.audit(actor, id ? 'service.update' : 'service.create', 'service', sid, i);
  });
  ctx.notify('catalog');
  return serviceDto(ctx.db.get<Row>('SELECT * FROM services WHERE id = ?', sid)!);
}

// ---------- biểu giá & thiết lập hóa đơn
export function saveBilling(ctx: AppContext, actor: Actor, i: z.infer<typeof BillingSettingsInput>): BillingSettings {
  requirePerm(actor, 'venue.manage');
  for (const [k, t] of [['điện', i.electric], ['nước', i.water]] as const) {
    if (t.mode === 'tiered' && !tiersValid(t.tiers)) throw badRequest(`Bậc giá ${k} phải tăng dần, chỉ bậc cuối để trống mức`);
  }
  if (i.electric.mode === 'person') throw badRequest('Điện không tính theo người');
  ctx.db.tx(() => {
    ctx.setSetting('billing', i);
    ctx.audit(actor, 'billing.update', 'settings', 'billing', i);
  });
  return getBilling(ctx);
}

// ---------- sơ đồ phòng (BR-04)
export function roomMap(ctx: AppContext): RoomMapDto {
  const d = today(ctx);
  const soon = addDays(d, getBilling(ctx).expiringDays);
  const buildings = ctx.db.all<Row>('SELECT * FROM buildings WHERE active = 1 ORDER BY sort, name COLLATE NOCASE');
  const floors = ctx.db.all<Row>('SELECT * FROM floors WHERE active = 1 ORDER BY sort, name COLLATE NOCASE');
  const rooms = ctx.db.all<Row>('SELECT * FROM rooms WHERE active = 1 ORDER BY sort, name COLLATE NOCASE');
  const contracts = ctx.db.all<Row>("SELECT c.*, t.full_name FROM contracts c JOIN tenants t ON t.id = c.tenant_id WHERE c.status = 'active' ORDER BY c.start_date");
  const people = new Map<string, number>();
  for (const r of ctx.db.all<Row>("SELECT contract_id, COUNT(*) AS n FROM occupants WHERE to_date IS NULL GROUP BY contract_id")) people.set(r.contract_id, r.n);
  const lastOut = new Map<string, string>();
  for (const r of ctx.db.all<Row>("SELECT room_id, MAX(COALESCE(to_date, '')) AS d FROM contract_rooms GROUP BY room_id")) if (r.d) lastOut.set(r.room_id, r.d);
  const counts: Record<RoomStatus, number> = { vacant: 0, upcoming: 0, occupied: 0, expiring: 0, leaving: 0, maintenance: 0 };
  const out = buildings.map((b) => ({
    id: b.id,
    name: b.name,
    floors: floors
      .filter((f) => f.building_id === b.id)
      .map((f) => ({
        id: f.id,
        name: f.name,
        rooms: rooms
          .filter((r) => r.floor_id === f.id)
          .map((r): MapRoomDto => {
            const list = contracts.filter((c) => c.room_id === r.id);
            const cur = list.find((c) => c.start_date <= d) ?? null;
            const up = list.find((c) => c.start_date > d) ?? null;
            let status: RoomStatus;
            if (cur) status = cur.planned_move_out ? 'leaving' : cur.end_date <= soon ? 'expiring' : 'occupied';
            else if (r.maintenance) status = 'maintenance';
            else if (up) status = 'upcoming';
            else status = 'vacant';
            counts[status]++;
            const debt = cur ? debtOf(ctx, cur.id) : null;
            return {
              id: r.id,
              name: r.name,
              area: r.area,
              rent: r.rent,
              maxPeople: r.max_people,
              status,
              maintenance: !!r.maintenance,
              maintenanceNote: r.maintenance_note,
              contract: cur
                ? { id: cur.id, code: cur.code, tenantName: cur.full_name, people: people.get(cur.id) ?? 0, endDate: cur.end_date, plannedMoveOut: cur.planned_move_out, debt: debt!.debt, overdue: debt!.overdue }
                : null,
              upcoming: up ? { id: up.id, code: up.code, tenantName: up.full_name, startDate: up.start_date } : null,
              vacantSince: cur ? null : (lastOut.get(r.id) ?? null),
            };
          }),
      })),
  }));
  return { buildings: out, counts };
}
