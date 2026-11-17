import React, { useState } from 'react';
import { BookOpen, Lock, Save, ShieldCheck, UserCheck } from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { MerchantDTO } from '../types';

interface SettingsViewProps {
  merchant: MerchantDTO;
  onMerchantUpdated: (merchant: MerchantDTO) => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({ merchant, onMerchantUpdated }) => {
  const [name, setName] = useState(merchant.name);
  const [businessName, setBusinessName] = useState(merchant.business_name);
  const [publicApiUrl, setPublicApiUrl] = useState(merchant.public_api_url || '');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; msg: string } | null>(null);

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      const res = await apiRequest<{ merchant: MerchantDTO }>('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          name,
          business_name: businessName,
          public_api_url: publicApiUrl.trim() || null,
        }),
      });
      onMerchantUpdated(res.merchant);
      setPublicApiUrl(res.merchant.public_api_url || '');
      setNotice({ ok: true, msg: 'Merchant profile updated.' });
    } catch (err) {
      setNotice({
        ok: false,
        msg: err instanceof Error ? err.message : 'Failed updating profile.',
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
          Settings & Setup Documentation
        </h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Manage your merchant profile, review security controls, and follow the Shopify + Meta
          deployment guide.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Profile Settings */}
        <form
          onSubmit={handleSaveProfile}
          className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4"
        >
          <div className="flex items-center gap-2">
            <UserCheck className="w-4 h-4 text-emerald-600" />
            <h2 className="font-display text-base font-bold text-slate-900">Merchant Profile</h2>
          </div>

          {notice && (
            <div
              className={`p-2.5 rounded-lg border text-xs ${
                notice.ok
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-red-50 border-red-200 text-red-700'
              }`}
            >
              {notice.msg}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Full Name</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Business Name
            </label>
            <input
              type="text"
              required
              value={businessName}
              onChange={(e) => setBusinessName(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Email</label>
            <input
              type="email"
              disabled
              value={merchant.email}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-slate-50 text-slate-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Public Backend API URL (HTTPS)
            </label>
            <input
              type="url"
              value={publicApiUrl}
              onChange={(e) => setPublicApiUrl(e.target.value)}
              placeholder="https://api.yourdomain.com"
              className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
            />
            <p className="text-[11px] text-slate-500 mt-1">
              Used inside your Shopify Custom Liquid snippet. Never use localhost or AI Studio
              preview URLs.
            </p>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? 'Saving...' : 'Save Profile'}</span>
          </button>
        </form>

        {/* Security Architecture */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            <h2 className="font-display text-base font-bold text-slate-900">
              Security & Data Isolation Controls
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
            <div className="p-3.5 rounded-lg border border-slate-200 bg-slate-50">
              <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-emerald-600" />
                <span>AES-256-GCM Token Encryption</span>
              </div>
              <p className="text-slate-600 mt-1 leading-relaxed">
                Shopify Admin API tokens and Meta CAPI tokens are encrypted server-side before
                writing to SQLite and are never sent back to browser code.
              </p>
            </div>

            <div className="p-3.5 rounded-lg border border-slate-200 bg-slate-50">
              <div className="font-semibold text-slate-900">Duplicate Order Protection</div>
              <p className="text-slate-600 mt-1 leading-relaxed">
                Every COD submission enforces a per-store idempotency key plus a 30-second phone +
                product deduplication window.
              </p>
            </div>

            <div className="p-3.5 rounded-lg border border-slate-200 bg-slate-50">
              <div className="font-semibold text-slate-900">Origin & Rate Limiting</div>
              <p className="text-slate-600 mt-1 leading-relaxed">
                Storefront endpoints validate request origins against your store domain and apply
                sliding-window rate limits against abuse.
              </p>
            </div>

            <div className="p-3.5 rounded-lg border border-slate-200 bg-slate-50">
              <div className="font-semibold text-slate-900">SHA-256 Meta PII Hashing</div>
              <p className="text-slate-600 mt-1 leading-relaxed">
                Customer phone numbers (+91 normalized), names, cities, states, and PIN codes are
                hashed via SHA-256 prior to Meta Graph API transmission.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Complete Setup Documentation */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
          <BookOpen className="w-4 h-4 text-emerald-600" />
          <h2 className="font-display text-base font-bold text-slate-900">
            Production Setup Documentation
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 text-xs text-slate-700 leading-relaxed">
          <div className="space-y-2">
            <h3 className="font-display text-sm font-bold text-slate-900">
              01. Create Shopify Dev Dashboard App
            </h3>
            <p>
              In the <strong>2026 Shopify Dev Dashboard</strong>, create an app named{' '}
              <strong>Mohit COD</strong>, configure its version scopes with{' '}
              <code className="font-mono bg-slate-100 px-1 py-0.5 rounded">write_orders</code> and{' '}
              <code className="font-mono bg-slate-100 px-1 py-0.5 rounded">read_orders</code>, and
              install it on your Shopify store.
            </p>
            <p>
              Open the app&apos;s <strong>Settings</strong> tab to copy your{' '}
              <strong>Client ID</strong> and <strong>Client Secret</strong>.
            </p>
            <p>
              Paste both into the <strong>Stores</strong> page. Mohit COD exchanges them via{' '}
              <code className="font-mono">grant_type=client_credentials</code> and auto-renews your
              24-hour Admin API token before expiry.
            </p>
          </div>

          <div className="space-y-2">
            <h3 className="font-display text-sm font-bold text-slate-900">
              02. Install Custom Liquid Snippet
            </h3>
            <p>
              Go to <strong>COD Form Builder</strong>, customize your form fields, labels, and
              colors, and click <strong>Save & Publish Snippet</strong>.
            </p>
            <p>
              Copy the generated <code className="font-mono">mohit-cod-form.liquid</code> code. In
              Shopify Admin, go to <strong>Online Store → Themes → Customize → Default product</strong>.
            </p>
            <p>
              Click <strong>Add block → Custom Liquid</strong>, paste the snippet near your Buy
              buttons, and save. The form automatically binds product title, image, price, and
              selected variant.
            </p>
          </div>

          <div className="space-y-2">
            <h3 className="font-display text-sm font-bold text-slate-900">
              03. Verify Meta Pixel + CAPI
            </h3>
            <p>
              In Meta Events Manager, copy your <strong>Pixel / Dataset ID</strong> and generate a{' '}
              <strong>Conversions API Access Token</strong>.
            </p>
            <p>
              Save both under <strong>Meta Tracking</strong>. Copy the temporary Test Event Code
              (e.g. <code className="font-mono">TEST12345</code>) from Meta Events Manager → Test
              Events and click <strong>Send Test Event</strong>.
            </p>
            <p>
              Confirm <code className="font-mono">200 OK</code> and deduplicated{' '}
              <code className="font-mono">event_id</code> matching before running live Meta Ads.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
