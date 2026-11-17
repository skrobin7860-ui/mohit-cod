import { useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  ShoppingBag,
  Sliders,
  Store,
  X,
} from 'lucide-react';
import { AuthScreen } from './components/AuthScreen';
import { DashboardView, type NavTab } from './components/DashboardView';
import { OrdersView } from './components/OrdersView';
import { StoresView } from './components/StoresView';
import { FormBuilderView } from './components/FormBuilderView';
import { MetaTrackingView } from './components/MetaTrackingView';
import { AnalyticsView } from './components/AnalyticsView';
import { SettingsView } from './components/SettingsView';
import { apiRequest, setInMemorySessionToken } from './lib/api';
import type { MerchantDTO, StoreDTO } from './types';

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'orders', label: 'Orders', icon: ShoppingBag },
  { id: 'stores', label: 'Stores', icon: Store },
  { id: 'form-builder', label: 'COD Form Builder', icon: Sliders },
  { id: 'meta-tracking', label: 'Meta Tracking', icon: Activity },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export default function App() {
  const [merchant, setMerchant] = useState<MerchantDTO | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [stores, setStores] = useState<StoreDTO[]>([]);
  const [oauthConfigured, setOauthConfigured] = useState(false);
  const [simulatorStoreId, setSimulatorStoreId] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  async function refreshStores() {
    try {
      const res = await apiRequest<{ stores: StoreDTO[]; oauth_configured: boolean }>(
        '/api/stores'
      );
      setStores(res.stores);
      setOauthConfigured(res.oauth_configured);
    } catch {
      // ignore if unauthenticated
    }
  }

  useEffect(() => {
    apiRequest<{ merchant: MerchantDTO }>('/api/auth/me')
      .then((res) => {
        setMerchant(res.merchant);
        return refreshStores();
      })
      .catch(() => {
        setMerchant(null);
      })
      .finally(() => setCheckingAuth(false));
  }, []);

  async function handleLogout() {
    await apiRequest('/api/auth/logout', { method: 'POST' }).catch(() => {});
    setInMemorySessionToken(null);
    setMerchant(null);
    setStores([]);
    setActiveTab('dashboard');
  }

  function handleOpenSimulator(storeId: string) {
    setSimulatorStoreId(storeId);
    setActiveTab('form-builder');
  }

  if (checkingAuth) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-sm font-medium text-slate-600">Loading Mohit COD workspace...</div>
      </div>
    );
  }

  if (!merchant) {
    return (
      <AuthScreen
        onAuthenticated={(m) => {
          setMerchant(m);
          refreshStores();
        }}
      />
    );
  }

  const currentNav = NAV_ITEMS.find((n) => n.id === activeTab)!;

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          onClick={() => setMobileMenuOpen(false)}
          className="fixed inset-0 z-40 bg-slate-950/50 lg:hidden"
        />
      )}

      {/* Deep Navy Sidebar */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-50 h-screen w-64 bg-[#0B1528] text-slate-200 flex flex-col justify-between transition-transform duration-200 lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div>
          {/* Brand */}
          <div className="h-16 px-5 border-b border-slate-800/80 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-emerald-600 flex items-center justify-center font-display font-bold text-base text-white">
                M
              </div>
              <span className="font-display font-bold text-lg text-white tracking-tight whitespace-nowrap">
                Mohit COD
              </span>
            </div>

            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="lg:hidden p-1 text-slate-400 hover:text-white cursor-pointer"
              aria-label="Close navigation"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* 7 Nav Links */}
          <nav className="p-3 space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    isActive
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-300 hover:text-white hover:bg-slate-800/70'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Sidebar Bottom Merchant Info */}
        <div className="p-4 border-t border-slate-800/80">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-full overflow-hidden bg-slate-800 border border-slate-700 shrink-0 flex items-center justify-center text-xs font-bold text-white">
              <img
                src="/src/assets/images/avatar_merchant_founder_1794920738540.jpg"
                alt={merchant.name}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-white truncate">{merchant.name}</div>
              <div className="text-[11px] text-slate-400 truncate">{merchant.business_name}</div>
            </div>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            className="mt-3 w-full px-3 py-2 rounded-lg text-xs font-medium text-slate-300 hover:text-white hover:bg-slate-800/80 flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar */}
        <header className="h-16 bg-white border-b border-slate-200 px-4 lg:px-8 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 cursor-pointer"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-xs text-slate-500 flex items-center gap-2 truncate">
              <span className="font-semibold text-slate-900">{merchant.business_name}</span>
              <span aria-hidden="true">/</span>
              <span>{currentNav.label}</span>
            </div>
          </div>

          <div className="flex items-center gap-4 shrink-0 text-xs text-slate-600">
            <span className="hidden sm:inline tabular-nums">
              {stores.length} {stores.length === 1 ? 'Store' : 'Stores'} · INR (₹)
            </span>
            <button
              type="button"
              onClick={() => setActiveTab('stores')}
              className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              {stores.length === 0 ? 'Connect Store' : 'Manage Stores'}
            </button>
          </div>
        </header>

        {/* Viewport */}
        <main className="flex-1 p-4 lg:p-8 max-w-[1440px] w-full mx-auto">
          {activeTab === 'dashboard' && <DashboardView onNavigate={setActiveTab} />}
          {activeTab === 'orders' && <OrdersView stores={stores} />}
          {activeTab === 'stores' && (
            <StoresView
              stores={stores}
              oauthConfigured={oauthConfigured}
              onRefreshStores={refreshStores}
              onOpenSimulator={handleOpenSimulator}
            />
          )}
          {activeTab === 'form-builder' && (
            <FormBuilderView
              stores={stores}
              initialStoreId={simulatorStoreId}
              onGoToStores={() => setActiveTab('stores')}
            />
          )}
          {activeTab === 'meta-tracking' && (
            <MetaTrackingView
              stores={stores}
              onRefreshStores={refreshStores}
              onGoToStores={() => setActiveTab('stores')}
            />
          )}
          {activeTab === 'analytics' && <AnalyticsView />}
          {activeTab === 'settings' && (
            <SettingsView merchant={merchant} onMerchantUpdated={setMerchant} />
          )}
        </main>
      </div>
    </div>
  );
}
