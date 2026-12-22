// SPDX-License-Identifier: GPL-3.0-or-later
// Excel đơn hàng hằng ngày (nhà trọ): tùy chọn sao lưu trong Cài đặt, mặc định bật, giữ 5 bản gần nhất.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import type { AppContext } from '../apps/server/src/core/context.ts';
import { exportOrdersExcel, ordersExcelDir, runDailyOrdersExcel } from '../apps/server/src/app/ordersExcel.ts';
import { dayTimeToMs, type GenerateResultDto, type InvoiceDto } from '../packages/shared/src/index.ts';
import { Client, makeApp, setupOwner } from './helpers.ts';

const TZ = 'Asia/Ho_Chi_Minh';
const D = '2026-12-16';
const at = (hm: string, day = D) => dayTimeToMs(day, hm, TZ);
// exceljs là phụ thuộc của apps/server, nạp từ đó để đọc lại file đã xuất.
const ExcelJS = createRequire(new URL('../apps/server/package.json', import.meta.url))('exceljs') as typeof import('exceljs');

let clock = 0;
let app: FastifyInstance;
let ctx: AppContext;
let c: Client;
let r101: string;
let r102: string;
let dir: string;
let keySeq = 0;
const key = () => `xl-key-${++keySeq}-xxxxxxxx`;
const prevDir = process.env.MT_BACKUP_DIR;

beforeEach(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'motel-xl-'));
  process.env.MT_BACKUP_DIR = dir;
  clock = at('09:00');
  ({ app, ctx } = await makeApp(() => clock));
  c = await setupOwner(app);
  await c.ok('PUT', '/shop', { name: 'Nhà trọ Thử', timezone: TZ });
  const bId = (await c.ok<{ id: string }>('POST', '/buildings', { name: 'Tòa A' })).id;
  const floor = await c.ok<{ id: string }>('POST', '/floors', { buildingId: bId, name: 'Tầng 1' });
  r101 = (await c.ok<{ id: string }>('POST', '/rooms', { floorId: floor.id, name: '101', area: 20, rent: 3_100_000, deposit: 3_100_000, maxPeople: 2 })).id;
  r102 = (await c.ok<{ id: string }>('POST', '/rooms', { floorId: floor.id, name: '102', area: 30, rent: 3_000_000, maxPeople: 3 })).id;
});
afterEach(async () => {
  await app.close();
  if (prevDir === undefined) delete process.env.MT_BACKUP_DIR;
  else process.env.MT_BACKUP_DIR = prevDir;
  fs.rmSync(dir, { recursive: true, force: true });
});

const contract = (roomId: string, name: string, idNo: string, extra: Record<string, unknown> = {}) =>
  c.ok('POST', '/contracts', {
    clientKey: key(),
    roomId,
    people: [{ fullName: name, idNo, phone: '0900' + idNo.slice(-6) }],
    startDate: '2026-12-01',
    endDate: '2027-11-30',
    rent: 3_100_000,
    openElectric: 1000,
    openWater: 100,
    ...extra,
  });

/** Một ngày: 2 hợp đồng (101 nộp cọc 3,1tr tiền mặt), lập hóa đơn kỳ 12/2026, hủy hóa đơn 102, thu 1tr hóa đơn 101. */
async function oneDay(): Promise<InvoiceDto> {
  await contract(r101, 'Nguyễn Văn An', '001090000001', { deposit: 3_100_000, depositPaid: { method: 'cash', amount: 3_100_000 } });
  await contract(r102, 'Trần Thị Bình', '001190000002');
  clock = at('10:00');
  const g = await c.ok<GenerateResultDto>('POST', '/invoices/generate', { clientKey: key(), period: '2026-12' });
  expect(g.created).toHaveLength(2);
  const ids = await Promise.all(g.created.map((x) => c.ok<InvoiceDto>('GET', `/invoices/${x.id}`)));
  const i101 = ids.find((i) => i.roomName === '101')!;
  const i102 = ids.find((i) => i.roomName === '102')!;
  clock = at('11:00');
  await c.ok('POST', `/invoices/${i102.id}/void`, { reason: 'Lập nhầm' });
  clock = at('12:00');
  return c.ok<InvoiceDto>('POST', `/invoices/${i101.id}/payments`, { clientKey: key(), method: 'transfer', amount: 1_000_000 });
}

describe('Excel đơn hàng hằng ngày', () => {
  it('mặc định bật; hôm nay chưa xuất, qua ngày thì xuất đúng 1 file có hóa đơn, chi tiết, thu chi; chạy lại không xuất trùng', async () => {
    expect((await c.ok('GET', '/backups/orders-excel')).enabled).toBe(true);
    const out = await oneDay();
    expect(await runDailyOrdersExcel(ctx)).toEqual([]); // ngày đang bán chưa xuất
    clock = at('09:00', '2026-12-17');
    expect(await runDailyOrdersExcel(ctx)).toEqual([`DonHang_${D}.xlsx`]);
    expect(await runDailyOrdersExcel(ctx)).toEqual([]);

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(path.join(ordersExcelDir(ctx), `DonHang_${D}.xlsx`));
    const table = (name: string) => {
      const ws = wb.getWorksheet(name)!;
      const head = (ws.getRow(1).values as unknown[]).slice(1) as string[];
      return { ws, rows: ws.getSheetValues().slice(2).map((r) => Object.fromEntries(head.map((h, i) => [h, (r as unknown[])[i + 1]]))) };
    };
    const inv = table('Hóa đơn');
    expect(inv.rows.map((r) => [r['Phòng'], r['Loại'], r['Kỳ'], r['Trạng thái'], r['Ghi chú / lý do'] ?? null])).toEqual([
      ['101', 'Hóa đơn tháng', '2026-12', 'Thu một phần', null],
      ['102', 'Hóa đơn tháng', '2026-12', 'Đã hủy', 'Hủy: Lập nhầm'],
    ]);
    expect(inv.rows[0]!['Số hóa đơn']).toBe(out.code);
    expect(inv.rows[0]!['Phải thu']).toBe(out.total);
    expect(inv.rows[0]!['Đã thu']).toBe(1_000_000);
    expect(inv.rows[0]!['Còn lại']).toBe(out.total - 1_000_000);
    expect(inv.ws.getRow(2).getCell(12).numFmt).toBe('#,##0');
    // Giờ treo tường của cơ sở (10:00), không phụ thuộc múi giờ của máy chạy test
    expect(inv.ws.getRow(2).getCell(2).numFmt).toBe('hh:mm dd/mm/yyyy');
    expect((inv.rows[0]!['Thời điểm'] as Date).toISOString()).toBe('2026-12-16T10:00:00.000Z');
    const det = table('Chi tiết');
    const d101 = det.rows.filter((r) => r['Phòng'] === '101');
    expect(d101.reduce((n, r) => n + (r['Thành tiền'] as number), 0)).toBe(out.total);
    expect(det.rows.filter((r) => r['Phòng'] === '102').every((r) => r['Trạng thái'] === 'Đã hủy')).toBe(true);
    const pays = table('Thu chi');
    expect(pays.rows.map((r) => [r['Loại'], r['Phòng'], r['Hình thức'], r['Số tiền']])).toEqual([
      ['Nhận cọc', '101', 'Tiền mặt', 3_100_000],
      ['Thu tiền', '101', 'Chuyển khoản', 1_000_000],
    ]);
  });

  it('API liệt kê và tải về; quản lý không có quyền; tên file lạ bị chặn', async () => {
    await oneDay();
    clock = at('09:00', '2026-12-17');
    await runDailyOrdersExcel(ctx);
    await c.login('owner', 'owner12345');
    const list = await c.ok('GET', '/backups/orders-excel');
    expect(list.keep).toBe(5);
    expect(list.items.map((f: { name: string }) => f.name)).toEqual([`DonHang_${D}.xlsx`]);
    const dl = await c.req('GET', `/backups/orders-excel/DonHang_${D}.xlsx/download`);
    expect(dl.statusCode).toBe(200);
    expect(dl.headers['content-type']).toContain('spreadsheetml');
    expect((await c.req('GET', '/backups/orders-excel/..%2Fmotel.db/download')).statusCode).toBe(422);
    expect((await c.req('GET', '/backups/orders-excel/DonHang_2020-01-01.xlsx/download')).statusCode).toBe(404);
    await c.ok('POST', '/users', { username: 'quanly', fullName: 'Quản lý', role: 'manager', password: 'matkhau123' });
    const m = new Client(app);
    await m.login('quanly', 'matkhau123');
    expect((await m.req('GET', '/backups/orders-excel')).statusCode).toBe(403);
    expect((await m.req('PUT', '/backups/orders-excel', { enabled: false })).statusCode).toBe(403);
  });

  it('giữ 5 bản gần nhất, không xóa file khác', async () => {
    await oneDay();
    const xdir = ordersExcelDir(ctx);
    for (let d = 1; d <= 6; d++) fs.writeFileSync(path.join(xdir, `DonHang_2026-12-0${d}.xlsx`), 'x');
    fs.writeFileSync(path.join(xdir, 'ghi-chu.txt'), 'không phải file Excel đơn, không được xóa');
    expect(await exportOrdersExcel(ctx, D)).toBe(`DonHang_${D}.xlsx`);
    expect(fs.readdirSync(xdir).filter((f) => f.startsWith('DonHang_')).sort()).toEqual([
      'DonHang_2026-12-03.xlsx',
      'DonHang_2026-12-04.xlsx',
      'DonHang_2026-12-05.xlsx',
      'DonHang_2026-12-06.xlsx',
      `DonHang_${D}.xlsx`,
    ]);
    expect(fs.existsSync(path.join(xdir, 'ghi-chu.txt'))).toBe(true);
  });

  it('máy tắt nhiều ngày: xuất bù, ngày không có đơn không tạo file; tắt tùy chọn thì không xuất', async () => {
    expect(await exportOrdersExcel(ctx, D)).toBeNull();
    await oneDay();
    clock = at('09:00', '2026-12-20');
    expect(await runDailyOrdersExcel(ctx)).toEqual([`DonHang_${D}.xlsx`]);
    expect(ctx.getMeta('orders_excel_last_day')).toBe('2026-12-19');

    await c.login('owner', 'owner12345');
    expect((await c.ok('PUT', '/backups/orders-excel', { enabled: false })).enabled).toBe(false);
    expect((await c.ok('GET', '/backups/orders-excel')).enabled).toBe(false);
    fs.rmSync(path.join(ordersExcelDir(ctx), `DonHang_${D}.xlsx`));
    ctx.setMeta('orders_excel_last_day', '');
    expect(await runDailyOrdersExcel(ctx)).toEqual([]);
    expect(fs.readdirSync(ordersExcelDir(ctx))).toEqual([]);
  });
});
