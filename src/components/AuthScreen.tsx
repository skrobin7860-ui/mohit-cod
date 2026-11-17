import React, { useState } from 'react';
import { Lock, ShieldCheck, Store, ArrowRight, AlertCircle } from 'lucide-react';
import { apiRequest, setInMemorySessionToken } from '../lib/api';
import type { MerchantDTO } from '../types';

interface AuthScreenProps {
  onAuthenticated: (merchant: MerchantDTO) => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({ onAuthenticated }) => {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/register';
      const body =
        mode === 'login'
          ? { email, password }
          : { name, business_name: businessName, email, password };

      const res = await apiRequest<{ merchant: MerchantDTO; session_token: string }>(endpoint, {
        method: 'POST',
        body: JSON.stringify(body),
      });

      if (res.session_token) {
        setInMemorySessionToken(res.session_token);
      }
      onAuthenticated(res.merchant);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      {/* Left Brand Panel */}
      <div className="lg:w-[46%] bg-[#0B1528] text-white p-8 lg:p-14 flex flex-col justify-between">
        <div>
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-emerald-600 flex items-center justify-center font-display font-bold text-lg text-white">
              M
            </div>
            <span className="font-display font-bold text-xl tracking-tight text-white">
              Mohit COD
            </span>
          </div>

          <div className="mt-12 max-w-md">
            <h1 className="font-display text-3xl lg:text-4xl font-bold tracking-tight leading-tight text-white">
              Cash on Delivery built for Indian Shopify brands.
            </h1>
            <p className="mt-4 text-slate-300 text-base leading-relaxed">
              Connect multiple Shopify stores, deploy a single Online Store 2.0 Custom Liquid COD
              form, and send deduplicated Meta Pixel and Conversions API Purchase events in INR.
            </p>
          </div>

          <div className="mt-10 space-y-5 max-w-md border-t border-slate-800 pt-8">
            <div className="flex items-start gap-3.5">
              <Store className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <div className="text-sm font-semibold text-white">Direct Shopify Admin Orders</div>
                <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                  Orders are created directly via the Shopify Admin API with pending financial status
                  and cod-form tags — no checkout redirect.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3.5">
              <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <div className="text-sm font-semibold text-white">
                  AES-256-GCM Encrypted Credentials
                </div>
                <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                  Shopify Admin tokens and Meta CAPI tokens are encrypted at rest and never exposed
                  to browser JavaScript.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3.5">
              <Lock className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <div className="text-sm font-semibold text-white">
                  Verified Purchase Deduplication
                </div>
                <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                  Purchase events fire strictly after confirmed Shopify COD order creation using
                  matching browser and server event IDs.
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="mt-12 text-xs text-slate-400">
          Mohit COD Merchant Workspace · Currency: INR (₹) · India D2C
        </div>
      </div>

      {/* Right Auth Form */}
      <div className="flex-1 flex items-center justify-center p-6 lg:p-12">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-7 lg:p-8 shadow-sm">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg mb-6">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`flex-1 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                mode === 'login'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError(null);
              }}
              className={`flex-1 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                mode === 'register'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Create Merchant Account
            </button>
          </div>

          <h2 className="font-display text-xl font-bold text-slate-900">
            {mode === 'login' ? 'Sign in to your merchant dashboard' : 'Create your merchant workspace'}
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            {mode === 'login'
              ? 'Manage your connected Shopify stores, COD forms, and Meta CAPI tracking.'
              : 'Set up an isolated multi-store workspace with encrypted token storage.'}
          </p>

          {error && (
            <div className="mt-4 flex items-start gap-2.5 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            {mode === 'register' && (
              <>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Your Full Name
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Mohit Verma"
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Business / Brand Name
                  </label>
                  <input
                    type="text"
                    required
                    value={businessName}
                    onChange={(e) => setBusinessName(e.target.value)}
                    placeholder="e.g. Zafran Botanics India"
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
                  />
                </div>
              </>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Work Email
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="founder@yourbrand.in"
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Password
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === 'register' ? 'Minimum 8 characters' : 'Enter your password'}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>
                {loading
                  ? mode === 'login'
                    ? 'Signing in...'
                    : 'Creating account...'
                  : mode === 'login'
                  ? 'Sign In to Dashboard'
                  : 'Create Merchant Workspace'}
              </span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
