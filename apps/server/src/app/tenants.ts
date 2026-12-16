// SPDX-License-Identifier: GPL-3.0-or-later
// Hồ sơ người thuê / người ở cùng. Dữ liệu cá nhân: chỉ người đăng nhập có quyền xem phòng mới xem được.
import type { z } from 'zod';
import { normalizeSearch, type PersonRef, type TenantDto, type TenantInput } from '@motel/shared';
import type { Actor, AppContext } from '../core/context.ts';
import type { Row } from '../db/database.ts';
import { notFound } from '../core/errors.ts';
import { uuidv7 } from '../core/ids.ts';
import { requirePerm } from './perm.ts';

const search = (i: z.infer<typeof TenantInput>) => normalizeSearch(`${i.fullName} ${i.phone} ${i.idNo} ${i.hometown}`);

function dto(ctx: AppContext, r: Row): TenantDto {
  return {
    id: r.id,
    fullName: r.full_name,
    phone: r.phone,
    idType: r.id_type,
    idNo: r.id_no,
    dob: r.dob,
    gender: r.gender,
    hometown: r.hometown,
    job: r.job,
    note: r.note,
    contracts: ctx.db
      .all<Row>(
        `SELECT DISTINCT c.id, c.code, c.status, r.name AS room_name FROM occupants o JOIN contracts c ON c.id = o.contract_id JOIN rooms r ON r.id = c.room_id
         WHERE o.tenant_id = ? ORDER BY c.start_date DESC`,
        r.id,
      )
      .map((c) => ({ id: c.id, code: c.code, roomName: c.room_name, status: c.status })),
  };
}

export function listTenants(ctx: AppContext, actor: Actor, q: string | undefined): TenantDto[] {
  requirePerm(actor, 'room.view');
  const rows = q
    ? ctx.db.all<Row>('SELECT * FROM tenants WHERE search_text LIKE ? ORDER BY full_name COLLATE NOCASE LIMIT 300', `%${normalizeSearch(q)}%`)
    : ctx.db.all<Row>('SELECT * FROM tenants ORDER BY created_at DESC LIMIT 300');
  return rows.map((r) => dto(ctx, r));
}

export function getTenant(ctx: AppContext, id: string): TenantDto {
  const r = ctx.db.get<Row>('SELECT * FROM tenants WHERE id = ?', id);
  if (!r) throw notFound('Người thuê');
  return dto(ctx, r);
}

/** Cập nhật hồ sơ (trong transaction gọi ngoài hoặc tự mở). */
export function saveTenant(ctx: AppContext, actor: Actor, id: string | null, i: z.infer<typeof TenantInput>): TenantDto {
  requirePerm(actor, 'tenant.manage');
  const tid = ctx.db.tx(() => upsertPerson(ctx, actor, { ...i, id: id ?? undefined }));
  ctx.notify('contracts');
  return getTenant(ctx, tid);
}

/** Người có `id` thì cập nhật hồ sơ, không có thì tạo mới. Trả id. */
export function upsertPerson(ctx: AppContext, actor: Actor, p: z.infer<typeof PersonRef>): string {
  const now = ctx.now();
  if (p.id) {
    const cur = ctx.db.get<Row>('SELECT * FROM tenants WHERE id = ?', p.id);
    if (!cur) throw notFound('Người thuê');
    ctx.db.run(
      'UPDATE tenants SET full_name=?, phone=?, id_type=?, id_no=?, dob=?, gender=?, hometown=?, job=?, note=?, search_text=?, updated_at=? WHERE id=?',
      p.fullName, p.phone, p.idType, p.idNo, p.dob, p.gender, p.hometown, p.job, p.note, search(p), now, p.id,
    );
    if (cur.full_name !== p.fullName || cur.id_no !== p.idNo || cur.phone !== p.phone) ctx.audit(actor, 'tenant.update', 'tenant', p.id, { from: { name: cur.full_name, idNo: cur.id_no, phone: cur.phone }, to: { name: p.fullName, idNo: p.idNo, phone: p.phone } });
    return p.id;
  }
  const id = uuidv7();
  ctx.db.run(
    'INSERT INTO tenants(id, full_name, phone, id_type, id_no, dob, gender, hometown, job, note, search_text, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',
    id, p.fullName, p.phone, p.idType, p.idNo, p.dob, p.gender, p.hometown, p.job, p.note, search(p), now, now,
  );
  ctx.audit(actor, 'tenant.create', 'tenant', id, { name: p.fullName });
  return id;
}
