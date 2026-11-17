import React, { useState } from 'react';
import {
  CheckCircle2,
  AlertCircle,
  Clock,
  FlaskConical,
  KeyRound,
  Plus,
  RefreshCw,
  Store,
  Trash2,
  ExternalLink,
  Shield,
  Play,
  Settings2,
} from 'lucide-react';
import { apiRequest, formatDateTime } from '../lib/api';
import type { StoreDTO } from '../types';

interface StoresViewProps {
  stores: StoreDTO[];
  oauthConfigured: boolean;
  onRefreshStores: () => Promise<void>;
  onOpenSimulator: (storeId: string) => void;
}

export const StoresView: React.FC<StoresViewProps> = ({
  stores,
  oauthConfigured,
  onRefreshStores,
  onOpenSimulator,
}) => {
  const [showAddForm, setShowAddForm] = useState(stores.length === 0);
  const [storeName, setStoreName] = useState('');
  const [shopifyDomain, setShopifyDomain] = useState('');
  const [customDomain, setCustomDomain] = useState('');
  const [clientId, setClientId] = useState('');
  const [clientSecret, setClientSecret] = useState('');
  const [apiVersion, setApiVersion] = useState('2025-01');
  const [demoMode, setDemoMode] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [editingStoreId, setEditingStoreId] = useState<string | null>(null);
  const [editClientId, setEditClientId] = useState('');
  const [editClientSecret, setEditClientSecret] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const [testingId, setTestingId] = useState<string | null>(null);
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ storeId: string; ok: boolean; msg: string } | null>(
    null
  );

  async function handleConnectStore(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setSubmitting(true);

    try {
      await apiRequest('/api/stores', {
        method: 'POST',
        body: JSON.stringify({
          store_name: storeName,
          shopify_domain: shopifyDomain,
          custom_domain: customDomain || undefined,
          client_id: clientId || undefined,
          client_secret: clientSecret || undefined,
          api_version: apiVersion,
          demo_mode: demoMode,
        }),
      });
      setStoreName('');
      setShopifyDomain('');
      setCustomDomain('');
      setClientId('');
      setClientSecret('');
      setDemoMode(false);
      setShowAddForm(false);
      await onRefreshStores();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed connecting store.');
    } finally {
      setSubmitting(false);
    }
  }

  function startEditingCredentials(store: StoreDTO) {
    if (editingStoreId === store.id) {
      setEditingStoreId(null);
      return;
    }
    setEditingStoreId(store.id);
    setEditClientId(store.shopify_client_id || '');
    setEditClientSecret('');
  }

  async function handleSaveCredentials(e: React.FormEvent, storeId: string) {
    e.preventDefault();
    setSavingEdit(true);
    setFeedback(null);
    try {
      await apiRequest(`/api/stores/${storeId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          client_id: editClientId,
          client_secret: editClientSecret || undefined,
        }),
      });
      setEditingStoreId(null);
      setEditClientSecret('');
      await onRefreshStores();
      setFeedback({
        storeId,
        ok: true,
        msg: 'Client credentials updated & encrypted. Click Test Connection to fetch a fresh 24h access token.',
      });
    } catch (err) {
      setFeedback({
        storeId,
        ok: false,
        msg: err instanceof Error ? err.message : 'Failed updating credentials.',
      });
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleTestConnection(storeId: string) {
    setTestingId(storeId);
    setFeedback(null);
    try {
      const res = await apiRequest<{ ok: boolean; message: string }>(
        `/api/stores/${storeId}/test-connection`,
        { method: 'POST' }
      );
      setFeedback({ storeId, ok: res.ok, msg: res.message });
      await onRefreshStores();
    } catch (err) {
      setFeedback({
        storeId,
        ok: false,
        msg: err instanceof Error ? err.message : 'Connection test failed.',
      });
    } finally {
      setTestingId(null);
    }
  }

  async function handleToggleDemoMode(store: StoreDTO) {
    setFeedback(null);
    try {
      await apiRequest(`/api/stores/${store.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ demo_mode: !store.demo_mode }),
      });
      await onRefreshStores();
      setFeedback({
        storeId: store.id,
        ok: true,
        msg: !store.demo_mode
          ? 'Demo Mode enabled — orders will be simulated locally without hitting Shopify Admin API.'
          : 'Live Mode enabled — orders will use Client Credentials Grant to authenticate with Shopify Admin.',
      });
    } catch (err) {
      setFeedback({
        storeId: store.id,
        ok: false,
        msg: err instanceof Error ? err.message : 'Failed updating store mode.',
      });
    }
  }

  async function handleSyncOrders(storeId: string) {
    setSyncingId(storeId);
    setFeedback(null);
    try {
      const res = await apiRequest<{ ok: boolean; synced_count: number }>(
        `/api/stores/${storeId}/sync-orders`,
        { method: 'POST' }
      );
      setFeedback({
        storeId,
        ok: true,
        msg: `Synced ${res.synced_count} order status update(s) from Shopify.`,
      });
    } catch (err) {
      setFeedback({
        storeId,
        ok: false,
        msg: err instanceof Error ? err.message : 'Failed syncing orders.',
      });
    } finally {
      setSyncingId(null);
    }
  }

  async function handleDisconnect(store: StoreDTO) {
    try {
      await apiRequest(`/api/stores/${store.id}`, { method: 'DELETE' });
      await onRefreshStores();
    } catch (err) {
      setFeedback({
        storeId: store.id,
        ok: false,
        msg: err instanceof Error ? err.message : 'Failed disconnecting store.',
      });
    }
  }

  async function handleStartOAuth() {
    if (!shopifyDomain.trim()) {
      setFormError('Enter your *.myshopify.com domain first to launch Shopify OAuth.');
      return;
    }
    try {
      const res = await apiRequest<{ authorize_url: string }>(
        `/api/shopify/oauth/start?shop=${encodeURIComponent(shopifyDomain.trim())}`
      );
      window.location.href = res.authorize_url;
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'OAuth start failed.');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
            Connected Shopify Stores
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Connect multiple stores via 2026 Shopify Dev Dashboard Client Credentials Grant
            (auto-renewing 24h tokens, scopes: write_orders, read_orders).
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowAddForm((v) => !v)}
          className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          <span>{showAddForm ? 'Close Form' : 'Connect Shopify Store'}</span>
        </button>
      </div>

      {/* Add Store Panel */}
      {showAddForm && (
        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-start justify-between gap-4 mb-5">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Connect a Shopify Store
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Enter your Shopify Dev Dashboard Client ID & Client Secret to issue auto-renewing
                24-hour Admin API tokens, or enable Demo Mode for sandbox testing.
              </p>
            </div>
            <div className="flex items-center gap-1.5 text-xs text-slate-600">
              <Shield className="w-4 h-4 text-emerald-600" />
              <span>AES-256-GCM Encrypted</span>
            </div>
          </div>

          {formError && (
            <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}

          <form onSubmit={handleConnectStore} className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Store Display Name
              </label>
              <input
                type="text"
                required
                value={storeName}
                onChange={(e) => setStoreName(e.target.value)}
                placeholder="e.g. Zafran Skincare India"
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Shopify Store Domain
              </label>
              <input
                type="text"
                required
                value={shopifyDomain}
                onChange={(e) => setShopifyDomain(e.target.value)}
                placeholder="e.g. zafran-india.myshopify.com"
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Shopify Client ID
              </label>
              <input
                type="text"
                required={!demoMode}
                value={clientId}
                onChange={(e) => setClientId(e.target.value)}
                placeholder="From Shopify Dev Dashboard → Settings"
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Shopify Client Secret
              </label>
              <input
                type="password"
                required={!demoMode}
                value={clientSecret}
                onChange={(e) => setClientSecret(e.target.value)}
                placeholder="shpss_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Custom Storefront Domain (Optional, for Origin Allowlist)
              </label>
              <input
                type="text"
                value={customDomain}
                onChange={(e) => setCustomDomain(e.target.value)}
                placeholder="e.g. www.zafranbotanics.in"
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Shopify Admin API Version
              </label>
              <select
                value={apiVersion}
                onChange={(e) => setApiVersion(e.target.value)}
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg bg-white font-mono"
              >
                <option value="2025-01">2025-01 (Recommended)</option>
                <option value="2024-10">2024-10</option>
                <option value="2024-07">2024-07</option>
              </select>
            </div>

            <div className="md:col-span-2 flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-slate-100">
              <div>
                <label className="flex items-center gap-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={demoMode}
                    onChange={(e) => setDemoMode(e.target.checked)}
                    className="w-4 h-4 accent-emerald-600 rounded"
                  />
                  <span className="text-xs font-semibold text-slate-700">
                    Enable Demo Mode (simulate Shopify orders locally without hitting live API)
                  </span>
                </label>
                {demoMode && (
                  <p className="text-[11px] text-amber-700 mt-1 pl-6">
                    Demo Mode skips live Shopify Client Credentials verification until you switch the store to Live Mode.
                  </p>
                )}
              </div>

              <div className="flex items-center gap-2.5">
                {oauthConfigured && (
                  <button
                    type="button"
                    onClick={handleStartOAuth}
                    className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 flex items-center gap-1.5 cursor-pointer"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Install via Shopify OAuth</span>
                  </button>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold rounded-lg cursor-pointer"
                >
                  {submitting ? 'Exchanging Token & Verifying...' : 'Connect Store'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Store List */}
      {stores.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
          <Store className="w-9 h-9 text-slate-300 mx-auto" />
          <h3 className="mt-3 font-display text-base font-bold text-slate-900">
            No Shopify stores connected yet
          </h3>
          <p className="mt-1 text-xs text-slate-500 max-w-md mx-auto">
            Connect your first Shopify store above using your Dev Dashboard Client ID & Client
            Secret, or enable Demo Mode to test the full COD form and Meta CAPI pipeline safely.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {stores.map((store) => (
            <div
              key={store.id}
              className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between space-y-4"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="font-display text-base font-bold text-slate-900 truncate">
                      {store.store_name}
                    </h3>
                    <div className="font-mono text-xs text-slate-500 mt-0.5 truncate">
                      {store.shopify_domain}
                      {store.custom_domain ? ` · ${store.custom_domain}` : ''}
                    </div>
                  </div>

                  <StoreConnectionStatus store={store} />
                </div>

                {/* Metadata Grid */}
                <div className="mt-4 pt-4 border-t border-slate-100 grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <div className="text-slate-500">Client ID & Secret</div>
                    <div className="font-mono text-[11px] font-medium text-slate-800 mt-0.5 flex items-center gap-1.5 truncate">
                      <KeyRound className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="truncate">
                        {store.shopify_client_id
                          ? `${store.shopify_client_id.slice(0, 10)}… · ${store.shopify_secret_masked || '••••'}`
                          : 'Not configured'}
                      </span>
                    </div>
                    {store.demo_mode && store.shopify_client_id && (
                      <div className="text-[11px] text-amber-700 mt-0.5">
                        Saved & encrypted (paused in Demo Mode)
                      </div>
                    )}
                  </div>

                  <div>
                    <div className="text-slate-500">24h Token & Auto-Refresh</div>
                    <TokenExpiryStatus store={store} />
                  </div>

                  <div>
                    <div className="text-slate-500">Scopes Verified</div>
                    <div className="font-mono text-[11px] text-slate-700 mt-0.5">
                      {store.demo_mode
                        ? 'Simulated (Demo)'
                        : store.granted_scopes.length > 0
                        ? store.granted_scopes.join(', ')
                        : 'Pending verification'}
                    </div>
                  </div>

                  <div>
                    <div className="text-slate-500">Last Tested</div>
                    <div className="text-slate-700 mt-0.5 tabular-nums">
                      {formatDateTime(store.last_tested_at)}
                    </div>
                  </div>
                </div>

                {/* Inline Update Credentials Drawer */}
                {editingStoreId === store.id && (
                  <form
                    onSubmit={(e) => handleSaveCredentials(e, store.id)}
                    className="mt-4 p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-3"
                  >
                    <div className="text-xs font-bold text-slate-900">
                      Update Shopify Dev Dashboard Credentials
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <input
                        type="text"
                        required
                        value={editClientId}
                        onChange={(e) => setEditClientId(e.target.value)}
                        placeholder="Shopify Client ID"
                        className="px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded bg-white"
                      />
                      <input
                        type="password"
                        value={editClientSecret}
                        onChange={(e) => setEditClientSecret(e.target.value)}
                        placeholder="New Client Secret (leave blank to keep)"
                        className="px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded bg-white"
                      />
                    </div>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingStoreId(null)}
                        className="px-3 py-1.5 text-xs text-slate-600 hover:text-slate-900 cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={savingEdit}
                        className="px-3 py-1.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded cursor-pointer"
                      >
                        {savingEdit ? 'Saving...' : 'Save Credentials'}
                      </button>
                    </div>
                  </form>
                )}

                {store.last_error && (
                  <div className="mt-3 p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                    {store.last_error}
                  </div>
                )}

                {feedback && feedback.storeId === store.id && (
                  <div
                    className={`mt-3 p-2.5 rounded-lg border text-xs ${
                      feedback.ok
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : 'bg-red-50 border-red-200 text-red-700'
                    }`}
                  >
                    {feedback.msg}
                  </div>
                )}
              </div>

              {/* Actions */}
              <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleToggleDemoMode(store)}
                    className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 flex items-center gap-1.5 cursor-pointer"
                  >
                    <FlaskConical className="w-3.5 h-3.5 text-amber-600" />
                    <span>{store.demo_mode ? 'Switch to Live' : 'Switch to Demo'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => startEditingCredentials(store)}
                    className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 flex items-center gap-1.5 cursor-pointer"
                  >
                    <Settings2 className="w-3.5 h-3.5 text-slate-500" />
                    <span>Credentials</span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenSimulator(store.id)}
                    className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-900 hover:bg-slate-800 text-white flex items-center gap-1.5 cursor-pointer"
                  >
                    <Play className="w-3 h-3" />
                    <span>Test COD Form</span>
                  </button>

                  <button
                    type="button"
                    disabled={testingId === store.id}
                    onClick={() => handleTestConnection(store.id)}
                    className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 flex items-center gap-1.5 cursor-pointer"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${testingId === store.id ? 'animate-spin' : ''}`}
                    />
                    <span>Test Connection</span>
                  </button>

                  {!store.demo_mode && (
                    <button
                      type="button"
                      disabled={syncingId === store.id}
                      onClick={() => handleSyncOrders(store.id)}
                      className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer"
                    >
                      {syncingId === store.id ? 'Syncing...' : 'Sync Orders'}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => handleDisconnect(store)}
                    title="Disconnect store"
                    className="p-1.5 text-slate-400 hover:text-red-600 rounded-lg border border-transparent hover:border-red-200 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

const TOKEN_REFRESH_BUFFER_MS = 10 * 60 * 1000;

function formatDurationLeft(ms: number): string {
  if (ms <= 0) return '0m';
  const totalMinutes = Math.floor(ms / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${Math.max(1, minutes)}m`;
}

const TokenExpiryStatus: React.FC<{ store: StoreDTO }> = ({ store }) => {
  if (store.demo_mode) {
    return (
      <div className="mt-0.5">
        <div className="text-[11px] font-semibold text-amber-700">Paused in Demo Mode</div>
        <div className="text-[11px] text-slate-500">Live auto-refresh inactive</div>
      </div>
    );
  }

  if (store.connection_status === 'error') {
    return (
      <div className="mt-0.5">
        <div className="text-[11px] font-semibold text-red-700">Not cached (test failed)</div>
        <div className="text-[11px] text-slate-500">Fix issue & re-run Test Connection</div>
      </div>
    );
  }

  if (store.has_shopify_token && store.shopify_token_expires_at) {
    const expMs = Date.parse(store.shopify_token_expires_at);
    const remainingMs = Number.isNaN(expMs) ? 0 : expMs - Date.now();

    if (remainingMs <= 0) {
      return (
        <div className="mt-0.5 tabular-nums">
          <div className="text-[11px] font-semibold text-amber-700">
            Expired · Auto-regenerates on next call
          </div>
          <div className="text-[11px] text-slate-500">
            Ended {formatDateTime(store.shopify_token_expires_at)}
          </div>
        </div>
      );
    }

    if (remainingMs <= TOKEN_REFRESH_BUFFER_MS) {
      return (
        <div className="mt-0.5 tabular-nums">
          <div className="text-[11px] font-semibold text-amber-700">
            Auto-refresh queued ({formatDurationLeft(remainingMs)} left)
          </div>
          <div className="text-[11px] text-slate-500">
            Renews before {formatDateTime(store.shopify_token_expires_at)}
          </div>
        </div>
      );
    }

    return (
      <div className="mt-0.5 tabular-nums">
        <div className="text-[11px] font-semibold text-emerald-700">
          Active ({formatDurationLeft(remainingMs)} left)
        </div>
        <div className="text-[11px] text-slate-500">
          Expires {formatDateTime(store.shopify_token_expires_at)} · Auto-refresh 10m early
        </div>
      </div>
    );
  }

  if (store.shopify_client_id && store.has_shopify_secret) {
    return (
      <div className="mt-0.5">
        <div className="text-[11px] font-medium text-slate-700">Pending verification</div>
        <div className="text-[11px] text-slate-500">Run Test Connection to issue 24h token</div>
      </div>
    );
  }

  return (
    <div className="mt-0.5">
      <div className="text-[11px] font-medium text-red-700">Credentials missing</div>
      <div className="text-[11px] text-slate-500">Add Client ID & Secret</div>
    </div>
  );
};

const StoreConnectionStatus: React.FC<{ store: StoreDTO }> = ({ store }) => {
  if (store.demo_mode) {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-amber-200 bg-amber-50 text-xs font-semibold text-amber-800 shrink-0">
        <FlaskConical className="w-3.5 h-3.5" />
        <span>Demo Mode (Simulated)</span>
      </span>
    );
  }
  if (store.connection_status === 'connected') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-emerald-200 bg-emerald-50 text-xs font-semibold text-emerald-800 shrink-0">
        <CheckCircle2 className="w-3.5 h-3.5" />
        <span>Connected (Live API)</span>
      </span>
    );
  }
  if (store.connection_status === 'error') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-red-200 bg-red-50 text-xs font-semibold text-red-700 shrink-0">
        <AlertCircle className="w-3.5 h-3.5" />
        <span>Connection Failed</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-slate-200 bg-slate-100 text-xs font-semibold text-slate-700 shrink-0">
      <Clock className="w-3.5 h-3.5" />
      <span>Not Verified</span>
    </span>
  );
};
