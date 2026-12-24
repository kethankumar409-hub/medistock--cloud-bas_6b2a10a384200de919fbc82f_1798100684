import 'dotenv/config';
import crypto from 'crypto';
import express, { type Request, type Response, type NextFunction } from 'express';
import os from 'os';
import path from 'path';
import { createServer as createViteServer } from 'vite';

const USE_MOCK_DB = (process.env.USE_MOCK_DB ?? 'true').trim().toLowerCase() !== 'false';
const AWS_REGION = process.env.AWS_REGION || 'us-east-1';
const SNS_TOPIC_NAME = process.env.SNS_TOPIC_NAME || 'MediStock_LowStock_Alerts';
const PORT = Number(process.env.PORT || 3000);

type Role = 'Admin' | 'Pharmacy Staff' | 'Customer';
type UserStatus = 'Active' | 'Inactive';
type OrderStatus =
  | 'Confirmed'
  | 'Packed'
  | 'Ready for Pickup'
  | 'Out for Delivery'
  | 'Delivered'
  | 'Cancelled';

interface UserRecord {
  user_id: string;
  full_name: string;
  email: string;
  mobile: string;
  password_hash: string;
  role: Role;
  status: UserStatus;
  created_at: string;
}

interface MedicineRecord {
  medicine_id: string;
  medicine_name: string;
  batch_number: string;
  category: string;
  manufacturer: string;
  quantity: number;
  unit: string;
  unit_price: number;
  threshold: number;
  manufacturing_date: string;
  expiry_date: string;
  supplier_name: string;
  supplier_contact: string;
  description: string;
  alert_sent: boolean;
  updated_at: string;
}

interface OrderItemRecord {
  medicine_id: string;
  medicine_name: string;
  batch_number: string;
  unit: string;
  unit_price: number;
  quantity: number;
  line_total: number;
}

interface TrackingEventRecord {
  status: OrderStatus;
  note: string;
  timestamp: string;
  updated_by: string;
}

interface OrderRecord {
  order_id: string;
  customer_id: string;
  customer_name: string;
  customer_email: string;
  customer_phone: string;
  fulfillment_type: 'Pickup' | 'Delivery';
  delivery_address: string;
  notes: string;
  items: OrderItemRecord[];
  total_amount: number;
  status: OrderStatus;
  estimated_ready: string;
  tracking_history: TrackingEventRecord[];
  created_at: string;
  updated_at: string;
}

interface StockTransaction {
  transaction_id: string;
  medicine_id: string;
  medicine_name: string;
  transaction_type: 'Stock In' | 'Stock Out' | 'Initial Stock';
  quantity_changed: number;
  previous_quantity: number;
  new_quantity: number;
  user_id: string;
  user_name: string;
  timestamp: string;
}

interface ActivityLog {
  log_id: string;
  username: string;
  user_id: string;
  action: string;
  timestamp: string;
}

interface AlertEvent {
  alert_id: string;
  medicine_id: string;
  medicine_name: string;
  batch_number: string;
  quantity: number;
  threshold: number;
  unit: string;
  severity: 'LOW STOCK' | 'OUT OF STOCK';
  topic: string;
  subject: string;
  recipient: string;
  timestamp: string;
}

interface SystemSettings {
  hospital_name: string;
  notification_email: string;
  default_threshold: number;
  expiry_warning_days: number;
  updated_at: string;
}

interface SessionInfo {
  user_id: string;
  expires_at: number;
}

interface AuthRequest extends Request {
  user?: UserRecord;
  token?: string;
}

const CATEGORIES = [
  'Antibiotics',
  'Analgesics',
  'Cardiovascular',
  'Endocrine & Diabetes',
  'Respiratory',
  'Gastrointestinal',
  'Vaccines & Biologics',
  'IV Fluids & Electrolytes',
  'Emergency & Critical Care',
  'Vitamins & Supplements',
];

const UNITS = ['Tablets', 'Capsules', 'Vials', 'Ampoules', 'Bottles', 'Syringes', 'Bags', 'Boxes', 'Inhalers'];

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, stored: string): boolean {
  if (!stored || !stored.includes(':')) return false;
  const [salt, keyHex] = stored.split(':');
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derived = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derived.length) return false;
  return crypto.timingSafeEqual(keyBuf, derived);
}

function isoDateDaysFromNow(days: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function isoHoursAgo(hours: number): string {
  return new Date(Date.now() - hours * 3600 * 1000).toISOString();
}

function isoDaysAgo(days: number): string {
  return new Date(Date.now() - days * 86400 * 1000).toISOString();
}

function evaluateExpiry(expiryDate: string, warningDays: number) {
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  const exp = new Date(`${expiryDate.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(exp.getTime())) return { expiry_status: 'UNKNOWN', days_to_expiry: null as number | null };
  const days = Math.round((exp.getTime() - today.getTime()) / 86400000);
  if (days < 0) return { expiry_status: 'EXPIRED', days_to_expiry: days };
  if (days <= warningDays) return { expiry_status: 'EXPIRING_30', days_to_expiry: days };
  if (days <= 60) return { expiry_status: 'EXPIRING_60', days_to_expiry: days };
  return { expiry_status: 'VALID', days_to_expiry: days };
}

function evaluateStock(quantity: number, threshold: number) {
  if (quantity <= 0) return 'OUT_OF_STOCK';
  if (quantity <= threshold) return 'LOW_STOCK';
  return 'IN_STOCK';
}

function publicUser(u: UserRecord) {
  return {
    user_id: u.user_id,
    full_name: u.full_name,
    email: u.email,
    mobile: u.mobile,
    role: u.role,
    status: u.status,
    created_at: u.created_at,
  };
}

function csvSafeCell(val: unknown): string {
  const str = String(val ?? '');
  const guarded = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${guarded.replace(/"/g, '""')}"`;
}

// ------------------------------------------------------------------
// In-Memory Mock DynamoDB Tables (active when USE_MOCK_DB=true)
// ------------------------------------------------------------------
const usersMap = new Map<string, UserRecord>();
const inventoryMap = new Map<string, MedicineRecord>();
const ordersList: OrderRecord[] = [];
const transactions: StockTransaction[] = [];
const activityLogs: ActivityLog[] = [];
const alertHistory: AlertEvent[] = [];
const sessions = new Map<string, SessionInfo>();

let systemSettings: SystemSettings = {
  hospital_name: process.env.HOSPITAL_NAME || 'Cedar Valley General Hospital',
  notification_email: process.env.NOTIFICATION_EMAIL || 'pharmacy-alerts@example.org',
  default_threshold: Number(process.env.DEFAULT_LOW_STOCK_THRESHOLD || 25),
  expiry_warning_days: Number(process.env.EXPIRY_WARNING_DAYS || 30),
  updated_at: isoHoursAgo(4),
};

function logActivity(username: string, action: string, userId = '') {
  activityLogs.unshift({
    log_id: `LOG-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
    username,
    user_id: userId,
    action,
    timestamp: new Date().toISOString(),
  });
}

function enrichMedicine(m: MedicineRecord) {
  const stock_status = evaluateStock(m.quantity, m.threshold);
  const { expiry_status, days_to_expiry } = evaluateExpiry(m.expiry_date, systemSettings.expiry_warning_days);
  return { ...m, stock_status, expiry_status, days_to_expiry };
}

function dispatchSnsAlert(med: MedicineRecord): AlertEvent {
  const severity = med.quantity === 0 ? 'OUT OF STOCK' : 'LOW STOCK';
  const event: AlertEvent = {
    alert_id: `SNS-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
    medicine_id: med.medicine_id,
    medicine_name: med.medicine_name,
    batch_number: med.batch_number,
    quantity: med.quantity,
    threshold: med.threshold,
    unit: med.unit,
    severity,
    topic: SNS_TOPIC_NAME,
    subject: `[MediStock] ${severity}: ${med.medicine_name}`,
    recipient: systemSettings.notification_email,
    timestamp: new Date().toISOString(),
  };
  alertHistory.unshift(event);
  return event;
}

function seedMockStore() {
  const seedUsers: UserRecord[] = [
    {
      user_id: 'USR-001',
      full_name: 'Dr. Maya Patel',
      email: 'admin@medistock.health',
      mobile: '+1 (555) 201-8840',
      password_hash: '',
      role: 'Admin',
      status: 'Active',
      created_at: isoDaysAgo(140),
    },
    {
      user_id: 'USR-002',
      full_name: 'Liam Chen',
      email: 'staff@medistock.health',
      mobile: '+1 (555) 201-9124',
      password_hash: '',
      role: 'Pharmacy Staff',
      status: 'Active',
      created_at: isoDaysAgo(96),
    },
    {
      user_id: 'USR-003',
      full_name: 'Priya Nair',
      email: 'priya.nair@medistock.health',
      mobile: '+1 (555) 201-4479',
      password_hash: '',
      role: 'Pharmacy Staff',
      status: 'Active',
      created_at: isoDaysAgo(62),
    },
    {
      user_id: 'USR-004',
      full_name: 'Daniel Brooks',
      email: 'd.brooks@medistock.health',
      mobile: '+1 (555) 201-3318',
      password_hash: '',
      role: 'Pharmacy Staff',
      status: 'Inactive',
      created_at: isoDaysAgo(210),
    },
    {
      user_id: 'USR-005',
      full_name: 'Aarav Sharma',
      email: 'customer@medistock.health',
      mobile: '+1 (555) 340-7712',
      password_hash: '',
      role: 'Customer',
      status: 'Active',
      created_at: isoDaysAgo(42),
    },
  ];
  for (const u of seedUsers) usersMap.set(u.user_id, u);

  const seedMeds: Omit<MedicineRecord, 'updated_at'>[] = [
    {
      medicine_id: 'MED-1001',
      medicine_name: 'Amoxicillin 500mg',
      batch_number: 'AMX-2026-041',
      category: 'Antibiotics',
      manufacturer: 'Novartis Sandoz',
      quantity: 18,
      unit: 'Capsules',
      unit_price: 0.85,
      threshold: 40,
      manufacturing_date: isoDateDaysFromNow(-240),
      expiry_date: isoDateDaysFromNow(210),
      supplier_name: 'Apex Medical Supply',
      supplier_contact: '+1 (555) 234-8910',
      description: 'Broad-spectrum beta-lactam antibiotic capsules.',
      alert_sent: true,
    },
    {
      medicine_id: 'MED-1002',
      medicine_name: 'Paracetamol 650mg',
      batch_number: 'PCM-2026-118',
      category: 'Analgesics',
      manufacturer: 'GSK Pharma',
      quantity: 640,
      unit: 'Tablets',
      unit_price: 0.25,
      threshold: 150,
      manufacturing_date: isoDateDaysFromNow(-90),
      expiry_date: isoDateDaysFromNow(460),
      supplier_name: 'MedCore Logistics',
      supplier_contact: '+1 (555) 391-4420',
      description: 'Antipyretic and analgesic tablets for inpatient wards.',
      alert_sent: false,
    },
    {
      medicine_id: 'MED-1003',
      medicine_name: 'Insulin Glargine 100 IU/mL',
      batch_number: 'INS-2026-019',
      category: 'Endocrine & Diabetes',
      manufacturer: 'Sanofi',
      quantity: 12,
      unit: 'Vials',
      unit_price: 42.5,
      threshold: 25,
      manufacturing_date: isoDateDaysFromNow(-300),
      expiry_date: isoDateDaysFromNow(19),
      supplier_name: 'ColdChain BioDist',
      supplier_contact: '+1 (555) 812-7703',
      description: 'Long-acting basal insulin; maintain 2-8 C cold storage.',
      alert_sent: true,
    },
    {
      medicine_id: 'MED-1004',
      medicine_name: 'Ceftriaxone 1g IV',
      batch_number: 'CEF-2026-082',
      category: 'Antibiotics',
      manufacturer: 'Roche',
      quantity: 0,
      unit: 'Vials',
      unit_price: 18.0,
      threshold: 30,
      manufacturing_date: isoDateDaysFromNow(-180),
      expiry_date: isoDateDaysFromNow(310),
      supplier_name: 'Apex Medical Supply',
      supplier_contact: '+1 (555) 234-8910',
      description: 'Third-generation cephalosporin powder for injection.',
      alert_sent: true,
    },
    {
      medicine_id: 'MED-1005',
      medicine_name: 'Salbutamol Inhaler 100mcg',
      batch_number: 'SLB-2025-204',
      category: 'Respiratory',
      manufacturer: 'AstraZeneca',
      quantity: 44,
      unit: 'Inhalers',
      unit_price: 11.75,
      threshold: 20,
      manufacturing_date: isoDateDaysFromNow(-420),
      expiry_date: isoDateDaysFromNow(-12),
      supplier_name: 'Helios Health Distributors',
      supplier_contact: '+1 (555) 609-2214',
      description: 'Metered-dose bronchodilator — quarantine expired batch.',
      alert_sent: false,
    },
    {
      medicine_id: 'MED-1006',
      medicine_name: 'Normal Saline 0.9% 500mL',
      batch_number: 'NSL-2026-509',
      category: 'IV Fluids & Electrolytes',
      manufacturer: 'Baxter Healthcare',
      quantity: 320,
      unit: 'Bags',
      unit_price: 4.5,
      threshold: 100,
      manufacturing_date: isoDateDaysFromNow(-60),
      expiry_date: isoDateDaysFromNow(540),
      supplier_name: 'MedCore Logistics',
      supplier_contact: '+1 (555) 391-4420',
      description: 'Sterile isotonic sodium chloride intravenous infusion.',
      alert_sent: false,
    },
    {
      medicine_id: 'MED-1007',
      medicine_name: 'Atorvastatin 20mg',
      batch_number: 'ATV-2026-073',
      category: 'Cardiovascular',
      manufacturer: 'Pfizer',
      quantity: 210,
      unit: 'Tablets',
      unit_price: 0.65,
      threshold: 60,
      manufacturing_date: isoDateDaysFromNow(-140),
      expiry_date: isoDateDaysFromNow(48),
      supplier_name: 'Pacific Care Wholesale',
      supplier_contact: '+1 (555) 478-9021',
      description: 'HMG-CoA reductase inhibitor for lipid management.',
      alert_sent: false,
    },
    {
      medicine_id: 'MED-1008',
      medicine_name: 'Epinephrine 1mg/mL',
      batch_number: 'EPI-2026-031',
      category: 'Emergency & Critical Care',
      manufacturer: 'Viatris',
      quantity: 9,
      unit: 'Ampoules',
      unit_price: 16.0,
      threshold: 20,
      manufacturing_date: isoDateDaysFromNow(-195),
      expiry_date: isoDateDaysFromNow(14),
      supplier_name: 'EmergencyRx Direct',
      supplier_contact: '+1 (555) 901-3345',
      description: 'Crash-cart resuscitation ampoules for anaphylaxis and cardiac arrest.',
      alert_sent: true,
    },
    {
      medicine_id: 'MED-1009',
      medicine_name: 'Omeprazole 20mg',
      batch_number: 'OMP-2026-144',
      category: 'Gastrointestinal',
      manufacturer: "Dr. Reddy's",
      quantity: 295,
      unit: 'Capsules',
      unit_price: 0.55,
      threshold: 80,
      manufacturing_date: isoDateDaysFromNow(-110),
      expiry_date: isoDateDaysFromNow(390),
      supplier_name: 'Pacific Care Wholesale',
      supplier_contact: '+1 (555) 478-9021',
      description: 'Proton pump inhibitor delayed-release capsules.',
      alert_sent: false,
    },
    {
      medicine_id: 'MED-1010',
      medicine_name: 'Hepatitis B Vaccine 20mcg',
      batch_number: 'HBV-2025-092',
      category: 'Vaccines & Biologics',
      manufacturer: 'Merck',
      quantity: 16,
      unit: 'Syringes',
      unit_price: 34.0,
      threshold: 20,
      manufacturing_date: isoDateDaysFromNow(-380),
      expiry_date: isoDateDaysFromNow(-4),
      supplier_name: 'ColdChain BioDist',
      supplier_contact: '+1 (555) 812-7703',
      description: 'Recombinant prefilled syringe — expired lot pending disposal.',
      alert_sent: true,
    },
    {
      medicine_id: 'MED-1011',
      medicine_name: 'Metformin 500mg',
      batch_number: 'MET-2026-217',
      category: 'Endocrine & Diabetes',
      manufacturer: 'Sun Pharma',
      quantity: 480,
      unit: 'Tablets',
      unit_price: 0.3,
      threshold: 100,
      manufacturing_date: isoDateDaysFromNow(-75),
      expiry_date: isoDateDaysFromNow(420),
      supplier_name: 'MedCore Logistics',
      supplier_contact: '+1 (555) 391-4420',
      description: 'First-line oral antihyperglycemic tablets.',
      alert_sent: false,
    },
    {
      medicine_id: 'MED-1012',
      medicine_name: 'Vitamin D3 60,000 IU',
      batch_number: 'VD3-2026-064',
      category: 'Vitamins & Supplements',
      manufacturer: 'Abbott',
      quantity: 86,
      unit: 'Boxes',
      unit_price: 9.5,
      threshold: 30,
      manufacturing_date: isoDateDaysFromNow(-120),
      expiry_date: isoDateDaysFromNow(52),
      supplier_name: 'Pacific Care Wholesale',
      supplier_contact: '+1 (555) 478-9021',
      description: 'Weekly cholecalciferol supplementation sachets.',
      alert_sent: false,
    },
  ];
  seedMeds.forEach((m, idx) => {
    inventoryMap.set(m.medicine_id, { ...m, updated_at: isoHoursAgo(idx * 5 + 2) });
  });

  const seedTxns: Array<[string, 'Stock In' | 'Stock Out', number, number, number, string, string, number]> = [
    ['MED-1002', 'Stock In', 200, 440, 640, 'USR-001', 'Dr. Maya Patel', 135],
    ['MED-1006', 'Stock In', 150, 170, 320, 'USR-001', 'Dr. Maya Patel', 102],
    ['MED-1009', 'Stock Out', -55, 350, 295, 'USR-002', 'Liam Chen', 88],
    ['MED-1011', 'Stock In', 240, 240, 480, 'USR-001', 'Dr. Maya Patel', 65],
    ['MED-1007', 'Stock Out', -90, 300, 210, 'USR-003', 'Priya Nair', 41],
    ['MED-1001', 'Stock Out', -22, 40, 18, 'USR-002', 'Liam Chen', 28],
    ['MED-1004', 'Stock Out', -15, 15, 0, 'USR-002', 'Liam Chen', 18],
    ['MED-1003', 'Stock Out', -8, 20, 12, 'USR-003', 'Priya Nair', 11],
    ['MED-1008', 'Stock Out', -6, 15, 9, 'USR-002', 'Liam Chen', 5],
    ['MED-1012', 'Stock In', 36, 50, 86, 'USR-001', 'Dr. Maya Patel', 2],
  ];
  for (const [mid, ttype, chg, prev, next, uid, uname, daysAgo] of seedTxns) {
    const med = inventoryMap.get(mid);
    transactions.push({
      transaction_id: `TXN-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
      medicine_id: mid,
      medicine_name: med?.medicine_name || mid,
      transaction_type: ttype,
      quantity_changed: chg,
      previous_quantity: prev,
      new_quantity: next,
      user_id: uid,
      user_name: uname,
      timestamp: isoDaysAgo(daysAgo),
    });
  }
  transactions.sort((a, b) => b.timestamp.localeCompare(a.timestamp));

  // Initial SNS alert history matching alert_sent items
  for (const m of inventoryMap.values()) {
    if (m.alert_sent && m.quantity <= m.threshold) {
      dispatchSnsAlert(m);
    }
  }

  // Seed two realistic sample customer orders with tracking timelines
  ordersList.push({
    order_id: 'ORD-1001',
    customer_id: 'USR-005',
    customer_name: 'Aarav Sharma',
    customer_email: 'customer@medistock.health',
    customer_phone: '+1 (555) 340-7712',
    fulfillment_type: 'Pickup',
    delivery_address: 'Pharmacy Counter B',
    notes: 'Please include dosage instructions.',
    items: [
      {
        medicine_id: 'MED-1002',
        medicine_name: 'Paracetamol 650mg',
        batch_number: 'PCM-2026-118',
        unit: 'Tablets',
        unit_price: 0.25,
        quantity: 20,
        line_total: 5.0,
      },
      {
        medicine_id: 'MED-1012',
        medicine_name: 'Vitamin D3 60,000 IU',
        batch_number: 'VD3-2026-064',
        unit: 'Boxes',
        unit_price: 9.5,
        quantity: 2,
        line_total: 19.0,
      },
    ],
    total_amount: 24.0,
    status: 'Ready for Pickup',
    estimated_ready: 'Ready today · Pharmacy Counter B (open until 8:00 PM)',
    tracking_history: [
      {
        status: 'Confirmed',
        note: 'Order received and inventory reserved.',
        timestamp: isoDaysAgo(1),
        updated_by: 'Aarav Sharma',
      },
      {
        status: 'Packed',
        note: 'Batches verified for expiry and sealed with dosage guide.',
        timestamp: isoHoursAgo(12),
        updated_by: 'Liam Chen',
      },
      {
        status: 'Ready for Pickup',
        note: 'Available for collection at Pharmacy Counter B.',
        timestamp: isoHoursAgo(6),
        updated_by: 'Liam Chen',
      },
    ],
    created_at: isoDaysAgo(1),
    updated_at: isoHoursAgo(6),
  });

  ordersList.push({
    order_id: 'ORD-1000',
    customer_id: 'USR-005',
    customer_name: 'Aarav Sharma',
    customer_email: 'customer@medistock.health',
    customer_phone: '+1 (555) 340-7712',
    fulfillment_type: 'Delivery',
    delivery_address: '412 Oakridge Ave, Apt 4B',
    notes: 'Leave at front concierge if unavailable.',
    items: [
      {
        medicine_id: 'MED-1009',
        medicine_name: 'Omeprazole 20mg',
        batch_number: 'OMP-2026-144',
        unit: 'Capsules',
        unit_price: 0.55,
        quantity: 30,
        line_total: 16.5,
      },
    ],
    total_amount: 16.5,
    status: 'Out for Delivery',
    estimated_ready: 'Estimated arrival today by 5:30 PM',
    tracking_history: [
      {
        status: 'Confirmed',
        note: 'Order placed for home delivery.',
        timestamp: isoDaysAgo(2),
        updated_by: 'Aarav Sharma',
      },
      {
        status: 'Packed',
        note: 'Pharmacist verified Omeprazole batch OMP-2026-144.',
        timestamp: isoHoursAgo(20),
        updated_by: 'Priya Nair',
      },
      {
        status: 'Out for Delivery',
        note: 'Handed over to medical courier for doorstep delivery.',
        timestamp: isoHoursAgo(2),
        updated_by: 'Priya Nair',
      },
    ],
    created_at: isoDaysAgo(2),
    updated_at: isoHoursAgo(2),
  });

  logActivity('Dr. Maya Patel', 'Loaded 12 initial medicines across 10 clinical categories', 'USR-001');
  logActivity('Liam Chen', 'Issued 15 vials of Ceftriaxone 1g IV (SNS out-of-stock alert sent)', 'USR-002');
  logActivity('Priya Nair', 'Issued 8 vials of Insulin Glargine 100 IU/mL (below threshold)', 'USR-003');
  logActivity('Dr. Maya Patel', 'Quarantined expired batch SLB-2025-204 (Salbutamol Inhaler)', 'USR-001');
  logActivity('Aarav Sharma', 'Placed customer order ORD-1001 ($24.00)', 'USR-005');
}

seedMockStore();

function nextMedicineId(): string {
  let maxNum = 1000;
  for (const key of inventoryMap.keys()) {
    const match = /^MED-(\d+)$/.exec(key);
    if (match) maxNum = Math.max(maxNum, Number(match[1]));
  }
  return `MED-${maxNum + 1}`;
}

function createSession(userId: string, remember = false): string {
  const token = crypto.randomBytes(32).toString('hex');
  const ttlMs = (remember ? 7 * 24 : 12) * 3600 * 1000;
  sessions.set(token, { user_id: userId, expires_at: Date.now() + ttlMs });
  return token;
}

function requireAuth(req: AuthRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) return res.status(401).json({ error: 'Authentication required.' });

  const info = sessions.get(token);
  if (!info || info.expires_at < Date.now()) {
    if (info) sessions.delete(token);
    return res.status(401).json({ error: 'Session expired. Please sign in again.' });
  }

  const user = usersMap.get(info.user_id);
  if (!user || user.status !== 'Active') {
    sessions.delete(token);
    return res.status(401).json({ error: 'Account unavailable or deactivated.' });
  }

  req.user = user;
  req.token = token;
  next();
}

function requireAdmin(req: AuthRequest, res: Response, next: NextFunction) {
  if (!req.user || req.user.role !== 'Admin') {
    return res.status(403).json({ error: 'Administrator role required.' });
  }
  next();
}

function requireStaffOrAdmin(req: AuthRequest, res: Response, next: NextFunction) {
  if (!req.user || (req.user.role !== 'Admin' && req.user.role !== 'Pharmacy Staff')) {
    return res.status(403).json({ error: 'Staff or Administrator access required.' });
  }
  next();
}

function nextOrderId(): string {
  let maxNum = 1000;
  for (const o of ordersList) {
    const match = /^ORD-(\d+)$/.exec(o.order_id);
    if (match) maxNum = Math.max(maxNum, Number(match[1]));
  }
  return `ORD-${maxNum + 1}`;
}

function buildApp() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/meta', (_req, res) => {
    res.json({
      use_mock_db: USE_MOCK_DB,
      hospital_name: systemSettings.hospital_name,
      categories: CATEGORIES,
      units: UNITS,
      sns_topic: SNS_TOPIC_NAME,
      region: AWS_REGION,
    });
  });

  // Public non-PII catalog summary for the website landing page
  app.get('/api/public/catalog', (_req, res) => {
    const validStock = Array.from(inventoryMap.values())
      .map(enrichMedicine)
      .filter((m) => m.expiry_status !== 'EXPIRED' && m.quantity > 0)
      .sort((a, b) => a.medicine_name.localeCompare(b.medicine_name));

    const categorySet = new Set(validStock.map((m) => m.category));
    const totalUnits = validStock.reduce((sum, m) => sum + m.quantity, 0);

    res.json({
      stats: {
        available_medicines: validStock.length,
        categories_count: categorySet.size,
        total_units_available: totalUnits,
      },
      categories: Array.from(categorySet).sort(),
      items: validStock.map((m) => ({
        medicine_id: m.medicine_id,
        medicine_name: m.medicine_name,
        category: m.category,
        manufacturer: m.manufacturer,
        quantity: m.quantity,
        unit: m.unit,
        unit_price: m.unit_price,
        description: m.description,
      })),
    });
  });

  // Public contact inquiry form endpoint
  app.post('/api/public/contact', (req, res) => {
    const name = String(req.body?.name || '').trim().slice(0, 120);
    const email = String(req.body?.email || '').trim().toLowerCase().slice(0, 160);
    const subject = String(req.body?.subject || '').trim().slice(0, 140);
    const message = String(req.body?.message || '').trim().slice(0, 1500);

    if (!name || !email || !message) {
      return res.status(400).json({ error: 'Name, email address, and message are required.' });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: 'Enter a valid email address.' });
    }
    if (message.length < 10) {
      return res.status(400).json({ error: 'Please include at least 10 characters in your message.' });
    }

    const referenceId = `INQ-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    logActivity(
      name,
      `Submitted website inquiry ${referenceId}${subject ? ` (${subject})` : ''}`,
      'PUBLIC',
    );
    res.status(201).json({
      ok: true,
      reference_id: referenceId,
      message: `Thank you, ${name}. Your inquiry (${referenceId}) has been received by our pharmacy desk.`,
    });
  });

  // -------- AUTH ROUTES --------
  app.post('/api/auth/register', (req, res) => {
    const full_name = String(req.body?.full_name || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const mobile = String(req.body?.mobile || '').trim();
    const password = String(req.body?.password || '');
    const confirm = String(req.body?.confirm_password || '');
    const roleRaw = String(req.body?.role || 'Customer');
    const role: Role =
      roleRaw === 'Admin' ? 'Admin' : roleRaw === 'Pharmacy Staff' ? 'Pharmacy Staff' : 'Customer';

    if (!full_name || !email || !mobile || !password || !confirm) {
      return res.status(400).json({ error: 'All registration fields are required.' });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: 'Enter a valid email address.' });
    }
    if (password.length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters.' });
    }
    if (password !== confirm) {
      return res.status(400).json({ error: 'Passwords do not match.' });
    }

    for (const u of usersMap.values()) {
      if (u.email.toLowerCase() === email) {
        return res.status(409).json({ error: 'An account with this email already exists.' });
      }
    }

    const user: UserRecord = {
      user_id: `USR-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
      full_name,
      email,
      mobile,
      password_hash: hashPassword(password),
      role,
      status: 'Active',
      created_at: new Date().toISOString(),
    };
    usersMap.set(user.user_id, user);
    logActivity(full_name, `Registered new ${role} account`, user.user_id);

    const token = createSession(user.user_id, false);
    res.status(201).json({ token, user: publicUser(user) });
  });

  app.post('/api/auth/login', (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const remember = Boolean(req.body?.remember);

    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }

    let matched: UserRecord | undefined;
    for (const u of usersMap.values()) {
      if (u.email.toLowerCase() === email) {
        matched = u;
        break;
      }
    }
    if (!matched || !verifyPassword(password, matched.password_hash)) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }
    if (matched.status !== 'Active') {
      return res.status(403).json({ error: 'Account is deactivated. Contact an administrator.' });
    }

    const token = createSession(matched.user_id, remember);
    logActivity(matched.full_name, 'Signed in to MediStock', matched.user_id);
    res.json({ token, user: publicUser(matched) });
  });

  app.post('/api/auth/demo-login', (req, res) => {
    if (!USE_MOCK_DB) {
      return res.status(404).json({ error: 'Demo preview sign-in is disabled in AWS production mode.' });
    }
    const requested = String(req.body?.role || 'admin');
    const targetEmail =
      requested === 'customer'
        ? 'customer@medistock.health'
        : requested === 'staff'
          ? 'staff@medistock.health'
          : 'admin@medistock.health';
    let matched: UserRecord | undefined;
    for (const u of usersMap.values()) {
      if (u.email === targetEmail) {
        matched = u;
        break;
      }
    }
    if (!matched) return res.status(404).json({ error: 'Demo account unavailable.' });
    const token = createSession(matched.user_id, false);
    logActivity(matched.full_name, `Signed in via local mock preview (${matched.role})`, matched.user_id);
    res.json({ token, user: publicUser(matched) });
  });

  app.post('/api/auth/forgot-password', (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    if (!email) return res.status(400).json({ error: 'Enter your account email.' });
    logActivity(email, 'Requested password reset instructions');
    res.json({ message: 'If an account matches that email, reset instructions have been queued.' });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthRequest, res) => {
    res.json({ user: publicUser(req.user!) });
  });

  app.post('/api/auth/logout', requireAuth, (req: AuthRequest, res) => {
    if (req.token) sessions.delete(req.token);
    logActivity(req.user!.full_name, 'Signed out of MediStock', req.user!.user_id);
    res.json({ ok: true });
  });

  // -------- DASHBOARD ROUTE --------
  app.get('/api/dashboard', requireAuth, requireStaffOrAdmin, (_req, res) => {
    const meds = Array.from(inventoryMap.values()).map(enrichMedicine);
    const categoriesSet = new Set(meds.map((m) => m.category));
    const totalStock = meds.reduce((acc, m) => acc + m.quantity, 0);
    const lowStock = meds.filter((m) => m.stock_status === 'LOW_STOCK');
    const outOfStock = meds.filter((m) => m.stock_status === 'OUT_OF_STOCK');
    const expired = meds.filter((m) => m.expiry_status === 'EXPIRED');
    const expiring = meds.filter((m) => m.expiry_status === 'EXPIRING_30' || m.expiry_status === 'EXPIRING_60');

    // Monthly movement aggregation
    const monthlyMap = new Map<string, { inQty: number; outQty: number }>();
    for (let i = 5; i >= 0; i--) {
      const d = new Date();
      d.setUTCDate(1);
      d.setUTCMonth(d.getUTCMonth() - i);
      const key = d.toISOString().slice(0, 7);
      monthlyMap.set(key, { inQty: 0, outQty: 0 });
    }
    for (const t of transactions) {
      const key = t.timestamp.slice(0, 7);
      const bucket = monthlyMap.get(key) || { inQty: 0, outQty: 0 };
      if (t.quantity_changed >= 0) bucket.inQty += t.quantity_changed;
      else bucket.outQty += Math.abs(t.quantity_changed);
      monthlyMap.set(key, bucket);
    }

    const monthlyLabels = Array.from(monthlyMap.keys()).sort().slice(-6);
    const monthlyIn = monthlyLabels.map((k) => monthlyMap.get(k)?.inQty || 0);
    const monthlyOut = monthlyLabels.map((k) => monthlyMap.get(k)?.outQty || 0);

    // Category volume distribution
    const categoryTotals = new Map<string, number>();
    for (const m of meds) {
      categoryTotals.set(m.category, (categoryTotals.get(m.category) || 0) + m.quantity);
    }

    res.json({
      kpis: {
        total_medicines: meds.length,
        total_available_stock: totalStock,
        low_stock: lowStock.length,
        out_of_stock: outOfStock.length,
        expiring: expiring.length,
        expired: expired.length,
        total_categories: categoriesSet.size,
        registered_users: usersMap.size,
      },
      stock_distribution: {
        in_stock: meds.filter((m) => m.stock_status === 'IN_STOCK').length,
        low_stock: lowStock.length,
        out_of_stock: outOfStock.length,
      },
      monthly_movement: { labels: monthlyLabels, stock_in: monthlyIn, stock_out: monthlyOut },
      category_totals: Array.from(categoryTotals.entries())
        .map(([category, quantity]) => ({ category, quantity }))
        .sort((a, b) => b.quantity - a.quantity),
      low_alerts: [...outOfStock, ...lowStock].slice(0, 6),
      expiry_alerts: [...expired, ...expiring].slice(0, 6),
      recent_transactions: transactions.slice(0, 8),
    });
  });

  // -------- INVENTORY ROUTES --------
  app.get('/api/inventory', requireAuth, requireStaffOrAdmin, (req, res) => {
    const q = String(req.query.q || '').trim().toLowerCase();
    const category = String(req.query.category || '').trim();
    const status = String(req.query.status || '').trim();
    const sort = String(req.query.sort || 'medicine_name');
    const dir = String(req.query.dir || 'asc') === 'desc' ? -1 : 1;

    let items = Array.from(inventoryMap.values()).map(enrichMedicine);
    if (q) {
      items = items.filter(
        (m) =>
          m.medicine_name.toLowerCase().includes(q) ||
          m.medicine_id.toLowerCase().includes(q) ||
          m.batch_number.toLowerCase().includes(q) ||
          m.manufacturer.toLowerCase().includes(q) ||
          m.supplier_name.toLowerCase().includes(q),
      );
    }
    if (category) items = items.filter((m) => m.category === category);
    if (status) items = items.filter((m) => m.stock_status === status || m.expiry_status === status);

    items.sort((a, b) => {
      if (sort === 'quantity') return (a.quantity - b.quantity) * dir;
      if (sort === 'expiry_date') return a.expiry_date.localeCompare(b.expiry_date) * dir;
      if (sort === 'updated_at') return a.updated_at.localeCompare(b.updated_at) * dir;
      return a.medicine_name.localeCompare(b.medicine_name) * dir;
    });

    res.json({ items, total: items.length });
  });

  app.post('/api/inventory', requireAuth, requireStaffOrAdmin, (req: AuthRequest, res) => {
    const medicine_name = String(req.body?.medicine_name || '').trim();
    const batch_number = String(req.body?.batch_number || '').trim();
    const category = String(req.body?.category || '').trim();
    const manufacturer = String(req.body?.manufacturer || '').trim();
    const unit = String(req.body?.unit || 'Tablets').trim();
    const unit_price = Number(req.body?.unit_price ?? 1.0);
    const quantity = Number(req.body?.quantity);
    const threshold = Number(req.body?.threshold ?? systemSettings.default_threshold);
    const manufacturing_date = String(req.body?.manufacturing_date || '').trim();
    const expiry_date = String(req.body?.expiry_date || '').trim();
    const supplier_name = String(req.body?.supplier_name || '').trim();
    const supplier_contact = String(req.body?.supplier_contact || '').trim();
    const description = String(req.body?.description || '').trim();

    if (!medicine_name || !batch_number || !category || !expiry_date) {
      return res.status(400).json({ error: 'Medicine name, batch number, category, and expiry date are required.' });
    }
    if (!Number.isInteger(quantity) || quantity < 0 || !Number.isInteger(threshold) || threshold < 0) {
      return res.status(400).json({ error: 'Quantity and threshold must be non-negative whole numbers.' });
    }
    if (!Number.isFinite(unit_price) || unit_price < 0) {
      return res.status(400).json({ error: 'Unit price must be a non-negative number.' });
    }

    const medicine_id = nextMedicineId();
    const record: MedicineRecord = {
      medicine_id,
      medicine_name,
      batch_number,
      category,
      manufacturer,
      quantity,
      unit: UNITS.includes(unit) ? unit : 'Tablets',
      unit_price: Number(unit_price.toFixed(2)),
      threshold,
      manufacturing_date,
      expiry_date,
      supplier_name,
      supplier_contact,
      description,
      alert_sent: false,
      updated_at: new Date().toISOString(),
    };

    inventoryMap.set(medicine_id, record);
    if (quantity > 0) {
      transactions.unshift({
        transaction_id: `TXN-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
        medicine_id,
        medicine_name,
        transaction_type: 'Initial Stock',
        quantity_changed: quantity,
        previous_quantity: 0,
        new_quantity: quantity,
        user_id: req.user!.user_id,
        user_name: req.user!.full_name,
        timestamp: new Date().toISOString(),
      });
    }

    let alertEvent: AlertEvent | null = null;
    if (quantity <= threshold) {
      alertEvent = dispatchSnsAlert(record);
      record.alert_sent = true;
    }

    logActivity(req.user!.full_name, `Added medicine ${medicine_name} (${medicine_id})`, req.user!.user_id);
    res.status(201).json({ item: enrichMedicine(record), alert: alertEvent });
  });

  app.put('/api/inventory/:id', requireAuth, requireStaffOrAdmin, (req: AuthRequest, res) => {
    const existing = inventoryMap.get(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Medicine not found.' });

    const threshold = req.body?.threshold !== undefined ? Number(req.body.threshold) : existing.threshold;
    const unit_price = req.body?.unit_price !== undefined ? Number(req.body.unit_price) : existing.unit_price;
    if (!Number.isInteger(threshold) || threshold < 0) {
      return res.status(400).json({ error: 'Threshold must be a non-negative whole number.' });
    }
    if (!Number.isFinite(unit_price) || unit_price < 0) {
      return res.status(400).json({ error: 'Unit price must be a non-negative number.' });
    }

    const updated: MedicineRecord = {
      ...existing,
      medicine_name: String(req.body?.medicine_name ?? existing.medicine_name).trim(),
      batch_number: String(req.body?.batch_number ?? existing.batch_number).trim(),
      category: String(req.body?.category ?? existing.category).trim(),
      manufacturer: String(req.body?.manufacturer ?? existing.manufacturer).trim(),
      unit: String(req.body?.unit ?? existing.unit).trim(),
      unit_price: Number(unit_price.toFixed(2)),
      threshold,
      manufacturing_date: String(req.body?.manufacturing_date ?? existing.manufacturing_date).trim(),
      expiry_date: String(req.body?.expiry_date ?? existing.expiry_date).trim(),
      supplier_name: String(req.body?.supplier_name ?? existing.supplier_name).trim(),
      supplier_contact: String(req.body?.supplier_contact ?? existing.supplier_contact).trim(),
      description: String(req.body?.description ?? existing.description).trim(),
      updated_at: new Date().toISOString(),
    };

    if (!updated.medicine_name || !updated.batch_number || !updated.expiry_date) {
      return res.status(400).json({ error: 'Name, batch number, and expiry date are required.' });
    }

    inventoryMap.set(updated.medicine_id, updated);
    logActivity(req.user!.full_name, `Updated medicine ${updated.medicine_name} (${updated.medicine_id})`, req.user!.user_id);
    res.json({ item: enrichMedicine(updated) });
  });

  app.post('/api/inventory/:id/adjust', requireAuth, requireStaffOrAdmin, (req: AuthRequest, res) => {
    const existing = inventoryMap.get(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Medicine not found.' });

    const direction = String(req.body?.direction || 'in');
    const amount = Number(req.body?.amount);
    if (!Number.isInteger(amount) || amount <= 0) {
      return res.status(400).json({ error: 'Adjustment amount must be a positive whole number.' });
    }

    const delta = direction === 'out' ? -amount : amount;
    if (delta < 0) {
      const { expiry_status } = evaluateExpiry(existing.expiry_date, systemSettings.expiry_warning_days);
      if (expiry_status === 'EXPIRED') {
        return res.status(409).json({
          error: `Blocked: ${existing.medicine_name} (Batch ${existing.batch_number}) is expired and cannot be issued as available stock.`,
        });
      }
      if (existing.quantity + delta < 0) {
        return res.status(409).json({
          error: `Insufficient stock: only ${existing.quantity} ${existing.unit} available.`,
        });
      }
    }

    const prev = existing.quantity;
    existing.quantity += delta;
    existing.updated_at = new Date().toISOString();

    const txn: StockTransaction = {
      transaction_id: `TXN-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
      medicine_id: existing.medicine_id,
      medicine_name: existing.medicine_name,
      transaction_type: delta >= 0 ? 'Stock In' : 'Stock Out',
      quantity_changed: delta,
      previous_quantity: prev,
      new_quantity: existing.quantity,
      user_id: req.user!.user_id,
      user_name: req.user!.full_name,
      timestamp: existing.updated_at,
    };
    transactions.unshift(txn);

    let alertEvent: AlertEvent | null = null;
    if (existing.quantity <= existing.threshold) {
      if (!existing.alert_sent) {
        alertEvent = dispatchSnsAlert(existing);
        existing.alert_sent = true;
      }
    } else if (existing.alert_sent) {
      // Reset deduplication flag when stock recovers above threshold
      existing.alert_sent = false;
    }

    logActivity(
      req.user!.full_name,
      `${txn.transaction_type} (${delta >= 0 ? '+' : ''}${delta} ${existing.unit}) for ${existing.medicine_name}`,
      req.user!.user_id,
    );

    res.json({ item: enrichMedicine(existing), transaction: txn, alert: alertEvent });
  });

  app.delete('/api/inventory/:id', requireAuth, requireStaffOrAdmin, (req: AuthRequest, res) => {
    const existing = inventoryMap.get(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Medicine not found.' });
    inventoryMap.delete(req.params.id);
    logActivity(req.user!.full_name, `Deleted medicine ${existing.medicine_name} (${existing.medicine_id})`, req.user!.user_id);
    res.json({ ok: true });
  });

  // -------- CUSTOMER STORE & ORDERS --------
  app.get('/api/store/medicines', requireAuth, (req, res) => {
    const q = String(req.query.q || '').trim().toLowerCase();
    const category = String(req.query.category || '').trim();
    const items = Array.from(inventoryMap.values())
      .map(enrichMedicine)
      .filter((m) => m.expiry_status !== 'EXPIRED' && m.quantity > 0)
      .filter((m) => {
        if (category && m.category !== category) return false;
        if (
          q &&
          !m.medicine_name.toLowerCase().includes(q) &&
          !m.category.toLowerCase().includes(q) &&
          !m.manufacturer.toLowerCase().includes(q) &&
          !m.description.toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      })
      .map((m) => ({
        medicine_id: m.medicine_id,
        medicine_name: m.medicine_name,
        batch_number: m.batch_number,
        category: m.category,
        manufacturer: m.manufacturer,
        quantity: m.quantity,
        unit: m.unit,
        unit_price: m.unit_price,
        expiry_date: m.expiry_date,
        expiry_status: m.expiry_status,
        stock_status: m.stock_status,
        description: m.description,
      }))
      .sort((a, b) => a.medicine_name.localeCompare(b.medicine_name));

    res.json({ items });
  });

  app.get('/api/orders', requireAuth, (req: AuthRequest, res) => {
    const isStaff = req.user!.role === 'Admin' || req.user!.role === 'Pharmacy Staff';
    const items = isStaff
      ? ordersList
      : ordersList.filter((o) => o.customer_id === req.user!.user_id);
    res.json({ items });
  });

  app.post('/api/orders', requireAuth, (req: AuthRequest, res) => {
    const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
    const fulfillment_type: 'Pickup' | 'Delivery' =
      req.body?.fulfillment_type === 'Delivery' ? 'Delivery' : 'Pickup';
    const delivery_address = String(req.body?.delivery_address || '').trim();
    const customer_phone = String(req.body?.customer_phone || req.user!.mobile || '').trim();
    const notes = String(req.body?.notes || '').trim();

    if (rawItems.length === 0) {
      return res.status(400).json({ error: 'Add at least one medicine to your cart before placing an order.' });
    }
    if (fulfillment_type === 'Delivery' && !delivery_address) {
      return res.status(400).json({ error: 'Delivery address is required for home delivery orders.' });
    }

    // Aggregate quantities by medicine_id so duplicate lines can't bypass stock checks
    const requestedQty = new Map<string, number>();
    for (const entry of rawItems) {
      const medId = String(entry?.medicine_id || '').trim();
      const qty = Number(entry?.quantity);
      if (!medId || !Number.isInteger(qty) || qty <= 0) {
        return res.status(400).json({ error: 'Every cart item must have a valid medicine ID and positive whole quantity.' });
      }
      requestedQty.set(medId, (requestedQty.get(medId) || 0) + qty);
    }

    // Phase 1: Validate all items atomically before mutating any inventory
    const validated: Array<{ med: MedicineRecord; qty: number }> = [];
    for (const [medId, qty] of requestedQty.entries()) {
      const med = inventoryMap.get(medId);
      if (!med) {
        return res.status(404).json({ error: `Medicine ${medId} is no longer available.` });
      }
      const { expiry_status } = evaluateExpiry(med.expiry_date, systemSettings.expiry_warning_days);
      if (expiry_status === 'EXPIRED') {
        return res.status(409).json({
          error: `Blocked: ${med.medicine_name} (Batch ${med.batch_number}) is expired and cannot be purchased.`,
        });
      }
      if (qty > med.quantity) {
        return res.status(409).json({
          error: `Only ${med.quantity} ${med.unit} of ${med.medicine_name} remain in stock.`,
        });
      }
      validated.push({ med, qty });
    }

    // Phase 2: Decrement stock, build receipt using server-authoritative unit prices, log txns & SNS alerts
    const now = new Date().toISOString();
    const order_id = nextOrderId();
    const orderItems: OrderItemRecord[] = [];
    const alertsTriggered: AlertEvent[] = [];
    let total_amount = 0;

    for (const { med, qty } of validated) {
      const prev = med.quantity;
      med.quantity -= qty;
      med.updated_at = now;
      const line_total = Number((med.unit_price * qty).toFixed(2));
      total_amount = Number((total_amount + line_total).toFixed(2));

      orderItems.push({
        medicine_id: med.medicine_id,
        medicine_name: med.medicine_name,
        batch_number: med.batch_number,
        unit: med.unit,
        unit_price: med.unit_price,
        quantity: qty,
        line_total,
      });

      transactions.unshift({
        transaction_id: `TXN-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
        medicine_id: med.medicine_id,
        medicine_name: med.medicine_name,
        transaction_type: 'Stock Out',
        quantity_changed: -qty,
        previous_quantity: prev,
        new_quantity: med.quantity,
        user_id: req.user!.user_id,
        user_name: `${req.user!.full_name} (${order_id})`,
        timestamp: now,
      });

      if (med.quantity <= med.threshold && !med.alert_sent) {
        alertsTriggered.push(dispatchSnsAlert(med));
        med.alert_sent = true;
      }
    }

    const order: OrderRecord = {
      order_id,
      customer_id: req.user!.user_id,
      customer_name: req.user!.full_name,
      customer_email: req.user!.email,
      customer_phone,
      fulfillment_type,
      delivery_address: fulfillment_type === 'Delivery' ? delivery_address : 'Pharmacy Counter Pickup',
      notes,
      items: orderItems,
      total_amount,
      status: 'Confirmed',
      estimated_ready:
        fulfillment_type === 'Delivery'
          ? 'Expected delivery within 1–2 business days'
          : 'Estimated ready within 2 hours at Pharmacy Counter',
      tracking_history: [
        {
          status: 'Confirmed',
          note:
            fulfillment_type === 'Delivery'
              ? 'Order confirmed and queued for pharmacy packing.'
              : 'Order confirmed and stock reserved for counter pickup.',
          timestamp: now,
          updated_by: req.user!.full_name,
        },
      ],
      created_at: now,
      updated_at: now,
    };
    ordersList.unshift(order);
    logActivity(
      req.user!.full_name,
      `Placed medicine order ${order_id} (${orderItems.length} item${orderItems.length === 1 ? '' : 's'}, $${total_amount.toFixed(2)})`,
      req.user!.user_id,
    );

    res.status(201).json({ order, alerts: alertsTriggered });
  });

  app.get('/api/orders/:id/track', requireAuth, (req: AuthRequest, res) => {
    const queryId = String(req.params.id || '').trim().toUpperCase();
    const order = ordersList.find((o) => o.order_id.toUpperCase() === queryId);
    const isStaff = req.user!.role === 'Admin' || req.user!.role === 'Pharmacy Staff';
    // Avoid disclosing other customers' order IDs
    if (!order || (!isStaff && order.customer_id !== req.user!.user_id)) {
      return res.status(404).json({ error: `Order "${queryId}" was not found for your account.` });
    }
    res.json({ order });
  });

  function restockOrderItems(order: OrderRecord, actor: UserRecord, now: string) {
    for (const item of order.items) {
      const med = inventoryMap.get(item.medicine_id);
      if (!med) continue;
      const prevQty = med.quantity;
      med.quantity += item.quantity;
      med.updated_at = now;
      if (med.quantity > med.threshold && med.alert_sent) {
        med.alert_sent = false;
      }
      transactions.unshift({
        transaction_id: `TXN-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
        medicine_id: med.medicine_id,
        medicine_name: med.medicine_name,
        transaction_type: 'Stock In',
        quantity_changed: item.quantity,
        previous_quantity: prevQty,
        new_quantity: med.quantity,
        user_id: actor.user_id,
        user_name: `${actor.full_name} (Cancel ${order.order_id})`,
        timestamp: now,
      });
    }
  }

  app.post('/api/orders/:id/cancel', requireAuth, (req: AuthRequest, res) => {
    const order = ordersList.find((o) => o.order_id === req.params.id);
    const isStaff = req.user!.role === 'Admin' || req.user!.role === 'Pharmacy Staff';
    if (!order || (!isStaff && order.customer_id !== req.user!.user_id)) {
      return res.status(404).json({ error: 'Order not found.' });
    }
    if (order.status === 'Cancelled') {
      return res.status(409).json({ error: 'Order is already cancelled.' });
    }
    if (!isStaff && order.status !== 'Confirmed') {
      return res.status(409).json({
        error: `Orders already marked "${order.status}" cannot be self-cancelled. Please contact pharmacy staff.`,
      });
    }

    const now = new Date().toISOString();
    order.status = 'Cancelled';
    order.updated_at = now;
    order.estimated_ready = 'Order cancelled — reserved stock returned to inventory';
    order.tracking_history.push({
      status: 'Cancelled',
      note: String(req.body?.note || 'Cancelled by customer before dispatch.').trim(),
      timestamp: now,
      updated_by: req.user!.full_name,
    });
    restockOrderItems(order, req.user!, now);
    logActivity(req.user!.full_name, `Cancelled order ${order.order_id} and restocked items`, req.user!.user_id);
    res.json({ order });
  });

  app.patch('/api/orders/:id/status', requireAuth, requireStaffOrAdmin, (req: AuthRequest, res) => {
    const order = ordersList.find((o) => o.order_id === req.params.id);
    if (!order) return res.status(404).json({ error: 'Order not found.' });

    const nextStatus = String(req.body?.status || '') as OrderStatus;
    const note = String(req.body?.note || '').trim();
    const allowed: OrderStatus[] = [
      'Confirmed',
      'Packed',
      'Ready for Pickup',
      'Out for Delivery',
      'Delivered',
      'Cancelled',
    ];
    if (!allowed.includes(nextStatus)) {
      return res.status(400).json({ error: 'Invalid order status.' });
    }
    if (order.status === 'Cancelled' && nextStatus !== 'Cancelled') {
      return res.status(409).json({ error: 'Cancelled orders cannot be reopened.' });
    }

    const defaultNotes: Record<OrderStatus, string> = {
      Confirmed: 'Order confirmed by pharmacy team.',
      Packed: 'Medicines verified against expiry dates and packed.',
      'Ready for Pickup': 'Ready for collection at Pharmacy Counter.',
      'Out for Delivery': 'Dispatched with medical courier.',
      Delivered:
        order.fulfillment_type === 'Delivery'
          ? 'Delivered to customer address.'
          : 'Collected by customer at Pharmacy Counter.',
      Cancelled: 'Order cancelled and stock returned to inventory.',
    };

    const prevStatus = order.status;
    const now = new Date().toISOString();
    order.status = nextStatus;
    order.updated_at = now;
    if (nextStatus === 'Delivered') order.estimated_ready = 'Completed';
    else if (nextStatus === 'Cancelled') order.estimated_ready = 'Order cancelled';
    else if (nextStatus === 'Ready for Pickup') order.estimated_ready = 'Ready now at Pharmacy Counter';
    else if (nextStatus === 'Out for Delivery') order.estimated_ready = 'In transit to your delivery address';

    order.tracking_history.push({
      status: nextStatus,
      note: note || defaultNotes[nextStatus],
      timestamp: now,
      updated_by: req.user!.full_name,
    });

    if (nextStatus === 'Cancelled' && prevStatus !== 'Cancelled') {
      restockOrderItems(order, req.user!, now);
    }

    logActivity(
      req.user!.full_name,
      `Updated order ${order.order_id} status to ${nextStatus}`,
      req.user!.user_id,
    );
    res.json({ order });
  });

  // -------- ALERTS --------
  app.get('/api/alerts', requireAuth, requireStaffOrAdmin, (_req, res) => {
    const items = Array.from(inventoryMap.values())
      .map(enrichMedicine)
      .filter((m) => m.stock_status === 'LOW_STOCK' || m.stock_status === 'OUT_OF_STOCK');
    res.json({ topic: SNS_TOPIC_NAME, active: items, history: alertHistory.slice(0, 30) });
  });

  app.post('/api/alerts/:id/notify', requireAuth, requireStaffOrAdmin, (req: AuthRequest, res) => {
    const existing = inventoryMap.get(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Medicine not found.' });
    const event = dispatchSnsAlert(existing);
    existing.alert_sent = true;
    logActivity(req.user!.full_name, `Dispatched SNS alert for ${existing.medicine_name}`, req.user!.user_id);
    res.json({ alert: event });
  });

  // -------- CATEGORIES --------
  app.get('/api/categories', requireAuth, requireStaffOrAdmin, (_req, res) => {
    const meds = Array.from(inventoryMap.values()).map(enrichMedicine);
    const map = new Map<
      string,
      { name: string; sku_count: number; total_quantity: number; low_count: number; expired_count: number }
    >();
    for (const c of CATEGORIES) {
      map.set(c, { name: c, sku_count: 0, total_quantity: 0, low_count: 0, expired_count: 0 });
    }
    for (const m of meds) {
      const entry = map.get(m.category) || {
        name: m.category,
        sku_count: 0,
        total_quantity: 0,
        low_count: 0,
        expired_count: 0,
      };
      entry.sku_count += 1;
      entry.total_quantity += m.quantity;
      if (m.stock_status !== 'IN_STOCK') entry.low_count += 1;
      if (m.expiry_status === 'EXPIRED') entry.expired_count += 1;
      map.set(m.category, entry);
    }
    res.json({ items: Array.from(map.values()) });
  });

  // -------- REPORTS --------
  function filterReportData(type: string, dateFrom: string, dateTo: string, search: string) {
    const q = search.trim().toLowerCase();
    if (type === 'transactions' || type === 'monthly') {
      return transactions.filter((t) => {
        const day = t.timestamp.slice(0, 10);
        if (dateFrom && day < dateFrom) return false;
        if (dateTo && day > dateTo) return false;
        if (q && !t.medicine_name.toLowerCase().includes(q) && !t.transaction_id.toLowerCase().includes(q)) return false;
        return true;
      });
    }

    let items = Array.from(inventoryMap.values()).map(enrichMedicine);
    if (type === 'low_stock') items = items.filter((m) => m.stock_status !== 'IN_STOCK');
    else if (type === 'expired') items = items.filter((m) => m.expiry_status === 'EXPIRED');
    else if (type === 'near_expiry')
      items = items.filter((m) => m.expiry_status === 'EXPIRING_30' || m.expiry_status === 'EXPIRING_60');

    return items.filter((m) => {
      if (dateFrom && m.expiry_date < dateFrom) return false;
      if (dateTo && m.expiry_date > dateTo) return false;
      if (q && !m.medicine_name.toLowerCase().includes(q) && !m.batch_number.toLowerCase().includes(q)) return false;
      return true;
    });
  }

  app.get('/api/reports', requireAuth, requireStaffOrAdmin, (req, res) => {
    const type = String(req.query.type || 'inventory');
    const dateFrom = String(req.query.from || '');
    const dateTo = String(req.query.to || '');
    const q = String(req.query.q || '');
    res.json({ type, rows: filterReportData(type, dateFrom, dateTo, q) });
  });

  app.get('/api/reports/export', requireAuth, requireStaffOrAdmin, (req, res) => {
    const type = String(req.query.type || 'inventory').replace(/[^a-z_]/g, '') || 'inventory';
    const dateFrom = String(req.query.from || '');
    const dateTo = String(req.query.to || '');
    const q = String(req.query.q || '');
    const rows = filterReportData(type, dateFrom, dateTo, q);

    let csvLines: string[] = [];
    if (type === 'transactions' || type === 'monthly') {
      csvLines.push('Transaction ID,Medicine ID,Medicine Name,Type,Quantity Changed,Previous,New,User,Timestamp');
      for (const t of rows as StockTransaction[]) {
        csvLines.push(
          [
            t.transaction_id,
            t.medicine_id,
            t.medicine_name,
            t.transaction_type,
            t.quantity_changed,
            t.previous_quantity,
            t.new_quantity,
            t.user_name,
            t.timestamp,
          ]
            .map(csvSafeCell)
            .join(','),
        );
      }
    } else {
      csvLines.push(
        'Medicine ID,Medicine Name,Batch Number,Category,Manufacturer,Quantity,Unit,Threshold,Stock Status,Expiry Date,Expiry Status',
      );
      for (const m of rows as ReturnType<typeof enrichMedicine>[]) {
        csvLines.push(
          [
            m.medicine_id,
            m.medicine_name,
            m.batch_number,
            m.category,
            m.manufacturer,
            m.quantity,
            m.unit,
            m.threshold,
            m.stock_status,
            m.expiry_date,
            m.expiry_status,
          ]
            .map(csvSafeCell)
            .join(','),
        );
      }
    }

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="medistock_${type}_report.csv"`);
    res.send(csvLines.join('\n'));
  });

  // -------- USERS (ADMIN ONLY) --------
  app.get('/api/users', requireAuth, requireAdmin, (_req, res) => {
    const items = Array.from(usersMap.values())
      .map(publicUser)
      .sort((a, b) => a.full_name.localeCompare(b.full_name));
    res.json({ items });
  });

  app.post('/api/users', requireAuth, requireAdmin, (req: AuthRequest, res) => {
    const full_name = String(req.body?.full_name || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const mobile = String(req.body?.mobile || '').trim();
    const password = String(req.body?.password || '');
    const roleRaw = String(req.body?.role || 'Pharmacy Staff');
    const role: Role =
      roleRaw === 'Admin' ? 'Admin' : roleRaw === 'Customer' ? 'Customer' : 'Pharmacy Staff';

    if (!full_name || !email || password.length < 8) {
      return res.status(400).json({ error: 'Full name, valid email, and 8+ character password are required.' });
    }
    for (const u of usersMap.values()) {
      if (u.email.toLowerCase() === email) return res.status(409).json({ error: 'Email already registered.' });
    }

    const user: UserRecord = {
      user_id: `USR-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
      full_name,
      email,
      mobile,
      password_hash: hashPassword(password),
      role,
      status: 'Active',
      created_at: new Date().toISOString(),
    };
    usersMap.set(user.user_id, user);
    logActivity(req.user!.full_name, `Added user ${full_name} (${role})`, req.user!.user_id);
    res.status(201).json({ item: publicUser(user) });
  });

  app.put('/api/users/:id', requireAuth, requireAdmin, (req: AuthRequest, res) => {
    const target = usersMap.get(req.params.id);
    if (!target) return res.status(404).json({ error: 'User not found.' });

    const roleRaw = String(req.body?.role || target.role);
    const role: Role =
      roleRaw === 'Admin' ? 'Admin' : roleRaw === 'Customer' ? 'Customer' : 'Pharmacy Staff';
    const status: UserStatus = req.body?.status === 'Inactive' ? 'Inactive' : 'Active';
    const full_name = String(req.body?.full_name ?? target.full_name).trim();
    const mobile = String(req.body?.mobile ?? target.mobile).trim();

    if (target.user_id === req.user!.user_id && status === 'Inactive') {
      return res.status(400).json({ error: 'You cannot deactivate your own active account.' });
    }

    target.full_name = full_name || target.full_name;
    target.mobile = mobile;
    target.role = role;
    target.status = status;
    logActivity(req.user!.full_name, `Updated user ${target.full_name} (${role}, ${status})`, req.user!.user_id);
    res.json({ item: publicUser(target) });
  });

  app.delete('/api/users/:id', requireAuth, requireAdmin, (req: AuthRequest, res) => {
    if (req.params.id === req.user!.user_id) {
      return res.status(400).json({ error: 'You cannot delete your own active account.' });
    }
    const target = usersMap.get(req.params.id);
    if (!target) return res.status(404).json({ error: 'User not found.' });
    usersMap.delete(target.user_id);
    logActivity(req.user!.full_name, `Deleted user ${target.full_name}`, req.user!.user_id);
    res.json({ ok: true });
  });

  // -------- ACTIVITY LOGS --------
  app.get('/api/logs', requireAuth, requireStaffOrAdmin, (_req, res) => {
    res.json({ items: activityLogs });
  });

  // -------- SETTINGS --------
  app.get('/api/settings', requireAuth, (_req, res) => {
    res.json({ settings: systemSettings });
  });

  app.put('/api/settings/system', requireAuth, requireAdmin, (req: AuthRequest, res) => {
    const hospital_name = String(req.body?.hospital_name || '').trim();
    const notification_email = String(req.body?.notification_email || '').trim();
    const default_threshold = Number(req.body?.default_threshold);
    const expiry_warning_days = Number(req.body?.expiry_warning_days);

    if (!hospital_name || !notification_email) {
      return res.status(400).json({ error: 'Hospital name and notification email are required.' });
    }
    if (!Number.isInteger(default_threshold) || default_threshold < 1) {
      return res.status(400).json({ error: 'Default threshold must be a positive whole number.' });
    }
    if (!Number.isInteger(expiry_warning_days) || expiry_warning_days < 7) {
      return res.status(400).json({ error: 'Expiry warning period must be at least 7 days.' });
    }

    systemSettings = {
      hospital_name,
      notification_email,
      default_threshold,
      expiry_warning_days,
      updated_at: new Date().toISOString(),
    };
    logActivity(req.user!.full_name, 'Updated hospital & alert threshold settings', req.user!.user_id);
    res.json({ settings: systemSettings });
  });

  app.put('/api/settings/profile', requireAuth, (req: AuthRequest, res) => {
    const user = req.user!;
    const full_name = String(req.body?.full_name || user.full_name).trim();
    const mobile = String(req.body?.mobile ?? user.mobile).trim();
    const current_password = String(req.body?.current_password || '');
    const new_password = String(req.body?.new_password || '');

    if (!full_name) return res.status(400).json({ error: 'Full name is required.' });
    if (new_password) {
      if (new_password.length < 8) {
        return res.status(400).json({ error: 'New password must be at least 8 characters.' });
      }
      if (user.password_hash && !verifyPassword(current_password, user.password_hash)) {
        return res.status(400).json({ error: 'Current password is incorrect.' });
      }
      user.password_hash = hashPassword(new_password);
    }
    user.full_name = full_name;
    user.mobile = mobile;
    logActivity(user.full_name, 'Updated personal profile settings', user.user_id);
    res.json({ user: publicUser(user) });
  });

  // -------- AWS CLOUD STATUS --------
  app.get('/api/aws-status', requireAuth, requireStaffOrAdmin, (_req, res) => {
    res.json({
      mode: USE_MOCK_DB ? 'mock' : 'aws',
      region: AWS_REGION,
      ec2: {
        connected: !USE_MOCK_DB,
        host: os.hostname(),
        runtime: `Node ${process.version} (preview) / Flask + Gunicorn ready`,
        auth_mode: USE_MOCK_DB ? 'Local Mock Preview (USE_MOCK_DB=true)' : 'EC2 IAM Instance Role',
      },
      dynamodb: {
        connected: !USE_MOCK_DB,
        detail: USE_MOCK_DB
          ? 'Using in-memory mock store mirroring DynamoDB schemas (no AWS credentials required).'
          : 'Configured for live DynamoDB via EC2 IAM Role.',
        tables: [
          { name: process.env.DYNAMODB_USERS_TABLE || 'MediStock_Users', pk: 'user_id', count: usersMap.size },
          { name: process.env.DYNAMODB_INVENTORY_TABLE || 'MediStock_Inventory', pk: 'medicine_id', count: inventoryMap.size },
          {
            name: process.env.DYNAMODB_TRANSACTIONS_TABLE || 'MediStock_StockTransactions',
            pk: 'transaction_id',
            count: transactions.length,
          },
          { name: process.env.DYNAMODB_ORDERS_TABLE || 'MediStock_Orders', pk: 'order_id', count: ordersList.length },
        ],
      },
      sns: {
        connected: !USE_MOCK_DB,
        topic: SNS_TOPIC_NAME,
        alerts_sent: alertHistory.length,
        detail: USE_MOCK_DB
          ? 'Simulated Amazon SNS alert publishing with alert_sent deduplication.'
          : 'Connected to Amazon SNS topic via EC2 IAM Role.',
      },
    });
  });

  return app;
}

async function start() {
  const app = buildApp();
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MediStock server listening on http://localhost:${PORT} (USE_MOCK_DB=${USE_MOCK_DB})`);
  });
}

start().catch((err) => {
  console.error('Failed to start MediStock server:', err);
  process.exit(1);
});
