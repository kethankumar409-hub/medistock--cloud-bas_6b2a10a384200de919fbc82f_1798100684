export type Role = 'Admin' | 'Pharmacy Staff' | 'Customer';
export type StockStatus = 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK';
export type ExpiryStatus = 'VALID' | 'EXPIRING_30' | 'EXPIRING_60' | 'EXPIRED' | 'UNKNOWN';
export type OrderStatus =
  | 'Confirmed'
  | 'Packed'
  | 'Ready for Pickup'
  | 'Out for Delivery'
  | 'Delivered'
  | 'Cancelled';

export type PageRoute =
  | 'dashboard'
  | 'inventory'
  | 'add-medicine'
  | 'stock-monitoring'
  | 'expiry-management'
  | 'alerts'
  | 'categories'
  | 'store'
  | 'orders'
  | 'track-order'
  | 'users'
  | 'reports'
  | 'activity-logs'
  | 'aws-status'
  | 'settings';

export interface User {
  user_id: string;
  full_name: string;
  email: string;
  mobile: string;
  role: Role;
  status: 'Active' | 'Inactive';
  created_at: string;
}

export interface Medicine {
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
  stock_status: StockStatus;
  expiry_status: ExpiryStatus;
  days_to_expiry: number | null;
}

export interface StockTransaction {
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

export interface AlertEvent {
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

export interface ActivityLog {
  log_id: string;
  username: string;
  user_id: string;
  action: string;
  timestamp: string;
}

export interface SystemSettings {
  hospital_name: string;
  notification_email: string;
  default_threshold: number;
  expiry_warning_days: number;
  updated_at: string;
}

export interface DashboardData {
  kpis: {
    total_medicines: number;
    total_available_stock: number;
    low_stock: number;
    out_of_stock: number;
    expiring: number;
    expired: number;
    total_categories: number;
    registered_users: number;
  };
  stock_distribution: { in_stock: number; low_stock: number; out_of_stock: number };
  monthly_movement: { labels: string[]; stock_in: number[]; stock_out: number[] };
  category_totals: Array<{ category: string; quantity: number }>;
  low_alerts: Medicine[];
  expiry_alerts: Medicine[];
  recent_transactions: StockTransaction[];
}

export interface CategorySummary {
  name: string;
  sku_count: number;
  total_quantity: number;
  low_count: number;
  expired_count: number;
}

export interface AwsStatusData {
  mode: 'mock' | 'aws';
  region: string;
  ec2: { connected: boolean; host: string; runtime: string; auth_mode: string };
  dynamodb: {
    connected: boolean;
    detail: string;
    tables: Array<{ name: string; pk: string; count: number }>;
  };
  sns: { connected: boolean; topic: string; alerts_sent: number; detail: string };
}

export interface AppMeta {
  use_mock_db: boolean;
  hospital_name: string;
  categories: string[];
  units: string[];
  sns_topic: string;
  region: string;
}

export interface OrderItem {
  medicine_id: string;
  medicine_name: string;
  batch_number: string;
  unit: string;
  unit_price: number;
  quantity: number;
  line_total: number;
}

export interface TrackingEvent {
  status: OrderStatus;
  note: string;
  timestamp: string;
  updated_by: string;
}

export interface Order {
  order_id: string;
  customer_id: string;
  customer_name: string;
  customer_email: string;
  customer_phone: string;
  fulfillment_type: 'Pickup' | 'Delivery';
  delivery_address: string;
  notes: string;
  items: OrderItem[];
  total_amount: number;
  status: OrderStatus;
  estimated_ready: string;
  tracking_history: TrackingEvent[];
  created_at: string;
  updated_at: string;
}

