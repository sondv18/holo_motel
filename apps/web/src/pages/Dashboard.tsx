// SPDX-License-Identifier: GPL-3.0-or-later
// Tổng quan: lấp đầy, tiền tháng này, công nợ, việc cần làm (chốt chỉ số, lập hóa đơn, nhắc nợ, hợp đồng sắp hết hạn).
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { CONTRACT_PHASE_LABELS, type DashboardDto } from '@motel/shared';
import { api } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { fmtDate, fmtVnd } from '../lib/format.ts';
import { PHASE_COLOR, fmtMonth } from '../lib/motel.ts';
import { Badge, Card, Loading, PageHeader } from '../components/ui.tsx';
import { InvoiceView } from '../components/InvoiceView.tsx';
import { OnboardingChecklist } from '../onboarding/index.ts';

function Tile({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: 'red' | 'amber' }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="text-xs text-slate-500">{label}</div>
      <div className={`mt-1 text-2xl font-semibold tabular-nums ${tone === 'red' ? 'text-red-600' : tone === 'amber' ? 'text-amber-600' : ''}`}>{value}</div>
      {sub && <div className="mt-0.5 text-xs text-slate-500">{sub}</div>}
    </div>
  );
}

export default function Dashboard() {
  const q = useQuery({ queryKey: ['dashboard'], queryFn: () => api.get<DashboardDto>('/dashboard'), refetchInterval: 60_000 });
  const [inv, setInv] = useState<string | null>(null);
  const d = q.data;
  // Lúc đang tải vẫn vẽ tiêu đề, checklist và các khung data-tour: bấm ❓ khi dữ liệu chưa về không bỏ nhầm bước
  if (!d)
    return (
      <div className="space-y-4">
        <div data-tour="dash-head">
          <PageHeader title={t('Tổng quan')} />
        </div>
        <OnboardingChecklist />
        <div data-tour="dash-stats">
          <Loading />
        </div>
        <div data-tour="dash-todo" className="h-24" />
      </div>
    );
  const todo: { to: string; text: string }[] = [];
  if (d.missingReadings > 0) todo.push({ to: '/meters', text: t('{n} phòng chưa chốt chỉ số điện nước kỳ {p}', { n: d.missingReadings, p: fmtMonth(d.period) }) });
  if (d.invoicesMissing > 0) todo.push({ to: '/invoices', text: t('{n} hợp đồng chưa có hóa đơn kỳ {p}', { n: d.invoicesMissing, p: fmtMonth(d.period) }) });
  if (d.overdueInvoices.length > 0) todo.push({ to: '/invoices', text: t('{n} hóa đơn quá hạn cần nhắc', { n: d.overdueInvoices.length }) });
  if (d.expiring.length > 0) todo.push({ to: '/contracts', text: t('{n} hợp đồng sắp hoặc đã hết hạn', { n: d.expiring.length }) });
  if (d.openTickets > 0) todo.push({ to: '/maintenance', text: t('{n} phiếu bảo trì chưa xong', { n: d.openTickets }) });
  return (
    <div className="space-y-4">
      <div data-tour="dash-head">
        <PageHeader title={t('Tổng quan')} subtitle={`${t('Hôm nay')} ${fmtDate(d.today)} · ${t('Kỳ')} ${fmtMonth(d.period)}`} />
      </div>
      <OnboardingChecklist />
      <div data-tour="dash-stats" className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Tile label={t('Lấp đầy')} value={`${d.occupancy}%`} sub={t('{a}/{b} phòng đang thuê · {p} người ở', { a: d.occupied, b: d.roomsTotal, p: d.people })} />
        <Tile label={t('Phòng trống')} value={d.vacant} sub={`${t('Sắp vào ở')}: ${d.upcoming} · ${t('Bảo trì')}: ${d.maintenance}`} />
        <Tile label={t('Đã lập hóa đơn tháng này')} value={fmtVnd(d.invoicedThisMonth)} sub={`${t('Đã thu trong tháng')}: ${fmtVnd(d.collectedThisMonth)}`} />
        <Tile label={t('Công nợ')} value={fmtVnd(d.debtTotal)} sub={`${t('Quá hạn')}: ${fmtVnd(d.overdueTotal)} · ${t('Cọc đang giữ')}: ${fmtVnd(d.depositHeld)}`} tone={d.overdueTotal > 0 ? 'red' : undefined} />
      </div>
      {/* Luôn có khung "Việc cần làm" (kể cả khi không có việc) để số bước hướng dẫn không đổi theo dữ liệu */}
      <div data-tour="dash-todo">
        <Card title={t('Việc cần làm')}>
          {todo.length === 0 ? (
            <p className="text-sm text-slate-500">{t('Không có việc cần làm.')}</p>
          ) : (
          <ul className="space-y-1 text-sm">
            {todo.map((x) => (
              <li key={x.text}>
                <Link to={x.to} className="text-brand-700 hover:underline">
                  • {x.text}
                </Link>
              </li>
            ))}
          </ul>
          )}
        </Card>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title={t('Hóa đơn quá hạn')}>
          {d.overdueInvoices.length === 0 ? (
            <p className="text-sm text-slate-500">{t('Không có hóa đơn quá hạn.')}</p>
          ) : (
            <ul className="divide-y divide-slate-100 text-sm">
              {d.overdueInvoices.map((i) => (
                <li key={i.id} className="flex cursor-pointer justify-between py-1.5 hover:bg-slate-50" onClick={() => setInv(i.id)}>
                  <span>
                    {i.roomName} · {i.tenantName}
                    <span className="ml-1 text-xs text-slate-500">
                      {i.code} · {t('hạn')} {fmtDate(i.dueDate)}
                    </span>
                  </span>
                  <span className="font-medium text-red-600">{fmtVnd(i.balance)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title={t('Hợp đồng sắp hết hạn')}>
          {d.expiring.length === 0 ? (
            <p className="text-sm text-slate-500">{t('Không có hợp đồng sắp hết hạn.')}</p>
          ) : (
            <ul className="divide-y divide-slate-100 text-sm">
              {d.expiring.map((c) => (
                <li key={c.id} className="flex justify-between py-1.5">
                  <Link to={`/contracts/${c.id}`} className="hover:underline">
                    {c.roomName} · {c.tenantName}
                  </Link>
                  <span className="flex items-center gap-2">
                    {fmtDate(c.plannedMoveOut ?? c.endDate)}
                    <Badge color={PHASE_COLOR[c.phase]}>{t(CONTRACT_PHASE_LABELS[c.phase])}</Badge>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title={t('Phòng trống')}>
          {d.vacantRooms.length === 0 ? (
            <p className="text-sm text-slate-500">{t('Hết phòng trống.')}</p>
          ) : (
            <ul className="divide-y divide-slate-100 text-sm">
              {d.vacantRooms.map((r) => (
                <li key={r.id} className="flex justify-between py-1.5">
                  <span>
                    {r.name} <span className="text-xs text-slate-500">· {r.buildingName}</span>
                  </span>
                  <span className="text-slate-600">
                    {fmtVnd(r.rent)} {r.since && <span className="text-xs text-slate-500">· {t('trống từ')} {fmtDate(r.since)}</span>}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
      {inv && <InvoiceView id={inv} onClose={() => setInv(null)} />}
    </div>
  );
}
