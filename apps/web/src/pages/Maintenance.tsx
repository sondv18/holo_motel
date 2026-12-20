// SPDX-License-Identifier: GPL-3.0-or-later
// Báo hỏng / bảo trì: phiếu theo phòng, trạng thái, chi phí; có thể tính chi phí cho người thuê
// (thành khoản phát sinh vào hóa đơn kỳ tới).
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { TICKET_STATUSES, TICKET_STATUS_LABELS, type RoomMapDto, type TicketDto, type TicketStatus } from '@motel/shared';
import { api } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { fmtDateTime, fmtVnd } from '../lib/format.ts';
import { toast, useApp } from '../lib/store.ts';
import { Badge, Button, Card, Empty, Field, Input, Loading, PageHeader, Select, Textarea } from '../components/ui.tsx';
import { ActionModal, MoneyInput, Toggle } from '../components/Kit.tsx';
import { canChargeTenant } from '../lib/motel.ts';

const COLOR: Record<TicketStatus, string> = { open: 'amber', doing: 'blue', done: 'emerald', cancelled: 'slate' };

export default function Maintenance() {
  const can = useApp((s) => s.can);
  const qc = useQueryClient();
  const [status, setStatus] = useState('active');
  const [edit, setEdit] = useState<TicketDto | 'new' | null>(null);
  const list = useQuery({ queryKey: ['tickets', status], queryFn: () => api.get<TicketDto[]>(`/tickets${status ? `?status=${status}` : ''}`) });
  return (
    <div className="space-y-4">
      <PageHeader
        title={t('Bảo trì')}
        actions={
          can('maintenance.update') && (
            <Button data-tour="maint-new" onClick={() => setEdit('new')}>
              <Plus size={16} /> {t('Báo hỏng')}
            </Button>
          )
        }
      />
      <Select data-tour="maint-filter" className="max-w-60" value={status} onChange={(e) => setStatus(e.target.value)}>
        <option value="active">{t('Chưa xong')}</option>
        <option value="">{t('Tất cả')}</option>
        {TICKET_STATUSES.map((s) => (
          <option key={s} value={s}>
            {t(TICKET_STATUS_LABELS[s])}
          </option>
        ))}
      </Select>
      {list.isLoading ? (
        <Loading />
      ) : !list.data?.length ? (
        <Empty title={t('Không có phiếu bảo trì')} />
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {list.data.map((x) => (
            <Card key={x.id}>
              <button type="button" className="w-full text-left" onClick={() => can('maintenance.update') && setEdit(x)}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-semibold">{x.title}</div>
                    <div className="text-xs text-slate-500">
                      {t('Phòng')} {x.roomName} · {x.buildingName}
                    </div>
                  </div>
                  <Badge color={COLOR[x.status]}>{t(TICKET_STATUS_LABELS[x.status])}</Badge>
                </div>
                {x.note && <p className="mt-1 text-sm text-slate-600">{x.note}</p>}
                <div className="mt-2 text-xs text-slate-500">
                  {fmtDateTime(x.createdAt)} · {x.userName}
                  {x.cost > 0 && ` · ${fmtVnd(x.cost)}`}
                  {x.chargedContractId && ` · ${t('đã tính cho người thuê')}`}
                </div>
              </button>
            </Card>
          ))}
        </div>
      )}
      {edit && <TicketModal x={edit === 'new' ? null : edit} onClose={() => setEdit(null)} onDone={() => qc.invalidateQueries()} />}
    </div>
  );
}

function TicketModal({ x, onClose, onDone }: { x: TicketDto | null; onClose: () => void; onDone: () => unknown }) {
  const can = useApp((s) => s.can);
  const map = useQuery({ queryKey: ['map'], queryFn: () => api.get<RoomMapDto>('/map') });
  const rooms = (map.data?.buildings ?? []).flatMap((b) => b.floors.flatMap((f) => f.rooms.map((r) => ({ id: r.id, label: `${b.name} · ${r.name}`, rented: !!r.contract }))));
  const [roomId, setRoom] = useState(x?.roomId ?? '');
  const [title, setTitle] = useState(x?.title ?? '');
  const [note, setNote] = useState(x?.note ?? '');
  const [status, setStatus] = useState<TicketStatus>(x?.status ?? 'open');
  const [cost, setCost] = useState(x?.cost ?? 0);
  const [chargeTenant, setCharge] = useState(false);
  const room = rooms.find((r) => r.id === roomId);
  const showCharge = canChargeTenant({ rented: !!room?.rented, charged: !!x?.chargedContractId, cost, canInvoice: can('invoice.create') });
  return (
    <ActionModal
      title={x ? t('Phiếu bảo trì') : t('Báo hỏng')}
      onClose={onClose}
      disabled={!roomId}
      onSubmit={async () => {
        const body = { roomId, title, note, status, cost, chargeTenant: showCharge && chargeTenant };
        if (x) await api.put(`/tickets/${x.id}`, body);
        else await api.post('/tickets', body);
        toast(t('Đã lưu'));
        await onDone();
      }}
    >
      <Field label={t('Phòng')}>
        <Select value={roomId} onChange={(e) => setRoom(e.target.value)} disabled={!!x}>
          <option value="">{t('Chọn phòng')}</option>
          {rooms.map((r) => (
            <option key={r.id} value={r.id}>
              {r.label}
            </option>
          ))}
        </Select>
      </Field>
      <Field label={t('Nội dung')}>
        <Input value={title} onChange={(e) => setTitle(e.target.value)} autoFocus />
      </Field>
      <Field label={t('Ghi chú')}>
        <Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label={t('Trạng thái')}>
          <Select value={status} onChange={(e) => setStatus(e.target.value as TicketStatus)}>
            {TICKET_STATUSES.map((s) => (
              <option key={s} value={s}>
                {t(TICKET_STATUS_LABELS[s])}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('Chi phí')}>
          <MoneyInput value={cost} onChange={setCost} />
        </Field>
      </div>
      {showCharge && <Toggle checked={chargeTenant} onChange={setCharge} label={t('Tính chi phí này cho người thuê (vào hóa đơn kỳ tới)')} />}
    </ActionModal>
  );
}
