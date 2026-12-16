// SPDX-License-Identifier: GPL-3.0-or-later
// Migration chỉ THÊM MỚI, không sửa migration đã phát hành. Thời gian lưu mili-giây UTC.
// Mô hình nhà trọ: tòa (buildings), tầng (floors), phòng (rooms), dịch vụ (services) — người thuê (tenants),
// hợp đồng (contracts + contract_rents, contract_services, occupants, contract_rooms) — chỉ số đồng hồ
// (meter_readings) — hóa đơn (invoices, invoice_lines, invoice_adjustments) — sổ tiền (payments) — ca (shifts),
// bảo trì (tickets). Xem docs/02-dac-ta.md.

export interface Migration {
  name: string;
  sql: string;
}

export const MIGRATIONS: Migration[] = [
  {
    name: '0001_init',
    sql: `
CREATE TABLE app_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE settings (key TEXT PRIMARY KEY, value_json TEXT NOT NULL, updated_at INTEGER NOT NULL);

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  full_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('owner','manager','accountant','staff')),
  active INTEGER NOT NULL DEFAULT 1,
  last_login_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  csrf TEXT NOT NULL,
  ip TEXT,
  user_agent TEXT,
  created_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX idx_sessions_user ON sessions(user_id);

CREATE TABLE audit_log (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  action TEXT NOT NULL,
  entity_type TEXT,
  entity_id TEXT,
  meta_json TEXT,
  ip TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_audit_time ON audit_log(created_at);
`,
  },
  {
    // Tòa, tầng, phòng (diện tích, giá thuê, cọc mặc định, số người tối đa), dịch vụ, ảnh đồng hồ.
    name: '0002_venue',
    sql: `
CREATE TABLE buildings (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  address TEXT NOT NULL DEFAULT '',
  sort INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE floors (
  id TEXT PRIMARY KEY,
  building_id TEXT NOT NULL REFERENCES buildings(id),
  name TEXT NOT NULL,
  sort INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_floors_building ON floors(building_id, sort);

CREATE TABLE rooms (
  id TEXT PRIMARY KEY,
  floor_id TEXT NOT NULL REFERENCES floors(id),
  name TEXT NOT NULL,
  area REAL NOT NULL DEFAULT 0,
  rent INTEGER NOT NULL DEFAULT 0,
  deposit INTEGER NOT NULL DEFAULT 0,
  max_people INTEGER NOT NULL DEFAULT 2,
  note TEXT NOT NULL DEFAULT '',
  sort INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  maintenance INTEGER NOT NULL DEFAULT 0,
  maintenance_note TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_rooms_floor ON rooms(floor_id, sort);

CREATE TABLE services (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  unit TEXT NOT NULL DEFAULT '',
  price INTEGER NOT NULL DEFAULT 0,
  charge_by TEXT NOT NULL DEFAULT 'room' CHECK (charge_by IN ('room','person','qty')),
  default_on INTEGER NOT NULL DEFAULT 1,
  sort INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

-- Ảnh đồng hồ (đã thu nhỏ ở trình duyệt). Chỉ người đăng nhập xem được.
CREATE TABLE photos (
  id TEXT PRIMARY KEY,
  mime TEXT NOT NULL,
  data BLOB NOT NULL,
  created_by TEXT,
  created_at INTEGER NOT NULL
);
`,
  },
  {
    // Người thuê, hợp đồng (giá thuê theo hiệu lực, biểu giá + dịch vụ chốt), người ở cùng (ghi nhận tạm trú),
    // lịch sử phòng. Một phòng chỉ có một hợp đồng hiệu lực tại một thời điểm (BR-01, kiểm trong BEGIN IMMEDIATE).
    name: '0003_contracts',
    sql: `
CREATE TABLE tenants (
  id TEXT PRIMARY KEY,
  full_name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  id_type TEXT NOT NULL DEFAULT 'cccd',
  id_no TEXT NOT NULL DEFAULT '',
  dob TEXT NOT NULL DEFAULT '',
  gender TEXT NOT NULL DEFAULT '',
  hometown TEXT NOT NULL DEFAULT '',
  job TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  search_text TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE contracts (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  client_key TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL CHECK (status IN ('active','ended','cancelled')),
  room_id TEXT NOT NULL REFERENCES rooms(id),
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  planned_move_out TEXT,
  move_out_date TEXT,
  deposit INTEGER NOT NULL DEFAULT 0,
  cycle_months INTEGER NOT NULL DEFAULT 1,
  due_days INTEGER NOT NULL DEFAULT 5,
  rent_paid_through TEXT,
  tariff_json TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  cancel_reason TEXT NOT NULL DEFAULT '',
  search_text TEXT NOT NULL DEFAULT '',
  created_by TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  CHECK (end_date > start_date)
);
CREATE INDEX idx_contracts_room ON contracts(room_id, status);
CREATE INDEX idx_contracts_status ON contracts(status);

-- Giá thuê theo ngày hiệu lực (BR-15).
CREATE TABLE contract_rents (
  id TEXT PRIMARY KEY,
  contract_id TEXT NOT NULL REFERENCES contracts(id) ON DELETE CASCADE,
  effective_from TEXT NOT NULL,
  rent INTEGER NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  created_by TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_contract_rents ON contract_rents(contract_id, effective_from);

-- Dịch vụ của hợp đồng: giá chốt lúc lập / áp lại (BR-20).
CREATE TABLE contract_services (
  id TEXT PRIMARY KEY,
  contract_id TEXT NOT NULL REFERENCES contracts(id) ON DELETE CASCADE,
  service_id TEXT NOT NULL,
  name TEXT NOT NULL,
  unit TEXT NOT NULL DEFAULT '',
  price INTEGER NOT NULL,
  charge_by TEXT NOT NULL,
  qty INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX idx_contract_services ON contract_services(contract_id);

-- Người ở (người đứng hợp đồng + người ở cùng). Tạm trú: chỉ ghi nhận nội bộ (BR-23).
CREATE TABLE occupants (
  id TEXT PRIMARY KEY,
  contract_id TEXT NOT NULL REFERENCES contracts(id) ON DELETE CASCADE,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  is_primary INTEGER NOT NULL DEFAULT 0,
  from_date TEXT NOT NULL,
  to_date TEXT,
  notice_status TEXT NOT NULL DEFAULT 'none',
  notice_date TEXT NOT NULL DEFAULT '',
  notice_note TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_occupants_contract ON occupants(contract_id);
CREATE INDEX idx_occupants_tenant ON occupants(tenant_id);

-- Lịch sử phòng của hợp đồng (chuyển phòng — BR-17).
CREATE TABLE contract_rooms (
  id TEXT PRIMARY KEY,
  contract_id TEXT NOT NULL REFERENCES contracts(id) ON DELETE CASCADE,
  room_id TEXT NOT NULL REFERENCES rooms(id),
  from_date TEXT NOT NULL,
  to_date TEXT,
  reason TEXT NOT NULL DEFAULT '',
  user_id TEXT
);
CREATE INDEX idx_contract_rooms ON contract_rooms(contract_id);
`,
  },
  {
    // Chỉ số đồng hồ, khoản phát sinh / phí chung chờ đưa vào hóa đơn, hóa đơn + dòng + điều chỉnh,
    // sổ tiền (thu, hoàn, cọc), ca thu tiền, bảo trì.
    name: '0004_billing',
    sql: `
-- Chỉ số đồng hồ: open = đầu (nhận / chuyển đến), monthly = chốt tháng, close = cuối (chuyển đi / trả phòng).
-- invoice_id = hóa đơn đã tính phần tiêu thụ kết thúc ở chỉ số này.
CREATE TABLE meter_readings (
  id TEXT PRIMARY KEY,
  room_id TEXT NOT NULL REFERENCES rooms(id),
  contract_id TEXT REFERENCES contracts(id),
  kind TEXT NOT NULL CHECK (kind IN ('electric','water')),
  type TEXT NOT NULL CHECK (type IN ('open','monthly','close')),
  value INTEGER NOT NULL CHECK (value >= 0),
  read_on TEXT NOT NULL,
  photo_id TEXT REFERENCES photos(id),
  note TEXT NOT NULL DEFAULT '',
  invoice_id TEXT,
  created_by TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_readings_room ON meter_readings(room_id, kind, read_on);
CREATE INDEX idx_readings_contract ON meter_readings(contract_id, kind);

-- Khoản phát sinh / hư hỏng / phần phí chung chờ đưa vào hóa đơn kế tiếp.
CREATE TABLE contract_charges (
  id TEXT PRIMARY KEY,
  contract_id TEXT NOT NULL REFERENCES contracts(id),
  client_key TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL CHECK (kind IN ('charge','damage','shared')),
  name TEXT NOT NULL,
  amount INTEGER NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  shared_cost_id TEXT,
  invoice_id TEXT,
  voided INTEGER NOT NULL DEFAULT 0,
  void_reason TEXT NOT NULL DEFAULT '',
  created_by TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_charges_contract ON contract_charges(contract_id, invoice_id);

CREATE TABLE shared_costs (
  id TEXT PRIMARY KEY,
  client_key TEXT NOT NULL UNIQUE,
  building_id TEXT NOT NULL REFERENCES buildings(id),
  name TEXT NOT NULL,
  amount INTEGER NOT NULL,
  method TEXT NOT NULL CHECK (method IN ('room','person','area')),
  note TEXT NOT NULL DEFAULT '',
  voided INTEGER NOT NULL DEFAULT 0,
  created_by TEXT,
  created_at INTEGER NOT NULL
);

-- Hóa đơn: monthly (mỗi hợp đồng mỗi kỳ một hóa đơn còn hiệu lực — BR-09), final (thanh lý), forfeit (phí hủy).
CREATE TABLE invoices (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  contract_id TEXT NOT NULL REFERENCES contracts(id),
  kind TEXT NOT NULL CHECK (kind IN ('monthly','final','forfeit')),
  period TEXT NOT NULL,
  issued_on TEXT NOT NULL,
  due_date TEXT NOT NULL,
  rent_from TEXT,
  rent_to TEXT,
  prev_paid_through TEXT,
  subtotal INTEGER NOT NULL DEFAULT 0,
  voided INTEGER NOT NULL DEFAULT 0,
  void_reason TEXT NOT NULL DEFAULT '',
  voided_by TEXT,
  voided_at INTEGER,
  note TEXT NOT NULL DEFAULT '',
  created_by TEXT,
  created_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX idx_invoices_period ON invoices(contract_id, period) WHERE kind = 'monthly' AND voided = 0;
CREATE INDEX idx_invoices_contract ON invoices(contract_id);
CREATE INDEX idx_invoices_period_all ON invoices(period);

CREATE TABLE invoice_lines (
  id TEXT PRIMARY KEY,
  invoice_id TEXT NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  name TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '',
  qty REAL NOT NULL DEFAULT 1,
  unit_price INTEGER NOT NULL DEFAULT 0,
  amount INTEGER NOT NULL,
  sort INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_invoice_lines ON invoice_lines(invoice_id);

-- Hóa đơn đã lập không sửa dòng: điều chỉnh bằng chứng từ liên kết (BR-13).
CREATE TABLE invoice_adjustments (
  id TEXT PRIMARY KEY,
  invoice_id TEXT NOT NULL REFERENCES invoices(id),
  amount INTEGER NOT NULL,
  reason TEXT NOT NULL,
  created_by TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_invoice_adj ON invoice_adjustments(invoice_id);

-- Ca thu tiền: đối soát tiền mặt cuối ca.
CREATE TABLE shifts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  opened_at INTEGER NOT NULL,
  opening_cash INTEGER NOT NULL DEFAULT 0,
  closed_at INTEGER,
  counted_cash INTEGER,
  expected_cash INTEGER,
  note TEXT NOT NULL DEFAULT ''
);
CREATE INDEX idx_shifts_user ON shifts(user_id, closed_at);

-- Sổ tiền. deposit_in / deposit_out: cọc vào / ra (hoàn hoặc cấn trừ); payment / refund: theo hóa đơn.
-- method deposit = cấn trừ từ cọc, offset = bù trừ giữa hai hóa đơn (không phải tiền thật).
CREATE TABLE payments (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  client_key TEXT NOT NULL UNIQUE,
  contract_id TEXT NOT NULL REFERENCES contracts(id),
  invoice_id TEXT REFERENCES invoices(id),
  kind TEXT NOT NULL CHECK (kind IN ('deposit_in','deposit_out','payment','refund')),
  method TEXT NOT NULL CHECK (method IN ('cash','transfer','card','deposit','offset')),
  amount INTEGER NOT NULL CHECK (amount > 0),
  note TEXT NOT NULL DEFAULT '',
  shift_id TEXT REFERENCES shifts(id),
  created_by TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_payments_contract ON payments(contract_id);
CREATE INDEX idx_payments_invoice ON payments(invoice_id);
CREATE INDEX idx_payments_time ON payments(created_at);

CREATE TABLE tickets (
  id TEXT PRIMARY KEY,
  room_id TEXT NOT NULL REFERENCES rooms(id),
  title TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK (status IN ('open','doing','done','cancelled')),
  cost INTEGER NOT NULL DEFAULT 0,
  charged_contract_id TEXT,
  created_by TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  closed_at INTEGER
);
CREATE INDEX idx_tickets_room ON tickets(room_id, status);
`,
  },
];
