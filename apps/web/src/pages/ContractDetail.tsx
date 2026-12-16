// SPDX-License-Identifier: GPL-3.0-or-later
// Chi tiết hợp đồng: thông tin, người ở (tạm trú), giá thuê theo ngày hiệu lực, chỉ số, hóa đơn, sổ tiền,
// khoản phát sinh; thao tác gia hạn, đổi giá, đổi điều khoản, báo trả phòng, chuyển phòng, thu cọc,
// thanh lý (xem trước quyết toán), hủy trước khi vào ở.
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import {
  CONTRACT_PHASE_LABELS,
  CYCLES,
  INVOICE_STATUS_LABELS,
  type ContractDto,
  type MapRoomDto,
  type OccupantDto,
  type PayMethod,
  type ReadingDto,
  type RoomMapDto,
  type ServiceDto,
  type SettlementDto,
  type UtilityTariff,
} from '@motel/shared';
import { api, errMsg } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { fmtDate, fmtDateTime, fmtVnd } from '../lib/format.ts';
import { toast, useApp } from '../lib/store.ts';
import { newKey } from '../lib/live.ts';
import { INVOICE_COLOR, LEDGER_KIND_LABELS, METHOD_LABELS, PHASE_COLOR, dayIso, fmtMonth, photoUrl } from '../lib/motel.ts';
import { Badge, Button, Card, Empty, Field, Input, Loading, PageHeader, Select } from '../components/ui.tsx';
import { ActionModal, Amount, MethodSelect, MoneyInput, PersonFields, PhotoPicker, emptyPerson, type Person, Toggle } from '../components/Kit.tsx';
import { InvoiceView } from '../components/InvoiceView.tsx';

type Act = 'renew' | 'rent' | 'terms' | 'notice' | 'transfer' | 'deposit' | 'charge' | 'terminate' | 'cancel' | 'occupant';

export function tariffText(tf: UtilityTariff, unit: string): string {
  if (tf.mode === 'person') return `${fmtVnd(tf.price)}/${t('người')}`;
  if (tf.mode === 'flat') return `${fmtVnd(tf.price)}/${unit}`;
  return tf.tiers.map((x, i) => `${i === 0 ? '' : '; '}${x.upTo == null ? t('trên') : `≤${x.upTo}`}: ${fmtVnd(x.price)}`).join('');
}

/** Chỉ số gần nhất của hợp đồng theo loại. */
function lastReading(c: ContractDto, kind: 'electric' | 'water'): ReadingDto | undefined {
  return c.readings.filter((r) => r.kind === kind).sort((a, b) => (a.readOn === b.readOn ? a.createdAt - b.createdAt : a.readOn < b.readOn ? -1 : 1)).at(-1);
}

export default function ContractDetail() {
  const { id = '' } = useParams();
  const can = useApp((s) => s.can);
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['contract', id], queryFn: () => api.get<ContractDto>(`/contracts/${id}`) });
  const [act, setAct] = useState<Act | null>(null);
  const [inv, setInv] = useState<string | null>(null);
  const [occ, setOcc] = useState<{ o: OccupantDto; mode: 'leave' | 'notice' } | null>(null);
  const [reading, setReading] = useState<ReadingDto | null>(null);
  const c = q.data;
  if (q.isLoading) return <Loading />;
  if (!c) return <Empty title={t('Không tìm thấy hợp đồng')} />;
  const open = c.status === 'active';
  const refresh = () => qc.invalidateQueries();
  const close = () => setAct(null);
  const voidCharge = async (chargeId: string) => {
    const reason = window.prompt(t('Lý do bỏ khoản này'));
    if (!reason) return;
    try {
      await api.post(`/charges/${chargeId}/void`, { reason });
      toast(t('Đã bỏ khoản phát sinh'));
      await refresh();
    } catch (e) {
      toast(errMsg(e), 'error');
    }
  };
  const waterByPerson = c.tariffs.water.mode === 'person';
  return (
    <div className="space-y-4">
      <PageHeader
        back={
          <Link to="/contracts" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-700">
            <ArrowLeft size={14} /> {t('Hợp đồng')}
          </Link>
        }
        title={
          <span className="flex flex-wrap items-center gap-2">
            {c.code} · {t('Phòng')} {c.roomName}
            <Badge color={PHASE_COLOR[c.phase]}>{t(CONTRACT_PHASE_LABELS[c.phase])}</Badge>
            {c.debt > 0 && <Badge color="red">{t('Nợ')} {fmtVnd(c.debt)}</Badge>}
          </span>
        }
        subtitle={`${c.buildingName} · ${c.tenantName}${c.tenantPhone ? ` · ${c.tenantPhone}` : ''}`}
      />
      {open && (
        <div className="flex flex-wrap gap-2">
          {can('contract.terminate') && c.phase !== 'upcoming' && <Button onClick={() => setAct('terminate')}>{t('Thanh lý / trả phòng')}</Button>}
          {can('payment.collect') && (
            <Button variant="outline" onClick={() => setAct('deposit')}>
              {t('Thu cọc')}
            </Button>
          )}
          {can('contract.edit') && (
            <>
              <Button variant="outline" onClick={() => setAct('renew')}>
                {t('Gia hạn')}
              </Button>
              <Button variant="outline" onClick={() => setAct('rent')}>
                {t('Đổi giá thuê')}
              </Button>
              <Button variant="outline" onClick={() => setAct('terms')}>
                {t('Kỳ thu & dịch vụ')}
              </Button>
              <Button variant="outline" onClick={() => setAct('notice')}>
                {t('Báo trả phòng')}
              </Button>
              <Button variant="outline" onClick={() => setAct('transfer')}>
                {t('Chuyển phòng')}
              </Button>
            </>
          )}
          {can('invoice.create') && (
            <Button variant="outline" onClick={() => setAct('charge')}>
              {t('Thêm khoản phát sinh')}
            </Button>
          )}
          {can('contract.terminate') && c.phase === 'upcoming' && (
            <Button variant="ghost" className="text-red-600" onClick={() => setAct('cancel')}>
              {t('Hủy hợp đồng')}
            </Button>
          )}
        </div>
      )}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card title={t('Thông tin hợp đồng')} className="lg:col-span-1">
          <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-sm">
            <dt className="text-slate-500">{t('Thời hạn')}</dt>
            <dd>
              {fmtDate(c.startDate)} – {fmtDate(c.endDate)}
            </dd>
            {c.plannedMoveOut && (
              <>
                <dt className="text-slate-500">{t('Báo trả phòng ngày')}</dt>
                <dd>{fmtDate(c.plannedMoveOut)}</dd>
              </>
            )}
            {c.moveOutDate && (
              <>
                <dt className="text-slate-500">{t('Ngày trả phòng')}</dt>
                <dd>{fmtDate(c.moveOutDate)}</dd>
              </>
            )}
            <dt className="text-slate-500">{t('Giá thuê')}</dt>
            <dd>{fmtVnd(c.rent)}/{t('tháng')}</dd>
            <dt className="text-slate-500">{t('Tiền cọc')}</dt>
            <dd>
              {fmtVnd(c.deposit)} <span className="text-xs text-slate-500">({t('đang giữ')} {fmtVnd(c.depositHeld)})</span>
            </dd>
            <dt className="text-slate-500">{t('Kỳ thanh toán')}</dt>
            <dd>
              {t('{n} tháng/lần', { n: c.cycleMonths })} · {t('hạn {n} ngày', { n: c.dueDays })}
            </dd>
            <dt className="text-slate-500">{t('Tiền phòng đã lập đến')}</dt>
            <dd>{c.rentPaidThrough ? fmtDate(c.rentPaidThrough) : '—'}</dd>
            <dt className="text-slate-500">{t('Giá điện')}</dt>
            <dd>{tariffText(c.tariffs.electric, 'kWh')}</dd>
            <dt className="text-slate-500">{t('Giá nước')}</dt>
            <dd>{tariffText(c.tariffs.water, 'm³')}</dd>
            <dt className="text-slate-500">{t('Dịch vụ')}</dt>
            <dd>{c.services.length ? c.services.map((s) => `${s.name}${s.qty > 1 ? ` ×${s.qty}` : ''}`).join(', ') : '—'}</dd>
            <dt className="text-slate-500">{t('Người lập')}</dt>
            <dd>
              {c.createdByName} · {fmtDateTime(c.createdAt)}
            </dd>
          </dl>
          {c.note && <p className="mt-2 text-sm text-slate-600">{c.note}</p>}
          {c.cancelReason && <p className="mt-2 text-sm text-red-600">{t('Lý do hủy')}: {c.cancelReason}</p>}
          {c.rentSteps.length > 1 && (
            <div className="mt-3 border-t border-slate-100 pt-2 text-sm">
              <div className="mb-1 font-semibold text-slate-700">{t('Lịch sử giá thuê')}</div>
              {c.rentSteps.map((s) => (
                <div key={s.from + s.createdAt} className="flex justify-between">
                  <span>
                    {t('Từ')} {fmtDate(s.from)} {s.reason && <span className="text-xs text-slate-500">· {s.reason}</span>}
                  </span>
                  <span>{fmtVnd(s.rent)}</span>
                </div>
              ))}
            </div>
          )}
          {c.roomHistory.length > 1 && (
            <div className="mt-3 border-t border-slate-100 pt-2 text-sm">
              <div className="mb-1 font-semibold text-slate-700">{t('Lịch sử phòng')}</div>
              {c.roomHistory.map((h) => (
                <div key={h.roomName + h.fromDate}>
                  {h.roomName}: {fmtDate(h.fromDate)} – {h.toDate ? fmtDate(h.toDate) : t('nay')} {h.reason && <span className="text-xs text-slate-500">· {h.reason}</span>}
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card
          title={t('Người ở')}
          className="lg:col-span-2"
          actions={
            open && can('tenant.manage') ? (
              <Button size="sm" variant="outline" onClick={() => setAct('occupant')}>
                {t('Thêm người ở')}
              </Button>
            ) : undefined
          }
        >
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-slate-500">
              <tr>
                <th className="py-1">{t('Họ tên')}</th>
                <th>{t('Giấy tờ')}</th>
                <th>{t('Ở từ')}</th>
                <th>{t('Tạm trú')}</th>
                <th />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {c.occupants.map((o) => (
                <tr key={o.id} className={o.toDate ? 'text-slate-400' : ''}>
                  <td className="py-1.5">
                    <div className="font-medium">
                      {o.fullName} {o.primary && <Badge color="brand">{t('Đứng hợp đồng')}</Badge>}
                    </div>
                    <div className="text-xs text-slate-500">
                      {o.phone} {o.dob && `· ${fmtDate(o.dob)}`} {o.hometown && `· ${o.hometown}`}
                    </div>
                  </td>
                  <td>{o.idNo || '—'}</td>
                  <td>
                    {fmtDate(o.fromDate)}
                    {o.toDate && ` – ${fmtDate(o.toDate)}`}
                  </td>
                  <td>
                    {o.noticeStatus === 'recorded' ? (
                      <Badge color="emerald">
                        {t('Đã ghi nhận')} {o.noticeDate && fmtDate(o.noticeDate)}
                      </Badge>
                    ) : (
                      <Badge color="amber">{t('Chưa ghi nhận')}</Badge>
                    )}
                  </td>
                  <td className="text-right">
                    {open && can('tenant.manage') && (
                      <span className="flex justify-end gap-1">
                        <Button size="xs" variant="ghost" onClick={() => setOcc({ o, mode: 'notice' })}>
                          {t('Tạm trú')}
                        </Button>
                        {!o.toDate && !o.primary && (
                          <Button size="xs" variant="ghost" onClick={() => setOcc({ o, mode: 'leave' })}>
                            {t('Rời đi')}
                          </Button>
                        )}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-xs text-slate-500">
            {t('Cột tạm trú chỉ để chủ nhà ghi nhận đã thông báo lưu trú hay chưa; không thay việc khai báo với cơ quan chức năng.')}
          </p>
        </Card>
      </div>

      <Card title={t('Hóa đơn')}>
        {c.invoices.length === 0 ? (
          <p className="text-sm text-slate-500">{t('Chưa có hóa đơn.')}</p>
        ) : (
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-slate-500">
              <tr>
                <th className="py-1">{t('Mã')}</th>
                <th>{t('Kỳ')}</th>
                <th>{t('Hạn trả')}</th>
                <th className="text-right">{t('Tổng')}</th>
                <th className="text-right">{t('Còn nợ')}</th>
                <th className="text-right">{t('Trạng thái')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {c.invoices.map((i) => (
                <tr key={i.id} className="cursor-pointer hover:bg-slate-50" onClick={() => setInv(i.id)}>
                  <td className="py-1.5 font-medium text-brand-700">{i.code}</td>
                  <td>{fmtMonth(i.period)}</td>
                  <td className={i.overdue ? 'text-red-600' : ''}>{fmtDate(i.dueDate)}</td>
                  <td className="text-right">{fmtVnd(i.total)}</td>
                  <td className="text-right">{i.balance ? fmtVnd(i.balance) : '—'}</td>
                  <td className="text-right">
                    <Badge color={INVOICE_COLOR[i.status]}>{t(INVOICE_STATUS_LABELS[i.status])}</Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title={t('Chỉ số điện nước')}>
          <div className="max-h-80 overflow-auto">
            <table className="w-full text-sm">
              <tbody className="divide-y divide-slate-100">
                {[...c.readings].reverse().map((r) => (
                  <tr key={r.id}>
                    <td className="py-1.5">
                      {r.kind === 'electric' ? t('Điện') : t('Nước')} · {t(READING_TYPE[r.type])}
                      <div className="text-xs text-slate-500">
                        {fmtDate(r.readOn)} · {r.roomName} · {r.userName}
                      </div>
                    </td>
                    <td className="text-right font-medium tabular-nums">{r.value}</td>
                    <td className="w-12 text-right">
                      {r.photoId && (
                        <a href={photoUrl(r.photoId)} target="_blank" rel="noreferrer">
                          <img src={photoUrl(r.photoId)} alt="" className="ml-auto h-8 w-8 rounded object-cover" />
                        </a>
                      )}
                    </td>
                    <td className="w-16 text-right">
                      {!r.invoiceId && open && can('meter.read') && (
                        <Button size="xs" variant="ghost" onClick={() => setReading(r)}>
                          {t('Sửa')}
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
        <Card title={t('Khoản phát sinh')}>
          {c.charges.length === 0 ? (
            <p className="text-sm text-slate-500">{t('Không có khoản phát sinh.')}</p>
          ) : (
            <ul className="divide-y divide-slate-100 text-sm">
              {c.charges.map((x) => (
                <li key={x.id} className={`flex items-center justify-between py-1.5 ${x.voided ? 'text-slate-400 line-through' : ''}`}>
                  <span>
                    {x.name}
                    <span className="ml-1 text-xs text-slate-500">
                      {fmtDateTime(x.createdAt)} · {x.invoiceId ? t('đã vào hóa đơn') : x.voided ? t('đã bỏ') : t('chờ lập hóa đơn')}
                    </span>
                  </span>
                  <span className="flex items-center gap-2">
                    {fmtVnd(x.amount)}
                    {!x.invoiceId && !x.voided && can('invoice.create') && (
                      <Button size="xs" variant="ghost" onClick={() => void voidCharge(x.id)}>
                        {t('Bỏ')}
                      </Button>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Card title={t('Sổ tiền của hợp đồng')}>
        {c.ledger.length === 0 ? (
          <p className="text-sm text-slate-500">{t('Chưa có phiếu thu chi.')}</p>
        ) : (
          <table className="w-full text-sm">
            <tbody className="divide-y divide-slate-100">
              {c.ledger.map((p) => (
                <tr key={p.id}>
                  <td className="py-1.5">
                    {p.code} · {t(LEDGER_KIND_LABELS[p.kind] ?? p.kind)} · {t(METHOD_LABELS[p.method])}
                    <div className="text-xs text-slate-500">
                      {fmtDateTime(p.createdAt)} · {p.userName} {p.invoiceCode && `· ${p.invoiceCode}`} {p.note && `· ${p.note}`}
                    </div>
                  </td>
                  <td className="text-right">
                    <Amount v={p.kind === 'refund' || p.kind === 'deposit_out' ? -p.amount : p.amount} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      {inv && <InvoiceView id={inv} onClose={() => setInv(null)} />}
      {act === 'renew' && <RenewModal c={c} onClose={close} onDone={refresh} />}
      {act === 'rent' && <RentModal c={c} onClose={close} onDone={refresh} />}
      {act === 'terms' && <TermsModal c={c} onClose={close} onDone={refresh} />}
      {act === 'notice' && <NoticeModal c={c} onClose={close} onDone={refresh} />}
      {act === 'transfer' && <TransferModal c={c} onClose={close} onDone={refresh} />}
      {act === 'deposit' && <DepositModal c={c} onClose={close} onDone={refresh} />}
      {act === 'charge' && <ChargeModal c={c} onClose={close} onDone={refresh} />}
      {act === 'terminate' && <TerminateModal c={c} onClose={close} onDone={refresh} waterByPerson={waterByPerson} />}
      {act === 'cancel' && <CancelModal c={c} onClose={close} onDone={refresh} />}
      {act === 'occupant' && <OccupantModal c={c} onClose={close} onDone={refresh} />}
      {occ?.mode === 'leave' && <LeaveModal o={occ.o} onClose={() => setOcc(null)} onDone={refresh} />}
      {occ?.mode === 'notice' && <OccNoticeModal o={occ.o} onClose={() => setOcc(null)} onDone={refresh} />}
      {reading && <ReadingModal r={reading} onClose={() => setReading(null)} onDone={refresh} />}
    </div>
  );
}

const READING_TYPE: Record<ReadingDto['type'], string> = { open: 'Chỉ số đầu', monthly: 'Chốt tháng', close: 'Chỉ số cuối' };

type Sub = { c: ContractDto; onClose: () => void; onDone: () => unknown };

function RenewModal({ c, onClose, onDone }: Sub) {
  const [endDate, setEnd] = useState(c.endDate);
  const [reason, setReason] = useState(t('Gia hạn hợp đồng'));
  return (
    <ActionModal
      title={t('Gia hạn hợp đồng')}
      onClose={onClose}
      onSubmit={async () => {
        await api.post(`/contracts/${c.id}/renew`, { endDate, reason });
        toast(t('Đã gia hạn'));
        await onDone();
      }}
    >
      <Field label={t('Ngày hết hạn mới')}>
        <Input type="date" value={endDate} onChange={(e) => setEnd(e.target.value)} />
      </Field>
      <Field label={t('Lý do')}>
        <Input value={reason} onChange={(e) => setReason(e.target.value)} />
      </Field>
      <p className="text-xs text-slate-500">{t('Muốn đổi giá khi gia hạn thì dùng thêm Đổi giá thuê với ngày hiệu lực.')}</p>
    </ActionModal>
  );
}

function RentModal({ c, onClose, onDone }: Sub) {
  const [effectiveFrom, setFrom] = useState(dayIso());
  const [rent, setRent] = useState(c.rent);
  const [reason, setReason] = useState('');
  return (
    <ActionModal
      title={t('Đổi giá thuê')}
      onClose={onClose}
      onSubmit={async () => {
        await api.post(`/contracts/${c.id}/rent`, { effectiveFrom, rent, reason });
        toast(t('Đã đổi giá thuê'));
        await onDone();
      }}
    >
      <p className="text-sm text-slate-500">{t('Giá mới áp dụng từ ngày hiệu lực; các ngày trước vẫn tính giá cũ. Không đổi được cho khoảng tiền phòng đã lập hóa đơn.')}</p>
      <Field label={t('Hiệu lực từ ngày')}>
        <Input type="date" value={effectiveFrom} onChange={(e) => setFrom(e.target.value)} />
      </Field>
      <Field label={t('Giá thuê mới / tháng')}>
        <MoneyInput value={rent} onChange={setRent} />
      </Field>
      <Field label={t('Lý do')}>
        <Input value={reason} onChange={(e) => setReason(e.target.value)} />
      </Field>
    </ActionModal>
  );
}

function TermsModal({ c, onClose, onDone }: Sub) {
  const svc = useQuery({ queryKey: ['services'], queryFn: () => api.get<ServiceDto[]>('/services') });
  const [cycle, setCycle] = useState(c.cycleMonths);
  const [dueDays, setDue] = useState(c.dueDays);
  const [sel, setSel] = useState<Record<string, number>>(Object.fromEntries(c.services.map((s) => [s.serviceId, s.qty])));
  const [apply, setApply] = useState(false);
  const [reason, setReason] = useState('');
  return (
    <ActionModal
      title={t('Kỳ thu & dịch vụ')}
      onClose={onClose}
      onSubmit={async () => {
        await api.post(`/contracts/${c.id}/terms`, {
          cycleMonths: cycle,
          dueDays,
          services: Object.entries(sel).map(([serviceId, qty]) => ({ serviceId, qty })),
          applyCurrentTariffs: apply,
          reason,
        });
        toast(t('Đã lưu'));
        await onDone();
      }}
    >
      <div className="grid grid-cols-2 gap-2">
        <Field label={t('Kỳ thanh toán')}>
          <Select value={cycle} onChange={(e) => setCycle(Number(e.target.value))}>
            {CYCLES.map((n) => (
              <option key={n} value={n}>
                {t('{n} tháng/lần', { n })}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('Hạn trả (ngày)')}>
          <Input type="number" min={0} value={dueDays} onChange={(e) => setDue(Math.max(0, Math.round(Number(e.target.value))))} />
        </Field>
      </div>
      <div>
        <div className="mb-1 text-sm font-medium">{t('Dịch vụ')}</div>
        {svc.data?.filter((s) => s.active || sel[s.id]).map((s) => (
          <label key={s.id} className="flex items-center gap-2 py-0.5 text-sm">
            <input
              type="checkbox"
              checked={!!sel[s.id]}
              onChange={(e) => {
                const n = { ...sel };
                if (e.target.checked) n[s.id] = 1;
                else delete n[s.id];
                setSel(n);
              }}
            />
            <span className="flex-1">
              {s.name} · {fmtVnd(s.price)}
              {s.unit && `/${s.unit}`}
            </span>
            {s.chargeBy === 'qty' && sel[s.id] && (
              <Input className="w-20" type="number" min={1} value={sel[s.id]} onChange={(e) => setSel({ ...sel, [s.id]: Math.max(1, Math.round(Number(e.target.value))) })} />
            )}
          </label>
        ))}
      </div>
      <Toggle checked={apply} onChange={setApply} label={t('Áp biểu giá điện nước hiện hành cho hợp đồng này')} />
      <Field label={t('Lý do')}>
        <Input value={reason} onChange={(e) => setReason(e.target.value)} />
      </Field>
    </ActionModal>
  );
}

function NoticeModal({ c, onClose, onDone }: Sub) {
  const [date, setDate] = useState(c.plannedMoveOut ?? dayIso(30));
  const [reason, setReason] = useState('');
  const post = async (d: string | null) => {
    await api.post(`/contracts/${c.id}/move-out-notice`, { date: d, reason });
    toast(d ? t('Đã ghi nhận báo trả phòng') : t('Đã bỏ báo trả phòng'));
    await onDone();
  };
  return (
    <ActionModal title={t('Báo trả phòng')} onClose={onClose} onSubmit={() => post(date)} submitLabel={t('Ghi nhận')}>
      <p className="text-sm text-slate-500">{t('Người thuê báo trước ngày sẽ trả phòng. Phòng được nhận hợp đồng mới từ sau ngày này.')}</p>
      <Field label={t('Ngày dự kiến trả phòng')}>
        <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      </Field>
      <Field label={t('Ghi chú')}>
        <Input value={reason} onChange={(e) => setReason(e.target.value)} />
      </Field>
      {c.plannedMoveOut && (
        <Button
          variant="ghost"
          onClick={() =>
            void post(null)
              .then(onClose)
              .catch((e: unknown) => toast(errMsg(e), 'error'))
          }
        >
          {t('Bỏ báo trả phòng')}
        </Button>
      )}
    </ActionModal>
  );
}

function TransferModal({ c, onClose, onDone }: Sub) {
  const map = useQuery({ queryKey: ['map'], queryFn: () => api.get<RoomMapDto>('/map') });
  const rooms: (MapRoomDto & { label: string })[] = (map.data?.buildings ?? []).flatMap((b) => b.floors.flatMap((f) => f.rooms.filter((r) => r.status === 'vacant').map((r) => ({ ...r, label: `${b.name} · ${r.name}` }))));
  const [key] = useState(newKey);
  const [roomId, setRoom] = useState('');
  const [date, setDate] = useState(dayIso());
  const e0 = lastReading(c, 'electric')?.value ?? 0;
  const w0 = lastReading(c, 'water')?.value ?? 0;
  const byPerson = c.tariffs.water.mode === 'person';
  const [closeE, setCloseE] = useState(e0);
  const [closeW, setCloseW] = useState(w0);
  const [openE, setOpenE] = useState(0);
  const [openW, setOpenW] = useState(0);
  const [photos, setPhotos] = useState<string[]>([]);
  const [newRent, setNewRent] = useState<number | null>(null);
  const [reason, setReason] = useState('');
  const room = rooms.find((r) => r.id === roomId);
  return (
    <ActionModal
      title={t('Chuyển phòng')}
      onClose={onClose}
      wide
      disabled={!roomId}
      onSubmit={async () => {
        await api.post(`/contracts/${c.id}/transfer`, {
          clientKey: key,
          roomId,
          date,
          closeElectric: closeE,
          closeWater: byPerson ? null : closeW,
          openElectric: openE,
          openWater: byPerson ? null : openW,
          photoIds: photos,
          newRent,
          reason,
        });
        toast(t('Đã chuyển phòng'));
        await onDone();
      }}
    >
      <div className="grid gap-2 sm:grid-cols-2">
        <Field label={t('Phòng mới (đang trống)')}>
          <Select value={roomId} onChange={(e) => setRoom(e.target.value)}>
            <option value="">{t('Chọn phòng')}</option>
            {rooms.map((r) => (
              <option key={r.id} value={r.id}>
                {r.label} · {fmtVnd(r.rent)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('Ngày chuyển')}>
          <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label={t('Chỉ số điện cuối phòng cũ')} hint={t('Lần trước: {v}', { v: e0 })}>
          <Input type="number" min={0} value={closeE} onChange={(e) => setCloseE(Math.round(Number(e.target.value)))} />
        </Field>
        <Field label={t('Chỉ số điện đầu phòng mới')}>
          <Input type="number" min={0} value={openE} onChange={(e) => setOpenE(Math.round(Number(e.target.value)))} />
        </Field>
        {!byPerson && (
          <>
            <Field label={t('Chỉ số nước cuối phòng cũ')} hint={t('Lần trước: {v}', { v: w0 })}>
              <Input type="number" min={0} value={closeW} onChange={(e) => setCloseW(Math.round(Number(e.target.value)))} />
            </Field>
            <Field label={t('Chỉ số nước đầu phòng mới')}>
              <Input type="number" min={0} value={openW} onChange={(e) => setOpenW(Math.round(Number(e.target.value)))} />
            </Field>
          </>
        )}
      </div>
      <PhotoPicker value={photos} onChange={setPhotos} max={8} />
      <Toggle checked={newRent != null} onChange={(v) => setNewRent(v ? (room?.rent ?? c.rent) : null)} label={t('Đổi giá thuê theo phòng mới')} />
      {newRent != null && <MoneyInput value={newRent} onChange={setNewRent} />}
      <Field label={t('Lý do')}>
        <Input value={reason} onChange={(e) => setReason(e.target.value)} />
      </Field>
    </ActionModal>
  );
}

function DepositModal({ c, onClose, onDone }: Sub) {
  const [key] = useState(newKey);
  const [amount, setAmount] = useState(Math.max(0, c.deposit - c.depositHeld));
  const [method, setMethod] = useState<PayMethod>('cash');
  const [note, setNote] = useState('');
  return (
    <ActionModal
      title={t('Thu cọc')}
      onClose={onClose}
      submitLabel={t('Thu')}
      onSubmit={async () => {
        await api.post(`/contracts/${c.id}/deposit`, { clientKey: key, method, amount, note });
        toast(t('Đã thu cọc'));
        await onDone();
      }}
    >
      <div className="text-sm text-slate-500">
        {t('Cọc theo hợp đồng')}: {fmtVnd(c.deposit)} · {t('đang giữ')}: {fmtVnd(c.depositHeld)}
      </div>
      <Field label={t('Số tiền')}>
        <MoneyInput value={amount} onChange={setAmount} autoFocus />
      </Field>
      <Field label={t('Hình thức')}>
        <MethodSelect value={method} onChange={setMethod} />
      </Field>
      <Field label={t('Ghi chú')}>
        <Input value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
    </ActionModal>
  );
}

function ChargeModal({ c, onClose, onDone }: Sub) {
  const [key] = useState(newKey);
  const [kind, setKind] = useState<'charge' | 'damage'>('charge');
  const [name, setName] = useState('');
  const [amount, setAmount] = useState(0);
  const [note, setNote] = useState('');
  return (
    <ActionModal
      title={t('Thêm khoản phát sinh')}
      onClose={onClose}
      onSubmit={async () => {
        await api.post(`/contracts/${c.id}/charges`, { clientKey: key, kind, name, amount, note });
        toast(t('Đã thêm, sẽ vào hóa đơn kỳ tới'));
        await onDone();
      }}
    >
      <Field label={t('Loại')}>
        <Select value={kind} onChange={(e) => setKind(e.target.value as 'charge' | 'damage')}>
          <option value="charge">{t('Phát sinh')}</option>
          <option value="damage">{t('Hư hỏng')}</option>
        </Select>
      </Field>
      <Field label={t('Nội dung')}>
        <Input value={name} onChange={(e) => setName(e.target.value)} autoFocus />
      </Field>
      <Field label={t('Số tiền')}>
        <MoneyInput value={amount} onChange={setAmount} />
      </Field>
      <Field label={t('Ghi chú')}>
        <Input value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
    </ActionModal>
  );
}

function TerminateModal({ c, onClose, onDone, waterByPerson }: Sub & { waterByPerson: boolean }) {
  const [key] = useState(newKey);
  const [date, setDate] = useState(c.plannedMoveOut && c.plannedMoveOut <= dayIso() ? c.plannedMoveOut : dayIso());
  const e0 = lastReading(c, 'electric')?.value ?? 0;
  const w0 = lastReading(c, 'water')?.value ?? 0;
  const [closeE, setCloseE] = useState(e0);
  const [closeW, setCloseW] = useState(w0);
  const [photos, setPhotos] = useState<string[]>([]);
  const [damages, setDamages] = useState<{ name: string; amount: number }[]>([]);
  const [refundUnused, setRefundUnused] = useState(true);
  const [payAmount, setPayAmount] = useState(0);
  const [payMethod, setPayMethod] = useState<PayMethod>('cash');
  const [refundMethod, setRefundMethod] = useState<PayMethod>('cash');
  const [allowDebt, setAllowDebt] = useState(false);
  const [debtReason, setDebtReason] = useState('');
  const [note, setNote] = useState('');
  const [preview, setPreview] = useState<SettlementDto | null>(null);
  const body = () => ({
    clientKey: key,
    date,
    closeElectric: closeE,
    closeWater: waterByPerson ? null : closeW,
    photoIds: photos,
    damages: damages.filter((d) => d.name && d.amount > 0),
    refundUnusedRent: refundUnused,
    payments: payAmount > 0 ? [{ method: payMethod, amount: payAmount }] : [],
    refundMethod,
    allowDebt,
    debtReason,
    note,
  });
  const doPreview = async () => {
    try {
      const s = await api.post<SettlementDto>(`/contracts/${c.id}/terminate/preview`, body());
      setPreview(s);
      if (s.net > 0 && payAmount === 0) setPayAmount(s.net);
    } catch (e) {
      toast(errMsg(e), 'error');
    }
  };
  return (
    <ActionModal
      title={t('Thanh lý hợp đồng {code}', { code: c.code })}
      onClose={onClose}
      wide
      submitLabel={t('Thanh lý')}
      danger
      disabled={!preview}
      onSubmit={async () => {
        await api.post(`/contracts/${c.id}/terminate`, body());
        toast(t('Đã thanh lý hợp đồng'));
        await onDone();
      }}
    >
      <div className="grid gap-2 sm:grid-cols-3">
        <Field label={t('Ngày trả phòng')}>
          <Input type="date" value={date} onChange={(e) => (setDate(e.target.value), setPreview(null))} />
        </Field>
        <Field label={t('Chỉ số điện cuối')} hint={t('Lần trước: {v}', { v: e0 })}>
          <Input type="number" min={0} value={closeE} onChange={(e) => (setCloseE(Math.round(Number(e.target.value))), setPreview(null))} />
        </Field>
        {!waterByPerson && (
          <Field label={t('Chỉ số nước cuối')} hint={t('Lần trước: {v}', { v: w0 })}>
            <Input type="number" min={0} value={closeW} onChange={(e) => (setCloseW(Math.round(Number(e.target.value))), setPreview(null))} />
          </Field>
        )}
      </div>
      <PhotoPicker value={photos} onChange={setPhotos} />
      <div>
        <div className="mb-1 flex items-center justify-between text-sm font-medium">
          {t('Hư hỏng trừ cọc')}
          <Button size="xs" variant="outline" onClick={() => (setDamages([...damages, { name: '', amount: 0 }]), setPreview(null))}>
            {t('Thêm')}
          </Button>
        </div>
        {damages.map((d, i) => (
          <div key={i} className="mb-1 flex gap-2">
            <Input placeholder={t('Nội dung')} value={d.name} onChange={(e) => (setDamages(damages.map((x, k) => (k === i ? { ...x, name: e.target.value } : x))), setPreview(null))} />
            <div className="w-40">
              <MoneyInput value={d.amount} onChange={(v) => (setDamages(damages.map((x, k) => (k === i ? { ...x, amount: v } : x))), setPreview(null))} />
            </div>
            <Button size="xs" variant="ghost" onClick={() => (setDamages(damages.filter((_, k) => k !== i)), setPreview(null))}>
              {t('Bỏ')}
            </Button>
          </div>
        ))}
      </div>
      <Toggle checked={refundUnused} onChange={(v) => (setRefundUnused(v), setPreview(null))} label={t('Trả lại tiền phòng đã thu cho những ngày sau ngày trả phòng')} />
      <Button variant="outline" onClick={() => void doPreview()}>
        {t('Xem trước quyết toán')}
      </Button>
      {preview && (
        <div className="space-y-1 rounded-lg border border-slate-200 p-3 text-sm">
          {preview.finalInvoice?.lines.map((l, i) => (
            <div key={i} className="flex justify-between">
              <span>
                {l.name} {l.detail && <span className="text-xs text-slate-500">· {l.detail}</span>}
              </span>
              <Amount v={l.amount} />
            </div>
          ))}
          <div className="flex justify-between border-t border-slate-100 pt-1">
            <span>{t('Hóa đơn thanh lý')}</span>
            <Amount v={preview.finalInvoice?.total ?? 0} strong />
          </div>
          <div className="flex justify-between">
            <span>{t('Nợ các hóa đơn trước')}</span>
            <Amount v={preview.previousDebt} />
          </div>
          <div className="flex justify-between">
            <span>{t('Cọc đang giữ')}</span>
            <Amount v={preview.depositHeld} />
          </div>
          <div className="flex justify-between">
            <span>{t('Cọc cấn trừ')}</span>
            <Amount v={-preview.depositApplied} />
          </div>
          <div className="flex justify-between border-t border-slate-100 pt-1 text-base font-semibold">
            <span>{preview.net >= 0 ? t('Người thuê còn phải trả') : t('Trả lại người thuê')}</span>
            <span>{fmtVnd(Math.abs(preview.net))}</span>
          </div>
        </div>
      )}
      {preview && preview.net > 0 && (
        <div className="grid gap-2 sm:grid-cols-2">
          <Field label={t('Thu thêm')}>
            <MoneyInput value={payAmount} onChange={setPayAmount} />
          </Field>
          <Field label={t('Hình thức')}>
            <MethodSelect value={payMethod} onChange={setPayMethod} />
          </Field>
          {payAmount < preview.net && (
            <>
              <Toggle checked={allowDebt} onChange={setAllowDebt} label={t('Cho nợ phần còn lại')} />
              {allowDebt && <Input placeholder={t('Lý do cho nợ')} value={debtReason} onChange={(e) => setDebtReason(e.target.value)} />}
            </>
          )}
        </div>
      )}
      {preview && preview.net < 0 && (
        <Field label={t('Hình thức trả lại')}>
          <MethodSelect value={refundMethod} onChange={setRefundMethod} />
        </Field>
      )}
      <Field label={t('Ghi chú')}>
        <Input value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
    </ActionModal>
  );
}

function CancelModal({ c, onClose, onDone }: Sub) {
  const [reason, setReason] = useState('');
  const [refundAmount, setRefund] = useState(c.depositHeld);
  const [refundMethod, setMethod] = useState<PayMethod>('cash');
  return (
    <ActionModal
      title={t('Hủy hợp đồng {code}', { code: c.code })}
      onClose={onClose}
      danger
      submitLabel={t('Hủy hợp đồng')}
      onSubmit={async () => {
        await api.post(`/contracts/${c.id}/cancel`, { reason, refundAmount, refundMethod });
        toast(t('Đã hủy hợp đồng'));
        await onDone();
      }}
    >
      <p className="text-sm text-slate-500">{t('Chỉ hủy được khi người thuê chưa vào ở. Phần cọc không hoàn lại thành phí hủy hợp đồng.')}</p>
      <Field label={t('Hoàn lại cọc')} hint={t('Cọc đang giữ: {v}', { v: fmtVnd(c.depositHeld) })}>
        <MoneyInput value={refundAmount} onChange={(v) => setRefund(Math.min(v, c.depositHeld))} />
      </Field>
      <Field label={t('Hình thức')}>
        <MethodSelect value={refundMethod} onChange={setMethod} />
      </Field>
      <Field label={t('Lý do')}>
        <Input value={reason} onChange={(e) => setReason(e.target.value)} autoFocus />
      </Field>
    </ActionModal>
  );
}

function OccupantModal({ c, onClose, onDone }: Sub) {
  const [person, setPerson] = useState<Person>(emptyPerson);
  const [fromDate, setFrom] = useState(dayIso());
  return (
    <ActionModal
      title={t('Thêm người ở')}
      onClose={onClose}
      wide
      onSubmit={async () => {
        await api.post(`/contracts/${c.id}/occupants`, { person, fromDate });
        toast(t('Đã thêm người ở'));
        await onDone();
      }}
    >
      <PersonFields value={person} onChange={setPerson} title={t('Người ở cùng')} />
      <Field label={t('Ở từ ngày')}>
        <Input type="date" value={fromDate} onChange={(e) => setFrom(e.target.value)} />
      </Field>
    </ActionModal>
  );
}

type OSub = { o: OccupantDto; onClose: () => void; onDone: () => unknown };

function LeaveModal({ o, onClose, onDone }: OSub) {
  const [toDate, setTo] = useState(dayIso());
  const [reason, setReason] = useState('');
  return (
    <ActionModal
      title={t('{name} rời đi', { name: o.fullName })}
      onClose={onClose}
      onSubmit={async () => {
        await api.post(`/occupants/${o.id}/leave`, { toDate, reason });
        toast(t('Đã ghi nhận'));
        await onDone();
      }}
    >
      <Field label={t('Ngày rời đi')}>
        <Input type="date" value={toDate} onChange={(e) => setTo(e.target.value)} />
      </Field>
      <Field label={t('Lý do')}>
        <Input value={reason} onChange={(e) => setReason(e.target.value)} />
      </Field>
    </ActionModal>
  );
}

function OccNoticeModal({ o, onClose, onDone }: OSub) {
  const [recorded, setRecorded] = useState(o.noticeStatus === 'recorded');
  const [date, setDate] = useState(o.noticeDate || dayIso());
  const [note, setNote] = useState(o.noticeNote);
  return (
    <ActionModal
      title={t('Tạm trú: {name}', { name: o.fullName })}
      onClose={onClose}
      onSubmit={async () => {
        await api.post(`/occupants/${o.id}/notice`, { status: recorded ? 'recorded' : 'none', date: recorded ? date : '', note });
        toast(t('Đã lưu'));
        await onDone();
      }}
    >
      <p className="rounded bg-amber-50 p-2 text-sm text-amber-800">
        {t('Phần mềm chỉ ghi nhận để chủ nhà theo dõi. Việc thông báo lưu trú vẫn thực hiện với Công an cấp xã hoặc qua ứng dụng VNeID / Cổng dịch vụ công theo quy định.')}
      </p>
      <Toggle checked={recorded} onChange={setRecorded} label={t('Đã thông báo lưu trú')} />
      {recorded && (
        <Field label={t('Ngày thông báo')}>
          <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
      )}
      <Field label={t('Ghi chú')}>
        <Input value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
    </ActionModal>
  );
}

function ReadingModal({ r, onClose, onDone }: { r: ReadingDto; onClose: () => void; onDone: () => unknown }) {
  const [value, setValue] = useState(r.value);
  const [reason, setReason] = useState('');
  return (
    <ActionModal
      title={t('Sửa chỉ số')}
      onClose={onClose}
      onSubmit={async () => {
        await api.put(`/readings/${r.id}`, { value, reason });
        toast(t('Đã sửa chỉ số'));
        await onDone();
      }}
    >
      <Field label={`${r.kind === 'electric' ? t('Điện') : t('Nước')} · ${fmtDate(r.readOn)}`}>
        <Input type="number" min={0} value={value} onChange={(e) => setValue(Math.round(Number(e.target.value)))} autoFocus />
      </Field>
      <Field label={t('Lý do')}>
        <Input value={reason} onChange={(e) => setReason(e.target.value)} />
      </Field>
    </ActionModal>
  );
}
