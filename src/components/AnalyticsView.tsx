import React, { useEffect, useState } from 'react';
import { BarChart3, IndianRupee, RefreshCw } from 'lucide-react';
import { apiRequest, formatINR } from '../lib/api';

interface AnalyticsData {
  daily_orders: Array<{
    day: string;
    created_count: number;
    confirmed_count: number;
    delivered_count: number;
    revenue: number;
  }>;
  monthly_revenue: Array<{
    month: string;
    orders_count: number;
    revenue: number;
    delivered_revenue: number;
  }>;
  status_breakdown: {
    total_created: number;
    pending: number;
    confirmed: number;
    delivered: number;
    cancelled: number;
  };
  store_performance: Array<{
    store_id: string;
    store_name: string;
    shopify_domain: string;
    demo_mode: number;
    total_created: number;
    confirmed: number;
    delivered: number;
    cancelled: number;
    revenue: number;
  }>;
  meta_performance: Array<{
    event_name: string;
    total: number;
    sent: number;
    failed: number;
    simulated: number;
  }>;
}

export const AnalyticsView: React.FC = () => {
  const [mode, setMode] = useState<'all' | 'live' | 'demo'>('all');
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);

  async function loadAnalytics(selectedMode = mode) {
    setLoading(true);
    try {
      const res = await apiRequest<AnalyticsData>(`/api/analytics?mode=${selectedMode}`);
      setData(res);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAnalytics(mode);
  }, [mode]);

  const sb = data?.status_breakdown || {
    total_created: 0,
    pending: 0,
    confirmed: 0,
    delivered: 0,
    cancelled: 0,
  };

  const confirmRate =
    sb.total_created > 0
      ? (((sb.confirmed + sb.delivered) / sb.total_created) * 100).toFixed(1)
      : '0.0';
  const deliveryRate =
    sb.total_created > 0 ? ((sb.delivered / sb.total_created) * 100).toFixed(1) : '0.0';

  const maxDailyOrders = Math.max(
    1,
    ...(data?.daily_orders.map((d) => d.created_count) || [1])
  );
  const maxMonthlyRev = Math.max(
    1,
    ...(data?.monthly_revenue.map((m) => m.revenue) || [1])
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
            COD & Meta Analytics
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Distinguish created orders from confirmed and delivered orders across stores and Meta
            events.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200">
            {(['all', 'live', 'demo'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer whitespace-nowrap ${
                  mode === m ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                {m === 'all' ? 'All Data' : m === 'live' ? 'Live Only' : 'Demo Only'}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => loadAnalytics(mode)}
            className="px-3 py-2 text-xs font-semibold bg-white border border-slate-200 rounded-lg hover:bg-slate-50 flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* COD Lifecycle Conversion Breakdown */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500 font-medium">1. Orders Created</div>
          <div className="mt-1.5 font-display text-2xl font-bold text-slate-900 tabular-nums">
            {sb.total_created}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">Submitted via COD form</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500 font-medium">2. Pending Verification</div>
          <div className="mt-1.5 font-display text-2xl font-bold text-amber-700 tabular-nums">
            {sb.pending}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">Awaiting confirmation</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500 font-medium">3. Confirmed Orders</div>
          <div className="mt-1.5 font-display text-2xl font-bold text-emerald-700 tabular-nums">
            {sb.confirmed}
          </div>
          <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
            {confirmRate}% confirm rate (incl. delivered)
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500 font-medium">4. Delivered (Cash Collected)</div>
          <div className="mt-1.5 font-display text-2xl font-bold text-slate-900 tabular-nums">
            {sb.delivered}
          </div>
          <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
            {deliveryRate}% delivery rate
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500 font-medium">5. Cancelled / RTO</div>
          <div className="mt-1.5 font-display text-2xl font-bold text-red-700 tabular-nums">
            {sb.cancelled}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">Excluded from revenue</div>
        </div>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Daily Orders Chart */}
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Daily COD Orders (Last 14 Days)
              </h2>
              <p className="text-xs text-slate-500">
                Created vs Confirmed + Delivered orders per day
              </p>
            </div>
            <BarChart3 className="w-4 h-4 text-slate-400" />
          </div>

          {!data || data.daily_orders.length === 0 ? (
            <div className="h-52 flex items-center justify-center text-xs text-slate-500">
              No daily order activity recorded in this filter mode yet.
            </div>
          ) : (
            <div className="h-56 flex items-end gap-2 pt-6 border-b border-slate-200 pb-2">
              {data.daily_orders.map((d) => {
                const hCreated = Math.max(8, (d.created_count / maxDailyOrders) * 160);
                const hConfirmed =
                  d.confirmed_count > 0
                    ? Math.max(6, (d.confirmed_count / maxDailyOrders) * 160)
                    : 0;
                return (
                  <div key={d.day} className="flex-1 flex flex-col items-center gap-1.5 min-w-0">
                    <div className="text-[10px] font-mono font-semibold text-slate-700 tabular-nums">
                      {d.created_count}
                    </div>
                    <div className="w-full max-w-[36px] flex items-end justify-center gap-0.5 h-[165px]">
                      <div
                        style={{ height: `${hCreated}px` }}
                        title={`${d.day}: ${d.created_count} created`}
                        className="flex-1 bg-slate-800 rounded-t"
                      />
                      {hConfirmed > 0 && (
                        <div
                          style={{ height: `${hConfirmed}px` }}
                          title={`${d.day}: ${d.confirmed_count} confirmed/delivered`}
                          className="flex-1 bg-emerald-600 rounded-t"
                        />
                      )}
                    </div>
                    <div className="text-[10px] font-mono text-slate-500 truncate w-full text-center">
                      {d.day.slice(5)}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="mt-3 flex items-center gap-4 text-[11px] text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-slate-800" /> Created
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-emerald-600" /> Confirmed / Delivered
            </span>
          </div>
        </div>

        {/* Monthly Revenue Chart */}
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Monthly COD Revenue (INR ₹)
              </h2>
              <p className="text-xs text-slate-500">
                Gross non-cancelled COD revenue vs collected delivered revenue
              </p>
            </div>
            <IndianRupee className="w-4 h-4 text-emerald-600" />
          </div>

          {!data || data.monthly_revenue.length === 0 ? (
            <div className="h-52 flex items-center justify-center text-xs text-slate-500">
              No monthly revenue data recorded in this filter mode yet.
            </div>
          ) : (
            <div className="h-56 flex items-end gap-3 pt-6 border-b border-slate-200 pb-2">
              {data.monthly_revenue.map((m) => {
                const hGross = Math.max(10, (m.revenue / maxMonthlyRev) * 160);
                const hDel =
                  m.delivered_revenue > 0
                    ? Math.max(6, (m.delivered_revenue / maxMonthlyRev) * 160)
                    : 0;
                return (
                  <div key={m.month} className="flex-1 flex flex-col items-center gap-1.5 min-w-0">
                    <div className="text-[10px] font-mono font-semibold text-slate-700 tabular-nums">
                      {formatINR(m.revenue)}
                    </div>
                    <div className="w-full max-w-[48px] flex items-end justify-center gap-1 h-[165px]">
                      <div
                        style={{ height: `${hGross}px` }}
                        title={`${m.month}: ${formatINR(m.revenue)} gross`}
                        className="flex-1 bg-emerald-600 rounded-t"
                      />
                      {hDel > 0 && (
                        <div
                          style={{ height: `${hDel}px` }}
                          title={`${m.month}: ${formatINR(m.delivered_revenue)} delivered`}
                          className="flex-1 bg-slate-900 rounded-t"
                        />
                      )}
                    </div>
                    <div className="text-[10px] font-mono text-slate-500">{m.month}</div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="mt-3 flex items-center gap-4 text-[11px] text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-emerald-600" /> Active COD Revenue
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-slate-900" /> Delivered & Collected
            </span>
          </div>
        </div>
      </div>

      {/* Store-wise & Meta Event Performance Tables */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h2 className="font-display text-base font-bold text-slate-900">
              Store-Wise COD Performance
            </h2>
          </div>
          {!data || data.store_performance.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              No store analytics available yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500">
                    <th className="py-2.5 px-4">Store</th>
                    <th className="py-2.5 px-4 text-right">Created</th>
                    <th className="py-2.5 px-4 text-right">Confirmed</th>
                    <th className="py-2.5 px-4 text-right">Delivered</th>
                    <th className="py-2.5 px-4 text-right">Revenue</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.store_performance.map((s) => (
                    <tr key={s.store_id}>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">{s.store_name}</div>
                        <div className="text-[11px] text-slate-500">
                          {s.demo_mode ? 'Demo' : 'Live'}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        {s.total_created}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700">
                        {s.confirmed}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        {s.delivered}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold tabular-nums">
                        {formatINR(s.revenue)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h2 className="font-display text-base font-bold text-slate-900">
              Meta Event Performance
            </h2>
          </div>
          {!data || data.meta_performance.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              No Meta CAPI events logged yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500">
                    <th className="py-2.5 px-4">Event Name</th>
                    <th className="py-2.5 px-4 text-right">Total</th>
                    <th className="py-2.5 px-4 text-right">Sent (Live)</th>
                    <th className="py-2.5 px-4 text-right">Simulated</th>
                    <th className="py-2.5 px-4 text-right">Failed</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.meta_performance.map((m) => (
                    <tr key={m.event_name}>
                      <td className="py-3 px-4 font-semibold text-slate-900">{m.event_name}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">{m.total}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700">
                        {m.sent}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-amber-700">
                        {m.simulated}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-red-700">
                        {m.failed}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
