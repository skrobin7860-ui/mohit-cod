import React, { useEffect, useState } from 'react';
import {
  Download,
  RefreshCw,
  Search,
  X,
  CheckCircle2,
  MapPin,
  Phone,
  AlertTriangle,
} from 'lucide-react';
import { apiRequest, formatDateTime, formatINR } from '../lib/api';
import { OrderStatusLabel } from './DashboardView';
import type { OrderDTO, OrderStatus, StoreDTO } from '../types';

interface OrdersViewProps {
  stores: StoreDTO[];
}

export const OrdersView: React.FC<OrdersViewProps> = ({ stores }) => {
  const [orders, setOrders] = useState<OrderDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [storeFilter, setStoreFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [modeFilter, setModeFilter] = useState<'all' | 'live' | 'demo'>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const [selectedOrder, setSelectedOrder] = useState<OrderDTO | null>(null);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);

  async function loadOrders() {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (storeFilter !== 'all') params.set('store_id', storeFilter);
      if (statusFilter !== 'all') params.set('status', statusFilter);
      if (modeFilter !== 'all') params.set('mode', modeFilter);
      if (dateFrom) params.set('date_from', dateFrom);
      if (dateTo) params.set('date_to', dateTo);

      const res = await apiRequest<{ orders: OrderDTO[] }>(`/api/orders?${params.toString()}`);
      setOrders(res.orders);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed loading orders.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const t = setTimeout(() => {
      loadOrders();
    }, 180);
    return () => clearTimeout(t);
  }, [search, storeFilter, statusFilter, modeFilter, dateFrom, dateTo]);

  async function handleStatusChange(orderId: string, status: OrderStatus) {
    setUpdatingStatus(true);
    setSyncNotice(null);
    try {
      const res = await apiRequest<{ order: OrderDTO; sync_warning: string | null }>(
        `/api/orders/${orderId}/status`,
        {
          method: 'PATCH',
          body: JSON.stringify({ status }),
        }
      );
      setOrders((prev) => prev.map((o) => (o.id === orderId ? res.order : o)));
      setSelectedOrder(res.order);
      if (res.sync_warning) {
        setSyncNotice(`Updated locally, Shopify sync notice: ${res.sync_warning}`);
      } else {
        setSyncNotice('Order status updated and synced.');
      }
    } catch (err) {
      setSyncNotice(err instanceof Error ? err.message : 'Failed updating order.');
    } finally {
      setUpdatingStatus(false);
    }
  }

  async function handleSyncFromShopify() {
    if (storeFilter === 'all') {
      const liveStores = stores.filter((s) => !s.demo_mode && s.connection_status === 'connected');
      if (liveStores.length === 0) {
        setSyncNotice('Select a connected live Shopify store to pull order status updates.');
        return;
      }
      for (const s of liveStores) {
        await apiRequest(`/api/stores/${s.id}/sync-orders`, { method: 'POST' }).catch(() => {});
      }
      await loadOrders();
      setSyncNotice('Synced order statuses from connected Shopify stores.');
      return;
    }

    try {
      const res = await apiRequest<{ ok: boolean; synced_count: number }>(
        `/api/stores/${storeFilter}/sync-orders`,
        { method: 'POST' }
      );
      await loadOrders();
      setSyncNotice(`Synced ${res.synced_count} order(s) from Shopify.`);
    } catch (err) {
      setSyncNotice(err instanceof Error ? err.message : 'Shopify sync failed.');
    }
  }

  function handleExportCSV() {
    window.location.href = `/api/orders/export/csv?mode=${modeFilter}`;
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
            COD Orders
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Search, filter, update status with Shopify sync, and export COD orders to CSV.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={handleSyncFromShopify}
            className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Sync Shopify Status</span>
          </button>

          <button
            type="button"
            onClick={handleExportCSV}
            className="px-3.5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {syncNotice && (
        <div className="p-3 rounded-lg bg-slate-100 border border-slate-200 text-xs text-slate-700 flex items-center justify-between">
          <span>{syncNotice}</span>
          <button
            type="button"
            onClick={() => setSyncNotice(null)}
            className="text-slate-500 hover:text-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
        <div className="lg:col-span-2 relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search order #, name, phone, PIN, product..."
            className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
          />
        </div>

        <select
          value={storeFilter}
          onChange={(e) => setStoreFilter(e.target.value)}
          className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
        >
          <option value="all">All Stores</option>
          {stores.map((s) => (
            <option key={s.id} value={s.id}>
              {s.store_name}
            </option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
        >
          <option value="all">All Statuses</option>
          <option value="pending">Pending</option>
          <option value="confirmed">Confirmed</option>
          <option value="delivered">Delivered</option>
          <option value="cancelled">Cancelled</option>
        </select>

        <select
          value={modeFilter}
          onChange={(e) => setModeFilter(e.target.value as 'all' | 'live' | 'demo')}
          className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
        >
          <option value="all">Live & Demo</option>
          <option value="live">Live Orders Only</option>
          <option value="demo">Demo Orders Only</option>
        </select>

        <div className="flex items-center gap-1.5">
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            aria-label="Date from"
            className="w-full px-2 py-2 text-xs border border-slate-300 rounded-lg"
          />
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            aria-label="Date to"
            className="w-full px-2 py-2 text-xs border border-slate-300 rounded-lg"
          />
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
          {error}
        </div>
      )}

      {/* Orders Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-2.5">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-10 bg-slate-100 rounded animate-pulse" />
            ))}
          </div>
        ) : orders.length === 0 ? (
          <div className="p-12 text-center">
            <div className="text-sm font-semibold text-slate-900">No matching orders found</div>
            <p className="text-xs text-slate-500 mt-1">
              Try adjusting your filters or submit a COD order using your connected store form.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                  <th className="py-2.5 px-4">Order #</th>
                  <th className="py-2.5 px-4">Customer</th>
                  <th className="py-2.5 px-4">Phone</th>
                  <th className="py-2.5 px-4">Product & Variant</th>
                  <th className="py-2.5 px-4 text-right">Qty</th>
                  <th className="py-2.5 px-4 text-right">Value</th>
                  <th className="py-2.5 px-4">Store</th>
                  <th className="py-2.5 px-4">Date</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4 text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {orders.map((ord) => (
                  <tr
                    key={ord.id}
                    onClick={() => setSelectedOrder(ord)}
                    className="hover:bg-slate-50 transition-colors cursor-pointer"
                  >
                    <td className="py-3 px-4 font-mono">
                      <div className="font-semibold text-slate-900">
                        {ord.shopify_order_name || ord.order_number}
                      </div>
                      <div className="text-[10px] text-slate-500">
                        {ord.is_demo ? 'Demo Mode' : 'Live Shopify'}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900">{ord.customer_name}</div>
                      <div className="text-[11px] text-slate-500">
                        {ord.city}, {ord.pincode}
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-700 tabular-nums">
                      +91 {ord.customer_phone}
                    </td>
                    <td className="py-3 px-4 max-w-[200px]">
                      <div className="truncate font-medium text-slate-800">{ord.product_title}</div>
                      <div className="text-[11px] text-slate-500 truncate">{ord.variant_title}</div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">{ord.quantity}</td>
                    <td className="py-3 px-4 text-right font-mono font-semibold text-slate-900 tabular-nums">
                      {formatINR(ord.total_amount)}
                    </td>
                    <td className="py-3 px-4 text-slate-700">{ord.store_name}</td>
                    <td className="py-3 px-4 text-slate-500 tabular-nums whitespace-nowrap">
                      {formatDateTime(ord.created_at)}
                    </td>
                    <td className="py-3 px-4">
                      <OrderStatusLabel status={ord.status} />
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedOrder(ord);
                        }}
                        className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 cursor-pointer"
                      >
                        Inspect
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Order Details Slide-over Drawer */}
      {selectedOrder && (
        <div className="fixed inset-0 z-50 bg-slate-950/40 flex justify-end">
          <div className="w-full max-w-md bg-white h-full overflow-y-auto border-l border-slate-200 p-6 flex flex-col justify-between">
            <div className="space-y-5">
              <div className="flex items-start justify-between border-b border-slate-200 pb-4">
                <div>
                  <div className="font-mono text-base font-bold text-slate-900">
                    {selectedOrder.shopify_order_name || selectedOrder.order_number}
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    {selectedOrder.store_name} · {selectedOrder.is_demo ? 'Demo Order' : 'Live Shopify Order'} ·{' '}
                    {formatDateTime(selectedOrder.created_at)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedOrder(null)}
                  className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Status Action */}
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-700">Order Status</span>
                  <OrderStatusLabel status={selectedOrder.status} />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {(['pending', 'confirmed', 'delivered', 'cancelled'] as OrderStatus[]).map((st) => (
                    <button
                      key={st}
                      type="button"
                      disabled={updatingStatus || selectedOrder.status === st}
                      onClick={() => handleStatusChange(selectedOrder.id, st)}
                      className={`px-3 py-2 text-xs font-semibold rounded-lg border transition-colors capitalize cursor-pointer ${
                        selectedOrder.status === st
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                      }`}
                    >
                      Mark {st}
                    </button>
                  ))}
                </div>
                {selectedOrder.shopify_sync_error && (
                  <div className="flex items-start gap-2 text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{selectedOrder.shopify_sync_error}</span>
                  </div>
                )}
              </div>

              {/* Customer Info */}
              <div className="space-y-2.5 border-b border-slate-200 pb-4">
                <div className="text-xs font-bold text-slate-900">Customer & Delivery</div>
                <div className="text-sm font-semibold text-slate-900">
                  {selectedOrder.customer_name}
                </div>
                <div className="flex items-center gap-2 text-xs text-slate-700 font-mono">
                  <Phone className="w-3.5 h-3.5 text-slate-400" />
                  <span>+91 {selectedOrder.customer_phone}</span>
                </div>
                <div className="flex items-start gap-2 text-xs text-slate-700">
                  <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                  <span>
                    {selectedOrder.delivery_address}, {selectedOrder.city}, {selectedOrder.state} —{' '}
                    <span className="font-mono font-semibold">{selectedOrder.pincode}</span>
                  </span>
                </div>
              </div>

              {/* Line Item */}
              <div className="space-y-2.5 border-b border-slate-200 pb-4">
                <div className="text-xs font-bold text-slate-900">Product Summary</div>
                <div className="flex justify-between gap-3 text-xs">
                  <div>
                    <div className="font-semibold text-slate-900">{selectedOrder.product_title}</div>
                    <div className="text-slate-500">
                      Variant: {selectedOrder.variant_title} · Qty: {selectedOrder.quantity}
                    </div>
                  </div>
                  <div className="font-mono font-bold text-slate-900 tabular-nums">
                    {formatINR(selectedOrder.total_amount)}
                  </div>
                </div>
                <div className="flex justify-between text-xs text-slate-600 pt-2">
                  <span>Payment Method</span>
                  <span className="font-semibold text-slate-900">{selectedOrder.payment_method}</span>
                </div>
                <div className="flex justify-between text-xs text-slate-600">
                  <span>Financial Status</span>
                  <span className="font-mono capitalize">{selectedOrder.financial_status}</span>
                </div>
              </div>

              {/* Shopify & Meta Traceability */}
              <div className="space-y-2 text-xs">
                <div className="text-xs font-bold text-slate-900">Shopify & Meta CAPI Trace</div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Mohit COD Ref</span>
                  <span className="font-mono text-slate-900">{selectedOrder.order_number}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Shopify Order ID</span>
                  <span className="font-mono text-slate-900">
                    {selectedOrder.shopify_order_id || '—'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Meta Purchase Event ID</span>
                  <span className="font-mono text-slate-900 truncate max-w-[200px]">
                    {selectedOrder.purchase_event_id || '—'}
                  </span>
                </div>
                <div className="flex items-center justify-between pt-1">
                  <span className="text-slate-500">Shopify Sync</span>
                  <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>{selectedOrder.shopify_sync_status}</span>
                  </span>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setSelectedOrder(null)}
              className="mt-6 w-full py-2.5 px-4 border border-slate-300 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Close Details
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
