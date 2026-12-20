// SPDX-License-Identifier: GPL-3.0-or-later
// Danh bạ người thuê / người ở: tìm không dấu theo tên, SĐT, số giấy tờ; sửa thông tin; xem hợp đồng.
import { useState } from 'react';
import { Link } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CONTRACT_PHASE_LABELS, type TenantDto } from '@motel/shared';
import { api } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { fmtDate } from '../lib/format.ts';
import { toast, useApp } from '../lib/store.ts';
import { Badge, Button, Card, Empty, Input, Loading, PageHeader } from '../components/ui.tsx';
import { ActionModal, PersonFields, type Person } from '../components/Kit.tsx';

const STATUS_LABEL = { active: CONTRACT_PHASE_LABELS.active, ended: CONTRACT_PHASE_LABELS.ended, cancelled: CONTRACT_PHASE_LABELS.cancelled } as const;

export default function Tenants() {
  const can = useApp((s) => s.can);
  const qc = useQueryClient();
  const [q, setQ] = useState('');
  const [edit, setEdit] = useState<TenantDto | null>(null);
  const list = useQuery({ queryKey: ['tenants', q], queryFn: () => api.get<TenantDto[]>(`/tenants${q ? `?q=${encodeURIComponent(q)}` : ''}`) });
  return (
    <div className="space-y-4">
      <PageHeader title={t('Người thuê')} subtitle={t('Người đứng hợp đồng và người ở cùng')} />
      <Input data-tour="tenants-search" className="max-w-sm" placeholder={t('Tìm tên, SĐT, số giấy tờ…')} value={q} onChange={(e) => setQ(e.target.value)} />
      {/* Khung data-tour luôn có, kể cả lúc đang tải: bấm ❓ khi dữ liệu chưa về không bỏ nhầm bước */}
      <div data-tour="tenants-list">
      {list.isLoading ? (
        <Loading />
      ) : !list.data?.length ? (
        <Empty title={t('Không có người thuê')} />
      ) : (
        <Card>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-slate-500">
                <tr>
                  <th className="py-1">{t('Họ tên')}</th>
                  <th>{t('Điện thoại')}</th>
                  <th>{t('Giấy tờ')}</th>
                  <th>{t('Ngày sinh')}</th>
                  <th>{t('Hợp đồng')}</th>
                  <th />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {list.data.map((p) => (
                  <tr key={p.id}>
                    <td className="py-1.5">
                      <div className="font-medium">{p.fullName}</div>
                      <div className="text-xs text-slate-500">{[p.hometown, p.job].filter(Boolean).join(' · ')}</div>
                    </td>
                    <td>{p.phone}</td>
                    <td>{p.idNo}</td>
                    <td>{p.dob ? fmtDate(p.dob) : ''}</td>
                    <td>
                      <div className="flex flex-wrap gap-1">
                        {p.contracts.map((c) => (
                          <Link key={c.id} to={`/contracts/${c.id}`}>
                            <Badge color={c.status === 'active' ? 'brand' : 'slate'}>
                              {c.roomName} · {t(STATUS_LABEL[c.status])}
                            </Badge>
                          </Link>
                        ))}
                      </div>
                    </td>
                    <td className="text-right">
                      {can('tenant.manage') && (
                        <Button size="xs" variant="ghost" onClick={() => setEdit(p)}>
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
      )}
      </div>
      {edit && <EditTenant p={edit} onClose={() => setEdit(null)} onDone={() => qc.invalidateQueries()} />}
    </div>
  );
}

function EditTenant({ p, onClose, onDone }: { p: TenantDto; onClose: () => void; onDone: () => unknown }) {
  const [v, setV] = useState<Person>({ fullName: p.fullName, phone: p.phone, idType: p.idType, idNo: p.idNo, dob: p.dob, gender: p.gender, hometown: p.hometown, job: p.job, note: p.note });
  return (
    <ActionModal
      title={t('Sửa thông tin người thuê')}
      wide
      onClose={onClose}
      onSubmit={async () => {
        await api.put(`/tenants/${p.id}`, v);
        toast(t('Đã lưu'));
        await onDone();
      }}
    >
      <PersonFields value={v} onChange={setV} title={p.fullName} />
    </ActionModal>
  );
}
