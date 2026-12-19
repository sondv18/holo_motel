// SPDX-License-Identifier: GPL-3.0-or-later
// Nhà & phòng: tòa → tầng → phòng (giá thuê, cọc, diện tích, số người tối đa, bảo trì); dịch vụ (rác, mạng,
// gửi xe…); biểu giá điện nước (cố định / bậc thang / theo người) và thiết lập lập hóa đơn.
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import {
  CHARGE_BY,
  CHARGE_BY_LABELS,
  DEFAULT_BILLING,
  type BillingSettings,
  type BuildingDto,
  type ChargeBy,
  type FloorDto,
  type RoomDto,
  type ServiceDto,
  type UtilityTariff,
} from '@motel/shared';
import { api, errMsg } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { fmtVnd } from '../lib/format.ts';
import { toast } from '../lib/store.ts';
import { Badge, Button, Card, Empty, Field, Input, Loading, PageHeader, Select, Tabs } from '../components/ui.tsx';
import { ActionModal, MoneyInput, Toggle } from '../components/Kit.tsx';

type Tab = 'rooms' | 'services' | 'billing';

export default function Rooms() {
  const [tab, setTab] = useState<Tab>('rooms');
  return (
    <div>
      <PageHeader title={t('Nhà & phòng')} />
      <div data-tour="rooms-tabs">
      <Tabs
        value={tab}
        onChange={setTab}
        items={[
          { id: 'rooms', label: t('Tòa, tầng, phòng') },
          { id: 'services', label: t('Dịch vụ') },
          { id: 'billing', label: t('Giá điện nước & hóa đơn') },
        ]}
      />
      </div>
      <div className="mt-4">
        {tab === 'rooms' && <Venue />}
        {tab === 'services' && <Services />}
        {tab === 'billing' && <Billing />}
      </div>
    </div>
  );
}

const int = (v: string) => Math.max(0, Math.round(Number(v) || 0));

type Edit =
  | { kind: 'building'; v: BuildingDto | null }
  | { kind: 'floor'; v: FloorDto | null; buildingId: string }
  | { kind: 'room'; v: RoomDto | null; floorId: string }
  | { kind: 'maint'; v: RoomDto };

function Venue() {
  const qc = useQueryClient();
  const b = useQuery({ queryKey: ['buildings'], queryFn: () => api.get<BuildingDto[]>('/buildings') });
  const f = useQuery({ queryKey: ['floors'], queryFn: () => api.get<FloorDto[]>('/floors') });
  const r = useQuery({ queryKey: ['rooms'], queryFn: () => api.get<RoomDto[]>('/rooms') });
  const [edit, setEdit] = useState<Edit | null>(null);
  const done = () => qc.invalidateQueries();
  if (!b.data || !f.data || !r.data) return <Loading />;
  return (
    <div className="space-y-4">
      <div className="flex justify-between gap-2">
        <p className="text-sm text-slate-500">{t('Đổi giá phòng chỉ áp dụng cho hợp đồng lập sau; hợp đồng đang thuê giữ giá đã ký.')}</p>
        <Button data-tour="rooms-add-building" onClick={() => setEdit({ kind: 'building', v: null })}>
          <Plus size={16} /> {t('Thêm tòa nhà')}
        </Button>
      </div>
      {b.data.length === 0 && <Empty title={t('Chưa có tòa nhà')}>{t('Thêm tòa nhà, tầng rồi phòng; hoặc nạp dữ liệu mẫu ở Cài đặt.')}</Empty>}
      {b.data.map((bd) => (
        <Card
          key={bd.id}
          title={
            <span className="flex items-center gap-2">
              {bd.name} {!bd.active && <Badge>{t('Ngừng dùng')}</Badge>}
              {bd.address && <span className="text-xs font-normal text-slate-500">{bd.address}</span>}
            </span>
          }
          actions={
            <span className="flex gap-1">
              <Button size="xs" variant="outline" onClick={() => setEdit({ kind: 'floor', v: null, buildingId: bd.id })}>
                {t('Thêm tầng')}
              </Button>
              <Button size="xs" variant="ghost" onClick={() => setEdit({ kind: 'building', v: bd })}>
                {t('Sửa')}
              </Button>
            </span>
          }
        >
          <div className="space-y-3">
            {f.data
              .filter((x) => x.buildingId === bd.id)
              .map((fl) => (
                <div key={fl.id}>
                  <div className="mb-1 flex items-center gap-2 text-sm font-semibold text-slate-700">
                    {fl.name} {!fl.active && <Badge>{t('Ngừng dùng')}</Badge>}
                    <Button size="xs" variant="ghost" onClick={() => setEdit({ kind: 'floor', v: fl, buildingId: bd.id })}>
                      {t('Sửa')}
                    </Button>
                    <Button size="xs" variant="ghost" onClick={() => setEdit({ kind: 'room', v: null, floorId: fl.id })}>
                      <Plus size={12} /> {t('Phòng')}
                    </Button>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                    {r.data
                      .filter((x) => x.floorId === fl.id)
                      .map((rm) => (
                        <div key={rm.id} className={`rounded-lg border p-2 text-sm ${rm.active ? 'border-slate-200' : 'border-dashed border-slate-200 text-slate-400'}`}>
                          <div className="flex items-center justify-between">
                            <span className="font-semibold">{rm.name}</span>
                            {rm.maintenance && <Badge color="slate">{t('Bảo trì')}</Badge>}
                          </div>
                          <div className="text-xs text-slate-500">
                            {fmtVnd(rm.rent)} · {rm.area ? `${rm.area} m² · ` : ''}
                            {t('tối đa {n} người', { n: rm.maxPeople })}
                          </div>
                          <div className="mt-1 flex gap-1">
                            <Button size="xs" variant="ghost" onClick={() => setEdit({ kind: 'room', v: rm, floorId: fl.id })}>
                              {t('Sửa')}
                            </Button>
                            <Button size="xs" variant="ghost" onClick={() => setEdit({ kind: 'maint', v: rm })}>
                              {rm.maintenance ? t('Hết bảo trì') : t('Bảo trì')}
                            </Button>
                          </div>
                        </div>
                      ))}
                  </div>
                </div>
              ))}
          </div>
        </Card>
      ))}
      {edit?.kind === 'building' && <BuildingModal v={edit.v} onClose={() => setEdit(null)} onDone={done} />}
      {edit?.kind === 'floor' && <FloorModal v={edit.v} buildingId={edit.buildingId} onClose={() => setEdit(null)} onDone={done} />}
      {edit?.kind === 'room' && <RoomModal v={edit.v} floorId={edit.floorId} floors={f.data} onClose={() => setEdit(null)} onDone={done} />}
      {edit?.kind === 'maint' && <MaintModal v={edit.v} onClose={() => setEdit(null)} onDone={done} />}
    </div>
  );
}

type M<T> = { v: T; onClose: () => void; onDone: () => unknown };

function BuildingModal({ v, onClose, onDone }: M<BuildingDto | null>) {
  const [f, setF] = useState({ name: v?.name ?? '', address: v?.address ?? '', sort: v?.sort ?? 0, active: v?.active ?? true });
  return (
    <ActionModal
      title={v ? t('Sửa tòa nhà') : t('Thêm tòa nhà')}
      onClose={onClose}
      onSubmit={async () => {
        await (v ? api.put(`/buildings/${v.id}`, f) : api.post('/buildings', f));
        toast(t('Đã lưu'));
        await onDone();
      }}
    >
      <Field label={t('Tên')}>
        <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoFocus />
      </Field>
      <Field label={t('Địa chỉ')}>
        <Input value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} />
      </Field>
      <Field label={t('Thứ tự')}>
        <Input type="number" value={f.sort} onChange={(e) => setF({ ...f, sort: Math.round(Number(e.target.value)) })} />
      </Field>
      <Toggle checked={f.active} onChange={(active) => setF({ ...f, active })} label={t('Đang dùng')} />
    </ActionModal>
  );
}

function FloorModal({ v, buildingId, onClose, onDone }: M<FloorDto | null> & { buildingId: string }) {
  const [f, setF] = useState({ buildingId, name: v?.name ?? '', sort: v?.sort ?? 0, active: v?.active ?? true });
  return (
    <ActionModal
      title={v ? t('Sửa tầng') : t('Thêm tầng')}
      onClose={onClose}
      onSubmit={async () => {
        await (v ? api.put(`/floors/${v.id}`, f) : api.post('/floors', f));
        toast(t('Đã lưu'));
        await onDone();
      }}
    >
      <Field label={t('Tên')}>
        <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoFocus />
      </Field>
      <Field label={t('Thứ tự')}>
        <Input type="number" value={f.sort} onChange={(e) => setF({ ...f, sort: Math.round(Number(e.target.value)) })} />
      </Field>
      <Toggle checked={f.active} onChange={(active) => setF({ ...f, active })} label={t('Đang dùng')} />
    </ActionModal>
  );
}

function RoomModal({ v, floorId, floors, onClose, onDone }: M<RoomDto | null> & { floorId: string; floors: FloorDto[] }) {
  const [f, setF] = useState({
    floorId,
    name: v?.name ?? '',
    area: v?.area ?? 0,
    rent: v?.rent ?? 0,
    deposit: v?.deposit ?? 0,
    maxPeople: v?.maxPeople ?? 2,
    note: v?.note ?? '',
    sort: v?.sort ?? 0,
    active: v?.active ?? true,
  });
  return (
    <ActionModal
      title={v ? t('Sửa phòng') : t('Thêm phòng')}
      onClose={onClose}
      onSubmit={async () => {
        await (v ? api.put(`/rooms/${v.id}`, f) : api.post('/rooms', f));
        toast(t('Đã lưu'));
        await onDone();
      }}
    >
      <div className="grid grid-cols-2 gap-2">
        <Field label={t('Tên phòng')}>
          <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoFocus />
        </Field>
        <Field label={t('Tầng')}>
          <Select value={f.floorId} onChange={(e) => setF({ ...f, floorId: e.target.value })}>
            {floors.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('Giá thuê / tháng')}>
          <MoneyInput value={f.rent} onChange={(rent) => setF({ ...f, rent })} />
        </Field>
        <Field label={t('Tiền cọc')}>
          <MoneyInput value={f.deposit} onChange={(deposit) => setF({ ...f, deposit })} />
        </Field>
        <Field label={t('Diện tích (m²)')}>
          <Input type="number" min={0} step={0.1} value={f.area} onChange={(e) => setF({ ...f, area: Math.max(0, Math.round(Number(e.target.value) * 10) / 10) })} />
        </Field>
        <Field label={t('Số người tối đa')}>
          <Input type="number" min={1} value={f.maxPeople} onChange={(e) => setF({ ...f, maxPeople: Math.max(1, int(e.target.value)) })} />
        </Field>
      </div>
      <Field label={t('Ghi chú')}>
        <Input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
      </Field>
      <Toggle checked={f.active} onChange={(active) => setF({ ...f, active })} label={t('Đang cho thuê')} />
    </ActionModal>
  );
}

function MaintModal({ v, onClose, onDone }: M<RoomDto>) {
  const [note, setNote] = useState(v.maintenanceNote);
  return (
    <ActionModal
      title={v.maintenance ? t('Kết thúc bảo trì phòng {room}', { room: v.name }) : t('Đánh dấu bảo trì phòng {room}', { room: v.name })}
      onClose={onClose}
      onSubmit={async () => {
        await api.post(`/rooms/${v.id}/maintenance`, { on: !v.maintenance, note });
        toast(t('Đã lưu'));
        await onDone();
      }}
    >
      {!v.maintenance && <p className="text-sm text-slate-500">{t('Phòng bảo trì không lập được hợp đồng mới; hợp đồng đang thuê không bị ảnh hưởng.')}</p>}
      <Field label={t('Ghi chú')}>
        <Input value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
    </ActionModal>
  );
}

function Services() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['services'], queryFn: () => api.get<ServiceDto[]>('/services') });
  const [edit, setEdit] = useState<ServiceDto | 'new' | null>(null);
  return (
    <div className="space-y-3">
      <div className="flex justify-between gap-2">
        <p className="text-sm text-slate-500">{t('Rác, mạng, gửi xe, máy giặt…: chọn khi lập hợp đồng; giá chốt theo hợp đồng.')}</p>
        <Button onClick={() => setEdit('new')}>
          <Plus size={16} /> {t('Thêm dịch vụ')}
        </Button>
      </div>
      {!q.data ? (
        <Loading />
      ) : q.data.length === 0 ? (
        <Empty title={t('Chưa có dịch vụ')} />
      ) : (
        <Card>
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-slate-500">
              <tr>
                <th className="py-1">{t('Dịch vụ')}</th>
                <th>{t('Cách tính')}</th>
                <th className="text-right">{t('Giá')}</th>
                <th>{t('Mặc định')}</th>
                <th />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {q.data.map((s) => (
                <tr key={s.id} className={s.active ? '' : 'text-slate-400'}>
                  <td className="py-1.5 font-medium">
                    {s.name} {!s.active && <Badge>{t('Ngừng dùng')}</Badge>}
                  </td>
                  <td>{t(CHARGE_BY_LABELS[s.chargeBy])}</td>
                  <td className="text-right">
                    {fmtVnd(s.price)}
                    {s.unit && `/${s.unit}`}
                  </td>
                  <td className="pl-3">{s.defaultOn ? '✓' : ''}</td>
                  <td className="text-right">
                    <Button size="xs" variant="ghost" onClick={() => setEdit(s)}>
                      {t('Sửa')}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
      {edit && <ServiceModal v={edit === 'new' ? null : edit} onClose={() => setEdit(null)} onDone={() => qc.invalidateQueries()} />}
    </div>
  );
}

function ServiceModal({ v, onClose, onDone }: M<ServiceDto | null>) {
  const [f, setF] = useState({ name: v?.name ?? '', unit: v?.unit ?? '', price: v?.price ?? 0, chargeBy: v?.chargeBy ?? ('room' as ChargeBy), defaultOn: v?.defaultOn ?? true, sort: v?.sort ?? 0, active: v?.active ?? true });
  return (
    <ActionModal
      title={v ? t('Sửa dịch vụ') : t('Thêm dịch vụ')}
      onClose={onClose}
      onSubmit={async () => {
        await (v ? api.put(`/services/${v.id}`, f) : api.post('/services', f));
        toast(t('Đã lưu'));
        await onDone();
      }}
    >
      <div className="grid grid-cols-2 gap-2">
        <Field label={t('Tên')}>
          <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoFocus />
        </Field>
        <Field label={t('Đơn vị')}>
          <Input value={f.unit} placeholder={t('phòng, người, xe…')} onChange={(e) => setF({ ...f, unit: e.target.value })} />
        </Field>
        <Field label={t('Giá / tháng')}>
          <MoneyInput value={f.price} onChange={(price) => setF({ ...f, price })} />
        </Field>
        <Field label={t('Cách tính')}>
          <Select value={f.chargeBy} onChange={(e) => setF({ ...f, chargeBy: e.target.value as ChargeBy })}>
            {CHARGE_BY.map((c) => (
              <option key={c} value={c}>
                {t(CHARGE_BY_LABELS[c])}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <Toggle checked={f.defaultOn} onChange={(defaultOn) => setF({ ...f, defaultOn })} label={t('Tự chọn khi lập hợp đồng mới')} />
      <Toggle checked={f.active} onChange={(active) => setF({ ...f, active })} label={t('Đang dùng')} />
    </ActionModal>
  );
}

function Billing() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['billing'], queryFn: () => api.get<BillingSettings>('/billing') });
  const [f, setF] = useState<BillingSettings | null>(null);
  const [busy, setBusy] = useState(false);
  const v = f ?? q.data ?? null;
  if (!v) return <Loading />;
  const set = (p: Partial<BillingSettings>) => setF({ ...v, ...p });
  const save = async () => {
    setBusy(true);
    try {
      await api.put('/billing', v);
      toast(t('Đã lưu'));
      setF(null);
      await qc.invalidateQueries({ queryKey: ['billing'] });
    } catch (e) {
      toast(errMsg(e), 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-500">{t('Biểu giá được chốt vào hợp đồng khi lập; đổi ở đây chỉ áp dụng cho hợp đồng mới, hoặc khi chọn áp biểu giá hiện hành trong hợp đồng.')}</p>
      <div className="grid gap-4 lg:grid-cols-2">
        <TariffCard title={t('Giá điện')} unit="kWh" v={v.electric} onChange={(electric) => set({ electric })} allowPerson={false} />
        <TariffCard title={t('Giá nước')} unit="m³" v={v.water} onChange={(water) => set({ water })} allowPerson />
      </div>
      <Card title={t('Hóa đơn & nhắc việc')}>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label={t('Hạn trả sau ngày lập (ngày)')}>
            <Input type="number" min={0} value={v.dueDays} onChange={(e) => set({ dueDays: int(e.target.value) })} />
          </Field>
          <Field label={t('Nhắc hợp đồng sắp hết hạn trước (ngày)')}>
            <Input type="number" min={1} value={v.expiringDays} onChange={(e) => set({ expiringDays: Math.max(1, int(e.target.value)) })} />
          </Field>
        </div>
        <div className="mt-3">
          <Toggle checked={v.requirePhoto} onChange={(requirePhoto) => set({ requirePhoto })} label={t('Bắt buộc ảnh đồng hồ khi nhận, chuyển, trả phòng')} />
        </div>
      </Card>
      <div className="flex gap-2">
        <Button onClick={() => void save()} loading={busy} disabled={!f}>
          {t('Lưu')}
        </Button>
        <Button variant="ghost" onClick={() => setF({ ...DEFAULT_BILLING })}>
          {t('Về mặc định')}
        </Button>
      </div>
    </div>
  );
}

function TariffCard({ title, unit, v, onChange, allowPerson }: { title: string; unit: string; v: UtilityTariff; onChange: (v: UtilityTariff) => void; allowPerson: boolean }) {
  const tiers = v.tiers.length ? v.tiers : [{ upTo: null, price: v.price }];
  return (
    <Card title={title}>
      <div className="space-y-3">
        <Select value={v.mode} onChange={(e) => onChange({ ...v, mode: e.target.value as UtilityTariff['mode'], tiers: e.target.value === 'tiered' ? tiers : v.tiers })}>
          <option value="flat">{t('Giá cố định theo chỉ số')}</option>
          <option value="tiered">{t('Giá bậc thang')}</option>
          {allowPerson && <option value="person">{t('Khoán theo người / tháng')}</option>}
        </Select>
        {v.mode !== 'tiered' ? (
          <Field label={v.mode === 'person' ? t('Giá mỗi người / tháng') : t('Giá mỗi {u}', { u: unit })}>
            <MoneyInput value={v.price} onChange={(price) => onChange({ ...v, price })} />
          </Field>
        ) : (
          <div className="space-y-2">
            {v.tiers.map((tr, i) => (
              <div key={i} className="flex items-start gap-2">
                <Field label={i === v.tiers.length - 1 ? t('Bậc cuối (còn lại)') : t('Đến {u}', { u: unit })}>
                  <Input
                    type="number"
                    min={1}
                    value={tr.upTo ?? ''}
                    disabled={i === v.tiers.length - 1}
                    onChange={(e) => onChange({ ...v, tiers: v.tiers.map((x, k) => (k === i ? { ...x, upTo: e.target.value ? Math.max(1, int(e.target.value)) : null } : x)) })}
                  />
                </Field>
                <Field label={t('Giá')}>
                  <MoneyInput value={tr.price} onChange={(price) => onChange({ ...v, tiers: v.tiers.map((x, k) => (k === i ? { ...x, price } : x)) })} />
                </Field>
                {v.tiers.length > 1 && (
                  <Button
                    size="xs"
                    className="mt-8"
                    variant="ghost"
                    aria-label={t('Xóa')}
                    onClick={() => {
                      const n = v.tiers.filter((_, k) => k !== i);
                      n[n.length - 1] = { ...n[n.length - 1]!, upTo: null };
                      onChange({ ...v, tiers: n });
                    }}
                  >
                    <Trash2 size={14} />
                  </Button>
                )}
              </div>
            ))}
            <Button
              size="xs"
              variant="outline"
              onClick={() => {
                const n = v.tiers.map((x, k) => (k === v.tiers.length - 1 ? { ...x, upTo: (v.tiers[k - 1]?.upTo ?? 0) + 50 } : x));
                onChange({ ...v, tiers: [...n, { upTo: null, price: v.tiers.at(-1)?.price ?? 0 }] });
              }}
            >
              <Plus size={12} /> {t('Thêm bậc')}
            </Button>
            <p className="text-xs text-slate-500">{t('Mỗi bậc tính phần số dùng trong khoảng đó; bậc cuối không giới hạn.')}</p>
          </div>
        )}
      </div>
    </Card>
  );
}
