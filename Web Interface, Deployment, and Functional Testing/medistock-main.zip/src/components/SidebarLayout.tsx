import { useState, type ReactNode } from 'react';
import {
  Activity,
  BarChart3,
  Bell,
  CalendarX2,
  ChevronLeft,
  CloudCheck,
  Cross,
  History,
  LayoutDashboard,
  LogOut,
  MapPin,
  Menu,
  PackageCheck,
  Pill,
  PlusCircle,
  Settings,
  ShoppingCart,
  Tags,
  Users,
  X,
} from 'lucide-react';
import type { PageRoute, User } from '../types';

interface SidebarLayoutProps {
  user: User;
  hospitalName: string;
  activeRoute: PageRoute;
  onNavigate: (route: PageRoute) => void;
  onLogout: () => void;
  toast: { type: 'success' | 'error' | 'info'; message: string } | null;
  onDismissToast: () => void;
  children: ReactNode;
}

const ROUTE_TITLES: Record<PageRoute, string> = {
  dashboard: 'Dashboard',
  inventory: 'Medicine Inventory',
  'add-medicine': 'Add Medicine',
  'stock-monitoring': 'Stock Monitoring',
  'expiry-management': 'Expiry Management',
  alerts: 'Low Stock Alerts',
  categories: 'Categories',
  store: 'Buy Medicines',
  orders: 'Orders',
  'track-order': 'Track Order',
  users: 'User Management',
  reports: 'Reports and Analytics',
  'activity-logs': 'Activity Logs',
  'aws-status': 'AWS Cloud Status',
  settings: 'Settings',
};

export function SidebarLayout({
  user,
  hospitalName,
  activeRoute,
  onNavigate,
  onLogout,
  toast,
  onDismissToast,
  children,
}: SidebarLayoutProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const isCustomer = user.role === 'Customer';

  const navItems: Array<{ route: PageRoute; label: string; icon: typeof LayoutDashboard; adminOnly?: boolean }> =
    isCustomer
      ? [
          { route: 'store', label: 'Buy Medicines', icon: ShoppingCart },
          { route: 'orders', label: 'My Orders', icon: PackageCheck },
          { route: 'track-order', label: 'Track Order', icon: MapPin },
          { route: 'settings', label: 'Settings', icon: Settings },
        ]
      : [
          { route: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
          { route: 'inventory', label: 'Medicine Inventory', icon: Pill },
          { route: 'add-medicine', label: 'Add Medicine', icon: PlusCircle },
          { route: 'stock-monitoring', label: 'Stock Monitoring', icon: Activity },
          { route: 'expiry-management', label: 'Expiry Management', icon: CalendarX2 },
          { route: 'alerts', label: 'Low Stock Alerts', icon: Bell },
          { route: 'categories', label: 'Categories', icon: Tags },
          { route: 'store', label: 'Buy Medicines', icon: ShoppingCart },
          { route: 'orders', label: 'Customer Orders', icon: PackageCheck },
          { route: 'track-order', label: 'Track Order', icon: MapPin },
          { route: 'users', label: 'User Management', icon: Users, adminOnly: true },
          { route: 'reports', label: 'Reports and Analytics', icon: BarChart3 },
          { route: 'activity-logs', label: 'Activity Logs', icon: History },
          { route: 'aws-status', label: 'AWS Cloud Status', icon: CloudCheck },
          { route: 'settings', label: 'Settings', icon: Settings },
        ];

  function handleNavClick(route: PageRoute) {
    onNavigate(route);
    setMobileOpen(false);
  }

  return (
    <div className="flex min-h-screen bg-[#F4F7FB]">
      {/* Mobile overlay backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/35 lg:hidden"
          onClick={() => setMobileOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Responsive Collapsible Sidebar (13 links total including Logout) */}
      <aside
        className={`no-print fixed inset-y-0 left-0 z-40 flex flex-col border-r border-slate-200 bg-white transition-transform duration-200 ease-out lg:translate-x-0 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        } ${collapsed ? 'w-[72px]' : 'w-64'}`}
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-200 px-4">
          <div className="flex items-center gap-2.5 overflow-hidden">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#0F5FC2] text-white">
              <Cross className="h-4 w-4" />
            </div>
            {!collapsed && (
              <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
                MediStock
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 lg:hidden"
            aria-label="Close navigation"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className="medi-scroll flex-1 overflow-y-auto px-2.5 py-3 space-y-0.5" aria-label="Main Navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeRoute === item.route;
            const restricted = Boolean(item.adminOnly && user.role !== 'Admin');
            return (
              <button
                key={item.route}
                type="button"
                onClick={() => handleNavClick(item.route)}
                title={collapsed ? item.label : undefined}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#0F5FC2] text-white'
                    : restricted
                      ? 'text-slate-400 hover:bg-slate-50 hover:text-slate-600'
                      : 'text-slate-600 hover:bg-[#EAF2FD] hover:text-[#0F5FC2]'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-slate-200 p-2.5">
          <button
            type="button"
            onClick={onLogout}
            title={collapsed ? 'Logout' : undefined}
            className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-red-600 hover:bg-red-50 transition-colors whitespace-nowrap"
          >
            <LogOut className="h-4 w-4 shrink-0" />
            {!collapsed && <span>Logout</span>}
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div
        className={`flex min-w-0 flex-1 flex-col transition-all duration-200 ${
          collapsed ? 'lg:pl-[72px]' : 'lg:pl-64'
        }`}
      >
        <header className="no-print sticky top-0 z-20 flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => {
                if (window.innerWidth < 1024) setMobileOpen(true);
                else setCollapsed((c) => !c);
              }}
              className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 hover:text-slate-900"
              aria-label="Toggle sidebar"
            >
              {collapsed ? <Menu className="h-4 w-4" /> : <ChevronLeft className="hidden h-4 w-4 lg:block" />}
              <Menu className="h-4 w-4 lg:hidden" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden sm:inline text-slate-400 truncate max-w-[200px]">{hospitalName}</span>
              <span className="hidden sm:inline text-slate-300">/</span>
              <span className="font-semibold text-slate-900 whitespace-nowrap truncate">
                {ROUTE_TITLES[activeRoute]}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="hidden md:flex items-center gap-2 text-xs text-slate-600">
              <span className="font-medium text-slate-800">{user.full_name}</span>
              <span aria-hidden="true">·</span>
              <span>{user.role}</span>
            </div>
            <button
              type="button"
              onClick={() => handleNavClick(isCustomer ? 'store' : 'add-medicine')}
              className="rounded-lg bg-[#0F5FC2] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#0A4794] transition-colors whitespace-nowrap shrink-0"
            >
              {isCustomer ? 'Buy Medicines' : 'Add Medicine'}
            </button>
          </div>
        </header>

        <main className="print-container flex-1 p-4 sm:p-6">
          {toast && (
            <div
              role="status"
              className={`no-print mb-4 flex items-center justify-between gap-3 rounded-lg border px-4 py-3 text-sm ${
                toast.type === 'error'
                  ? 'border-red-200 bg-red-50 text-red-700'
                  : toast.type === 'info'
                    ? 'border-blue-200 bg-[#EAF2FD] text-[#0F5FC2]'
                    : 'border-emerald-200 bg-[#E6F6EF] text-[#0E8A5C]'
              }`}
            >
              <span>{toast.message}</span>
              <button
                type="button"
                onClick={onDismissToast}
                className="rounded p-1 hover:bg-black/5"
                aria-label="Dismiss notification"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {children}
        </main>
      </div>
    </div>
  );
}
