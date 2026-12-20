// SPDX-License-Identifier: GPL-3.0-or-later
// Danh sách hợp đồng: tìm không dấu (tên, SĐT, số giấy tờ, phòng, mã), lọc trạng thái / tòa, xuất Excel.
import { useState } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Download, Plus } from 'lucide-react';
import { CONTRACT_PHASE_LABELS, type BuildingDto, type ContractListItemDto } from '@motel/shared';
import { api, download, errMsg } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { fmtDate, fmtVnd } from '../lib/format.ts';
import { toast, useApp } from '../lib/store.ts';
import { PHASE_COLOR } from '../lib/motel.ts';
import { Badge, Button, Empty, Input, Loading, PageHeader, Select } from '../components/ui.tsx';
import { ContractForm } from '../components/ContractForm.tsx';

const FILTERS = [
  ['', 'Tất cả'],
  ['active', 'Còn hiệu lực'],
  ['upcoming', 'Sắp vào ở'],
  ['expiring', 'Sắp / quá hạn hợp đồng'],
  ['debt', 'Còn nợ'],
  ['ended', 'Đã thanh lý'],
  ['cancelled', 'Đã hủy'],
] as const;

export default function Contracts() {
  const can = useApp((s) => s.can);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('active');
  const [building, setBuilding] = useState('');
  const [form, setForm] = useState(false);
  const buildings = useQuery({ queryKey: ['buildings'], queryFn: () => api.get<BuildingDto[]>('/buildings') });
  const params = new URLSearchParams({ ...(q ? { q } : {}), ...(status ? { status } : {}), ...(building ? { buildingId: building } : {}) });
  const list = useQuery({ queryKey: ['contracts', params.toString()], queryFn: () => api.get<ContractListItemDto[]>(`/contracts?${params}`) });
  const exportCsv = () => download('/contracts/export', 'hop-dong.csv').catch((e) => toast(errMsg(e), 'error'));
  return (
    <div className="space-y-4">
      <PageHeader
        title={t('Hợp đồng')}
        actions={
          <>
            {can('report.view') && (
              <Button data-tour="contracts-export" variant="outline" onClick={() => void exportCsv()}>
                <Download size={16} /> {t('Xuất Excel')}
              </Button>
            )}
            {can('contract.create') && (
              <Button onClick={() => setForm(true)}>
                <Plus size={16} /> {t('Lập hợp đồng')}
              </Button>
            )}
          </>
        }
      />
      <div data-tour="contracts-filter" className="flex flex-wrap gap-2">
        <Input className="max-w-xs" placeholder={t('Tìm tên, SĐT, số giấy tờ, phòng, mã…')} value={q} onChange={(e) => setQ(e.target.value)} />
        <Select className="max-w-60" value={status} onChange={(e) => setStatus(e.target.value)}>
          {FILTERS.map(([v, l]) => (
            <option key={v} value={v}>
              {t(l)}
            </option>
          ))}
        </Select>
        {(buildings.data?.length ?? 0) > 1 && (
          <Select className="max-w-60" value={building} onChange={(e) => setBuilding(e.target.value)}>
            <option value="">{t('Mọi tòa')}</option>
            {buildings.data!.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </Select>
        )}
      </div>
      {/* Khung data-tour luôn có, kể cả lúc đang tải: bấm ❓ khi dữ liệu chưa về không bỏ nhầm bước */}
      <div data-tour="contracts-list">
      {!list.data ? (
        <Loading />
      ) : list.data.length === 0 ? (
        <Empty title={t('Không có hợp đồng')} />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs text-slate-500">
              <tr>
                <th className="px-3 py-2">{t('Phòng')}</th>
                <th className="px-3 py-2">{t('Người thuê')}</th>
                <th className="px-3 py-2">{t('Thời hạn')}</th>
                <th className="px-3 py-2 text-right">{t('Giá thuê')}</th>
                <th className="px-3 py-2 text-right">{t('Cọc giữ')}</th>
                <th className="px-3 py-2 text-right">{t('Còn nợ')}</th>
                <th className="px-3 py-2">{t('Trạng thái')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {list.data.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50">
                  <td className="px-3 py-2">
                    <Link to={`/contracts/${c.id}`} className="font-semibold text-brand-700 hover:underline">
                      {c.roomName}
                    </Link>
                    <div className="text-xs text-slate-500">
                      {c.buildingName} · {c.code}
                    </div>
                  </td>
                  <td className="px-3 py-2">
                    {c.tenantName}
                    <div className="text-xs text-slate-500">
                      {c.tenantPhone} · {t('{n} người', { n: c.people })}
                    </div>
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    {fmtDate(c.startDate)} → {fmtDate(c.moveOutDate ?? c.endDate)}
                    {c.plannedMoveOut && <div className="text-xs text-violet-700">{t('Báo trả phòng')} {fmtDate(c.plannedMoveOut)}</div>}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">{fmtVnd(c.rent)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{fmtVnd(c.depositHeld)}</td>
                  <td className={`px-3 py-2 text-right tabular-nums ${c.debt > 0 ? 'font-semibold text-red-600' : 'text-slate-400'}`}>{fmtVnd(c.debt)}</td>
                  <td className="px-3 py-2">
                    <Badge color={PHASE_COLOR[c.phase]}>{t(CONTRACT_PHASE_LABELS[c.phase])}</Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      </div>
      {form && <ContractForm onClose={() => setForm(false)} />}
    </div>
  );
}
