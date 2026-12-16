// SPDX-License-Identifier: GPL-3.0-or-later
// Schema dữ liệu vào (Zod) và DTO của nghiệp vụ nhà trọ: tòa / tầng / phòng, dịch vụ, biểu giá điện nước,
// người thuê, hợp đồng, chỉ số đồng hồ, hóa đơn tháng, thu tiền, cọc, thanh lý, bảo trì, ca, báo cáo.
import { z } from 'zod';
import type { RentPart, ShareMethod, UtilityTariff } from './billing.ts';

const str = (max: number) => z.string().trim().max(max);
const money = z.number().int().min(0).max(100_000_000_000);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày dạng YYYY-MM-DD');
const ym = z.string().regex(/^\d{4}-\d{2}$/, 'Kỳ dạng YYYY-MM');
const reason = str(300).min(2, 'Nhập lý do');
const clientKey = str(80).min(8);
const meterValue = z.number().int().min(0).max(1_000_000_000);
export const PayMethod = z.enum(['cash', 'transfer', 'card']);
export type PayMethod = z.infer<typeof PayMethod>;
/** Hình thức ghi sổ: ngoài tiền thật còn có cấn trừ cọc (deposit) và bù trừ giữa hóa đơn (offset). */
export type LedgerMethod = PayMethod | 'deposit' | 'offset';

// ---------- tòa / tầng / phòng
export const BuildingInput = z.object({ name: str(80).min(1, 'Nhập tên'), address: str(300).default(''), sort: z.number().int().default(0), active: z.boolean().default(true) });
export interface BuildingDto extends z.infer<typeof BuildingInput> {
  id: string;
}
export const FloorInput = z.object({ buildingId: z.string().min(1), name: str(80).min(1, 'Nhập tên'), sort: z.number().int().default(0), active: z.boolean().default(true) });
export interface FloorDto extends z.infer<typeof FloorInput> {
  id: string;
}
export const RoomInput = z.object({
  floorId: z.string().min(1),
  name: str(40).min(1, 'Nhập tên phòng'),
  /** Diện tích m² (một chữ số thập phân). */
  area: z.number().min(0).max(10_000).default(0),
  rent: money,
  deposit: money.default(0),
  maxPeople: z.number().int().min(1).max(50).default(2),
  note: str(300).default(''),
  sort: z.number().int().default(0),
  active: z.boolean().default(true),
});
export interface RoomDto extends z.infer<typeof RoomInput> {
  id: string;
  buildingId: string;
  maintenance: boolean;
  maintenanceNote: string;
}
export const MaintenanceFlagInput = z.object({ on: z.boolean(), note: str(300).default('') });

// ---------- dịch vụ (rác, mạng, gửi xe…)
export const CHARGE_BY = ['room', 'person', 'qty'] as const;
export type ChargeBy = (typeof CHARGE_BY)[number];
export const CHARGE_BY_LABELS: Record<ChargeBy, string> = { room: 'Theo phòng', person: 'Theo người', qty: 'Theo số lượng' };
export const ServiceInput = z.object({
  name: str(120).min(1, 'Nhập tên'),
  unit: str(20).default(''),
  price: money,
  chargeBy: z.enum(CHARGE_BY).default('room'),
  /** Tự thêm vào hợp đồng mới. */
  defaultOn: z.boolean().default(true),
  sort: z.number().int().default(0),
  active: z.boolean().default(true),
});
export interface ServiceDto extends z.infer<typeof ServiceInput> {
  id: string;
}

// ---------- biểu giá điện nước & thiết lập lập hóa đơn
const TierInput = z.object({ upTo: z.number().int().min(1).nullable(), price: money });
export const TariffInput = z.object({ mode: z.enum(['flat', 'tiered', 'person']), price: money.default(0), tiers: z.array(TierInput).max(10).default([]) });
export const BillingSettingsInput = z.object({
  electric: TariffInput,
  water: TariffInput,
  /** Số ngày được trả sau ngày lập hóa đơn. */
  dueDays: z.number().int().min(0).max(60).default(5),
  /** Hợp đồng còn ≤ số ngày này thì nhắc sắp hết hạn. */
  expiringDays: z.number().int().min(1).max(180).default(30),
  /** Bắt buộc ảnh đồng hồ khi chốt chỉ số đầu / cuối (nhận, chuyển, trả phòng). */
  requirePhoto: z.boolean().default(false),
});
export type BillingSettings = z.infer<typeof BillingSettingsInput>;
export const DEFAULT_BILLING: BillingSettings = {
  electric: { mode: 'flat', price: 3_500, tiers: [] },
  water: { mode: 'flat', price: 20_000, tiers: [] },
  dueDays: 5,
  expiringDays: 30,
  requirePhoto: false,
};

// ---------- người thuê
export const ID_TYPES = ['cccd', 'passport', 'other'] as const;
export const TenantInput = z.object({
  fullName: str(120).min(1, 'Nhập họ tên'),
  phone: str(30).default(''),
  idType: z.enum(ID_TYPES).default('cccd'),
  idNo: str(40).default(''),
  dob: z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/).default(''),
  gender: z.enum(['', 'male', 'female', 'other']).default(''),
  hometown: str(300).default(''),
  job: str(120).default(''),
  note: str(500).default(''),
});
export interface TenantDto extends z.infer<typeof TenantInput> {
  id: string;
  /** Hợp đồng đang ở (nếu có). */
  contracts: { id: string; code: string; roomName: string; status: ContractStatus }[];
}
/** Người: chọn người đã có (`id`) hoặc nhập mới. */
export const PersonRef = TenantInput.extend({ id: z.string().min(1).max(64).optional() });

// ---------- hợp đồng
export const CYCLES = [1, 2, 3, 6, 12] as const;
export const ContractServiceInput = z.object({ serviceId: z.string().min(1), qty: z.number().int().min(1).max(99).default(1) });
export const ContractInput = z.object({
  clientKey,
  roomId: z.string().min(1),
  /** Người thuê chính + người ở cùng (phần tử đầu là người đứng hợp đồng). */
  people: z.array(PersonRef).min(1).max(30),
  startDate: day,
  endDate: day,
  rent: money.min(1, 'Nhập giá thuê'),
  deposit: money.default(0),
  cycleMonths: z.number().int().refine((n) => (CYCLES as readonly number[]).includes(n), 'Kỳ thanh toán không hợp lệ').default(1),
  dueDays: z.number().int().min(0).max(60).optional(),
  services: z.array(ContractServiceInput).max(30).default([]),
  /** Chỉ số đầu khi nhận phòng. */
  openElectric: meterValue,
  openWater: meterValue.nullable().default(null),
  openPhotoIds: z.array(z.string().max(64)).max(4).default([]),
  /** Thu cọc ngay khi ký. */
  depositPaid: z.object({ method: PayMethod, amount: money.min(1) }).nullable().default(null),
  note: str(1000).default(''),
});
export const RenewInput = z.object({ endDate: day, reason });
export const RentChangeInput = z.object({ effectiveFrom: day, rent: money.min(1), reason });
export const TermsInput = z.object({
  cycleMonths: ContractInput.shape.cycleMonths,
  dueDays: z.number().int().min(0).max(60),
  services: z.array(ContractServiceInput).max(30),
  /** Áp biểu giá điện nước hiện hành thay biểu giá đã chốt. */
  applyCurrentTariffs: z.boolean().default(false),
  reason,
});
export const MoveOutNoticeInput = z.object({ date: day.nullable(), reason: str(300).default('') });
export const OccupantAddInput = z.object({ person: PersonRef, fromDate: day });
export const OccupantLeaveInput = z.object({ toDate: day, reason });
export const NoticeInput = z.object({ status: z.enum(['none', 'recorded']), date: z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/).default(''), note: str(300).default('') });
export const TransferInput = z.object({
  clientKey,
  roomId: z.string().min(1),
  date: day,
  closeElectric: meterValue,
  closeWater: meterValue.nullable().default(null),
  openElectric: meterValue,
  openWater: meterValue.nullable().default(null),
  photoIds: z.array(z.string().max(64)).max(8).default([]),
  /** Giá thuê mới từ ngày chuyển; null = giữ giá. */
  newRent: money.min(1).nullable().default(null),
  reason,
});
export const TerminateInput = z.object({
  clientKey,
  date: day,
  closeElectric: meterValue,
  closeWater: meterValue.nullable().default(null),
  photoIds: z.array(z.string().max(64)).max(4).default([]),
  damages: z.array(z.object({ name: str(120).min(1), amount: money.min(1) })).max(30).default([]),
  /** Trả lại tiền phòng đã thu trước cho những ngày sau ngày trả phòng. */
  refundUnusedRent: z.boolean().default(true),
  /** Khách trả thêm khi thanh lý. */
  payments: z.array(z.object({ method: PayMethod, amount: money.min(1) })).max(10).default([]),
  refundMethod: PayMethod.default('cash'),
  allowDebt: z.boolean().default(false),
  debtReason: str(300).default(''),
  note: str(500).default(''),
});
export const CancelContractInput = z.object({ reason, refundAmount: money.default(0), refundMethod: PayMethod.default('cash') });
export const ContractQuery = z.object({
  q: str(100).optional(),
  status: z.enum(['', 'active', 'upcoming', 'expiring', 'ended', 'cancelled', 'debt']).optional(),
  buildingId: z.string().max(64).optional(),
  limit: z.coerce.number().int().min(1).max(1000).default(300),
});

export type ContractStatus = 'active' | 'ended' | 'cancelled';
/** Trạng thái hiển thị: đang thuê / sắp vào / sắp hết hạn / quá hạn hợp đồng / đã thanh lý / đã hủy. */
export type ContractPhase = 'upcoming' | 'active' | 'expiring' | 'overdue' | 'ended' | 'cancelled';
export const CONTRACT_PHASE_LABELS: Record<ContractPhase, string> = {
  upcoming: 'Sắp vào ở',
  active: 'Đang thuê',
  expiring: 'Sắp hết hạn',
  overdue: 'Quá hạn hợp đồng',
  ended: 'Đã thanh lý',
  cancelled: 'Đã hủy',
};

export interface OccupantDto {
  id: string;
  tenantId: string;
  fullName: string;
  phone: string;
  idType: string;
  idNo: string;
  dob: string;
  hometown: string;
  primary: boolean;
  fromDate: string;
  toDate: string | null;
  noticeStatus: 'none' | 'recorded';
  noticeDate: string;
  noticeNote: string;
}

export interface ContractServiceDto {
  serviceId: string;
  name: string;
  unit: string;
  price: number;
  chargeBy: ChargeBy;
  qty: number;
}

export interface ReadingDto {
  id: string;
  roomId: string;
  roomName: string;
  contractId: string | null;
  kind: 'electric' | 'water';
  type: 'open' | 'monthly' | 'close';
  value: number;
  readOn: string;
  photoId: string | null;
  note: string;
  invoiceId: string | null;
  createdAt: number;
  userName: string;
}

export interface PendingChargeDto {
  id: string;
  kind: 'charge' | 'damage' | 'shared';
  name: string;
  amount: number;
  note: string;
  invoiceId: string | null;
  voided: boolean;
  createdAt: number;
}

export interface LedgerDto {
  id: string;
  code: string;
  invoiceId: string | null;
  invoiceCode: string;
  kind: 'deposit_in' | 'deposit_out' | 'payment' | 'refund';
  method: LedgerMethod;
  amount: number;
  note: string;
  createdAt: number;
  userName: string;
}

export interface ContractDto {
  id: string;
  code: string;
  status: ContractStatus;
  phase: ContractPhase;
  roomId: string;
  roomName: string;
  buildingId: string;
  buildingName: string;
  tenantId: string;
  tenantName: string;
  tenantPhone: string;
  startDate: string;
  endDate: string;
  plannedMoveOut: string | null;
  moveOutDate: string | null;
  rent: number;
  rentSteps: { from: string; rent: number; reason: string; createdAt: number }[];
  deposit: number;
  /** Cọc đang giữ (đã thu − đã hoàn / cấn trừ). */
  depositHeld: number;
  cycleMonths: number;
  dueDays: number;
  rentPaidThrough: string | null;
  tariffs: { electric: UtilityTariff; water: UtilityTariff };
  services: ContractServiceDto[];
  occupants: OccupantDto[];
  roomHistory: { roomName: string; fromDate: string; toDate: string | null; reason: string }[];
  readings: ReadingDto[];
  charges: PendingChargeDto[];
  invoices: InvoiceListItemDto[];
  ledger: LedgerDto[];
  /** Tổng còn nợ các hóa đơn. */
  debt: number;
  note: string;
  cancelReason: string;
  createdAt: number;
  createdByName: string;
}

export interface ContractListItemDto {
  id: string;
  code: string;
  status: ContractStatus;
  phase: ContractPhase;
  roomName: string;
  buildingName: string;
  tenantName: string;
  tenantPhone: string;
  people: number;
  startDate: string;
  endDate: string;
  plannedMoveOut: string | null;
  moveOutDate: string | null;
  rent: number;
  depositHeld: number;
  debt: number;
}

// ---------- chỉ số đồng hồ
export const ReadingBatchInput = z.object({
  clientKey,
  readOn: day,
  items: z
    .array(z.object({ roomId: z.string().min(1), kind: z.enum(['electric', 'water']), value: meterValue, photoId: z.string().max(64).nullable().default(null), note: str(300).default('') }))
    .min(1)
    .max(500),
});
export const ReadingEditInput = z.object({ value: meterValue, reason });
export const PhotoInput = z.object({ dataUrl: z.string().max(1_500_000).regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/, 'Ảnh không hợp lệ') });

/** Dòng màn chốt chỉ số: phòng đang thuê, chỉ số gần nhất, chỉ số đã ghi trong kỳ. */
export interface MeterSheetDto {
  period: string;
  rows: {
    roomId: string;
    roomName: string;
    buildingName: string;
    contractId: string;
    contractCode: string;
    tenantName: string;
    waterByPerson: boolean;
    electric: { last: number | null; lastOn: string; current: ReadingDto | null };
    water: { last: number | null; lastOn: string; current: ReadingDto | null };
  }[];
}

// ---------- hóa đơn
export type InvoiceKind = 'monthly' | 'final' | 'forfeit';
export const INVOICE_KIND_LABELS: Record<InvoiceKind, string> = { monthly: 'Hóa đơn tháng', final: 'Hóa đơn thanh lý', forfeit: 'Phí hủy hợp đồng' };
export type LineKind = 'rent' | 'service' | 'electric' | 'water' | 'shared' | 'charge' | 'damage' | 'credit';
export const LINE_KIND_LABELS: Record<LineKind, string> = {
  rent: 'Tiền phòng',
  service: 'Dịch vụ',
  electric: 'Điện',
  water: 'Nước',
  shared: 'Phí chung',
  charge: 'Phát sinh',
  damage: 'Hư hỏng',
  credit: 'Hoàn trừ',
};
export interface InvoiceLineDto {
  kind: LineKind;
  name: string;
  detail: string;
  qty: number;
  unitPrice: number;
  amount: number;
}
export type InvoiceStatus = 'unpaid' | 'partial' | 'paid' | 'void';
export const INVOICE_STATUS_LABELS: Record<InvoiceStatus, string> = { unpaid: 'Chưa thu', partial: 'Thu một phần', paid: 'Đã thu đủ', void: 'Đã hủy' };

export interface InvoiceListItemDto {
  id: string;
  code: string;
  kind: InvoiceKind;
  period: string;
  contractId: string;
  contractCode: string;
  roomName: string;
  buildingName: string;
  tenantName: string;
  tenantPhone: string;
  issuedOn: string;
  dueDate: string;
  total: number;
  paid: number;
  balance: number;
  status: InvoiceStatus;
  overdue: boolean;
}

export interface InvoiceDto extends InvoiceListItemDto {
  lines: InvoiceLineDto[];
  subtotal: number;
  adjustments: { id: string; amount: number; reason: string; createdAt: number; userName: string }[];
  payments: LedgerDto[];
  rentFrom: string | null;
  rentTo: string | null;
  rentParts: RentPart[];
  voidReason: string;
  note: string;
  createdAt: number;
  createdByName: string;
}

export const GenerateInput = z.object({ clientKey, period: ym, buildingId: z.string().max(64).nullable().default(null), contractIds: z.array(z.string().max(64)).max(500).optional() });
export interface GenerateResultDto {
  period: string;
  created: { id: string; code: string; roomName: string; total: number }[];
  skipped: { roomName: string; reason: string }[];
  warnings: { roomName: string; message: string }[];
}
export const InvoiceQuery = z.object({
  q: str(100).optional(),
  period: ym.optional(),
  status: z.enum(['', 'unpaid', 'partial', 'paid', 'void', 'open', 'overdue']).optional(),
  buildingId: z.string().max(64).optional(),
  limit: z.coerce.number().int().min(1).max(2000).default(500),
});
export const ChargeInput = z.object({ clientKey, kind: z.enum(['charge', 'damage']).default('charge'), name: str(120).min(1, 'Nhập nội dung'), amount: money.min(1), note: str(300).default('') });
export const SharedCostInput = z.object({ clientKey, buildingId: z.string().min(1), name: str(120).min(1, 'Nhập nội dung'), amount: money.min(1), method: z.enum(['room', 'person', 'area']), note: str(300).default('') });
export const SHARE_LABELS: Record<ShareMethod, string> = { room: 'Chia đều theo phòng', person: 'Theo số người', area: 'Theo diện tích' };
export interface SharedCostDto {
  id: string;
  buildingId: string;
  buildingName: string;
  name: string;
  amount: number;
  method: ShareMethod;
  note: string;
  createdAt: number;
  allocations: { contractCode: string; roomName: string; amount: number; billed: boolean }[];
}
export const PaymentInput = z.object({ clientKey, method: PayMethod, amount: money.min(1), note: str(300).default('') });
export const DepositInput = z.object({ clientKey, method: PayMethod, amount: money.min(1), note: str(300).default('') });
export const RefundInput = z.object({ clientKey, method: PayMethod, amount: money.min(1), reason });
export const AdjustInput = z.object({ amount: z.number().int().min(-100_000_000_000).max(100_000_000_000).refine((n) => n !== 0, 'Số tiền điều chỉnh khác 0'), reason });
export const VoidInput = z.object({ reason });

// ---------- thanh lý (xem trước & kết quả)
export interface SettlementDto {
  date: string;
  finalInvoice: { lines: InvoiceLineDto[]; total: number } | null;
  /** Nợ các hóa đơn trước (chưa tính hóa đơn thanh lý). */
  previousDebt: number;
  depositHeld: number;
  /** Cọc cấn trừ vào nợ. */
  depositApplied: number;
  /** Dương = khách còn phải trả; âm = trả lại khách. */
  net: number;
  paidNow: number;
  refund: number;
  debt: number;
}

// ---------- bảo trì
export const TICKET_STATUSES = ['open', 'doing', 'done', 'cancelled'] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];
export const TICKET_STATUS_LABELS: Record<TicketStatus, string> = { open: 'Mới báo', doing: 'Đang xử lý', done: 'Đã xong', cancelled: 'Đã hủy' };
export const TicketInput = z.object({
  roomId: z.string().min(1),
  title: str(200).min(2, 'Nhập nội dung'),
  note: str(1000).default(''),
  status: z.enum(TICKET_STATUSES).default('open'),
  cost: money.default(0),
  /** Tính chi phí cho người thuê (thành khoản phát sinh của hợp đồng đang ở). */
  chargeTenant: z.boolean().default(false),
});
export interface TicketDto {
  id: string;
  roomId: string;
  roomName: string;
  buildingName: string;
  title: string;
  note: string;
  status: TicketStatus;
  cost: number;
  chargedContractId: string | null;
  createdAt: number;
  closedAt: number | null;
  userName: string;
}

// ---------- sơ đồ phòng
/** Trạng thái phòng suy ra (BR-04). */
export type RoomStatus = 'vacant' | 'upcoming' | 'occupied' | 'expiring' | 'leaving' | 'maintenance';
export interface MapRoomDto {
  id: string;
  name: string;
  area: number;
  rent: number;
  maxPeople: number;
  status: RoomStatus;
  maintenance: boolean;
  maintenanceNote: string;
  contract: { id: string; code: string; tenantName: string; people: number; endDate: string; plannedMoveOut: string | null; debt: number; overdue: number } | null;
  upcoming: { id: string; code: string; tenantName: string; startDate: string } | null;
  /** Ngày trống từ (khi phòng trống). */
  vacantSince: string | null;
}
export interface RoomMapDto {
  buildings: { id: string; name: string; floors: { id: string; name: string; rooms: MapRoomDto[] }[] }[];
  counts: Record<RoomStatus, number>;
}

// ---------- ca thu tiền
export interface ShiftDto {
  id: string;
  userId: string;
  userName: string;
  openedAt: number;
  closedAt: number | null;
  openingCash: number;
  cashIn: number;
  cashOut: number;
  expectedCash: number;
  countedCash: number | null;
  diff: number | null;
  note: string;
  byMethod: Record<string, number>;
}
export const ShiftOpenInput = z.object({ openingCash: money.default(0) });
export const ShiftCloseInput = z.object({ countedCash: money, note: str(500).default('') });

// ---------- báo cáo
export interface DashboardDto {
  today: string;
  period: string;
  roomsTotal: number;
  occupied: number;
  vacant: number;
  maintenance: number;
  upcoming: number;
  occupancy: number;
  people: number;
  invoicedThisMonth: number;
  collectedThisMonth: number;
  debtTotal: number;
  overdueTotal: number;
  depositHeld: number;
  missingReadings: number;
  invoicesMissing: number;
  openTickets: number;
  expiring: ContractListItemDto[];
  overdueInvoices: InvoiceListItemDto[];
  vacantRooms: { id: string; name: string; buildingName: string; rent: number; since: string | null }[];
}

export interface ReportDto {
  from: string;
  to: string;
  months: { period: string; occupancy: number; invoiced: number; collected: number }[];
  byKind: Record<string, number>;
  adjustments: number;
  invoiced: number;
  collected: number;
  refunded: number;
  byMethod: Record<string, number>;
  depositIn: number;
  depositOut: number;
  outstanding: number;
  byBuilding: { buildingName: string; rooms: number; occupied: number; invoiced: number; debt: number }[];
  debtors: { contractId: string; code: string; roomName: string; tenantName: string; debt: number; oldestDue: string }[];
  newContracts: number;
  endedContracts: number;
}

export interface AuditDto {
  id: string;
  action: string;
  entityType: string | null;
  entityId: string | null;
  meta: unknown;
  userName: string;
  createdAt: number;
}

export const PeriodQuery = z.object({ period: ym });
export const RangeQuery = z.object({ from: ym, to: ym });
