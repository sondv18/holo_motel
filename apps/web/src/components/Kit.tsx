// SPDX-License-Identifier: GPL-3.0-or-later
// Thành phần dùng chung của các màn nhà trọ: hộp thao tác có nút xác nhận, ô tiền, chọn ảnh đồng hồ,
// nhập thông tin người thuê.
import { useState, type ReactNode } from 'react';
import { Camera, X } from 'lucide-react';
import { ID_TYPES, type PayMethod, type PersonRef } from '@motel/shared';
import type { z } from 'zod';
import { api, errMsg } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { toast } from '../lib/store.ts';
import { fmtVnd } from '../lib/format.ts';
import { METHOD_LABELS, photoUrl, uploadPhoto } from '../lib/motel.ts';
import { Button, Field, Input, Modal, Select, Switch } from './ui.tsx';

/** Hộp thao tác: nội dung + nút xác nhận; lỗi máy chủ hiện thông báo, thành công thì đóng. */
export function ActionModal({
  title,
  onClose,
  onSubmit,
  children,
  submitLabel,
  danger,
  wide,
  disabled,
}: {
  title: ReactNode;
  onClose: () => void;
  onSubmit: () => Promise<unknown>;
  children: ReactNode;
  submitLabel?: string;
  danger?: boolean;
  wide?: boolean;
  disabled?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    try {
      await onSubmit();
      onClose();
    } catch (e) {
      toast(errMsg(e), 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      wide={wide}
      onClose={onClose}
      title={title}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('Đóng')}
          </Button>
          <Button variant={danger ? 'danger' : 'primary'} onClick={() => void go()} loading={busy} disabled={disabled}>
            {submitLabel ?? t('Lưu')}
          </Button>
        </>
      }
    >
      <div className="space-y-3">{children}</div>
    </Modal>
  );
}

/** Ô nhập số tiền (số nguyên đồng), hiện số đã định dạng bên dưới. */
export function MoneyInput({ value, onChange, allowNegative, autoFocus }: { value: number; onChange: (v: number) => void; allowNegative?: boolean; autoFocus?: boolean }) {
  return (
    <div>
      <Input
        type="number"
        inputMode="numeric"
        step={1000}
        min={allowNegative ? undefined : 0}
        value={Number.isFinite(value) ? value : 0}
        autoFocus={autoFocus}
        onChange={(e) => {
          const n = Math.round(Number(e.target.value));
          onChange(Number.isFinite(n) ? (allowNegative ? n : Math.max(0, n)) : 0);
        }}
      />
      <div className="mt-0.5 text-right text-xs text-slate-500 tabular-nums">{fmtVnd(value || 0)}</div>
    </div>
  );
}

export function MethodSelect({ value, onChange }: { value: PayMethod; onChange: (v: PayMethod) => void }) {
  return (
    <Select value={value} onChange={(e) => onChange(e.target.value as PayMethod)}>
      {(['cash', 'transfer', 'card'] as const).map((m) => (
        <option key={m} value={m}>
          {t(METHOD_LABELS[m])}
        </option>
      ))}
    </Select>
  );
}

/** Chụp / chọn ảnh đồng hồ: tải lên ngay, trả danh sách id. */
export function PhotoPicker({ value, onChange, max = 4, compact }: { value: string[]; onChange: (v: string[]) => void; max?: number; compact?: boolean }) {
  const [busy, setBusy] = useState(false);
  const pick = async (f: File | undefined) => {
    if (!f) return;
    setBusy(true);
    try {
      onChange([...value, await uploadPhoto(f)]);
    } catch (e) {
      toast(errMsg(e), 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      {value.map((id) => (
        <span key={id} className="relative">
          <a href={photoUrl(id)} target="_blank" rel="noreferrer">
            <img src={photoUrl(id)} alt="" className={compact ? 'h-9 w-9 rounded object-cover' : 'h-16 w-16 rounded-md object-cover'} />
          </a>
          <button type="button" className="absolute -right-1.5 -top-1.5 rounded-full bg-white p-0.5 text-slate-500 shadow" onClick={() => onChange(value.filter((x) => x !== id))} aria-label={t('Xóa')}>
            <X size={12} />
          </button>
        </span>
      ))}
      {value.length < max && (
        <label className={`inline-flex cursor-pointer items-center gap-1 rounded-md border border-dashed border-slate-300 text-xs text-slate-600 hover:border-brand-400 ${compact ? 'h-9 px-2' : 'h-16 px-3'}`}>
          <Camera size={14} /> {busy ? t('Đang tải…') : compact ? '' : t('Ảnh đồng hồ')}
          <input type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => void pick(e.target.files?.[0])} disabled={busy} />
        </label>
      )}
    </div>
  );
}

export type Person = z.input<typeof PersonRef>;
export const emptyPerson = (): Person => ({ fullName: '', phone: '', idType: 'cccd', idNo: '', dob: '', gender: '', hometown: '', job: '', note: '' });
const ID_LABELS: Record<string, string> = { cccd: 'CCCD', passport: 'Hộ chiếu', other: 'Khác' };

/** Nhập thông tin một người (người thuê / người ở cùng). */
export function PersonFields({ value, onChange, title, onRemove }: { value: Person; onChange: (v: Person) => void; title: ReactNode; onRemove?: () => void }) {
  const set = (p: Partial<Person>) => onChange({ ...value, ...p });
  return (
    <div className="rounded-lg border border-slate-200 p-3">
      <div className="mb-2 flex items-center justify-between">
        <div className="text-sm font-semibold text-slate-700">{title}</div>
        {onRemove && (
          <Button size="xs" variant="ghost" onClick={onRemove}>
            {t('Bỏ')}
          </Button>
        )}
      </div>
      <div className="grid gap-2 sm:grid-cols-3">
        <Field label={t('Họ tên')} className="sm:col-span-2">
          <Input value={value.fullName} onChange={(e) => set({ fullName: e.target.value })} />
        </Field>
        <Field label={t('Điện thoại')}>
          <Input value={value.phone ?? ''} onChange={(e) => set({ phone: e.target.value })} />
        </Field>
        <Field label={t('Giấy tờ')}>
          <Select value={value.idType ?? 'cccd'} onChange={(e) => set({ idType: e.target.value as Person['idType'] })}>
            {ID_TYPES.map((x) => (
              <option key={x} value={x}>
                {t(ID_LABELS[x]!)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('Số giấy tờ')}>
          <Input value={value.idNo ?? ''} onChange={(e) => set({ idNo: e.target.value })} />
        </Field>
        <Field label={t('Ngày sinh')}>
          <Input type="date" value={value.dob ?? ''} onChange={(e) => set({ dob: e.target.value })} />
        </Field>
        <Field label={t('Quê quán / địa chỉ thường trú')} className="sm:col-span-2">
          <Input value={value.hometown ?? ''} onChange={(e) => set({ hometown: e.target.value })} />
        </Field>
        <Field label={t('Nghề nghiệp')}>
          <Input value={value.job ?? ''} onChange={(e) => set({ job: e.target.value })} />
        </Field>
      </div>
    </div>
  );
}

/** Số tiền màu theo dấu. */
export function Amount({ v, strong }: { v: number; strong?: boolean }) {
  return <span className={`tabular-nums ${v < 0 ? 'text-red-600' : ''} ${strong ? 'font-semibold' : ''}`}>{fmtVnd(v)}</span>;
}

/** Công tắc kèm nhãn hiện chữ (Switch gốc chỉ có nhãn ẩn cho trình đọc màn hình). */
export function Toggle(p: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; label: string }) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <Switch {...p} />
      <span>{p.label}</span>
    </label>
  );
}

/** Đánh dấu / kết thúc bảo trì phòng (quyền maintenance.update): dùng ở Nhà & phòng và Sơ đồ phòng. */
export function RoomMaintModal({ v, onClose, onDone }: { v: { id: string; name: string; maintenance: boolean; maintenanceNote: string }; onClose: () => void; onDone: () => unknown }) {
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
