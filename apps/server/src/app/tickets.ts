// SPDX-License-Identifier: GPL-3.0-or-later
// Theo dõi bảo trì phòng: báo hỏng, xử lý, chi phí; có thể tính chi phí cho người thuê (thành khoản phát sinh).
import type { z } from 'zod';
import type { TicketDto, TicketInput } from '@motel/shared';
import type { Actor, AppContext } from '../core/context.ts';
import type { Row } from '../db/database.ts';
import { badRequest, notFound } from '../core/errors.ts';
import { uuidv7 } from '../core/ids.ts';
import { requirePerm } from './perm.ts';
import { TICKET_STATUSES, roleCan } from '@motel/shared';
import { today } from './common.ts';

const SELECT = `SELECT k.*, r.name AS room_name, b.name AS building_name, u.full_name AS user_name FROM tickets k JOIN rooms r ON r.id = k.room_id
  JOIN floors f ON f.id = r.floor_id JOIN buildings b ON b.id = f.building_id LEFT JOIN users u ON u.id = k.created_by`;

const dto = (r: Row): TicketDto => ({
  id: r.id,
  roomId: r.room_id,
  roomName: r.room_name,
  buildingName: r.building_name,
  title: r.title,
  note: r.note,
  status: r.status,
  cost: r.cost,
  chargedContractId: r.charged_contract_id,
  createdAt: r.created_at,
  closedAt: r.closed_at,
  userName: r.user_name ?? '',
});

export function listTickets(ctx: AppContext, actor: Actor, status: string | undefined): TicketDto[] {
  requirePerm(actor, 'room.view');
  // active = chưa xong (mới báo + đang xử lý); một trạng thái cụ thể; trống = tất cả
  const rows =
    status === 'active'
      ? ctx.db.all<Row>(`${SELECT} WHERE k.status IN ('open','doing') ORDER BY k.created_at DESC`)
      : status && (TICKET_STATUSES as readonly string[]).includes(status)
        ? ctx.db.all<Row>(`${SELECT} WHERE k.status = ? ORDER BY k.created_at DESC LIMIT 300`, status)
        : ctx.db.all<Row>(`${SELECT} ORDER BY k.created_at DESC LIMIT 300`);
  return rows.map(dto);
}

export function saveTicket(ctx: AppContext, actor: Actor, id: string | null, i: z.infer<typeof TicketInput>): TicketDto {
  requirePerm(actor, 'maintenance.update');
  const tid = id ?? uuidv7();
  ctx.db.tx(() => {
    if (!ctx.db.get('SELECT 1 FROM rooms WHERE id = ?', i.roomId)) throw badRequest('Phòng không tồn tại');
    const now = ctx.now();
    const closed = i.status === 'done' || i.status === 'cancelled' ? now : null;
    let charged: string | null = null;
    if (id) {
      const cur = ctx.db.get<Row>('SELECT * FROM tickets WHERE id = ?', id);
      if (!cur) throw notFound('Phiếu bảo trì');
      charged = cur.charged_contract_id;
      ctx.db.run('UPDATE tickets SET room_id=?, title=?, note=?, status=?, cost=?, updated_at=?, closed_at=? WHERE id=?', i.roomId, i.title, i.note, i.status, i.cost, now, cur.closed_at ?? closed, id);
    } else {
      ctx.db.run('INSERT INTO tickets(id, room_id, title, note, status, cost, created_by, created_at, updated_at, closed_at) VALUES (?,?,?,?,?,?,?,?,?,?)', tid, i.roomId, i.title, i.note, i.status, i.cost, actor.userId, now, now, closed);
    }
    // Tính cho người thuê: thành khoản phát sinh của hợp đồng đang ở phòng, vào hóa đơn kế tiếp (một lần).
    if (i.chargeTenant && !charged && i.cost > 0) {
      if (!roleCan(actor.role, 'invoice.create')) throw badRequest('Bạn không có quyền ghi khoản phát sinh cho người thuê');
      const c = ctx.db.get<Row>("SELECT id FROM contracts WHERE room_id = ? AND status = 'active' AND start_date <= ? ORDER BY start_date DESC LIMIT 1", i.roomId, today(ctx));
      if (!c) throw badRequest('Phòng không có người thuê để tính phí');
      ctx.db.run(
        "INSERT INTO contract_charges(id, contract_id, client_key, kind, name, amount, note, created_by, created_at) VALUES (?,?,?,'damage',?,?,?,?,?)",
        uuidv7(), c.id, `ticket:${tid}`, `Sửa chữa: ${i.title}`, i.cost, 'Từ phiếu bảo trì', actor.userId, now,
      );
      ctx.db.run('UPDATE tickets SET charged_contract_id = ? WHERE id = ?', c.id, tid);
    }
    ctx.audit(actor, id ? 'ticket.update' : 'ticket.create', 'ticket', tid, i);
  });
  ctx.notify('rooms', 'contracts');
  return dto(ctx.db.get<Row>(`${SELECT} WHERE k.id = ?`, tid)!);
}
