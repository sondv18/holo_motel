// SPDX-License-Identifier: GPL-3.0-or-later
// Lõi hợp đồng thuê tháng, điện nước, hóa đơn, thanh lý. Test đặt tên theo mã quy tắc BR ở docs/02-dac-ta.md.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import type { ContractDto, DashboardDto, GenerateResultDto, InvoiceDto, InvoiceListItemDto, RoomMapDto, SettlementDto, ShiftDto } from '../packages/shared/src/index.ts';
import { dayTimeToMs } from '../packages/shared/src/index.ts';
import { Client, makeApp, setupOwner } from './helpers.ts';

const TZ = 'Asia/Ho_Chi_Minh';
const at = (day: string, hm = '10:00') => dayTimeToMs(day, hm, TZ);

let clock = 0;
let app: FastifyInstance;
let c: Client;
let bId: string;
let r101: string;
let r102: string;
let r201: string;
let svc: { trash: string; net: string; bike: string; clean: string };
let keySeq = 0;
const key = () => `test-key-${++keySeq}-xxxxxxxx`;

const person = (name: string, idNo: string) => ({ fullName: name, idNo, phone: '0900' + idNo.slice(-6) });

beforeEach(async () => {
  clock = at('2026-12-16');
  ({ app } = await makeApp(() => clock));
  c = await setupOwner(app);
  await c.ok('PUT', '/shop', { name: 'Nhà trọ Thử', timezone: TZ });
  bId = (await c.ok<{ id: string }>('POST', '/buildings', { name: 'Tòa A' })).id;
  const floor = await c.ok<{ id: string }>('POST', '/floors', { buildingId: bId, name: 'Tầng 1' });
  r101 = (await c.ok<{ id: string }>('POST', '/rooms', { floorId: floor.id, name: '101', area: 20, rent: 3_100_000, deposit: 3_100_000, maxPeople: 2 })).id;
  r102 = (await c.ok<{ id: string }>('POST', '/rooms', { floorId: floor.id, name: '102', area: 30, rent: 3_100_000, maxPeople: 3 })).id;
  r201 = (await c.ok<{ id: string }>('POST', '/rooms', { floorId: floor.id, name: '201', area: 50, rent: 4_000_000, maxPeople: 4 })).id;
  svc = {
    trash: (await c.ok<{ id: string }>('POST', '/services', { name: 'Rác', price: 20_000, chargeBy: 'room' })).id,
    net: (await c.ok<{ id: string }>('POST', '/services', { name: 'Internet', price: 100_000, chargeBy: 'room' })).id,
    bike: (await c.ok<{ id: string }>('POST', '/services', { name: 'Gửi xe', unit: 'xe', price: 100_000, chargeBy: 'qty' })).id,
    clean: (await c.ok<{ id: string }>('POST', '/services', { name: 'Vệ sinh', price: 15_000, chargeBy: 'person' })).id,
  };
});
afterEach(() => app.close());

function contractReq(extra: Record<string, unknown> = {}) {
  return c.req('POST', '/contracts', {
    clientKey: key(),
    roomId: r101,
    people: [person('Nguyễn Văn An', '001090000001'), person('Trần Thị Bình', '001190000002')],
    startDate: '2026-12-01',
    endDate: '2027-11-30',
    rent: 3_100_000,
    deposit: 3_100_000,
    services: [
      { serviceId: svc.trash, qty: 1 },
      { serviceId: svc.net, qty: 1 },
      { serviceId: svc.clean, qty: 1 },
      { serviceId: svc.bike, qty: 1 },
    ],
    openElectric: 1000,
    openWater: 100,
    depositPaid: { method: 'cash', amount: 3_100_000 },
    ...extra,
  });
}
async function contract(extra: Record<string, unknown> = {}): Promise<ContractDto> {
  const r = await contractReq(extra);
  if (r.statusCode !== 200) throw new Error(r.body);
  return r.json();
}
const read = (readOn: string, items: [string, number, number | null][]) =>
  c.ok('POST', '/meters', {
    clientKey: key(),
    readOn,
    items: items.flatMap(([roomId, e, w]) => [{ roomId, kind: 'electric', value: e }, ...(w == null ? [] : [{ roomId, kind: 'water', value: w }])]),
  });
const gen = (period: string, extra: Record<string, unknown> = {}) => c.ok<GenerateResultDto>('POST', '/invoices/generate', { clientKey: key(), period, ...extra });
const inv = (id: string) => c.ok<InvoiceDto>('GET', `/invoices/${id}`);
const sumKind = (i: InvoiceDto, k: string) => i.lines.filter((l) => l.kind === k).reduce((n, l) => n + l.amount, 0);

async function userClient(role: string): Promise<Client> {
  await c.ok('POST', '/users', { username: role, fullName: role, role, password: 'password123' });
  const u = new Client(app);
  await u.login(role, 'password123');
  return u;
}

describe('hợp đồng & phòng', () => {
  it('BR-01 một phòng chỉ có một hợp đồng hiệu lực; báo trả phòng thì ký được hợp đồng nối tiếp', async () => {
    const a = await contract();
    expect(a.code).toMatch(/^HT261216\d{4}$/);
    expect(a.depositHeld).toBe(3_100_000);
    const dup = await contractReq({ people: [person('Lê C', '001090000003')], startDate: '2027-03-01', endDate: '2028-02-28' });
    expect(dup.statusCode).toBe(409);
    expect(dup.json().code).toBe('ROOM_TAKEN');
    await c.ok('POST', `/contracts/${a.id}/move-out-notice`, { date: '2027-01-31', reason: 'Khách báo chuyển đi' });
    expect((await contractReq({ people: [person('Lê C', '001090000003')], startDate: '2027-01-15', endDate: '2028-01-14' })).json().code).toBe('ROOM_TAKEN');
    const b = await contract({ people: [person('Lê C', '001090000003')], startDate: '2027-02-01', endDate: '2028-01-31', openElectric: 1000 });
    expect(b.phase).toBe('upcoming');
    // Báo trả phòng muộn hơn sẽ chồng lên hợp đồng đã ký sau → chặn
    expect((await c.req('POST', `/contracts/${a.id}/move-out-notice`, { date: '2027-02-15', reason: 'Đổi ý' })).json().code).toBe('ROOM_TAKEN');
  });

  it('BR-02 số người ở không vượt số người tối đa của phòng', async () => {
    const r = await contractReq({ people: [person('A', '1'), person('B', '2'), person('C', '3')] });
    expect(r.json().code).toBe('TOO_MANY_PEOPLE');
    const a = await contract();
    const add = await c.req('POST', `/contracts/${a.id}/occupants`, { person: person('D', '4'), fromDate: '2026-12-10' });
    expect(add.json().code).toBe('TOO_MANY_PEOPLE');
  });

  it('BR-03 phòng bảo trì không lập hợp đồng mới', async () => {
    await c.ok('POST', `/rooms/${r101}/maintenance`, { on: true, note: 'Sửa trần' });
    expect((await contractReq()).json().code).toBe('ROOM_MAINTENANCE');
  });

  it('BR-04 trạng thái phòng suy ra: đang thuê, sắp hết hạn, báo trả, sắp vào, bảo trì, trống', async () => {
    await contract();
    const b = await contract({ roomId: r102, people: [person('B', '2')], endDate: '2027-01-05' });
    await contract({ roomId: r201, people: [person('C', '3')], startDate: '2026-12-20', endDate: '2027-12-19' });
    let m = await c.ok<RoomMapDto>('GET', '/map');
    const st = () => Object.fromEntries(m.buildings[0]!.floors[0]!.rooms.map((r) => [r.name, r.status]));
    expect(st()).toEqual({ '101': 'occupied', '102': 'expiring', '201': 'upcoming' });
    await c.ok('POST', `/contracts/${b.id}/move-out-notice`, { date: '2026-12-31', reason: 'Về quê' });
    m = await c.ok<RoomMapDto>('GET', '/map');
    expect(st()['102']).toBe('leaving');
    expect(m.counts.upcoming).toBe(1);
  });

  it('BR-16 gia hạn: ngày hết hạn mới phải sau ngày cũ, có nhật ký', async () => {
    const a = await contract();
    expect((await c.req('POST', `/contracts/${a.id}/renew`, { endDate: '2027-06-30', reason: 'Gia hạn' })).statusCode).toBe(422);
    const r = await c.ok<ContractDto>('POST', `/contracts/${a.id}/renew`, { endDate: '2028-11-30', reason: 'Gia hạn 1 năm' });
    expect(r.endDate).toBe('2028-11-30');
    const audit = await c.ok<{ action: string }[]>('GET', `/audit?entityId=${a.id}`);
    expect(audit.some((x) => x.action === 'contract.renew')).toBe(true);
  });

  it('BR-23 ghi nhận thông báo tạm trú cần ngày; chỉ là sổ ghi nội bộ', async () => {
    const a = await contract();
    const o = a.occupants[1]!;
    expect((await c.req('POST', `/occupants/${o.id}/notice`, { status: 'recorded', date: '' })).statusCode).toBe(422);
    const r = await c.ok<ContractDto>('POST', `/occupants/${o.id}/notice`, { status: 'recorded', date: '2026-12-02', note: 'Qua ứng dụng' });
    expect(r.occupants[1]!.noticeStatus).toBe('recorded');
    // Người ở cùng rời đi; người đứng hợp đồng thì không
    expect((await c.req('POST', `/occupants/${a.occupants[0]!.id}/leave`, { toDate: '2026-12-20', reason: 'Đi' })).json().code).toBe('PRIMARY_OCCUPANT');
    const l = await c.ok<ContractDto>('POST', `/occupants/${o.id}/leave`, { toDate: '2026-12-20', reason: 'Chuyển đi' });
    expect(l.occupants[1]!.toDate).toBe('2026-12-20');
  });

  it('BR-21 máy chủ kiểm quyền theo vai trò', async () => {
    const staff = await userClient('staff');
    expect((await staff.req('POST', '/contracts', { clientKey: key(), roomId: r101, people: [person('A', '1')], startDate: '2026-12-01', endDate: '2027-11-30', rent: 1_000_000, openElectric: 1, openWater: 1 })).statusCode).toBe(403);
    const a = await contract();
    expect((await staff.req('POST', `/invoices/generate`, { clientKey: key(), period: '2026-12' })).statusCode).toBe(403);
    const acc = await userClient('accountant');
    expect((await acc.req('POST', `/contracts/${a.id}/terminate`, { clientKey: key(), date: '2026-12-20', closeElectric: 1010, closeWater: 101 })).statusCode).toBe(403);
    expect((await acc.req('GET', '/reports/summary?from=2026-12&to=2026-12')).statusCode).toBe(200);
  });
});

describe('chỉ số & hóa đơn', () => {
  it('BR-05 chỉ số không giảm; trùng kỳ bỏ qua; sửa có lý do; đã tính tiền thì không sửa', async () => {
    const a = await contract();
    const bad = await c.req('POST', '/meters', { clientKey: key(), readOn: '2027-01-01', items: [{ roomId: r101, kind: 'electric', value: 900 }] });
    expect(bad.json().code).toBe('READING_DECREASE');
    await read('2027-01-01', [[r101, 1100, 110]]);
    const again = await read('2027-01-02', [[r101, 1150, 112]]);
    expect(again.skipped).toHaveLength(2);
    const ct = await c.ok<ContractDto>('GET', `/contracts/${a.id}`);
    const e = ct.readings.find((r) => r.type === 'monthly' && r.kind === 'electric')!;
    expect((await c.req('PUT', `/readings/${e.id}`, { value: 1120, reason: '' })).statusCode).toBe(422);
    await c.ok('PUT', `/readings/${e.id}`, { value: 1120, reason: 'Ghi nhầm' });
    clock = at('2027-01-02');
    await gen('2026-12');
    expect((await c.req('PUT', `/readings/${e.id}`, { value: 1130, reason: 'Sửa' })).json().code).toBe('READING_BILLED');
  });

  it('BR-06 BR-07 BR-08 hóa đơn tháng: tiền phòng, dịch vụ theo phòng / người / số lượng, điện nước theo chỉ số', async () => {
    const a = await contract();
    const b = await contract({ roomId: r102, people: [person('Lê C', '001090000003')], startDate: '2026-12-17', endDate: '2027-12-16', openElectric: 500, openWater: 50, depositPaid: null, services: [{ serviceId: svc.trash, qty: 1 }, { serviceId: svc.clean, qty: 1 }] });
    clock = at('2027-01-02');
    await read('2027-01-01', [
      [r101, 1120, 110],
      [r102, 530, 52],
    ]);
    const g = await gen('2026-12');
    expect(g.created).toHaveLength(2);
    const ia = await inv(g.created.find((x) => x.roomName === '101')!.id);
    expect(sumKind(ia, 'rent')).toBe(3_100_000);
    expect(sumKind(ia, 'service')).toBe(20_000 + 100_000 + 15_000 * 2 + 100_000);
    expect(sumKind(ia, 'electric')).toBe(120 * 3_500);
    expect(sumKind(ia, 'water')).toBe(10 * 20_000);
    expect(ia.total).toBe(3_100_000 + 250_000 + 420_000 + 200_000);
    expect(ia.dueDate).toBe('2027-01-07');
    const ib = await inv(g.created.find((x) => x.roomName === '102')!.id);
    expect(sumKind(ib, 'rent')).toBe(1_500_000); // 15/31 tháng
    expect(sumKind(ib, 'service')).toBe(Math.round((20_000 * 15) / 31) + Math.round((15_000 * 15) / 31));
    expect(sumKind(ib, 'electric')).toBe(30 * 3_500);
    const ca = await c.ok<ContractDto>('GET', `/contracts/${a.id}`);
    expect(ca.rentPaidThrough).toBe('2026-12-31');
    expect(ca.debt).toBe(ia.total);
    void b;
  });

  it('BR-07 BR-20 biểu giá bậc thang chốt vào hợp đồng; đổi biểu giá chỉ áp khi áp lại điều khoản', async () => {
    const tiered = { mode: 'tiered', price: 0, tiers: [{ upTo: 50, price: 2_000 }, { upTo: 100, price: 2_500 }, { upTo: null, price: 3_000 }] };
    expect((await c.req('PUT', '/billing', { electric: { mode: 'tiered', tiers: [{ upTo: null, price: 1 }, { upTo: 5, price: 2 }] }, water: { mode: 'flat', price: 20_000 } })).statusCode).toBe(422);
    await c.ok('PUT', '/billing', { electric: tiered, water: { mode: 'person', price: 100_000, tiers: [] } });
    const a = await contract({ openWater: null });
    await c.ok('PUT', '/billing', { electric: { mode: 'flat', price: 4_000, tiers: [] }, water: { mode: 'person', price: 100_000, tiers: [] } });
    clock = at('2027-01-02');
    await read('2027-01-01', [[r101, 1120, null]]);
    const g = await gen('2026-12');
    const i = await inv(g.created[0]!.id);
    expect(sumKind(i, 'electric')).toBe(50 * 2_000 + 50 * 2_500 + 20 * 3_000);
    expect(sumKind(i, 'water')).toBe(100_000 * 2); // theo người
    await c.ok('POST', `/contracts/${a.id}/terms`, { cycleMonths: 1, dueDays: 5, services: [], applyCurrentTariffs: true, reason: 'Áp giá điện mới' });
    expect((await c.ok<ContractDto>('GET', `/contracts/${a.id}`)).tariffs.electric.mode).toBe('flat');
  });

  it('BR-09 BR-14 mỗi hợp đồng mỗi kỳ một hóa đơn; gửi trùng không tạo thêm', async () => {
    await contract();
    clock = at('2027-01-02');
    await read('2027-01-01', [[r101, 1120, 110]]);
    const k = key();
    const g1 = await c.ok<GenerateResultDto>('POST', '/invoices/generate', { clientKey: k, period: '2026-12' });
    const g1b = await c.ok<GenerateResultDto>('POST', '/invoices/generate', { clientKey: k, period: '2026-12' });
    expect(g1b.created.map((x) => x.id)).toEqual(g1.created.map((x) => x.id));
    const g2 = await gen('2026-12');
    expect(g2.created).toHaveLength(0);
    expect(g2.skipped[0]!.reason).toBe('Đã có hóa đơn kỳ này');
    // Kỳ sau chưa chốt chỉ số: vẫn lập tiền phòng, báo thiếu chỉ số
    const g3 = await gen('2027-01');
    expect(g3.warnings.map((w) => w.message)).toContain('Chưa chốt chỉ số điện');
    const list = await c.ok<InvoiceListItemDto[]>('GET', '/invoices');
    expect(list).toHaveLength(2);
  });

  it('BR-10 kỳ thanh toán 3 tháng: thu trước tiền phòng cả kỳ, điện nước vẫn hằng tháng', async () => {
    await contract({ cycleMonths: 3, services: [{ serviceId: svc.net, qty: 1 }] });
    const g = await gen('2026-12');
    const i = await inv(g.created[0]!.id);
    expect(sumKind(i, 'rent')).toBe(3 * 3_100_000);
    expect(sumKind(i, 'service')).toBe(3 * 100_000);
    clock = at('2027-01-02');
    await read('2027-01-01', [[r101, 1100, 105]]);
    const g2 = await gen('2027-01');
    const j = await inv(g2.created[0]!.id);
    expect(sumKind(j, 'rent')).toBe(0);
    expect(sumKind(j, 'electric')).toBe(100 * 3_500);
    const g3 = await gen('2027-02');
    expect(g3.skipped[0]!.reason).toBe('Không có khoản nào cần thu');
  });

  it('BR-11 phí chung chia theo phòng / diện tích, dồn phần lẻ; đã vào hóa đơn thì không xóa', async () => {
    await contract();
    await contract({ roomId: r102, people: [person('C', '3')], depositPaid: null });
    await contract({ roomId: r201, people: [person('D', '4')], depositPaid: null });
    const s = await c.ok<{ id: string; allocations: { amount: number }[] }>('POST', '/shared-costs', { clientKey: key(), buildingId: bId, name: 'Điện hành lang', amount: 100_000, method: 'room' });
    expect(s.allocations.map((x) => x.amount)).toEqual([33_334, 33_333, 33_333]);
    const s2 = await c.ok<{ allocations: { amount: number }[] }>('POST', '/shared-costs', { clientKey: key(), buildingId: bId, name: 'Thang máy', amount: 100_000, method: 'area' });
    expect(s2.allocations.map((x) => x.amount)).toEqual([20_000, 30_000, 50_000]);
    const g = await gen('2026-12');
    const i = await inv(g.created.find((x) => x.roomName === '101')!.id);
    expect(sumKind(i, 'shared')).toBe(33_334 + 20_000);
    expect((await c.req('POST', `/shared-costs/${s.id}/void`, { reason: 'Nhầm' })).json().code).toBe('SHARED_BILLED');
  });

  it('BR-12 thu từng phần, không vượt số còn nợ, trạng thái suy ra', async () => {
    await contract();
    const g = await gen('2026-12');
    const id = g.created[0]!.id;
    const total = (await inv(id)).total;
    let i = await c.ok<InvoiceDto>('POST', `/invoices/${id}/payments`, { clientKey: key(), method: 'cash', amount: 1_000_000 });
    expect(i.status).toBe('partial');
    expect(i.balance).toBe(total - 1_000_000);
    expect((await c.req('POST', `/invoices/${id}/payments`, { clientKey: key(), method: 'cash', amount: total })).statusCode).toBe(422);
    i = await c.ok<InvoiceDto>('POST', `/invoices/${id}/payments`, { clientKey: key(), method: 'transfer', amount: total - 1_000_000 });
    expect(i.status).toBe('paid');
    expect(i.payments.map((p) => p.code)).toEqual([expect.stringMatching(/^PT/), expect.stringMatching(/^PT/)]);
  });

  it('BR-13 điều chỉnh bằng chứng từ có lý do; hủy hóa đơn chỉ khi chưa thu, hóa đơn mới nhất', async () => {
    await contract();
    const g = await gen('2026-12');
    const id = g.created[0]!.id;
    const before = (await inv(id)).total;
    const staff = await userClient('staff');
    expect((await staff.req('POST', `/invoices/${id}/adjust`, { amount: -100_000, reason: 'Giảm' })).statusCode).toBe(403);
    const adj = await c.ok<InvoiceDto>('POST', `/invoices/${id}/adjust`, { amount: -100_000, reason: 'Giảm giá tháng đầu' });
    expect(adj.total).toBe(before - 100_000);
    expect(adj.adjustments[0]!.reason).toBe('Giảm giá tháng đầu');
    const g2 = await gen('2027-01');
    expect((await c.req('POST', `/invoices/${id}/void`, { reason: 'Lập lại' })).json().code).toBe('INVOICE_NOT_LAST');
    await c.ok('POST', `/invoices/${g2.created[0]!.id}/void`, { reason: 'Lập nhầm' });
    await c.ok('POST', `/invoices/${id}/payments`, { clientKey: key(), method: 'cash', amount: 10_000 });
    expect((await c.req('POST', `/invoices/${id}/void`, { reason: 'Lập lại' })).json().code).toBe('INVOICE_PAID');
    // Hóa đơn tháng 1 đã hủy: lập lại được, tiền phòng tính lại đúng kỳ
    const g3 = await gen('2027-01');
    expect(sumKind(await inv(g3.created[0]!.id), 'rent')).toBe(3_100_000);
  });

  it('BR-15 đổi giá theo ngày hiệu lực, không áp vào khoảng đã lập hóa đơn', async () => {
    const a = await contract();
    await gen('2026-12');
    expect((await c.req('POST', `/contracts/${a.id}/rent`, { effectiveFrom: '2026-12-20', rent: 3_500_000, reason: 'Tăng giá' })).json().code).toBe('RENT_BILLED');
    await c.ok('POST', `/contracts/${a.id}/rent`, { effectiveFrom: '2027-01-16', rent: 3_410_000, reason: 'Tăng giá theo thỏa thuận' });
    const g = await gen('2027-01');
    const i = await inv(g.created[0]!.id);
    expect(i.lines.filter((l) => l.kind === 'rent')).toHaveLength(2);
    expect(sumKind(i, 'rent')).toBe(Math.round((3_100_000 * 15) / 31) + Math.round((3_410_000 * 16) / 31));
  });

  it('BR-24 nhắc hạn: hóa đơn quá hạn hiện ở tổng quan và bộ lọc', async () => {
    await contract();
    await gen('2026-12');
    clock = at('2026-12-28');
    const d = await c.ok<DashboardDto>('GET', '/dashboard');
    expect(d.overdueInvoices).toHaveLength(1);
    expect(d.overdueTotal).toBeGreaterThan(0);
    expect(await c.ok<InvoiceListItemDto[]>('GET', '/invoices?status=overdue')).toHaveLength(1);
  });
});

describe('chuyển phòng, thanh lý, hủy', () => {
  it('BR-17 chuyển phòng: chốt chỉ số hai phòng, cộng dồn điện nước, giữ lịch sử', async () => {
    const a = await contract();
    expect((await c.req('POST', `/contracts/${a.id}/transfer`, { clientKey: key(), roomId: r102, date: '2026-12-10', closeElectric: 900, closeWater: 104, openElectric: 200, openWater: 20, reason: 'Đổi phòng' })).json().code).toBe('READING_DECREASE');
    const t = await c.ok<ContractDto>('POST', `/contracts/${a.id}/transfer`, { clientKey: key(), roomId: r102, date: '2026-12-10', closeElectric: 1040, closeWater: 104, openElectric: 200, openWater: 20, reason: 'Khách muốn phòng rộng hơn' });
    expect(t.roomName).toBe('102');
    expect(t.roomHistory.map((h) => h.roomName)).toEqual(['101', '102']);
    clock = at('2027-01-02');
    await read('2027-01-01', [[r102, 260, 25]]);
    const g = await gen('2026-12');
    const i = await inv(g.created[0]!.id);
    expect(sumKind(i, 'electric')).toBe((40 + 60) * 3_500);
    expect(sumKind(i, 'water')).toBe((4 + 5) * 20_000);
    // phòng cũ trống lại, nhận hợp đồng mới
    await contract({ roomId: r101, people: [person('E', '5')], startDate: '2026-12-15', openElectric: 1040, openWater: 104, depositPaid: null });
  });

  it('BR-18 thanh lý: hóa đơn thanh lý đến ngày trả, cấn trừ cọc, hoàn phần dư; xem trước khớp khi xác nhận', async () => {
    const a = await contract({ services: [] });
    clock = at('2027-01-02');
    await read('2027-01-01', [[r101, 1100, 110]]);
    const g = await gen('2026-12'); // 3.100.000 + 350.000 + 200.000 = 3.650.000
    await c.ok('POST', `/invoices/${g.created[0]!.id}/payments`, { clientKey: key(), method: 'cash', amount: 3_650_000 });
    clock = at('2027-01-15');
    const body = { clientKey: key(), date: '2027-01-15', closeElectric: 1140, closeWater: 114, damages: [{ name: 'Vỡ kính cửa sổ', amount: 300_000 }], refundMethod: 'cash' };
    const pv = await c.ok<SettlementDto>('POST', `/contracts/${a.id}/terminate/preview`, body);
    // tiền phòng 1–15/1 = 1.500.000; điện 40 × 3.500; nước 4 × 20.000; hư hỏng 300.000
    const final = 1_500_000 + 140_000 + 80_000 + 300_000;
    expect(pv.finalInvoice!.total).toBe(final);
    expect(pv.depositApplied).toBe(final);
    expect(pv.refund).toBe(3_100_000 - final);
    expect(pv.debt).toBe(0);
    // Xem trước không ghi gì
    expect((await c.ok<ContractDto>('GET', `/contracts/${a.id}`)).status).toBe('active');
    const staffless = await userClient('accountant');
    void staffless;
    const r = await c.ok<{ contract: ContractDto; settlement: SettlementDto }>('POST', `/contracts/${a.id}/terminate`, body);
    expect(r.settlement).toEqual(pv);
    expect(r.contract.status).toBe('ended');
    expect(r.contract.depositHeld).toBe(0);
    expect(r.contract.debt).toBe(0);
    const m = await c.ok<RoomMapDto>('GET', '/map');
    expect(m.buildings[0]!.floors[0]!.rooms[0]!.status).toBe('vacant');
  });

  it('BR-18 thanh lý thiếu tiền cần quyền ghi nợ và lý do; trả trước dư được hoàn trừ', async () => {
    const a = await contract({ services: [], deposit: 500_000, depositPaid: { method: 'cash', amount: 500_000 }, cycleMonths: 3 });
    const g = await gen('2026-12'); // thu trước tới 28/02
    await c.ok('POST', `/invoices/${g.created[0]!.id}/payments`, { clientKey: key(), method: 'transfer', amount: 9_300_000 });
    clock = at('2027-01-31');
    await c.login('owner', 'owner12345'); // phiên cũ hết hạn sau 30 ngày
    const base = { date: '2027-01-31', closeElectric: 1100, closeWater: 110, refundMethod: 'transfer' };
    const pv = await c.ok<SettlementDto>('POST', `/contracts/${a.id}/terminate/preview`, { ...base, clientKey: key() });
    // hoàn tiền phòng tháng 2 (−2.800.000... theo giá 3.100.000) trừ điện nước 350.000 + 200.000
    expect(pv.finalInvoice!.total).toBe(-3_100_000 + 350_000 + 200_000);
    expect(pv.refund).toBe(500_000 + 3_100_000 - 550_000);
    // Hư hỏng lớn: còn thiếu
    const big = { ...base, damages: [{ name: 'Hỏng điều hòa', amount: 6_000_000 }] };
    const r1 = await c.req('POST', `/contracts/${a.id}/terminate`, { ...big, clientKey: key() });
    expect(r1.statusCode).toBe(422);
    const r2 = await c.ok<{ settlement: SettlementDto }>('POST', `/contracts/${a.id}/terminate`, { ...big, clientKey: key(), allowDebt: true, debtReason: 'Hẹn trả góp' });
    expect(r2.settlement.debt).toBe(6_000_000 + 550_000 - 3_100_000 - 500_000);
  });

  it('BR-22 hủy hợp đồng chưa vào ở: hoàn một phần cọc, phần giữ lại thành hóa đơn phí hủy', async () => {
    const a = await contract({ startDate: '2026-12-25', endDate: '2027-12-24' });
    const r = await c.ok<ContractDto>('POST', `/contracts/${a.id}/cancel`, { reason: 'Khách đổi ý', refundAmount: 1_100_000 });
    expect(r.status).toBe('cancelled');
    expect(r.depositHeld).toBe(0);
    expect(r.invoices[0]!.kind).toBe('forfeit');
    expect(r.invoices[0]!.total).toBe(2_000_000);
    expect(r.invoices[0]!.status).toBe('paid');
    // phòng trống lại
    await contract({ startDate: '2026-12-26', people: [person('X', '9')], depositPaid: null });
  });

  it('BR-19 đóng ca: tiền mặt lệch phải ghi lý do', async () => {
    await c.ok('POST', '/shifts/open', { openingCash: 500_000 });
    await contract();
    const s = await c.ok<{ shift: ShiftDto }>('GET', '/shifts/current');
    expect(s.shift.expectedCash).toBe(500_000 + 3_100_000);
    expect((await c.req('POST', '/shifts/close', { countedCash: 3_500_000 })).statusCode).toBe(422);
    const done = await c.ok<ShiftDto>('POST', '/shifts/close', { countedCash: 3_500_000, note: 'Thiếu 100.000, đã báo chủ' });
    expect(done.diff).toBe(-100_000);
  });

  it('BR-14 lập hợp đồng gửi lại cùng mã không tạo trùng', async () => {
    const k = key();
    const a = await contract({ clientKey: k });
    const b = await contract({ clientKey: k });
    expect(b.id).toBe(a.id);
    expect(b.depositHeld).toBe(3_100_000);
  });

  it('dữ liệu mẫu chạy trọn và báo cáo đọc được', async () => {
    const t = await makeApp(() => clock);
    await app.close();
    app = t.app;
    c = await setupOwner(app);
    await c.ok('PUT', '/shop', { name: 'Nhà trọ Thử', timezone: TZ });
    const r = await c.ok<{ rooms: number }>('POST', '/demo/seed');
    expect(r.rooms).toBe(15);
    const d = await c.ok<DashboardDto>('GET', '/dashboard');
    expect(d.occupied).toBeGreaterThan(5);
    const rep = await c.ok('GET', '/reports/summary?from=2026-10&to=2026-12');
    expect(rep.invoiced).toBeGreaterThan(0);
    const csv = await c.req('GET', '/invoices/export?period=2026-11');
    expect(csv.body.startsWith('﻿')).toBe(true);
  });
});

describe('múi giờ cơ sở cho giao diện', () => {
  it('/setup/status trả múi giờ của cơ sở', async () => {
    const r = await app.inject({ method: 'GET', url: '/api/v1/setup/status', headers: { host: '127.0.0.1' } });
    expect(r.json().timezone).toBe(TZ);
  });
});

describe('quyền bảo trì phòng', () => {
  it('nhân viên vận hành (maintenance.update) đánh dấu / kết thúc bảo trì phòng được, không sửa phòng được', async () => {
    const staff = await userClient('staff');
    await staff.ok('POST', `/rooms/${r102}/maintenance`, { on: true, note: 'Thay vòi nước' });
    let map = await staff.ok<RoomMapDto>('GET', '/map');
    const room = () => map.buildings.flatMap((b) => b.floors.flatMap((f) => f.rooms)).find((r) => r.id === r102)!;
    expect(room().maintenance).toBe(true);
    expect(room().maintenanceNote).toBe('Thay vòi nước');
    await staff.ok('POST', `/rooms/${r102}/maintenance`, { on: false, note: '' });
    map = await staff.ok<RoomMapDto>('GET', '/map');
    expect(room().maintenance).toBe(false);
    expect((await staff.req('POST', '/buildings', { name: 'Tòa B' })).statusCode).toBe(403);
  });
});

describe('phiếu bảo trì tính phí cho người thuê', () => {
  it('nhân viên vận hành không có invoice.create: máy chủ từ chối tính phí, giao diện ẩn ô này (canChargeTenant)', async () => {
    await contract();
    const staff = await userClient('staff');
    const r = await staff.req('POST', '/tickets', { roomId: r101, title: 'Vòi nước', note: '', status: 'done', cost: 200_000, chargeTenant: true });
    expect(r.statusCode).toBe(422);
    expect(r.body).toContain('không có quyền');
    const ok = await staff.ok('POST', '/tickets', { roomId: r101, title: 'Vòi nước', note: '', status: 'done', cost: 200_000, chargeTenant: false });
    expect(ok.chargedContractId).toBeNull();
  });
});
