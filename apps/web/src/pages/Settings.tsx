// SPDX-License-Identifier: GPL-3.0-or-later
// Cài đặt: thông tin cơ sở, giao diện & ngôn ngữ, tài khoản & điều khoản. Biểu giá điện nước ở Nhà & phòng.
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ShopDto } from '@motel/shared';
import { api, download, errMsg } from '../lib/api.ts';
import { setZone } from '../lib/zone.ts';
import { t } from '../lib/i18n.ts';
import { toast, useApp } from '../lib/store.ts';
import { Appearance } from '../components/Appearance.tsx';
import { OnboardingSettingsCard } from '../onboarding/index.ts';
import { LegalSummary } from '../components/Terms.tsx';
import { Button, Card, Field, Input, Loading, PageHeader, Select, Switch, Tabs } from '../components/ui.tsx';

type Tab = 'shop' | 'data' | 'appearance' | 'account';

export default function Settings() {
  const can = useApp((s) => s.can);
  const [sp, setSp] = useSearchParams();
  const items: { id: Tab; label: string }[] = [
    ...(can('settings.manage') ? [{ id: 'shop' as Tab, label: t('Cơ sở') }, { id: 'data' as Tab, label: t('Dữ liệu & sao lưu') }] : []),
    { id: 'appearance', label: t('Giao diện & ngôn ngữ') },
    { id: 'account', label: t('Tài khoản & điều khoản') },
  ];
  const want = sp.get('tab') ?? '';
  const tab: Tab = items.find((i) => i.id === want)?.id ?? items[0]!.id;
  const setTab = (v: Tab) => setSp({ tab: v }, { replace: true });
  return (
    <div>
      <PageHeader title={t('Cài đặt')} />
      <div data-tour="settings-tabs">
        <Tabs value={tab} onChange={setTab} items={items} />
      </div>
      {tab === 'shop' && <Shop />}
      {tab === 'data' && (
        <div className="grid items-start gap-4 xl:grid-cols-2">
          <OrdersExcelCard />
        </div>
      )}
      {tab === 'appearance' && (
        <div className="space-y-4">
          <Appearance />
          <OnboardingSettingsCard />
        </div>
      )}
      {tab === 'account' && (
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
          <Account />
          <Card title={t('Điều khoản sử dụng và miễn trừ trách nhiệm')}>
            <LegalSummary />
          </Card>
        </div>
      )}
    </div>
  );
}

function Shop() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['shop'], queryFn: () => api.get<ShopDto>('/shop') });
  const [f, setF] = useState<ShopDto | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (q.data) setF(q.data);
  }, [q.data]);
  // Lúc đang tải vẫn vẽ các khung data-tour: bấm ❓ khi dữ liệu chưa về không bỏ nhầm bước
  if (!f)
    return (
      <div className="grid items-start gap-4 xl:grid-cols-2">
        {['settings-shop', 'settings-demo', 'settings-print'].map((n) => (
          <div key={n} data-tour={n}>
            <Loading />
          </div>
        ))}
      </div>
    );
  const dirty = JSON.stringify(f) !== JSON.stringify(q.data);
  const save = async () => {
    setBusy(true);
    try {
      await api.put('/shop', f);
      // đổi múi giờ: giao diện tính lại theo múi giờ mới (trống = múi giờ máy chủ)
      setZone((await api.get<{ timezone?: string }>('/setup/status')).timezone);
      await qc.invalidateQueries();
      toast(t('Đã lưu'));
    } catch (e) {
      toast(errMsg(e), 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-slate-500">{t('Hiện trên giao diện và hóa đơn in.')}</p>
        <Button onClick={save} loading={busy} disabled={!dirty}>
          {dirty ? t('Lưu thay đổi') : t('Đã lưu')}
        </Button>
      </div>
      <div className="grid items-start gap-4 xl:grid-cols-2">
        <div data-tour="settings-shop">
        <Card title={t('Thông tin cơ sở')}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t('Tên cơ sở')} className="sm:col-span-2">
              <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
            </Field>
            <Field label={t('Địa chỉ')}>
              <Input value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} />
            </Field>
            <Field label={t('Số điện thoại')}>
              <Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
            </Field>
            <Field label={t('Múi giờ')} hint={t('Dùng để tính ngày lập hóa đơn, hạn trả và ngày báo cáo. Để trống: theo giờ của máy chạy phần mềm.')} className="sm:col-span-2">
              <Input value={f.timezone} placeholder="Asia/Ho_Chi_Minh" onChange={(e) => setF({ ...f, timezone: e.target.value })} />
            </Field>
          </div>
        </Card>
        </div>
        <div data-tour="settings-demo">
          <DemoCard />
        </div>
        <Card title={t('Tài khoản nhận chuyển khoản')}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t('Mã BIN ngân hàng')} hint={t('6 chữ số theo chuẩn VietQR.')}>
              <Input value={f.bankBin} onChange={(e) => setF({ ...f, bankBin: e.target.value.replace(/\D/g, '').slice(0, 6) })} />
            </Field>
            <Field label={t('Số tài khoản')}>
              <Input value={f.bankAccountNo} onChange={(e) => setF({ ...f, bankAccountNo: e.target.value.trim() })} />
            </Field>
            <Field label={t('Tên chủ tài khoản')} className="sm:col-span-2">
              <Input value={f.bankAccountName} onChange={(e) => setF({ ...f, bankAccountName: e.target.value.toUpperCase() })} />
            </Field>
          </div>
        </Card>
        <div data-tour="settings-print">
        <Card title={t('In hóa đơn')}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t('Khổ giấy máy in nhiệt')}>
              <Select value={f.paperWidth} onChange={(e) => setF({ ...f, paperWidth: e.target.value as '80' | '58' })}>
                <option value="80">80 mm (K80)</option>
                <option value="58">58 mm (K58)</option>
              </Select>
            </Field>
            <label className="flex items-center gap-2 self-end pb-2 text-sm">
              <input type="checkbox" checked={f.autoPrint} onChange={(e) => setF({ ...f, autoPrint: e.target.checked })} /> {t('Tự in hóa đơn sau khi thanh toán')}
            </label>
            <Field label={t('Lời chào cuối hóa đơn')} className="sm:col-span-2">
              <Input value={f.receiptFooter} onChange={(e) => setF({ ...f, receiptFooter: e.target.value })} />
            </Field>
          </div>
        </Card>
        </div>
      </div>
    </div>
  );
}

function Account() {
  const me = useApp((s) => s.me)!;
  const [f, setF] = useState({ current: '', next: '', next2: '' });
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (f.next !== f.next2) return toast(t('Hai mật khẩu không khớp'), 'error');
    setBusy(true);
    try {
      await api.post('/auth/password', { current: f.current, next: f.next });
      setF({ current: '', next: '', next2: '' });
      toast(t('Đã đổi mật khẩu'));
    } catch (e) {
      toast(errMsg(e), 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card title={t('Đổi mật khẩu · {name}', { name: `${me.fullName} (@${me.username})` })}>
      <div className="space-y-3">
        <Field label={t('Mật khẩu hiện tại')}>
          <Input type="password" value={f.current} onChange={(e) => setF({ ...f, current: e.target.value })} autoComplete="current-password" />
        </Field>
        <Field label={t('Mật khẩu mới')}>
          <Input type="password" value={f.next} onChange={(e) => setF({ ...f, next: e.target.value })} autoComplete="new-password" />
        </Field>
        <Field label={t('Nhập lại mật khẩu mới')}>
          <Input type="password" value={f.next2} onChange={(e) => setF({ ...f, next2: e.target.value })} autoComplete="new-password" />
        </Field>
        <Button onClick={save} loading={busy} disabled={!f.current || f.next.length < 8}>
          {t('Đổi mật khẩu')}
        </Button>
      </div>
    </Card>
  );
}

/** Tạo dữ liệu mẫu để dùng thử (chỉ khi chưa có phòng nào). */
function DemoCard() {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const run = async () => {
    if (!confirm(t('Tạo 2 tòa, 15 phòng, dịch vụ, hợp đồng, chỉ số điện nước và hóa đơn mẫu để dùng thử?'))) return;
    setBusy(true);
    try {
      await api.post('/demo/seed');
      await qc.invalidateQueries();
      toast(t('Đã tạo dữ liệu mẫu'));
    } catch (e) {
      toast(errMsg(e), 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card title={t('Dữ liệu mẫu')}>
      <p className="mb-3 text-sm text-slate-500">{t('Tạo nhanh tòa, tầng, phòng, dịch vụ, hợp đồng và hóa đơn để làm quen. Chỉ dùng được khi chưa khai báo phòng nào.')}</p>
      <Button variant="outline" onClick={run} loading={busy}>
        {t('Tạo dữ liệu mẫu')}
      </Button>
    </Card>
  );
}

/** Excel đơn hàng hằng ngày: tùy chọn sao lưu (mặc định bật), danh sách 5 file gần nhất và nút tải về. */
function OrdersExcelCard() {
  const qc = useQueryClient();
  const can = useApp((s) => s.can);
  const xl = useQuery({
    queryKey: ['orders-excel'],
    queryFn: () => api.get<{ enabled: boolean; keep: number; items: { name: string; size: number; createdAt: number }[] }>('/backups/orders-excel'),
  });
  const save = async (on: boolean) => {
    try {
      await api.put('/backups/orders-excel', { enabled: on });
      toast(on ? t('Đã bật xuất Excel đơn hàng hằng ngày') : t('Đã tắt xuất Excel đơn hàng hằng ngày'));
      await qc.invalidateQueries({ queryKey: ['orders-excel'] });
    } catch (e) {
      toast(errMsg(e), 'error');
    }
  };
  const keep = xl.data?.keep ?? 5;
  return (
    <Card title={t('Excel đơn hàng hằng ngày')}>
      <div className="space-y-3 text-sm" data-tour="orders-excel">
        {!xl.data ? (
          <Loading />
        ) : can('settings.manage') ? (
          <div className="flex items-start gap-3">
            <Switch checked={xl.data.enabled} onChange={(v) => void save(v)} label={t('Xuất Excel danh sách đơn hàng mỗi ngày')} />
            <div>
              <div className="font-medium">{t('Xuất Excel danh sách đơn hàng mỗi ngày')}</div>
              <p className="text-slate-500">
                {t('Sau mỗi ngày bán, tự lưu file Excel các đơn của ngày đó cạnh bản sao lưu. Giữ {n} bản gần nhất. Mở được bằng Excel hoặc Google Sheets mà không cần phần mềm.', { n: keep })}
              </p>
            </div>
          </div>
        ) : (
          <div>{xl.data.enabled ? t('Đang bật: tự lưu Excel đơn hàng mỗi ngày, giữ {n} bản gần nhất.', { n: keep }) : t('Đang tắt')}</div>
        )}
        {xl.data && xl.data.items.length > 0 ? (
          <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
            {xl.data.items.map((f) => (
              <li key={f.name} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                <span className="font-mono text-xs">{f.name}</span>
                <span className="flex items-center gap-3">
                  <span className="text-xs text-slate-500">{Math.max(1, Math.round(f.size / 1024))} KB</span>
                  <Button size="sm" variant="outline" onClick={() => void download(`/backups/orders-excel/${encodeURIComponent(f.name)}/download`, f.name).catch((e) => toast(errMsg(e), 'error'))}>
                    {t('Tải về')}
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        ) : xl.data ? (
          <div className="text-slate-500">{t('Chưa có file nào. File của một ngày được tạo sau khi ngày đó kết thúc (ngày không có đơn thì không tạo file).')}</div>
        ) : null}
      </div>
    </Card>
  );
}
