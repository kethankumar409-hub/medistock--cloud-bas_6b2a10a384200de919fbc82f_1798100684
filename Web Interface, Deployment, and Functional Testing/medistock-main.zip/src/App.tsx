import { useCallback, useEffect, useState } from 'react';
import { apiRequest, setAuthToken } from './api';
import { AuthScreen } from './components/AuthScreen';
import { PublicWebsite } from './components/PublicWebsite';
import { SidebarLayout } from './components/SidebarLayout';
import { ActivityLogsPage } from './pages/ActivityLogsPage';
import { AlertsPage } from './pages/AlertsPage';
import { AwsStatusPage } from './pages/AwsStatusPage';
import { CategoriesPage } from './pages/CategoriesPage';
import { DashboardPage } from './pages/DashboardPage';
import { ExpiryManagementPage } from './pages/ExpiryManagementPage';
import { InventoryPage } from './pages/InventoryPage';
import { MedicineFormPage } from './pages/MedicineFormPage';
import { OrdersPage } from './pages/OrdersPage';
import { ReportsPage } from './pages/ReportsPage';
import { SettingsPage } from './pages/SettingsPage';
import { StockMonitoringPage } from './pages/StockMonitoringPage';
import { StorePage } from './pages/StorePage';
import { TrackOrderPage } from './pages/TrackOrderPage';
import { UsersPage } from './pages/UsersPage';
import type { AppMeta, Medicine, PageRoute, User } from './types';

const DEFAULT_META: AppMeta = {
  use_mock_db: true,
  hospital_name: 'Cedar Valley General Hospital',
  categories: [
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
  ],
  units: ['Tablets', 'Capsules', 'Vials', 'Ampoules', 'Bottles', 'Syringes', 'Bags', 'Boxes', 'Inhalers'],
  sns_topic: 'MediStock_LowStock_Alerts',
  region: 'us-east-1',
};

const CUSTOMER_ALLOWED_ROUTES: PageRoute[] = ['store', 'orders', 'track-order', 'settings'];

export default function App() {
  const [meta, setMeta] = useState<AppMeta>(DEFAULT_META);
  const [user, setUser] = useState<User | null>(null);
  const [unauthView, setUnauthView] = useState<'website' | 'auth'>('website');
  const [authInitialMode, setAuthInitialMode] = useState<'login' | 'register'>('login');
  const [pendingRoute, setPendingRoute] = useState<PageRoute | null>(null);
  const [route, setRoute] = useState<PageRoute>('dashboard');
  const [editingMed, setEditingMed] = useState<Medicine | null>(null);
  const [inventoryCategoryFilter, setInventoryCategoryFilter] = useState('');
  const [trackOrderId, setTrackOrderId] = useState('');
  const [toast, setToast] = useState<{ type: 'success' | 'error' | 'info'; message: string } | null>(null);

  const showToast = useCallback((type: 'success' | 'error' | 'info', message: string) => {
    setToast({ type, message });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    fetch('/api/meta')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data) setMeta(data);
      })
      .catch(() => {
        // fallback to defaults
      });
  }, []);

  async function handleLogout() {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // clear local session regardless
    }
    setAuthToken(null);
    setUser(null);
    setUnauthView('website');
    setPendingRoute(null);
    setRoute('dashboard');
    setEditingMed(null);
    setTrackOrderId('');
    setToast(null);
  }

  function handleNavigate(next: PageRoute) {
    if (user?.role === 'Customer' && !CUSTOMER_ALLOWED_ROUTES.includes(next)) {
      setRoute('store');
      return;
    }
    if (next !== 'add-medicine') setEditingMed(null);
    if (next !== 'inventory') setInventoryCategoryFilter('');
    if (next !== 'track-order') setTrackOrderId('');
    setRoute(next);
  }

  function enterAuthenticatedSession(u: User, target?: PageRoute) {
    setUser(u);
    const desired = target || pendingRoute;
    setPendingRoute(null);
    if (desired) {
      if (u.role === 'Customer' && !CUSTOMER_ALLOWED_ROUTES.includes(desired)) {
        setRoute('store');
      } else {
        setRoute(desired);
      }
    } else {
      setRoute(u.role === 'Customer' ? 'store' : 'dashboard');
    }
    showToast('success', `Welcome back, ${u.full_name}.`);
  }

  if (!user) {
    if (unauthView === 'website') {
      return (
        <PublicWebsite
          meta={meta}
          onOpenAuth={(mode = 'login', targetRoute) => {
            setAuthInitialMode(mode);
            setPendingRoute(targetRoute || null);
            setUnauthView('auth');
          }}
          onAuthenticated={(u, targetRoute) => enterAuthenticatedSession(u, targetRoute)}
        />
      );
    }

    return (
      <AuthScreen
        meta={meta}
        initialMode={authInitialMode}
        onBackToWebsite={() => {
          setPendingRoute(null);
          setUnauthView('website');
        }}
        onAuthenticated={(u) => enterAuthenticatedSession(u)}
      />
    );
  }

  return (
    <SidebarLayout
      user={user}
      hospitalName={meta.hospital_name}
      activeRoute={route}
      onNavigate={handleNavigate}
      onLogout={handleLogout}
      toast={toast}
      onDismissToast={() => setToast(null)}
    >
      {route === 'store' && (
        <StorePage
          user={user}
          categories={meta.categories}
          onOrderPlaced={(order) => {
            setTrackOrderId(order.order_id);
            setRoute('track-order');
          }}
          onToast={showToast}
        />
      )}
      {route === 'orders' && (
        <OrdersPage
          user={user}
          onGoToStore={() => setRoute('store')}
          onTrackOrder={(orderId) => {
            setTrackOrderId(orderId);
            setRoute('track-order');
          }}
          onToast={showToast}
        />
      )}
      {route === 'track-order' && (
        <TrackOrderPage
          user={user}
          initialOrderId={trackOrderId}
          onBackToOrders={() => setRoute('orders')}
          onToast={showToast}
        />
      )}
      {route === 'dashboard' && <DashboardPage onNavigate={handleNavigate} onToast={showToast} />}
      {route === 'inventory' && (
        <InventoryPage
          categories={meta.categories}
          initialCategory={inventoryCategoryFilter}
          onEdit={(med) => {
            setEditingMed(med);
            setRoute('add-medicine');
          }}
          onAdd={() => {
            setEditingMed(null);
            setRoute('add-medicine');
          }}
          onToast={showToast}
        />
      )}
      {route === 'add-medicine' && (
        <MedicineFormPage
          categories={meta.categories}
          units={meta.units}
          editing={editingMed}
          onSaved={() => {
            setEditingMed(null);
            setRoute('inventory');
          }}
          onCancel={() => {
            setEditingMed(null);
            setRoute('inventory');
          }}
          onToast={showToast}
        />
      )}
      {route === 'stock-monitoring' && <StockMonitoringPage onToast={showToast} />}
      {route === 'expiry-management' && <ExpiryManagementPage onToast={showToast} />}
      {route === 'alerts' && <AlertsPage onToast={showToast} />}
      {route === 'categories' && (
        <CategoriesPage
          onSelectCategory={(cat) => {
            setInventoryCategoryFilter(cat);
            setRoute('inventory');
          }}
          onToast={showToast}
        />
      )}
      {route === 'users' && <UsersPage currentUser={user} onToast={showToast} />}
      {route === 'reports' && <ReportsPage onToast={showToast} />}
      {route === 'activity-logs' && <ActivityLogsPage onToast={showToast} />}
      {route === 'aws-status' && <AwsStatusPage onToast={showToast} />}
      {route === 'settings' && (
        <SettingsPage
          user={user}
          onUserUpdated={setUser}
          onHospitalUpdated={(name) => setMeta((m) => ({ ...m, hospital_name: name }))}
          onToast={showToast}
        />
      )}
    </SidebarLayout>
  );
}
