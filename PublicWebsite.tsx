import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Activity,
  ArrowRight,
  BarChart3,
  Bell,
  CalendarX2,
  CheckCircle2,
  Clock,
  CloudCheck,
  Cross,
  History,
  LayoutDashboard,
  MapPin,
  Menu,
  Package,
  PackageCheck,
  Pill,
  PlusCircle,
  Search,
  Settings,
  ShieldCheck,
  ShoppingCart,
  Tags,
  Truck,
  Users,
  X,
} from 'lucide-react';
import { apiRequest, setAuthToken } from '../api';
import type { AppMeta, PageRoute, User } from '../types';

interface PublicMedicine {
  medicine_id: string;
  medicine_name: string;
  category: string;
  manufacturer: string;
  quantity: number;
  unit: string;
  unit_price: number;
  description: string;
}

interface PublicCatalogResponse {
  stats: {
    available_medicines: number;
    categories_count: number;
    total_units_available: number;
  };
  categories: string[];
  items: PublicMedicine[];
}

interface PublicWebsiteProps {
  meta: AppMeta;
  onOpenAuth: (mode?: 'login' | 'register', targetRoute?: PageRoute) => void;
  onAuthenticated: (user: User, targetRoute?: PageRoute) => void;
}

type ModuleGroup = 'All' | 'Customer' | 'Inventory' | 'Orders & Alerts' | 'Admin & Cloud';

interface WebsiteModule {
  route: PageRoute;
  title: string;
  roleLabel: string;
  description: string;
  defaultRole: 'admin' | 'staff' | 'customer';
  groups: Exclude<ModuleGroup, 'All'>[];
  icon: typeof LayoutDashboard;
}

const APP_MODULES: WebsiteModule[] = [
  {
    route: 'store',
    title: 'Buy Medicines',
    roleLabel: 'Customer · Staff',
    description: 'Browse verified, non-expired stock, add items to cart, and place pickup or delivery orders.',
    defaultRole: 'customer',
    groups: ['Customer', 'Orders & Alerts'],
    icon: ShoppingCart,
  },
  {
    route: 'orders',
    title: 'Customer Orders',
    roleLabel: 'Customer · Staff',
    description: 'View order receipts, summary totals, status filters, self-cancellation, and staff fulfillment controls.',
    defaultRole: 'customer',
    groups: ['Customer', 'Orders & Alerts'],
    icon: PackageCheck,
  },
  {
    route: 'track-order',
    title: 'Track Order',
    roleLabel: 'Customer · Staff',
    description: 'Look up any Order ID to follow live 4-step pickup or delivery progress and pharmacist notes.',
    defaultRole: 'customer',
    groups: ['Customer', 'Orders & Alerts'],
    icon: MapPin,
  },
  {
    route: 'dashboard',
    title: 'Dashboard',
    roleLabel: 'Staff · Admin',
    description: 'Review 8 live KPI metrics, stock charts, monthly movement, expiry alerts, and quick actions.',
    defaultRole: 'admin',
    groups: ['Inventory'],
    icon: LayoutDashboard,
  },
  {
    route: 'inventory',
    title: 'Medicine Inventory',
    roleLabel: 'Staff · Admin',
    description: 'Search, filter, sort, edit, or remove medicines with auto-generated IDs and pricing.',
    defaultRole: 'admin',
    groups: ['Inventory'],
    icon: Pill,
  },
  {
    route: 'add-medicine',
    title: 'Add Medicine',
    roleLabel: 'Staff · Admin',
    description: 'Register new medicine batches with supplier details, thresholds, unit prices, and expiry dates.',
    defaultRole: 'admin',
    groups: ['Inventory'],
    icon: PlusCircle,
  },
  {
    route: 'stock-monitoring',
    title: 'Stock Monitoring',
    roleLabel: 'Staff · Admin',
    description: 'Increase or reduce stock atomically while preventing negative balances and logging transactions.',
    defaultRole: 'admin',
    groups: ['Inventory'],
    icon: Activity,
  },
  {
    route: 'expiry-management',
    title: 'Expiry Management',
    roleLabel: 'Staff · Admin',
    description: 'Spot expired batches plus 30-day and 60-day warnings; blocks issuing expired medicines.',
    defaultRole: 'admin',
    groups: ['Inventory'],
    icon: CalendarX2,
  },
  {
    route: 'alerts',
    title: 'Low Stock Alerts',
    roleLabel: 'Staff · Admin',
    description: 'Monitor low-stock and out-of-stock notifications sent to Amazon SNS with duplicate prevention.',
    defaultRole: 'admin',
    groups: ['Orders & Alerts'],
    icon: Bell,
  },
  {
    route: 'categories',
    title: 'Categories',
    roleLabel: 'Staff · Admin',
    description: 'Inspect medicine counts and stock totals grouped across every clinical category.',
    defaultRole: 'admin',
    groups: ['Inventory'],
    icon: Tags,
  },
  {
    route: 'users',
    title: 'User Management',
    roleLabel: 'Admin Only',
    description: 'Create, edit, activate, deactivate, delete users, and assign Admin, Staff, or Customer roles.',
    defaultRole: 'admin',
    groups: ['Admin & Cloud'],
    icon: Users,
  },
  {
    route: 'reports',
    title: 'Reports and Analytics',
    roleLabel: 'Staff · Admin',
    description: 'Filter inventory, expiry, and transaction reports with one-click CSV export and print view.',
    defaultRole: 'admin',
    groups: ['Admin & Cloud'],
    icon: BarChart3,
  },
  {
    route: 'activity-logs',
    title: 'Activity Logs',
    roleLabel: 'Staff · Admin',
    description: 'Audit timestamped logins, inventory changes, order updates, and website inquiries.',
    defaultRole: 'admin',
    groups: ['Admin & Cloud'],
    icon: History,
  },
  {
    route: 'aws-status',
    title: 'AWS Cloud Status',
    roleLabel: 'Staff · Admin',
    description: 'Check EC2 runtime, DynamoDB table schemas, and Amazon SNS alert topic connectivity.',
    defaultRole: 'admin',
    groups: ['Admin & Cloud'],
    icon: CloudCheck,
  },
  {
    route: 'settings',
    title: 'Settings',
    roleLabel: 'All Roles',
    description: 'Update hospital name, alert emails, stock thresholds, expiry windows, profile, and password.',
    defaultRole: 'admin',
    groups: ['Customer', 'Admin & Cloud'],
    icon: Settings,
  },
];

const MODULE_GROUPS: ModuleGroup[] = ['All', 'Customer', 'Inventory', 'Orders & Alerts', 'Admin & Cloud'];

const HERO_IMG = '/src/assets/images/hero_pharmacy_website_1798038160833.jpg';
const INVENTORY_IMG = '/src/assets/images/feature_clinical_inventory_1798038161262.jpg';
const DELIVERY_IMG = '/src/assets/images/feature_order_delivery_1798038162424.jpg';

export function PublicWebsite({ meta, onOpenAuth, onAuthenticated }: PublicWebsiteProps) {
  const [catalog, setCatalog] = useState<PublicCatalogResponse | null>(null);
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [selectedCategory, setSelectedCategory] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [moduleGroup, setModuleGroup] = useState<ModuleGroup>('All');
  const [demoBusy, setDemoBusy] = useState<'admin' | 'staff' | 'customer' | null>(null);
  const [openingRoute, setOpeningRoute] = useState<PageRoute | null>(null);
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [invImgFailed, setInvImgFailed] = useState(false);
  const [delImgFailed, setDelImgFailed] = useState(false);

  // Contact form
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactSubject, setContactSubject] = useState('');
  const [contactMessage, setContactMessage] = useState('');
  const [contactBusy, setContactBusy] = useState(false);
  const [contactResult, setContactResult] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/public/catalog')
      .then((res) => {
        if (!res.ok) throw new Error('Unable to load available medicines.');
        return res.json() as Promise<PublicCatalogResponse>;
      })
      .then((data) => {
        if (active) setCatalog(data);
      })
      .catch(() => {
        if (active) setCatalogError('Live catalog is temporarily unavailable.');
      })
      .finally(() => {
        if (active) setLoadingCatalog(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const filteredMedicines = useMemo(() => {
    if (!catalog) return [];
    const q = searchQuery.trim().toLowerCase();
    return catalog.items
      .filter((m) => {
        if (selectedCategory && m.category !== selectedCategory) return false;
        if (
          q &&
          !m.medicine_name.toLowerCase().includes(q) &&
          !m.category.toLowerCase().includes(q) &&
          !m.manufacturer.toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      })
      .slice(0, 6);
  }, [catalog, selectedCategory, searchQuery]);

  const filteredModules = useMemo(() => {
    if (moduleGroup === 'All') return APP_MODULES;
    return APP_MODULES.filter((mod) => mod.groups.includes(moduleGroup));
  }, [moduleGroup]);

  async function handleQuickPortal(role: 'admin' | 'staff' | 'customer', targetRoute?: PageRoute) {
    if (!meta.use_mock_db) {
      onOpenAuth('login', targetRoute);
      return;
    }
    setDemoBusy(role);
    setOpeningRoute(targetRoute || null);
    try {
      const data = await apiRequest<{ token: string; user: User }>('/api/auth/demo-login', {
        method: 'POST',
        body: JSON.stringify({ role }),
      });
      setAuthToken(data.token);
      onAuthenticated(data.user, targetRoute);
    } catch {
      onOpenAuth('login', targetRoute);
    } finally {
      setDemoBusy(null);
      setOpeningRoute(null);
    }
  }

  async function handleContactSubmit(e: FormEvent) {
    e.preventDefault();
    setContactResult(null);
    setContactBusy(true);
    try {
      const res = await fetch('/api/public/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: contactName.trim(),
          email: contactEmail.trim(),
          subject: contactSubject.trim(),
          message: contactMessage.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Could not submit inquiry.');
      }
      setContactResult({ type: 'success', text: data.message });
      setContactName('');
      setContactEmail('');
      setContactSubject('');
      setContactMessage('');
    } catch (err) {
      setContactResult({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to send your message right now.',
      });
    } finally {
      setContactBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F4F7FB] text-slate-900 flex flex-col">
      {/* Top Bar Contract: exactly 3 zones (Wordmark — 4 nav links — 1 primary CTA) */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
          <a
            href="#top"
            className="font-display text-xl font-bold tracking-tight text-[#0F5FC2] whitespace-nowrap shrink-0"
          >
            MediStock
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600" aria-label="Primary">
            <a href="#medicines" className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0">
              Medicines
            </a>
            <a href="#modules" className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0">
              All Options
            </a>
            <a href="#how-it-works" className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0">
              How It Works
            </a>
            <a href="#contact" className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0">
              Contact
            </a>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onOpenAuth('login')}
              className="hidden md:inline-flex items-center rounded-lg bg-[#0F5FC2] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0A4794] transition-colors whitespace-nowrap shrink-0"
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle navigation menu"
              className="inline-flex md:hidden items-center justify-center rounded-lg border border-slate-200 p-2 text-slate-700"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="border-t border-slate-200 bg-white px-4 py-3 md:hidden">
            <nav className="flex flex-col gap-2 text-sm font-medium text-slate-700">
              <a href="#medicines" onClick={() => setMobileMenuOpen(false)} className="py-2">
                Medicines
              </a>
              <a href="#modules" onClick={() => setMobileMenuOpen(false)} className="py-2">
                All Options
              </a>
              <a href="#how-it-works" onClick={() => setMobileMenuOpen(false)} className="py-2">
                How It Works
              </a>
              <a href="#contact" onClick={() => setMobileMenuOpen(false)} className="py-2">
                Contact
              </a>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onOpenAuth('login');
                }}
                className="mt-1 rounded-lg bg-[#0F5FC2] px-4 py-2.5 text-center font-semibold text-white"
              >
                Sign In
              </button>
            </nav>
          </div>
        )}
      </header>

      <main id="top" className="flex-1">
        {/* Hero Split */}
        <section className="bg-white border-b border-slate-200">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-12 lg:py-16">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
              <div className="lg:col-span-6 flex flex-col justify-center">
                <p className="text-sm font-medium text-[#0E8A5C]">
                  {meta.hospital_name}
                </p>
                <h1
                  className="mt-3 font-display font-bold tracking-tight text-slate-900 text-balance"
                  style={{ fontSize: 'clamp(2.25rem, 4vw, 3.5rem)', lineHeight: 1.08 }}
                >
                  Verified hospital medicines and live stock control.
                </h1>
                <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-600">
                  Order in-stock, non-expired medicines for counter pickup or home delivery, track every fulfillment stage online, and manage pharmacy inventory with automated low-stock alerts.
                </p>

                <div className="mt-8 flex flex-wrap items-center gap-4">
                  <button
                    type="button"
                    onClick={() => handleQuickPortal('customer', 'store')}
                    disabled={demoBusy !== null}
                    className="inline-flex items-center gap-2 rounded-lg bg-[#0F5FC2] px-5 py-3 text-sm font-semibold text-white hover:bg-[#0A4794] transition-colors whitespace-nowrap disabled:opacity-60"
                  >
                    {demoBusy === 'customer' ? 'Opening Store...' : 'Order Medicines'}
                    <ArrowRight className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenAuth('login', 'track-order')}
                    className="text-sm font-semibold text-slate-700 hover:text-[#0F5FC2] hover:underline underline-offset-4 transition-colors whitespace-nowrap py-2"
                  >
                    Track an Order
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenAuth('register')}
                    className="text-sm font-semibold text-slate-700 hover:text-[#0F5FC2] hover:underline underline-offset-4 transition-colors whitespace-nowrap py-2"
                  >
                    Create Account
                  </button>
                </div>
              </div>

              <div className="lg:col-span-6">
                <div className="h-full min-h-[280px] sm:min-h-[360px] overflow-hidden rounded-xl border border-slate-200 bg-gradient-to-br from-[#EAF2FD] to-[#E6F6EF]">
                  {!heroImgFailed ? (
                    <img
                      src={HERO_IMG}
                      alt="Bright modern hospital pharmacy counter with organized medicine shelves"
                      referrerPolicy="no-referrer"
                      onError={() => setHeroImgFailed(true)}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full flex-col items-center justify-center p-10 text-center text-[#0F5FC2]">
                      <Cross className="h-12 w-12 mb-3" />
                      <div className="font-display text-lg font-semibold text-slate-900">MediStock Hospital Pharmacy</div>
                      <p className="mt-1 text-sm text-slate-600">Verified stock and automated expiry monitoring</p>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Full-width 4-column metric strip below hero split */}
            <div className="mt-10 grid grid-cols-2 lg:grid-cols-4 gap-6 border-t border-slate-200 pt-8">
              <div>
                <div className="font-mono text-2xl sm:text-3xl font-bold tabular-nums text-slate-900">
                  {catalog ? catalog.stats.available_medicines : '—'}
                </div>
                <div className="mt-1 text-sm text-slate-500">Available medicines</div>
              </div>
              <div>
                <div className="font-mono text-2xl sm:text-3xl font-bold tabular-nums text-slate-900">
                  {catalog ? catalog.stats.categories_count : '—'}
                </div>
                <div className="mt-1 text-sm text-slate-500">Clinical categories</div>
              </div>
              <div>
                <div className="font-mono text-2xl sm:text-3xl font-bold tabular-nums text-[#0F5FC2]">
                  {catalog ? catalog.stats.total_units_available.toLocaleString() : '—'}
                </div>
                <div className="mt-1 text-sm text-slate-500">Non-expired units on hand</div>
              </div>
              <div>
                <div className="font-mono text-2xl sm:text-3xl font-bold tabular-nums text-[#0E8A5C]">
                  2–4 hrs
                </div>
                <div className="mt-1 text-sm text-slate-500">Standard counter pickup</div>
              </div>
            </div>
          </div>
        </section>

        {/* Live Medicine Catalog Section */}
        <section id="medicines" className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-16">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 text-balance">
                Available medicines
              </h2>
              <p className="mt-2 max-w-2xl text-sm sm:text-base text-slate-600">
                Every listing reflects current verified pharmacy stock. Expired batches are excluded automatically before checkout.
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleQuickPortal('customer', 'store')}
              className="text-sm font-semibold text-[#0F5FC2] hover:underline underline-offset-4 whitespace-nowrap"
            >
              Browse full store
            </button>
          </div>

          <div className="mt-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-1 rounded-lg bg-white border border-slate-200 p-1">
              <button
                type="button"
                onClick={() => setSelectedCategory('')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  selectedCategory === '' ? 'bg-[#0F5FC2] text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                All
              </button>
              {(catalog?.categories || []).slice(0, 5).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    selectedCategory === cat ? 'bg-[#0F5FC2] text-white' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="relative w-full md:w-72">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search medicine or brand..."
                aria-label="Search medicines"
                className="w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 py-2 text-sm text-slate-900 focus:border-[#0F5FC2] focus:outline-none focus:ring-2 focus:ring-[#0F5FC2]/15"
              />
            </div>
          </div>

          <div className="mt-6">
            {loadingCatalog ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {Array.from({ length: 6 }).map((_, idx) => (
                  <div key={idx} className="h-44 rounded-xl medi-skeleton" />
                ))}
              </div>
            ) : catalogError ? (
              <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
                {catalogError}
              </div>
            ) : filteredMedicines.length === 0 ? (
              <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
                No medicines match your current filter.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {filteredMedicines.map((med) => (
                  <article
                    key={med.medicine_id}
                    className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5"
                  >
                    <div>
                      <div className="text-xs text-slate-500 truncate">
                        {med.category}
                        <span aria-hidden="true"> · </span>
                        {med.manufacturer}
                      </div>
                      <h3 className="mt-1.5 font-display text-lg font-semibold text-slate-900">
                        {med.medicine_name}
                      </h3>
                      <p className="mt-2 text-sm leading-relaxed text-slate-600 line-clamp-2">
                        {med.description || 'Verified pharmacy stock available for immediate fulfillment.'}
                      </p>
                    </div>

                    <div className="mt-5 flex items-end justify-between gap-3 border-t border-slate-100 pt-4">
                      <div>
                        <div className="font-mono text-xl font-bold tabular-nums text-[#0F5FC2]">
                          ${med.unit_price.toFixed(2)}
                        </div>
                        <div className="text-xs text-slate-500 font-mono tabular-nums">
                          {med.quantity} {med.unit} in stock
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleQuickPortal('customer', 'store')}
                        className="rounded-lg border border-[#0F5FC2]/30 bg-[#EAF2FD] px-3.5 py-2 text-xs font-semibold text-[#0F5FC2] hover:bg-[#0F5FC2] hover:text-white transition-colors whitespace-nowrap"
                      >
                        Order Now
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* How It Works — Asymmetric Bento Layout */}
        <section id="how-it-works" className="bg-white border-y border-slate-200 py-16">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="max-w-2xl">
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 text-balance">
                How MediStock runs pharmacy fulfillment
              </h2>
              <p className="mt-2 text-sm sm:text-base text-slate-600">
                One connected system keeps stock counts accurate for patients ordering online and pharmacists managing hospital shelves.
              </p>
            </div>

            <div className="mt-10 grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
              <div className="lg:col-span-7 overflow-hidden rounded-xl border border-slate-200 bg-slate-50 flex flex-col">
                <div className="aspect-[16/10] w-full overflow-hidden bg-gradient-to-br from-[#EAF2FD] to-slate-100">
                  {!invImgFailed ? (
                    <img
                      src={INVENTORY_IMG}
                      alt="Organized glass vials and sterile medicine boxes inside a pharmacy cabinet"
                      referrerPolicy="no-referrer"
                      onError={() => setInvImgFailed(true)}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center text-[#0F5FC2]">
                      <ShieldCheck className="h-12 w-12" />
                    </div>
                  )}
                </div>
                <div className="p-6">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                    <div>
                      <h3 className="font-display text-base font-semibold text-slate-900">
                        01. Conditional stock safeguards
                      </h3>
                      <p className="mt-1.5 text-sm text-slate-600">
                        Every checkout and staff issue adjusts quantities atomically so stock never turns negative.
                      </p>
                    </div>
                    <div>
                      <h3 className="font-display text-base font-semibold text-slate-900">
                        02. Automated expiry protection
                      </h3>
                      <p className="mt-1.5 text-sm text-slate-600">
                        Batches expiring within 30 or 60 days are flagged early, and expired stock cannot be sold or issued.
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-5 overflow-hidden rounded-xl border border-slate-200 bg-slate-50 flex flex-col">
                <div className="aspect-[4/3] w-full overflow-hidden bg-gradient-to-br from-[#E6F6EF] to-slate-100">
                  {!delImgFailed ? (
                    <img
                      src={DELIVERY_IMG}
                      alt="Pharmacy pickup bag, sealed delivery parcel, and checklist tablet"
                      referrerPolicy="no-referrer"
                      onError={() => setDelImgFailed(true)}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center text-[#0E8A5C]">
                      <Truck className="h-12 w-12" />
                    </div>
                  )}
                </div>
                <div className="p-6 flex-1 flex flex-col justify-between gap-4">
                  <div>
                    <h3 className="font-display text-base font-semibold text-slate-900">
                      03. Pickup, delivery, and live tracking
                    </h3>
                    <p className="mt-1.5 text-sm text-slate-600">
                      Follow every order from Confirmed through Packed, Ready for Pickup or Out for Delivery, to Delivered—with pharmacist notes at each step.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-medium text-slate-600 pt-2 border-t border-slate-200">
                    <span className="inline-flex items-center gap-1.5">
                      <Clock className="h-3.5 w-3.5 text-[#0F5FC2]" />
                      Counter pickup in 2–4 hrs
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Package className="h-3.5 w-3.5 text-[#0E8A5C]" />
                      Self-cancel before packing
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* All App Options / Modules Directory */}
        <section id="modules" className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-16">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-2xl">
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 text-balance">
                Every option inside MediStock
              </h2>
              <p className="mt-2 text-sm sm:text-base text-slate-600">
                Open any customer, pharmacy inventory, alert, reporting, or cloud administration module directly from the website.
              </p>
            </div>
            <div className="text-xs font-mono tabular-nums text-slate-500">
              {APP_MODULES.length} modules ready
            </div>
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-1 rounded-lg bg-white border border-slate-200 p-1 w-fit max-w-full">
            {MODULE_GROUPS.map((group) => (
              <button
                key={group}
                type="button"
                onClick={() => setModuleGroup(group)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  moduleGroup === group ? 'bg-[#0F5FC2] text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {group === 'All' ? 'All Options' : group}
              </button>
            ))}
          </div>

          <div className="mt-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredModules.map((mod) => {
              const Icon = mod.icon;
              const isOpening = demoBusy !== null && openingRoute === mod.route;
              return (
                <button
                  key={mod.route}
                  type="button"
                  disabled={demoBusy !== null}
                  onClick={() => handleQuickPortal(mod.defaultRole, mod.route)}
                  className="group flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 text-left hover:border-[#0F5FC2] hover:bg-[#F9FBFE] transition-colors disabled:opacity-60"
                >
                  <div>
                    <div className="flex items-center justify-between gap-3">
                      <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-[#EAF2FD] text-[#0F5FC2] shrink-0">
                        <Icon className="h-4 w-4" />
                      </span>
                      <span className="text-xs text-slate-500">{mod.roleLabel}</span>
                    </div>
                    <h3 className="mt-3.5 font-display text-base font-semibold text-slate-900 group-hover:text-[#0F5FC2] transition-colors">
                      {mod.title}
                    </h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                      {mod.description}
                    </p>
                  </div>
                  <div className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F5FC2]">
                    {isOpening ? 'Opening...' : meta.use_mock_db ? `Open ${mod.title}` : `Sign in to open`}
                    <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Role Portals Section */}
        <section id="portal" className="border-t border-slate-200 bg-[#F4F7FB] mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-16">
          <div className="max-w-2xl">
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 text-balance">
              Choose your portal
            </h2>
            <p className="mt-2 text-sm sm:text-base text-slate-600">
              {meta.use_mock_db
                ? 'Explore MediStock immediately using one of the preloaded workspace accounts, or sign in with your own credentials.'
                : 'Sign in with your assigned role to access the pharmacy storefront, inventory operations, or administration tools.'}
            </p>
          </div>

          <div className="mt-8 grid grid-cols-1 md:grid-cols-3 gap-5">
            <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-6">
              <div>
                <div className="text-xs font-medium text-[#0E8A5C]">Patient & Buyer Access</div>
                <h3 className="mt-1.5 font-display text-lg font-semibold text-slate-900">Customer Portal</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                  Browse verified medicines, place counter pickup or delivery orders, review receipts, and track progress with your Order ID.
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleQuickPortal('customer', 'store')}
                disabled={demoBusy !== null}
                className="mt-6 w-full rounded-lg bg-[#0E8A5C] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#0b714b] transition-colors whitespace-nowrap disabled:opacity-60"
              >
                {demoBusy === 'customer' ? 'Opening...' : meta.use_mock_db ? 'Enter Customer Demo' : 'Customer Sign In'}
              </button>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-6">
              <div>
                <div className="text-xs font-medium text-[#0F5FC2]">Dispensing Operations</div>
                <h3 className="mt-1.5 font-display text-lg font-semibold text-slate-900">Pharmacy Staff Portal</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                  Update stock levels, review expiry warnings, process customer order milestones, and export daily inventory reports.
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleQuickPortal('staff', 'dashboard')}
                disabled={demoBusy !== null}
                className="mt-6 w-full rounded-lg bg-[#0F5FC2] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#0A4794] transition-colors whitespace-nowrap disabled:opacity-60"
              >
                {demoBusy === 'staff' ? 'Opening...' : meta.use_mock_db ? 'Enter Staff Demo' : 'Staff Sign In'}
              </button>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-6">
              <div>
                <div className="text-xs font-medium text-slate-500">System Oversight</div>
                <h3 className="mt-1.5 font-display text-lg font-semibold text-slate-900">Administrator Console</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                  Manage staff and customer accounts, monitor AWS DynamoDB and SNS connectivity, audit activity logs, and configure alert thresholds.
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleQuickPortal('admin', 'dashboard')}
                disabled={demoBusy !== null}
                className="mt-6 w-full rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap disabled:opacity-60"
              >
                {demoBusy === 'admin' ? 'Opening...' : meta.use_mock_db ? 'Enter Admin Demo' : 'Admin Sign In'}
              </button>
            </div>
          </div>
        </section>

        {/* Contact & Pharmacy Inquiry Form */}
        <section id="contact" className="bg-white border-t border-slate-200 py-16">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
              <div className="lg:col-span-5">
                <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 text-balance">
                  Contact the pharmacy desk
                </h2>
                <p className="mt-3 text-sm sm:text-base leading-relaxed text-slate-600">
                  Questions about medicine availability, bulk hospital supply, or home delivery windows? Send a message and our team will follow up directly.
                </p>
                <dl className="mt-8 space-y-4 border-t border-slate-200 pt-6 text-sm">
                  <div>
                    <dt className="text-slate-500">Facility</dt>
                    <dd className="font-medium text-slate-900">{meta.hospital_name}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Counter Pickup Hours</dt>
                    <dd className="font-medium text-slate-900">Monday – Saturday, 08:00 – 20:00</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Cloud Region</dt>
                    <dd className="font-mono text-slate-800">{meta.region}</dd>
                  </div>
                </dl>
              </div>

              <div className="lg:col-span-7">
                <form
                  onSubmit={handleContactSubmit}
                  className="rounded-xl border border-slate-200 bg-[#F4F7FB] p-6 sm:p-8 space-y-4"
                >
                  {contactResult && (
                    <div
                      role={contactResult.type === 'error' ? 'alert' : 'status'}
                      className={`flex items-start gap-2.5 rounded-lg border px-4 py-3 text-sm ${
                        contactResult.type === 'error'
                          ? 'border-red-200 bg-red-50 text-red-700'
                          : 'border-emerald-200 bg-[#E6F6EF] text-[#0E8A5C]'
                      }`}
                    >
                      {contactResult.type === 'success' && <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />}
                      <span>{contactResult.text}</span>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="pub-name" className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Full Name *
                      </label>
                      <input
                        id="pub-name"
                        type="text"
                        required
                        value={contactName}
                        onChange={(e) => setContactName(e.target.value)}
                        placeholder="Your name"
                        className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0F5FC2] focus:outline-none focus:ring-2 focus:ring-[#0F5FC2]/15"
                      />
                    </div>
                    <div>
                      <label htmlFor="pub-email" className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Email Address *
                      </label>
                      <input
                        id="pub-email"
                        type="email"
                        required
                        value={contactEmail}
                        onChange={(e) => setContactEmail(e.target.value)}
                        placeholder="you@example.com"
                        className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0F5FC2] focus:outline-none focus:ring-2 focus:ring-[#0F5FC2]/15"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="pub-subject" className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Topic
                    </label>
                    <input
                      id="pub-subject"
                      type="text"
                      value={contactSubject}
                      onChange={(e) => setContactSubject(e.target.value)}
                      placeholder="Order help, stock inquiry, or hospital onboarding"
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0F5FC2] focus:outline-none focus:ring-2 focus:ring-[#0F5FC2]/15"
                    />
                  </div>

                  <div>
                    <label htmlFor="pub-message" className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Message *
                    </label>
                    <textarea
                      id="pub-message"
                      rows={4}
                      required
                      minLength={10}
                      value={contactMessage}
                      onChange={(e) => setContactMessage(e.target.value)}
                      placeholder="How can our pharmacy team help you?"
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0F5FC2] focus:outline-none focus:ring-2 focus:ring-[#0F5FC2]/15"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={contactBusy}
                    className="rounded-lg bg-[#0F5FC2] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#0A4794] transition-colors disabled:opacity-60"
                  >
                    {contactBusy ? 'Sending...' : 'Send Inquiry'}
                  </button>
                </form>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-sm text-slate-500">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="font-display font-bold text-slate-900">MediStock</span>
            <span aria-hidden="true">·</span>
            <span>{meta.hospital_name}</span>
          </div>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <button type="button" onClick={() => handleQuickPortal('customer', 'store')} className="hover:text-slate-900">
              Buy Medicines
            </button>
            <button type="button" onClick={() => handleQuickPortal('customer', 'orders')} className="hover:text-slate-900">
              Orders
            </button>
            <button type="button" onClick={() => handleQuickPortal('customer', 'track-order')} className="hover:text-slate-900">
              Track Order
            </button>
            <button type="button" onClick={() => handleQuickPortal('admin', 'dashboard')} className="hover:text-slate-900">
              Dashboard
            </button>
            <button type="button" onClick={() => handleQuickPortal('admin', 'reports')} className="hover:text-slate-900">
              Reports
            </button>
            <button type="button" onClick={() => onOpenAuth('login')} className="hover:text-slate-900">
              Sign In
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
