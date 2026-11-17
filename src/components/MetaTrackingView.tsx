import React, { useEffect, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  FlaskConical,
  Save,
  Send,
  ShieldCheck,
  Store,
  XCircle,
} from 'lucide-react';
import { apiRequest, formatDateTime, formatINR } from '../lib/api';
import type { MetaEventLogDTO, MetaEventsEnabled, StoreDTO } from '../types';

interface MetaTrackingViewProps {
  stores: StoreDTO[];
  onRefreshStores: () => Promise<void>;
  onGoToStores: () => void;
}

export const MetaTrackingView: React.FC<MetaTrackingViewProps> = ({
  stores,
  onRefreshStores,
  onGoToStores,
}) => {
  const [selectedStoreId, setSelectedStoreId] = useState<string>(stores[0]?.id || '');
  const selectedStore = stores.find((s) => s.id === selectedStoreId);

  const [pixelId, setPixelId] = useState('');
  const [capiToken, setCapiToken] = useState('');
  const [testEventCode, setTestEventCode] = useState('');
  const [eventsEnabled, setEventsEnabled] = useState<MetaEventsEnabled>({
    PageView: true,
    ViewContent: true,
    AddToCart: true,
    InitiateCheckout: true,
    Purchase: true,
  });

  const [saving, setSaving] = useState(false);
  const [saveNotice, setSaveNotice] = useState<{ ok: boolean; msg: string } | null>(null);

  const [testEventName, setTestEventName] = useState<
    'PageView' | 'ViewContent' | 'AddToCart' | 'InitiateCheckout' | 'Purchase'
  >('Purchase');
  const [testValue, setTestValue] = useState('1499');
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    event_id: string;
    responseSummary: string;
    httpStatus: number | null;
    fbtraceId: string | null;
  } | null>(null);

  const [logs, setLogs] = useState<MetaEventLogDTO[]>([]);
  const [stats, setStats] = useState({
    total_events: 0,
    successful_events: 0,
    failed_events: 0,
    demo_events: 0,
    purchase_events: 0,
    unique_events: 0,
    duplicates_blocked: 0,
  });
  const [loadingLogs, setLoadingLogs] = useState(true);
  const [filterEvent, setFilterEvent] = useState('all');

  useEffect(() => {
    if (!selectedStoreId && stores.length > 0) {
      setSelectedStoreId(stores[0].id);
    }
  }, [stores]);

  useEffect(() => {
    if (selectedStore) {
      setPixelId(selectedStore.meta_pixel_id || '');
      setCapiToken('');
      setTestEventCode(selectedStore.meta_test_event_code || '');
      setEventsEnabled(selectedStore.meta_events_enabled);
    }
  }, [selectedStore?.id]);

  async function loadLogs() {
    setLoadingLogs(true);
    try {
      const params = new URLSearchParams();
      if (selectedStoreId) params.set('store_id', selectedStoreId);
      if (filterEvent !== 'all') params.set('event_name', filterEvent);

      const res = await apiRequest<{
        events: MetaEventLogDTO[];
        stats: typeof stats;
      }>(`/api/meta/events?${params.toString()}`);
      setLogs(res.events);
      setStats(res.stats);
    } catch {
      // ignore
    } finally {
      setLoadingLogs(false);
    }
  }

  useEffect(() => {
    loadLogs();
  }, [selectedStoreId, filterEvent]);

  async function handleSaveMetaConfig(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedStoreId) return;
    setSaving(true);
    setSaveNotice(null);
    try {
      await apiRequest(`/api/stores/${selectedStoreId}/meta`, {
        method: 'PUT',
        body: JSON.stringify({
          meta_pixel_id: pixelId,
          meta_capi_token: capiToken || undefined,
          meta_test_event_code: testEventCode,
          meta_events_enabled: eventsEnabled,
        }),
      });
      setCapiToken('');
      await onRefreshStores();
      setSaveNotice({
        ok: true,
        msg: 'Meta Pixel & encrypted CAPI configuration saved.',
      });
    } catch (err) {
      setSaveNotice({
        ok: false,
        msg: err instanceof Error ? err.message : 'Failed saving Meta settings.',
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleSendTestEvent() {
    if (!selectedStoreId) return;
    setTesting(true);
    setTestResult(null);
    try {
      const res = await apiRequest<{
        event_id: string;
        result: {
          ok: boolean;
          httpStatus: number | null;
          fbtraceId: string | null;
          responseSummary: string;
        };
      }>(`/api/stores/${selectedStoreId}/meta/test-event`, {
        method: 'POST',
        body: JSON.stringify({
          event_name: testEventName,
          test_event_code: testEventCode || undefined,
          value: Number(testValue) || 999,
        }),
      });
      setTestResult({
        ok: res.result.ok,
        event_id: res.event_id,
        responseSummary: res.result.responseSummary,
        httpStatus: res.result.httpStatus,
        fbtraceId: res.result.fbtraceId,
      });
      await onRefreshStores();
      await loadLogs();
    } catch (err) {
      setTestResult({
        ok: false,
        event_id: '—',
        responseSummary: err instanceof Error ? err.message : 'Test event failed.',
        httpStatus: null,
        fbtraceId: null,
      });
    } finally {
      setTesting(false);
    }
  }

  if (stores.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
        <Store className="w-9 h-9 text-slate-300 mx-auto" />
        <h2 className="mt-3 font-display text-lg font-bold text-slate-900">
          No Shopify store configured for Meta Tracking
        </h2>
        <p className="mt-1 text-xs text-slate-500 max-w-md mx-auto">
          Connect a Shopify store first to configure its dedicated Meta Pixel ID and Conversions
          API token.
        </p>
        <button
          type="button"
          onClick={onGoToStores}
          className="mt-4 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg cursor-pointer"
        >
          Connect Store
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
            Meta Pixel + Conversions API (CAPI)
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Server-side Graph API v21.0 events with SHA-256 PII hashing and browser/server event_id
            deduplication.
          </p>
        </div>

        <select
          value={selectedStoreId}
          onChange={(e) => setSelectedStoreId(e.target.value)}
          className="px-3.5 py-2 text-xs font-semibold border border-slate-300 rounded-lg bg-white text-slate-900"
        >
          {stores.map((s) => (
            <option key={s.id} value={s.id}>
              {s.store_name} ({s.shopify_domain})
            </option>
          ))}
        </select>
      </div>

      {/* Status & KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500">Pixel Status</div>
          <div className="mt-1.5 text-sm font-bold text-slate-900">
            {selectedStore?.meta_pixel_status === 'configured' ? (
              <span className="inline-flex items-center gap-1 text-emerald-700">
                <CheckCircle2 className="w-4 h-4" /> Configured
              </span>
            ) : (
              <span className="text-slate-500">Not Configured</span>
            )}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500">CAPI Status</div>
          <div className="mt-1.5 text-sm font-bold text-slate-900">
            {selectedStore?.meta_capi_status === 'connected' ? (
              <span className="inline-flex items-center gap-1 text-emerald-700">
                <CheckCircle2 className="w-4 h-4" /> Verified
              </span>
            ) : selectedStore?.meta_capi_status === 'error' ? (
              <span className="inline-flex items-center gap-1 text-red-700">
                <XCircle className="w-4 h-4" /> Error
              </span>
            ) : (
              <span className="text-slate-500">
                {selectedStore?.has_meta_token ? 'Ready (Untested)' : 'Not Configured'}
              </span>
            )}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500">Total Events Logged</div>
          <div className="mt-1 font-mono text-xl font-bold text-slate-900 tabular-nums">
            {stats.total_events}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500">Successful (200 OK)</div>
          <div className="mt-1 font-mono text-xl font-bold text-emerald-700 tabular-nums">
            {stats.successful_events}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500">Failed Events</div>
          <div className="mt-1 font-mono text-xl font-bold text-red-600 tabular-nums">
            {stats.failed_events}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500">Purchase Events</div>
          <div className="mt-1 font-mono text-xl font-bold text-slate-900 tabular-nums">
            {stats.purchase_events}
          </div>
        </div>
      </div>

      {/* Configuration & Test Events Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Settings Form */}
        <form
          onSubmit={handleSaveMetaConfig}
          className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-bold text-slate-900">
              Store Pixel & CAPI Credentials
            </h2>
            <span className="inline-flex items-center gap-1 text-xs text-slate-500">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              <span>SHA-256 PII + AES-256 Token</span>
            </span>
          </div>

          {saveNotice && (
            <div
              className={`p-3 rounded-lg border text-xs ${
                saveNotice.ok
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-red-50 border-red-200 text-red-700'
              }`}
            >
              {saveNotice.msg}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Meta Pixel ID
              </label>
              <input
                type="text"
                value={pixelId}
                onChange={(e) => setPixelId(e.target.value.replace(/\D/g, ''))}
                placeholder="e.g. 123456789012345"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Test Event Code (Optional)
              </label>
              <input
                type="text"
                value={testEventCode}
                onChange={(e) => setTestEventCode(e.target.value)}
                placeholder="e.g. TEST12345"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Meta Conversions API Access Token{' '}
                {selectedStore?.meta_token_masked && (
                  <span className="font-mono font-normal text-slate-500">
                    (Saved: {selectedStore.meta_token_masked})
                  </span>
                )}
              </label>
              <input
                type="password"
                value={capiToken}
                onChange={(e) => setCapiToken(e.target.value)}
                placeholder={
                  selectedStore?.has_meta_token
                    ? 'Leave blank to keep existing encrypted token'
                    : 'Paste Meta Events Manager CAPI Access Token'
                }
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="border-t border-slate-200 pt-4">
            <div className="text-xs font-semibold text-slate-700 mb-2.5">
              Enabled Standard Events (Browser Pixel + Server CAPI)
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {(
                ['PageView', 'ViewContent', 'AddToCart', 'InitiateCheckout', 'Purchase'] as const
              ).map((ev) => (
                <label
                  key={ev}
                  className="flex items-center gap-2 p-2.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={eventsEnabled[ev]}
                    onChange={(e) =>
                      setEventsEnabled((prev) => ({ ...prev, [ev]: e.target.checked }))
                    }
                    className="accent-emerald-600"
                  />
                  <span>{ev}</span>
                </label>
              ))}
            </div>
            <p className="text-[11px] text-slate-500 mt-2.5">
              Purchase fires strictly after Shopify COD order creation succeeds, using identical
              event_id across browser Pixel and server CAPI.
            </p>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'Saving...' : 'Save Meta Settings'}</span>
            </button>
          </div>
        </form>

        {/* Test Events Runner */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center gap-2">
            <FlaskConical className="w-4 h-4 text-emerald-600" />
            <h2 className="font-display text-base font-bold text-slate-900">
              Test Events Verification
            </h2>
          </div>
          <p className="text-xs text-slate-500 leading-relaxed">
            Dispatch a real server-side Graph API event using your saved Pixel ID, encrypted CAPI
            token, and optional Meta Test Event Code.
          </p>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Event Type</label>
              <select
                value={testEventName}
                onChange={(e) =>
                  setTestEventName(e.target.value as typeof testEventName)
                }
                className="w-full px-3 py-2 text-xs font-semibold border border-slate-300 rounded-lg bg-white"
              >
                <option value="PageView">PageView</option>
                <option value="ViewContent">ViewContent</option>
                <option value="AddToCart">AddToCart</option>
                <option value="InitiateCheckout">InitiateCheckout</option>
                <option value="Purchase">Purchase</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Order Value (INR ₹)
              </label>
              <input
                type="number"
                value={testValue}
                onChange={(e) => setTestValue(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <button
            type="button"
            disabled={testing}
            onClick={handleSendTestEvent}
            className="w-full py-2.5 px-4 bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-semibold rounded-lg flex items-center justify-center gap-2 cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
            <span>{testing ? 'Sending to Meta Graph API...' : 'Send Test Event to Meta CAPI'}</span>
          </button>

          {testResult && (
            <div
              className={`p-3.5 rounded-lg border text-xs space-y-1.5 ${
                testResult.ok
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-red-50 border-red-200 text-red-800'
              }`}
            >
              <div className="font-bold">
                {testResult.ok ? 'Graph API Event Accepted' : 'Graph API Request Failed'}
                {testResult.httpStatus ? ` (HTTP ${testResult.httpStatus})` : ''}
              </div>
              <div>{testResult.responseSummary}</div>
              <div className="font-mono text-[11px] opacity-85 break-all">
                event_id: {testResult.event_id}
                {testResult.fbtraceId ? ` · fbtrace_id: ${testResult.fbtraceId}` : ''}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Event & Deduplication Log Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-slate-600" />
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Meta CAPI Event & Deduplication Log
              </h2>
              <p className="text-xs text-slate-500">
                Every real and test event attempt recorded with event_id and Shopify Order linkage
              </p>
            </div>
          </div>

          <select
            value={filterEvent}
            onChange={(e) => setFilterEvent(e.target.value)}
            className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="all">All Event Types</option>
            <option value="PageView">PageView</option>
            <option value="ViewContent">ViewContent</option>
            <option value="AddToCart">AddToCart</option>
            <option value="InitiateCheckout">InitiateCheckout</option>
            <option value="Purchase">Purchase</option>
          </select>
        </div>

        {loadingLogs ? (
          <div className="p-6 space-y-2.5">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-9 bg-slate-100 rounded animate-pulse" />
            ))}
          </div>
        ) : logs.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500">
            No Meta events logged yet for this store. Submit an order or send a Test Event above to
            inspect live Graph API payloads.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                  <th className="py-2.5 px-4">Timestamp</th>
                  <th className="py-2.5 px-4">Event</th>
                  <th className="py-2.5 px-4">Event ID</th>
                  <th className="py-2.5 px-4">Shopify Order ID</th>
                  <th className="py-2.5 px-4 text-right">Value</th>
                  <th className="py-2.5 px-4">Deduplication</th>
                  <th className="py-2.5 px-4">Status & Response</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {logs.map((ev) => (
                  <tr key={ev.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4 text-slate-500 tabular-nums whitespace-nowrap">
                      {formatDateTime(ev.created_at)}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">{ev.event_name}</div>
                      <div className="text-[10px] text-slate-500">
                        {ev.source} {ev.is_test ? '· Test' : ''} {ev.is_demo ? '· Demo' : ''}
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono text-[11px] text-slate-700 max-w-[160px] truncate">
                      {ev.event_id}
                    </td>
                    <td className="py-3 px-4 font-mono text-[11px] text-slate-700">
                      {ev.shopify_order_id || '—'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900">
                      {ev.event_value !== null ? formatINR(ev.event_value) : '—'}
                    </td>
                    <td className="py-3 px-4">
                      <span className="text-[11px] font-medium text-slate-700">
                        {ev.dedup_status === 'unique_deduplicated'
                          ? 'Unique (Deduplicated)'
                          : ev.dedup_status === 'duplicate_blocked'
                          ? 'Duplicate Blocked'
                          : 'Test Event'}
                      </span>
                    </td>
                    <td className="py-3 px-4 max-w-[260px]">
                      <div className="flex items-center gap-1.5 font-semibold">
                        {ev.status === 'sent' ? (
                          <span className="text-emerald-700 inline-flex items-center gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5" /> Sent ({ev.http_status})
                          </span>
                        ) : ev.status === 'demo_simulated' ? (
                          <span className="text-amber-700 inline-flex items-center gap-1">
                            <FlaskConical className="w-3.5 h-3.5" /> Demo Simulated
                          </span>
                        ) : (
                          <span className="text-red-700 inline-flex items-center gap-1">
                            <XCircle className="w-3.5 h-3.5" /> Failed ({ev.http_status || 'Err'})
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate mt-0.5" title={ev.response_summary}>
                        {ev.response_summary}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
