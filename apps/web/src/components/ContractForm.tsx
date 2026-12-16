// SPDX-License-Identifier: GPL-3.0-or-later
// Lập hợp đồng thuê: phòng, người thuê + người ở cùng, ngày, giá, cọc, kỳ thanh toán, dịch vụ, chỉ số đầu.
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { CHARGE_BY_LABELS, CYCLES, type BillingSettings, type ContractDto, type PayMethod, type RoomDto, type ServiceDto } from '@motel/shared';
import { api } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { fmtVnd } from '../lib/format.ts';
import { toast } from '../lib/store.ts';
import { newKey } from '../lib/live.ts';
import { dayIso, endAfterMonths } from '../lib/motel.ts';
import { Button, Field, Input, Select, Textarea } from './ui.tsx';
import { ActionModal, MethodSelect, MoneyInput, PersonFields, PhotoPicker, emptyPerson, type Person } from './Kit.tsx';

export function ContractForm({ roomId, onClose }: { roomId?: string; onClose: () => void }) {
  const qc = useQueryClient();
  const nav = useNavigate();
  const rooms = useQuery({ queryKey: ['rooms'], queryFn: () => api.get<RoomDto[]>('/rooms') });
  const services = useQuery({ queryKey: ['services'], queryFn: () => api.get<ServiceDto[]>('/services') });
  const billing = useQuery({ queryKey: ['billing'], queryFn: () => api.get<BillingSettings>('/billing') });
  const [key] = useState(newKey);
  const [room, setRoom] = useState(roomId ?? '');
  const [people, setPeople] = useState<Person[]>([emptyPerson()]);
  const [start, setStart] = useState(dayIso());
  const [months, setMonths] = useState(12);
  const [end, setEnd] = useState(endAfterMonths(dayIso(), 12));
  const [rent, setRent] = useState<number | null>(null);
  const [deposit, setDeposit] = useState<number | null>(null);
  const [cycle, setCycle] = useState(1);
  const [svc, setSvc] = useState<Record<string, number> | null>(null);
  const [openE, setOpenE] = useState('');
  const [openW, setOpenW] = useState('');
  const [photos, setPhotos] = useState<string[]>([]);
  const [paid, setPaid] = useState<{ method: PayMethod; amount: number } | null>({ method: 'cash', amount: 0 });
  const [note, setNote] = useState('');

  const r = rooms.data?.find((x) => x.id === room);
  const active = useMemo(() => (services.data ?? []).filter((s) => s.active), [services.data]);
  const chosen = svc ?? Object.fromEntries(active.filter((s) => s.defaultOn).map((s) => [s.id, 1]));
  const rentV = rent ?? r?.rent ?? 0;
  const depV = deposit ?? r?.deposit ?? 0;
  const waterByPerson = billing.data?.water.mode === 'person';

  const submit = async () => {
    if (!room) throw new Error(t('Chọn phòng'));
    if (openE === '') throw new Error(t('Nhập chỉ số điện đầu'));
    if (!waterByPerson && openW === '') throw new Error(t('Nhập chỉ số nước đầu'));
    const c = await api.post<ContractDto>('/contracts', {
      clientKey: key,
      roomId: room,
      people,
      startDate: start,
      endDate: end,
      rent: rentV,
      deposit: depV,
      cycleMonths: cycle,
      services: Object.entries(chosen).map(([serviceId, qty]) => ({ serviceId, qty })),
      openElectric: Number(openE),
      openWater: waterByPerson ? null : Number(openW),
      openPhotoIds: photos,
      depositPaid: paid && paid.amount > 0 ? paid : null,
      note,
    });
    await qc.invalidateQueries();
    toast(t('Đã lập hợp đồng {code}', { code: c.code }));
    nav(`/contracts/${c.id}`);
  };

  return (
    <ActionModal title={t('Lập hợp đồng thuê')} onClose={onClose} onSubmit={submit} submitLabel={t('Lập hợp đồng')} wide>
      <div className="grid gap-3 sm:grid-cols-4">
        <Field label={t('Phòng')} className="sm:col-span-2">
          <Select value={room} onChange={(e) => { setRoom(e.target.value); setRent(null); setDeposit(null); }}>
            <option value="">{t('Chọn phòng')}</option>
            {(rooms.data ?? [])
              .filter((x) => x.active)
              .map((x) => (
                <option key={x.id} value={x.id} disabled={x.maintenance}>
                  {x.name} · {fmtVnd(x.rent)} {x.maintenance ? `(${t('Bảo trì')})` : ''}
                </option>
              ))}
          </Select>
        </Field>
        <Field label={t('Ngày vào ở')}>
          <Input type="date" value={start} onChange={(e) => { setStart(e.target.value); setEnd(endAfterMonths(e.target.value, months)); }} />
        </Field>
        <Field label={t('Thời hạn')}>
          <Select value={months} onChange={(e) => { const n = Number(e.target.value); setMonths(n); setEnd(endAfterMonths(start, n)); }}>
            {[3, 6, 12, 24].map((n) => (
              <option key={n} value={n}>
                {t('{n} tháng', { n })}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('Ngày hết hạn')}>
          <Input type="date" value={end} onChange={(e) => setEnd(e.target.value)} />
        </Field>
        <Field label={t('Giá thuê / tháng')}>
          <MoneyInput value={rentV} onChange={setRent} />
        </Field>
        <Field label={t('Tiền cọc')}>
          <MoneyInput value={depV} onChange={setDeposit} />
        </Field>
        <Field label={t('Kỳ thanh toán tiền phòng')}>
          <Select value={cycle} onChange={(e) => setCycle(Number(e.target.value))}>
            {CYCLES.map((n) => (
              <option key={n} value={n}>
                {n === 1 ? t('Hằng tháng') : t('{n} tháng một lần', { n })}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      <div className="space-y-2">
        {people.map((p, k) => (
          <PersonFields
            key={k}
            value={p}
            title={k === 0 ? t('Người đứng hợp đồng') : t('Người ở cùng {n}', { n: k })}
            onChange={(v) => setPeople(people.map((x, j) => (j === k ? v : x)))}
            onRemove={k > 0 ? () => setPeople(people.filter((_, j) => j !== k)) : undefined}
          />
        ))}
        <Button size="sm" variant="outline" onClick={() => setPeople([...people, emptyPerson()])} disabled={!!r && people.length >= r.maxPeople}>
          <Plus size={14} /> {t('Thêm người ở cùng')}
        </Button>
        {r && <span className="ml-2 text-xs text-slate-500">{t('Phòng tối đa {n} người', { n: r.maxPeople })}</span>}
      </div>

      <div className="rounded-lg border border-slate-200 p-3">
        <div className="mb-2 text-sm font-semibold text-slate-700">{t('Dịch vụ hằng tháng')}</div>
        {active.length === 0 ? (
          <div className="text-sm text-slate-500">{t('Chưa khai báo dịch vụ (Nhà & phòng → Dịch vụ).')}</div>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2">
            {active.map((s) => (
              <label key={s.id} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={s.id in chosen}
                  onChange={(e) => {
                    const n = { ...chosen };
                    if (e.target.checked) n[s.id] = 1;
                    else delete n[s.id];
                    setSvc(n);
                  }}
                />
                <span className="flex-1">
                  {s.name} · {fmtVnd(s.price)} <span className="text-xs text-slate-500">({t(CHARGE_BY_LABELS[s.chargeBy])})</span>
                </span>
                {s.chargeBy === 'qty' && s.id in chosen && (
                  <Input type="number" min={1} className="h-8 w-16" value={chosen[s.id]} onChange={(e) => setSvc({ ...chosen, [s.id]: Math.max(1, Number(e.target.value)) })} />
                )}
              </label>
            ))}
          </div>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-4">
        <Field label={t('Chỉ số điện đầu')}>
          <Input type="number" min={0} value={openE} onChange={(e) => setOpenE(e.target.value)} />
        </Field>
        <Field label={waterByPerson ? t('Nước tính theo người') : t('Chỉ số nước đầu')}>
          <Input type="number" min={0} value={openW} onChange={(e) => setOpenW(e.target.value)} disabled={waterByPerson} />
        </Field>
        <Field label={t('Ảnh đồng hồ')} className="sm:col-span-2" hint={billing.data?.requirePhoto ? t('Bắt buộc theo thiết lập') : undefined}>
          <PhotoPicker value={photos} onChange={setPhotos} max={2} />
        </Field>
        <Field label={t('Thu cọc ngay')}>
          <MoneyInput value={paid?.amount ?? 0} onChange={(amount) => setPaid({ method: paid?.method ?? 'cash', amount: Math.min(amount, depV) })} />
        </Field>
        <Field label={t('Hình thức')}>
          <MethodSelect value={paid?.method ?? 'cash'} onChange={(method) => setPaid({ amount: paid?.amount ?? 0, method })} />
        </Field>
        <Field label={t('Ghi chú')} className="sm:col-span-2">
          <Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </div>
    </ActionModal>
  );
}
