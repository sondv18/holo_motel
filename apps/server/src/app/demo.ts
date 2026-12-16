// SPDX-License-Identifier: GPL-3.0-or-later
// Dữ liệu mẫu để dùng thử: 2 tòa, 15 phòng, dịch vụ, 8 hợp đồng (đang ở, sắp vào, sắp hết hạn, báo trả phòng),
// chỉ số điện nước 2 kỳ, hóa đơn đã thu / thu một phần / quá hạn, phí chung, phát sinh, bảo trì.
// Chỉ chạy được khi chưa khai báo phòng nào (không ghi đè dữ liệu thật).
import { addDays, addMonths, daysInMonth, firstDay, lastDay, pad2, type PersonRef } from '@motel/shared';
import type { z } from 'zod';
import type { Actor, AppContext } from '../core/context.ts';
import { conflict } from '../core/errors.ts';
import { uuidv7 } from '../core/ids.ts';
import { requirePerm } from './perm.ts';
import { saveBuilding, saveFloor, saveRoom, saveService, setMaintenance } from './venue.ts';
import { createContract, moveOutNotice } from './contracts.ts';
import { saveReadings } from './meters.ts';
import { addCharge, addSharedCost, generate } from './invoices.ts';
import { payInvoice } from './money.ts';
import { saveTicket } from './tickets.ts';
import { today } from './common.ts';

type Person = z.infer<typeof PersonRef>;
const person = (fullName: string, idNo: string, phone: string, hometown: string): Person => ({ fullName, idNo, phone, hometown, idType: 'cccd', dob: '', gender: '', job: '', note: '' });

export function seedDemo(ctx: AppContext, actor: Actor): { rooms: number; contracts: number } {
  requirePerm(actor, 'venue.manage');
  if (ctx.db.get('SELECT 1 FROM rooms LIMIT 1')) throw conflict('HAS_DATA', 'Đã có phòng, không tạo dữ liệu mẫu để tránh lẫn dữ liệu thật');
  const k = () => `demo-${uuidv7()}`;
  const b1 = saveBuilding(ctx, actor, null, { name: 'Nhà trọ An Bình', address: '12 ngõ 45 đường Mẫu, phường Mẫu', sort: 1, active: true });
  const b2 = saveBuilding(ctx, actor, null, { name: 'Chung cư mini Hòa Bình', address: '8 đường Thử, phường Thử', sort: 2, active: true });
  const rooms: Record<string, string> = {};
  const plan: [string, string, [string, number, number, number][]][] = [
    [b1.id, 'Tầng 1', [['101', 20, 2_800_000, 2], ['102', 20, 2_800_000, 2], ['103', 25, 3_200_000, 3], ['104', 18, 2_500_000, 2]]],
    [b1.id, 'Tầng 2', [['201', 20, 2_900_000, 2], ['202', 25, 3_300_000, 3], ['203', 25, 3_300_000, 3], ['204', 18, 2_600_000, 2]]],
    [b1.id, 'Tầng 3', [['301', 30, 3_800_000, 4], ['302', 22, 3_000_000, 2], ['303', 22, 3_000_000, 2]]],
    [b2.id, 'Tầng 2', [['A201', 35, 4_500_000, 3], ['A202', 35, 4_500_000, 3]]],
    [b2.id, 'Tầng 3', [['A301', 40, 5_200_000, 4], ['A302', 40, 5_200_000, 4]]],
  ];
  plan.forEach(([bid, fname, list], f) => {
    const fl = saveFloor(ctx, actor, null, { buildingId: bid, name: fname, sort: f, active: true });
    list.forEach(([name, area, rent, max], s) => {
      rooms[name] = saveRoom(ctx, actor, null, { floorId: fl.id, name, area, rent, deposit: rent, maxPeople: max, note: '', sort: s, active: true }).id;
    });
  });
  const svc = [
    saveService(ctx, actor, null, { name: 'Rác', unit: 'phòng', price: 20_000, chargeBy: 'room', defaultOn: true, sort: 1, active: true }),
    saveService(ctx, actor, null, { name: 'Internet', unit: 'phòng', price: 100_000, chargeBy: 'room', defaultOn: true, sort: 2, active: true }),
    saveService(ctx, actor, null, { name: 'Gửi xe máy', unit: 'xe', price: 100_000, chargeBy: 'qty', defaultOn: false, sort: 3, active: true }),
    saveService(ctx, actor, null, { name: 'Vệ sinh chung', unit: 'người', price: 15_000, chargeBy: 'person', defaultOn: true, sort: 4, active: true }),
  ];
  const base = svc.filter((s) => s.defaultOn).map((s) => ({ serviceId: s.id, qty: 1 }));
  const withBikes = (n: number) => [...base, { serviceId: svc[2]!.id, qty: n }];

  const d = today(ctx);
  const p0 = d.slice(0, 7);
  const p1 = addMonths(p0, -1);
  const p2 = addMonths(p0, -2);
  const end = (from: string, months: number) => {
    const ym = addMonths(from.slice(0, 7), months);
    return addDays(`${ym}-${pad2(Math.min(Number(from.slice(8, 10)), daysInMonth(ym)))}`, -1);
  };
  const mk = (room: string, start: string, people: Person[], rent: number, e: number, w: number, services = base, months = 12) =>
    createContract(ctx, actor, {
      clientKey: k(),
      roomId: rooms[room]!,
      people,
      startDate: start,
      endDate: end(start, months),
      rent,
      deposit: rent,
      cycleMonths: 1,
      services,
      openElectric: e,
      openWater: w,
      openPhotoIds: [],
      depositPaid: { method: 'transfer', amount: rent },
      note: '',
    });
  const A = mk('101', firstDay(p2), [person('Nguyễn Văn An', '001090000101', '0901000101', 'Nam Định'), person('Trần Thị Mai', '001190000102', '0901000102', 'Nam Định')], 2_800_000, 1_200, 300, withBikes(2));
  // Kỳ p2 của hợp đồng A: chốt chỉ số đầu tháng p1, lập hóa đơn, đã thu đủ.
  saveReadings(ctx, actor, { clientKey: k(), readOn: lastDay(p2), items: [{ roomId: rooms['101']!, kind: 'electric', value: 1_290, photoId: null, note: '' }, { roomId: rooms['101']!, kind: 'water', value: 310, photoId: null, note: '' }] });
  const g2 = generate(ctx, actor, { clientKey: k(), period: p2, buildingId: null, contractIds: [A.id] });
  for (const c of g2.created) payInvoice(ctx, actor, c.id, { clientKey: k(), method: 'transfer', amount: c.total, note: '' });

  const B = mk('102', firstDay(p1), [person('Lê Hoàng Bảo', '001090000201', '0901000201', 'Thanh Hóa')], 2_800_000, 540, 120, base, 2);
  const C = mk('103', `${p1}-10`, [person('Phạm Thu Cúc', '001190000301', '0901000301', 'Nghệ An'), person('Phạm Văn Dũng', '001090000302', '0901000302', 'Nghệ An')], 3_200_000, 2_010, 455, withBikes(1));
  const D = mk('201', `${p1}-20`, [person('Đỗ Minh Đức', '001090000401', '0901000401', 'Hải Dương')], 2_900_000, 880, 210);
  const E = mk('202', firstDay(p1), [person('Vũ Thị Hạnh', '001190000501', '0901000501', 'Thái Bình'), person('Bùi Văn Hùng', '001090000502', '0901000502', 'Thái Bình')], 3_300_000, 3_400, 610, withBikes(2));
  const F = mk('301', firstDay(p1), [person('Hoàng Gia Khánh', '001090000601', '0901000601', 'Hà Nam'), person('Ngô Thị Lan', '001190000602', '0901000602', 'Hà Nam'), person('Hoàng Gia Minh', '001090000603', '0901000603', 'Hà Nam')], 3_800_000, 150, 40, withBikes(1));
  const H = mk('A201', firstDay(p1), [person('Trịnh Quốc Nam', '001090000701', '0901000701', 'Bắc Ninh')], 4_500_000, 5_000, 900, withBikes(1));
  // Chốt chỉ số đầu tháng này (cuối kỳ p1) cho mọi phòng đang thuê.
  const reads: [string, number, number][] = [
    ['101', 1_385, 321],
    ['102', 640, 128],
    ['103', 2_105, 466],
    ['201', 925, 214],
    ['202', 3_560, 630],
    ['301', 330, 61],
    ['A201', 5_140, 912],
  ];
  saveReadings(ctx, actor, {
    clientKey: k(),
    readOn: lastDay(p1),
    items: reads.flatMap(([r, e, w]) => [
      { roomId: rooms[r]!, kind: 'electric' as const, value: e, photoId: null, note: '' },
      { roomId: rooms[r]!, kind: 'water' as const, value: w, photoId: null, note: '' },
    ]),
  });
  const g1 = generate(ctx, actor, { clientKey: k(), period: p1, buildingId: null });
  // Hóa đơn kỳ p1 lập ngày đầu tháng này, hạn 5 ngày.
  ctx.db.run('UPDATE invoices SET issued_on = ?, due_date = ? WHERE period = ?', firstDay(p0), addDays(firstDay(p0), 5), p1);
  const byRoom = new Map(g1.created.map((c) => [c.roomName, c]));
  for (const r of ['101', '102', 'A201']) {
    const c = byRoom.get(r);
    if (c) payInvoice(ctx, actor, c.id, { clientKey: k(), method: r === '102' ? 'cash' : 'transfer', amount: c.total, note: '' });
  }
  const cc = byRoom.get('103');
  if (cc) payInvoice(ctx, actor, cc.id, { clientKey: k(), method: 'cash', amount: 2_000_000, note: 'Hẹn trả nốt cuối tuần' });
  const ff = byRoom.get('301');
  if (ff) payInvoice(ctx, actor, ff.id, { clientKey: k(), method: 'transfer', amount: ff.total, note: '' });

  // Sắp vào ở, báo trả phòng, phát sinh, phí chung, bảo trì.
  mk('302', addDays(d, 5), [person('Đinh Thảo Phương', '001190000801', '0901000801', 'Hưng Yên')], 3_000_000, 700, 150);
  moveOutNotice(ctx, actor, F.id, { date: addDays(firstDay(addMonths(p0, 1)), -1), reason: 'Khách chuyển công tác' });
  addCharge(ctx, actor, C.id, { clientKey: k(), kind: 'charge', name: 'Thay bóng đèn nhà tắm', amount: 80_000, note: '' });
  addSharedCost(ctx, actor, { clientKey: k(), buildingId: b1.id, name: 'Điện hành lang, cầu thang', amount: 300_000, method: 'room', note: `Tháng ${p1.slice(5)}/${p1.slice(0, 4)}` });
  setMaintenance(ctx, actor, rooms['104']!, { on: true, note: 'Thấm trần, chờ thợ' });
  saveTicket(ctx, actor, null, { roomId: rooms['104']!, title: 'Thấm trần nhà vệ sinh', note: '', status: 'doing', cost: 0, chargeTenant: false });
  saveTicket(ctx, actor, null, { roomId: rooms['202']!, title: 'Vòi sen rỉ nước', note: 'Khách báo qua điện thoại', status: 'open', cost: 0, chargeTenant: false });
  void [B, D, E, H];
  ctx.audit(actor, 'demo.seed', null, null, null);
  ctx.notify('rooms', 'contracts', 'invoices', 'catalog');
  return { rooms: Object.keys(rooms).length, contracts: 8 };
}
