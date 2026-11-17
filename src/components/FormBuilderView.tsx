import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  Download,
  Eye,
  Globe,
  Play,
  Save,
  Store,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { SmartCodFormWidget } from './SmartCodFormWidget';
import type { ApiBaseStatus, FormConfig, OrderDTO, StoreDTO } from '../types';

interface FormBuilderViewProps {
  stores: StoreDTO[];
  initialStoreId?: string | null;
  onGoToStores: () => void;
}

export const FormBuilderView: React.FC<FormBuilderViewProps> = ({
  stores,
  initialStoreId,
  onGoToStores,
}) => {
  const [selectedStoreId, setSelectedStoreId] = useState<string>(
    initialStoreId || stores[0]?.id || ''
  );
  const [config, setConfig] = useState<FormConfig | null>(null);
  const [liquidSnippet, setLiquidSnippet] = useState('');
  const [apiBaseStatus, setApiBaseStatus] = useState<ApiBaseStatus | null>(null);
  const [publicUrlInput, setPublicUrlInput] = useState('');
  const [verifyingUrl, setVerifyingUrl] = useState(false);
  const [urlNotice, setUrlNotice] = useState<{ ok: boolean; msg: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);
  const [rightTab, setRightTab] = useState<'preview' | 'liquid'>('preview');
  const [liveSimEnabled, setLiveSimEnabled] = useState(true);
  const [copied, setCopied] = useState(false);
  const [pixelEvents, setPixelEvents] = useState<
    Array<{ eventName: string; eventId: string; status: string }>
  >([]);

  useEffect(() => {
    if (initialStoreId) {
      setSelectedStoreId(initialStoreId);
    } else if (!selectedStoreId && stores.length > 0) {
      setSelectedStoreId(stores[0].id);
    }
  }, [initialStoreId, stores]);

  function loadFormConfig(storeId: string) {
    setLoading(true);
    setSaveMsg(null);
    apiRequest<{
      config: FormConfig;
      liquid_snippet: string;
      api_base_status?: ApiBaseStatus;
    }>(`/api/stores/${storeId}/form-config`)
      .then((res) => {
        setConfig(res.config);
        setLiquidSnippet(res.liquid_snippet);
        if (res.api_base_status) {
          setApiBaseStatus(res.api_base_status);
          if (res.api_base_status.resolved_url) {
            setPublicUrlInput(res.api_base_status.resolved_url);
          }
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    if (!selectedStoreId) return;
    loadFormConfig(selectedStoreId);
  }, [selectedStoreId]);

  const selectedStore = stores.find((s) => s.id === selectedStoreId);

  async function handleSave() {
    if (!config || !selectedStoreId) return;
    setSaving(true);
    setSaveMsg(null);
    try {
      const res = await apiRequest<{
        config: FormConfig;
        liquid_snippet: string;
        api_base_status?: ApiBaseStatus;
      }>(`/api/stores/${selectedStoreId}/form-config`, {
        method: 'PUT',
        body: JSON.stringify(config),
      });
      setConfig(res.config);
      setLiquidSnippet(res.liquid_snippet);
      if (res.api_base_status) setApiBaseStatus(res.api_base_status);
      setSaveMsg('Form configuration saved and Custom Liquid snippet regenerated.');
    } catch (err) {
      setSaveMsg(err instanceof Error ? err.message : 'Failed saving configuration.');
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveAndVerifyPublicUrl(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedStoreId) return;
    setVerifyingUrl(true);
    setUrlNotice(null);
    try {
      const trimmed = publicUrlInput.trim();
      if (trimmed) {
        const verifyRes = await apiRequest<{ ok: boolean; message: string }>(
          '/api/public-url/verify',
          {
            method: 'POST',
            body: JSON.stringify({
              url: trimmed,
              shopify_domain: selectedStore?.shopify_domain,
            }),
          }
        );
        if (!verifyRes.ok) {
          setUrlNotice({ ok: false, msg: verifyRes.message });
          setVerifyingUrl(false);
          return;
        }
      }

      await apiRequest('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({ public_api_url: trimmed || null }),
      });

      const cfgRes = await apiRequest<{
        config: FormConfig;
        liquid_snippet: string;
        api_base_status?: ApiBaseStatus;
      }>(`/api/stores/${selectedStoreId}/form-config`);
      setConfig(cfgRes.config);
      setLiquidSnippet(cfgRes.liquid_snippet);
      if (cfgRes.api_base_status) setApiBaseStatus(cfgRes.api_base_status);

      setUrlNotice({
        ok: true,
        msg: trimmed
          ? `Public HTTPS endpoint verified & saved. Custom Liquid snippet updated.`
          : 'Cleared custom URL override; using runtime environment URL.',
      });
    } catch (err) {
      setUrlNotice({
        ok: false,
        msg: err instanceof Error ? err.message : 'Failed updating public API URL.',
      });
    } finally {
      setVerifyingUrl(false);
    }
  }

  function moveField(index: number, delta: -1 | 1) {
    if (!config) return;
    const target = index + delta;
    if (target < 0 || target >= config.fields.length) return;
    const nextFields = [...config.fields];
    const [moved] = nextFields.splice(index, 1);
    nextFields.splice(target, 0, moved);
    setConfig({ ...config, fields: nextFields });
  }

  function handleCopyLiquid() {
    navigator.clipboard.writeText(liquidSnippet).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  function handleDownloadLiquid() {
    const blob = new Blob([liquidSnippet], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'mohit-cod-form.liquid';
    a.click();
    URL.revokeObjectURL(url);
  }

  if (stores.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
        <Store className="w-9 h-9 text-slate-300 mx-auto" />
        <h2 className="mt-3 font-display text-lg font-bold text-slate-900">
          Connect a Shopify store first
        </h2>
        <p className="mt-1 text-xs text-slate-500 max-w-md mx-auto">
          Each connected Shopify store has its own customized COD form and Custom Liquid snippet.
        </p>
        <button
          type="button"
          onClick={onGoToStores}
          className="mt-4 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg cursor-pointer"
        >
          Go to Stores
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
            COD Form Builder & Liquid Snippet
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Customize your form, test real order submission, and export the Online Store 2.0 Custom
            Liquid snippet.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <select
            value={selectedStoreId}
            onChange={(e) => setSelectedStoreId(e.target.value)}
            className="px-3.5 py-2 text-xs font-semibold border border-slate-300 rounded-lg bg-white text-slate-900"
          >
            {stores.map((s) => (
              <option key={s.id} value={s.id}>
                {s.store_name} ({s.demo_mode ? 'Demo' : 'Live'})
              </option>
            ))}
          </select>

          <button
            type="button"
            disabled={saving || !config}
            onClick={handleSave}
            className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? 'Saving...' : 'Save & Publish Snippet'}</span>
          </button>
        </div>
      </div>

      {saveMsg && (
        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
          {saveMsg}
        </div>
      )}

      {loading || !config ? (
        <div className="h-96 bg-white border border-slate-200 rounded-xl animate-pulse" />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Customizer Controls */}
          <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5 space-y-5">
            <div>
              <h2 className="font-display text-sm font-bold text-slate-900 mb-3">
                Copy & Visual Styling
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Form Heading
                  </label>
                  <input
                    type="text"
                    value={config.heading}
                    onChange={(e) => setConfig({ ...config, heading: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Subheading
                  </label>
                  <input
                    type="text"
                    value={config.subheading}
                    onChange={(e) => setConfig({ ...config, subheading: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Submit Button Text
                  </label>
                  <input
                    type="text"
                    value={config.button_text}
                    onChange={(e) => setConfig({ ...config, button_text: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Form Layout
                  </label>
                  <select
                    value={config.layout}
                    onChange={(e) =>
                      setConfig({ ...config, layout: e.target.value as 'stacked' | 'compact' })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="stacked">Stacked (1 Column)</option>
                    <option value="compact">Compact (2 Columns on Desktop)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Button Color
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={config.button_color}
                      onChange={(e) => setConfig({ ...config, button_color: e.target.value })}
                      className="w-10 h-9 border border-slate-300 rounded cursor-pointer"
                    />
                    <input
                      type="text"
                      value={config.button_color}
                      onChange={(e) => setConfig({ ...config, button_color: e.target.value })}
                      className="flex-1 px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Heading Accent Color
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={config.accent_color}
                      onChange={(e) => setConfig({ ...config, accent_color: e.target.value })}
                      className="w-10 h-9 border border-slate-300 rounded cursor-pointer"
                    />
                    <input
                      type="text"
                      value={config.accent_color}
                      onChange={(e) => setConfig({ ...config, accent_color: e.target.value })}
                      className="flex-1 px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Display Toggles */}
            <div className="border-t border-slate-200 pt-4 flex flex-wrap gap-5">
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.show_product_card}
                  onChange={(e) => setConfig({ ...config, show_product_card: e.target.checked })}
                  className="w-4 h-4 accent-emerald-600"
                />
                <span>Show Product Summary Card</span>
              </label>

              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.show_order_summary}
                  onChange={(e) => setConfig({ ...config, show_order_summary: e.target.checked })}
                  className="w-4 h-4 accent-emerald-600"
                />
                <span>Show COD Price Breakdown</span>
              </label>
            </div>

            {/* Field Labels, Order & Required Toggles */}
            <div className="border-t border-slate-200 pt-4">
              <h2 className="font-display text-sm font-bold text-slate-900 mb-3">
                Customer Fields & Order
              </h2>
              <div className="space-y-2.5">
                {config.fields.map((field, idx) => (
                  <div
                    key={field.key}
                    className="p-3 rounded-lg border border-slate-200 bg-slate-50 flex flex-wrap items-center gap-2.5"
                  >
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveField(idx, -1)}
                        className="p-1 text-slate-500 hover:text-slate-900 disabled:opacity-30 cursor-pointer"
                        aria-label="Move up"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === config.fields.length - 1}
                        onClick={() => moveField(idx, 1)}
                        className="p-1 text-slate-500 hover:text-slate-900 disabled:opacity-30 cursor-pointer"
                        aria-label="Move down"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <input
                      type="text"
                      value={field.label}
                      onChange={(e) => {
                        const next = [...config.fields];
                        next[idx] = { ...field, label: e.target.value };
                        setConfig({ ...config, fields: next });
                      }}
                      className="flex-1 min-w-[140px] px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded"
                    />

                    <label className="flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={field.required}
                        onChange={(e) => {
                          const next = [...config.fields];
                          next[idx] = { ...field, required: e.target.checked };
                          setConfig({ ...config, fields: next });
                        }}
                        className="accent-emerald-600"
                      />
                      <span>Required</span>
                    </label>

                    <label className="flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={field.enabled}
                        disabled={field.key === 'phone'}
                        onChange={(e) => {
                          const next = [...config.fields];
                          next[idx] = { ...field, enabled: e.target.checked };
                          setConfig({ ...config, fields: next });
                        }}
                        className="accent-emerald-600"
                      />
                      <span>Visible</span>
                    </label>
                  </div>
                ))}
              </div>
            </div>

            {/* Thank You Message */}
            <div className="border-t border-slate-200 pt-4 space-y-3">
              <h2 className="font-display text-sm font-bold text-slate-900">
                Custom Thank You Message (Inline, No Checkout Redirect)
              </h2>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Success Title
                </label>
                <input
                  type="text"
                  value={config.success_title}
                  onChange={(e) => setConfig({ ...config, success_title: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Success Message
                </label>
                <textarea
                  rows={2}
                  value={config.success_message}
                  onChange={(e) => setConfig({ ...config, success_message: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>
          </div>

          {/* Right Live Preview & Custom Liquid Code */}
          <div className="lg:col-span-6 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200">
                <button
                  type="button"
                  onClick={() => setRightTab('preview')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                    rightTab === 'preview'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Live Preview & Simulator</span>
                </button>
                <button
                  type="button"
                  onClick={() => setRightTab('liquid')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                    rightTab === 'liquid'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Code2 className="w-3.5 h-3.5" />
                  <span>Custom Liquid Snippet</span>
                </button>
              </div>

              {rightTab === 'preview' && (
                <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={liveSimEnabled}
                    onChange={(e) => setLiveSimEnabled(e.target.checked)}
                    className="accent-emerald-600"
                  />
                  <Play className="w-3 h-3 text-emerald-600" />
                  <span>Real Backend Submission</span>
                </label>
              )}
            </div>

            {rightTab === 'preview' ? (
              <div className="space-y-4">
                {selectedStore && (
                  <div className="px-3.5 py-2.5 rounded-lg bg-slate-100 border border-slate-200 text-xs text-slate-700 flex items-center justify-between">
                    <span>
                      Target Store: <strong>{selectedStore.store_name}</strong> (
                      {selectedStore.demo_mode ? 'Demo Mode' : 'Live Shopify API'})
                    </span>
                    <span className="font-mono text-[11px] text-slate-500">
                      {liveSimEnabled ? 'Submits to /api/cod/submit' : 'UI Preview Only'}
                    </span>
                  </div>
                )}

                <SmartCodFormWidget
                  config={config}
                  store={selectedStore}
                  liveSubmissionEnabled={liveSimEnabled}
                  onOrderCreated={(_ord: OrderDTO) => {}}
                  onPixelEvent={(ev) =>
                    setPixelEvents((prev) => [ev, ...prev].slice(0, 6))
                  }
                />

                {pixelEvents.length > 0 && (
                  <div className="bg-white border border-slate-200 rounded-xl p-4">
                    <div className="text-xs font-bold text-slate-900 mb-2">
                      Simulator Meta Pixel + CAPI Event Stream
                    </div>
                    <div className="space-y-1.5 text-[11px] font-mono">
                      {pixelEvents.map((ev, i) => (
                        <div
                          key={`${ev.eventId}-${i}`}
                          className="flex items-center justify-between text-slate-600 py-1 border-b border-slate-100 last:border-0"
                        >
                          <span className="font-semibold text-slate-900">{ev.eventName}</span>
                          <span className="truncate max-w-[180px]">{ev.eventId}</span>
                          <span className="text-emerald-700">{ev.status}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-4">
                {/* Production Public HTTPS Endpoint Configuration & Verification */}
                <div
                  className={`rounded-xl border p-4 space-y-3 ${
                    apiBaseStatus?.valid
                      ? 'bg-emerald-50/70 border-emerald-200'
                      : 'bg-amber-50 border-amber-200'
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    {apiBaseStatus?.valid ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                        <Globe className="w-3.5 h-3.5" />
                        <span>
                          {apiBaseStatus?.valid
                            ? 'Public HTTPS Storefront Endpoint Verified'
                            : 'Public HTTPS Backend URL Required for Live Shopify Storefronts'}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-700 mt-0.5 leading-relaxed">
                        {apiBaseStatus?.message}
                      </p>
                    </div>
                  </div>

                  <form onSubmit={handleSaveAndVerifyPublicUrl} className="flex flex-wrap gap-2">
                    <input
                      type="url"
                      value={publicUrlInput}
                      onChange={(e) => setPublicUrlInput(e.target.value)}
                      placeholder="https://your-deployed-mohit-cod-backend.com"
                      className="flex-1 min-w-[220px] px-3 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-lg"
                    />
                    <button
                      type="submit"
                      disabled={verifyingUrl}
                      className="px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg cursor-pointer whitespace-nowrap"
                    >
                      {verifyingUrl ? 'Verifying HTTPS & CORS...' : 'Verify & Save URL'}
                    </button>
                  </form>

                  {urlNotice && (
                    <div
                      className={`text-[11px] px-2.5 py-1.5 rounded border ${
                        urlNotice.ok
                          ? 'bg-emerald-100/70 border-emerald-300 text-emerald-900'
                          : 'bg-red-50 border-red-200 text-red-700'
                      }`}
                    >
                      {urlNotice.msg}
                    </div>
                  )}
                </div>

                <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-mono text-xs font-bold text-slate-900">
                        mohit-cod-form.liquid
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Shopify Online Store 2.0 · Popup Modal Custom Liquid Block
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleDownloadLiquid}
                        className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 flex items-center gap-1.5 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download .liquid</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleCopyLiquid}
                        className="px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg flex items-center gap-1.5 cursor-pointer"
                      >
                        {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copied ? 'Copied!' : 'Copy Snippet'}</span>
                      </button>
                    </div>
                  </div>

                  <pre className="p-4 text-[11px] font-mono text-slate-800 bg-slate-50 overflow-x-auto max-h-[540px] leading-relaxed">
                    {liquidSnippet}
                  </pre>

                  <div className="p-4 border-t border-slate-200 bg-white text-xs text-slate-600 space-y-1.5">
                    <div className="font-bold text-slate-900">
                      Shopify Online Store 2.0 Installation Steps:
                    </div>
                    <p>1. Save your changes above so the snippet matches your store settings.</p>
                    <p>
                      2. In Shopify Admin go to <strong>Online Store → Themes → Customize</strong>.
                    </p>
                    <p>
                      3. Open your <strong>Default Product</strong> template, click{' '}
                      <strong>Add block → Custom Liquid</strong>, and paste this snippet. Customers
                      will see the <strong>Order Now</strong> button and the COD form opens in a
                      centered popup modal.
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
