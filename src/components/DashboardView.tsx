import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  IndianRupee,
  Package,
  RefreshCw,
  ShoppingCart,
  Store,
  TrendingUp,
  XCircle,
} from 'lucide-react';
import { apiRequest, formatDateTime, formatINR } from '../lib/api';
import type { DashboardSummaryDTO } from '../types';

export type NavTab =
  | 'dashboard'
  | 'orders'
  | 'stores'
  | 'form-builder'
  | 'meta-tracking'
  | 'analytics'
  | 'settings';

interface DashboardViewProps {
  onNavigate: (tab: NavTab) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({ onNavigate }) => {
  const [mode, setMode] = useState<'all' | 'live' | 'demo'>('all');
  const [data, setData] = useState<DashboardSummaryDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function loadDashboard(selectedMode = mode) {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<DashboardSummaryDTO>(`/api/dashboard?mode=${selectedMode}`);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed loading dashboard.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadDashboard(mode);
  }, [mode]);

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
            Merchant Overview
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Real-time COD orders, revenue in INR, connected Shopify stores, and Meta CAPI events.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200">
            {(['all', 'live', 'demo'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  mode === m
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {m === 'all' ? 'All Data' : m === 'live' ? 'Live Only' : 'Demo Only'}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => loadDashboard(mode)}
            className="px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Total Orders Today</span>
            <ShoppingCart className="w-4 h-4 text-slate-400" />
          </div>
          <div className="mt-2 font-display text-2xl font-bold text-slate-900 tabular-nums">
            {loading ? '—' : data?.orders_today ?? 0}
          </div>
          <div className="mt-1.5 text-xs text-slate-500">Created via COD form today</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Total Orders This Month</span>
            <TrendingUp className="w-4 h-4 text-slate-400" />
          </div>
          <div className="mt-2 font-display text-2xl font-bold text-slate-900 tabular-nums">
            {loading ? '—' : data?.orders_month ?? 0}
          </div>
          <div className="mt-1.5 text-xs text-slate-500">Current calendar month</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Total COD Revenue</span>
            <IndianRupee className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="mt-2 font-display text-2xl font-bold text-slate-900 tabular-nums">
            {loading ? '—' : formatINR(data?.total_cod_revenue ?? 0)}
          </div>
          <div className="mt-1.5 text-xs text-slate-500">Excludes cancelled orders</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Connected Shopify Stores</span>
            <Store className="w-4 h-4 text-slate-400" />
          </div>
          <div className="mt-2 font-display text-2xl font-bold text-slate-900 tabular-nums">
            {loading ? '—' : data?.connected_stores ?? 0}
          </div>
          <div className="mt-1.5 text-xs text-slate-500">Active live or demo connections</div>
        </div>
      </div>

      {/* Order Status Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-between">
          <div>
            <div className="text-xs font-medium text-slate-500">Pending Orders</div>
            <div className="mt-1 text-xl font-bold text-slate-900 tabular-nums">
              {loading ? '—' : data?.pending_orders ?? 0}
            </div>
          </div>
          <Clock className="w-5 h-5 text-amber-600" />
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-between">
          <div>
            <div className="text-xs font-medium text-slate-500">Confirmed Orders</div>
            <div className="mt-1 text-xl font-bold text-slate-900 tabular-nums">
              {loading ? '—' : data?.confirmed_orders ?? 0}
            </div>
          </div>
          <CheckCircle2 className="w-5 h-5 text-emerald-600" />
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-between">
          <div>
            <div className="text-xs font-medium text-slate-500">Delivered Orders</div>
            <div className="mt-1 text-xl font-bold text-slate-900 tabular-nums">
              {loading ? '—' : data?.delivered_orders ?? 0}
            </div>
          </div>
          <Package className="w-5 h-5 text-slate-700" />
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-between">
          <div>
            <div className="text-xs font-medium text-slate-500">Cancelled Orders</div>
            <div className="mt-1 text-xl font-bold text-slate-900 tabular-nums">
              {loading ? '—' : data?.cancelled_orders ?? 0}
            </div>
          </div>
          <XCircle className="w-5 h-5 text-red-600" />
        </div>
      </div>

      {/* Recent Orders + Store & Meta Overview */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Recent Orders Table */}
        <div className="xl:col-span-2 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">Recent COD Orders</h2>
              <p className="text-xs text-slate-500">Latest submissions across your stores</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('orders')}
              className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <span>View all orders</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {loading ? (
            <div className="p-6 space-y-3">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-10 bg-slate-100 rounded animate-pulse" />
              ))}
            </div>
          ) : !data || data.recent_orders.length === 0 ? (
            <div className="p-10 text-center">
              <ShoppingCart className="w-8 h-8 text-slate-300 mx-auto" />
              <div className="mt-3 text-sm font-semibold text-slate-900">No COD orders yet</div>
              <p className="mt-1 text-xs text-slate-500 max-w-sm mx-auto">
                Connect a Shopify store (Live or Demo Mode) and submit an order from your Custom
                Liquid snippet or the COD Form Simulator.
              </p>
              <div className="mt-4 flex items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => onNavigate('stores')}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg cursor-pointer"
                >
                  Connect Shopify Store
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('form-builder')}
                  className="px-4 py-2 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg cursor-pointer"
                >
                  Open Form Builder
                </button>
              </div>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                    <th className="py-2.5 px-4">Order</th>
                    <th className="py-2.5 px-4">Customer</th>
                    <th className="py-2.5 px-4">Product</th>
                    <th className="py-2.5 px-4 text-right">Amount</th>
                    <th className="py-2.5 px-4">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {data.recent_orders.map((ord) => (
                    <tr key={ord.id} className="hover:bg-slate-50 transition-colors">
                      <td className="py-3 px-4">
                        <div className="font-mono font-semibold text-slate-900">
                          {ord.shopify_order_name || ord.order_number}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {ord.store_name} · {ord.is_demo ? 'Demo' : 'Live'}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">{ord.customer_name}</div>
                        <div className="font-mono text-[11px] text-slate-500 tabular-nums">
                          +91 {ord.customer_phone}
                        </div>
                      </td>
                      <td className="py-3 px-4 max-w-[200px]">
                        <div className="truncate font-medium text-slate-800">
                          {ord.product_title}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {ord.variant_title} × {ord.quantity}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-semibold text-slate-900 tabular-nums">
                        {formatINR(ord.total_amount)}
                      </td>
                      <td className="py-3 px-4">
                        <OrderStatusLabel status={ord.status} />
                        <div className="text-[10px] text-slate-400 mt-0.5 tabular-nums">
                          {formatDateTime(ord.created_at)}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Right Column: Store Performance & Meta Overview */}
        <div className="space-y-6">
          {/* Store Performance Overview */}
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-display text-base font-bold text-slate-900">
                Store Performance
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('stores')}
                className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 cursor-pointer"
              >
                Manage
              </button>
            </div>

            {!data || data.store_performance.length === 0 ? (
              <div className="text-xs text-slate-500 py-4">
                No Shopify stores connected yet.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {data.store_performance.map((sp) => (
                  <div key={sp.store_id} className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 truncate">
                        {sp.store_name}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {sp.shopify_domain} · {sp.demo_mode ? 'Demo Mode' : 'Live'}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                        {formatINR(sp.revenue)}
                      </div>
                      <div className="text-[11px] text-slate-500 tabular-nums">
                        {sp.total_orders} orders
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Meta Ads Tracking Overview */}
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-display text-base font-bold text-slate-900">
                Meta Ads Tracking
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('meta-tracking')}
                className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 cursor-pointer"
              >
                Inspect CAPI
              </button>
            </div>

            <div className="space-y-2.5 text-xs">
              <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-600">Total CAPI Events Logged</span>
                <span className="font-mono font-bold text-slate-900 tabular-nums">
                  {data?.meta_overview.total_events ?? 0}
                </span>
              </div>
              <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-600">Successful Graph API Calls</span>
                <span className="font-mono font-bold text-emerald-700 tabular-nums">
                  {data?.meta_overview.successful_events ?? 0}
                </span>
              </div>
              <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-600">Failed Events</span>
                <span className="font-mono font-bold text-red-600 tabular-nums">
                  {data?.meta_overview.failed_events ?? 0}
                </span>
              </div>
              <div className="flex items-center justify-between py-1.5">
                <span className="text-slate-600">Deduplicated Purchase Events</span>
                <span className="font-mono font-bold text-slate-900 tabular-nums">
                  {data?.meta_overview.deduplicated_purchases ?? 0}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export const OrderStatusLabel: React.FC<{ status: string }> = ({ status }) => {
  if (status === 'confirmed') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
        <CheckCircle2 className="w-3.5 h-3.5" />
        <span>Confirmed</span>
      </span>
    );
  }
  if (status === 'delivered') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-900">
        <Package className="w-3.5 h-3.5 text-emerald-600" />
        <span>Delivered</span>
      </span>
    );
  }
  if (status === 'cancelled') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-700">
        <XCircle className="w-3.5 h-3.5" />
        <span>Cancelled</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700">
      <Clock className="w-3.5 h-3.5" />
      <span>Pending</span>
    </span>
  );
};
