// SPDX-License-Identifier: GPL-3.0-or-later
// Sơ đồ phòng theo tòa / tầng: trạng thái suy ra (trống, sắp vào, đang thuê, sắp hết hạn, báo trả, bảo trì),
// số tiền còn nợ, lập hợp đồng cho phòng trống, mở hợp đồng đang ở.
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Users, Wrench } from 'lucide-react';
import type { MapRoomDto, RoomMapDto, RoomStatus } from '@motel/shared';
import { api } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { fmtDate, fmtVnd } from '../lib/format.ts';
import { useApp } from '../lib/store.ts';
import { ROOM_STATUS } from '../lib/motel.ts';
import { Button, Empty, Loading, Modal, PageHeader, Tabs, cx } from '../components/ui.tsx';
import { ContractForm } from '../components/ContractForm.tsx';
import { RoomMaintModal } from '../components/Kit.tsx';

export default function RoomMap() {
  const nav = useNavigate();
  const can = useApp((s) => s.can);
  const qc = useQueryClient();
  const [maint, setMaint] = useState<MapRoomDto | null>(null);
  const q = useQuery({ queryKey: ['map'], queryFn: () => api.get<RoomMapDto>('/map'), refetchInterval: 60_000 });
  const [building, setBuilding] = useState('all');
  const [filter, setFilter] = useState<RoomStatus | ''>('');
  const [picked, setPicked] = useState<MapRoomDto | null>(null);
  const [form, setForm] = useState<{ roomId?: string } | null>(null);

  const click = (r: MapRoomDto) => {
    if (r.contract) return nav(`/contracts/${r.contract.id}`);
    setPicked(r);
  };
  const d = q.data;
  return (
    <div className="space-y-5">
      <PageHeader
        title={t('Sơ đồ phòng')}
        subtitle={<Legend counts={d?.counts ?? null} value={filter} onChange={setFilter} />}
        actions={
          can('contract.create') && (
            <Button data-tour="map-new-contract" onClick={() => setForm({})}>
              <Plus size={16} /> {t('Lập hợp đồng')}
            </Button>
          )
        }
      />
      {/* Khung data-tour "map-rooms" luôn có, kể cả lúc đang tải: bấm ❓ khi dữ liệu chưa về không bỏ nhầm bước */}
      <div data-tour="map-rooms" className="space-y-3">
      {!d ? (
        <Loading />
      ) : d.buildings.length === 0 ? (
        <Empty title={t('Chưa có phòng')}>{t('Vào Nhà & phòng để khai báo tòa, tầng và phòng, hoặc tạo dữ liệu mẫu ở Cài đặt.')}</Empty>
      ) : (
        <>
          {d.buildings.length > 1 && (
            <Tabs
              value={d.buildings.some((b) => b.id === building) ? building : 'all'}
              onChange={setBuilding}
              items={[{ id: 'all', label: t('Tất cả') }, ...d.buildings.map((b) => ({ id: b.id, label: b.name }))]}
            />
          )}
          {d.buildings
            .filter((b) => building === 'all' || b.id === building)
            .map((b) => (
              <div key={b.id} className="space-y-3">
                {d.buildings.length > 1 && <h2 className="text-lg font-semibold text-slate-800">{b.name}</h2>}
                {b.floors.map((f) => {
                  const rooms = f.rooms.filter((r) => !filter || r.status === filter);
                  if (!rooms.length) return null;
                  return (
                    <div key={f.id}>
                      <div className="mb-2 text-sm font-semibold text-slate-500">{f.name}</div>
                      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6">
                        {rooms.map((r) => (
                          <RoomCard key={r.id} r={r} onClick={() => click(r)} />
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            ))}
        </>
      )}
      </div>
      {picked && (
        <Modal open onClose={() => setPicked(null)} title={t('Phòng {name}', { name: picked.name })}>
          <div className="space-y-3 text-sm">
            <div>
              {t(ROOM_STATUS[picked.status].label)} · {picked.area} m² · {fmtVnd(picked.rent)}/{t('tháng')} · {t('tối đa {n} người', { n: picked.maxPeople })}
            </div>
            {picked.maintenance && <div className="rounded bg-slate-100 p-2">{t('Bảo trì')}: {picked.maintenanceNote}</div>}
            {picked.upcoming && (
              <button className="block w-full rounded-lg border border-sky-200 bg-sky-50 p-3 text-left hover:border-sky-400" onClick={() => nav(`/contracts/${picked.upcoming!.id}`)}>
                {t('Sắp vào ở')}: <b>{picked.upcoming.tenantName}</b> · {fmtDate(picked.upcoming.startDate)} ({picked.upcoming.code})
              </button>
            )}
            {picked.vacantSince && <div className="text-slate-500">{t('Trống từ {d}', { d: fmtDate(picked.vacantSince) })}</div>}
            {can('contract.create') && !picked.maintenance && (
              <Button
                onClick={() => {
                  setForm({ roomId: picked.id });
                  setPicked(null);
                }}
              >
                <Plus size={16} /> {t('Lập hợp đồng cho phòng này')}
              </Button>
            )}
            {/* Nhân viên vận hành có quyền bảo trì nhưng không vào màn Nhà & phòng: đánh dấu ngay ở đây */}
            {can('maintenance.update') && (
              <Button
                variant="outline"
                onClick={() => {
                  setMaint(picked);
                  setPicked(null);
                }}
              >
                <Wrench size={16} /> {picked.maintenance ? t('Kết thúc bảo trì') : t('Đánh dấu bảo trì')}
              </Button>
            )}
          </div>
        </Modal>
      )}
      {maint && <RoomMaintModal v={maint} onClose={() => setMaint(null)} onDone={() => qc.invalidateQueries({ queryKey: ['map'] })} />}
      {form && <ContractForm roomId={form.roomId} onClose={() => setForm(null)} />}
    </div>
  );
}

function RoomCard({ r, onClick }: { r: MapRoomDto; onClick: () => void }) {
  const s = ROOM_STATUS[r.status];
  return (
    <button onClick={onClick} className={cx('flex min-h-28 flex-col rounded-xl border-2 p-3 text-left transition-colors', s.box)}>
      <div className="flex items-center justify-between">
        <span className="text-lg font-bold text-slate-900">{r.name}</span>
        <span className="flex items-center gap-1 text-[11px] font-semibold text-slate-600">
          <span className={cx('h-2 w-2 rounded-full', s.dot)} />
          {t(s.label)}
        </span>
      </div>
      {r.contract ? (
        <div className="mt-1 space-y-0.5 text-xs text-slate-700">
          <div className="truncate font-semibold">{r.contract.tenantName}</div>
          <div className="flex items-center gap-1 text-slate-500">
            <Users size={12} /> {r.contract.people} · {t('hết hạn')} {fmtDate(r.contract.endDate)}
          </div>
          {r.contract.plannedMoveOut && <div className="text-violet-700">{t('Trả phòng')} {fmtDate(r.contract.plannedMoveOut)}</div>}
          {r.contract.debt > 0 && <div className={cx('font-semibold tabular-nums', r.contract.overdue > 0 ? 'text-red-600' : 'text-amber-700')}>{t('Nợ')} {fmtVnd(r.contract.debt)}</div>}
        </div>
      ) : (
        <div className="mt-1 space-y-0.5 text-xs text-slate-600">
          <div className="tabular-nums">{fmtVnd(r.rent)}</div>
          <div className="text-slate-500">
            {r.area} m² · {t('tối đa {n} người', { n: r.maxPeople })}
          </div>
          {r.upcoming && <div className="truncate text-sky-700">{r.upcoming.tenantName} · {fmtDate(r.upcoming.startDate)}</div>}
          {r.maintenance && <div className="truncate">{r.maintenanceNote}</div>}
        </div>
      )}
    </button>
  );
}

// Chú thích luôn vẽ (kể cả lúc đang tải, chưa có số) để bước hướng dẫn "map-legend" có từ lúc vào màn
function Legend({ counts, value, onChange }: { counts: Record<RoomStatus, number> | null; value: RoomStatus | ''; onChange: (v: RoomStatus | '') => void }) {
  return (
    <div data-tour="map-legend" className="flex flex-wrap gap-2">
      {(Object.keys(ROOM_STATUS) as RoomStatus[]).map((k) => (
        <button
          key={k}
          onClick={() => onChange(value === k ? '' : k)}
          className={cx('flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs', value === k ? 'border-brand-500 bg-brand-50 text-brand-800' : 'border-slate-200 bg-white text-slate-600')}
        >
          <span className={cx('h-2 w-2 rounded-full', ROOM_STATUS[k].dot)} />
          {t(ROOM_STATUS[k].label)} {counts && <b className="tabular-nums">{counts[k]}</b>}
        </button>
      ))}
    </div>
  );
}
