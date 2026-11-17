import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Minus,
  Plus,
  AlertCircle,
  ShoppingBag,
  ShieldCheck,
  X,
} from 'lucide-react';
import { apiRequest, formatINR } from '../lib/api';
import type { FormConfig, OrderDTO, StoreDTO } from '../types';

export interface SimulatorProduct {
  id: string;
  title: string;
  image: string;
  variants: Array<{
    id: string;
    title: string;
    price: number;
  }>;
}

export const SIMULATOR_PRODUCTS: SimulatorProduct[] = [
  {
    id: '8941205123401',
    title: 'Zafran Luxury Saffron Radiance Serum',
    image: '/src/assets/images/product_ayurvedic_serum_1794920736670.jpg',
    variants: [
      { id: '44901234001', title: '30ml Glass Dropper', price: 1299 },
      { id: '44901234002', title: '50ml Value Pack', price: 1999 },
    ],
  },
  {
    id: '8941205123402',
    title: 'Auror Pro ANC Wireless Earbuds',
    image: '/src/assets/images/product_wireless_earbuds_1794920738563.jpg',
    variants: [
      { id: '44901234003', title: 'Matte Obsidian', price: 2499 },
      { id: '44901234004', title: 'Graphite Edition', price: 2799 },
    ],
  },
];

const INDIAN_STATES = [
  'Andhra Pradesh',
  'Assam',
  'Bihar',
  'Chhattisgarh',
  'Delhi',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jammu and Kashmir',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Madhya Pradesh',
  'Maharashtra',
  'Odisha',
  'Punjab',
  'Rajasthan',
  'Tamil Nadu',
  'Telangana',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
];

interface SmartCodFormWidgetProps {
  config: FormConfig;
  store?: StoreDTO;
  liveSubmissionEnabled?: boolean;
  onOrderCreated?: (order: OrderDTO) => void;
  onPixelEvent?: (entry: { eventName: string; eventId: string; status: string }) => void;
}

export const SmartCodFormWidget: React.FC<SmartCodFormWidgetProps> = ({
  config,
  store,
  liveSubmissionEnabled = false,
  onOrderCreated,
  onPixelEvent,
}) => {
  const [selectedProdIdx, setSelectedProdIdx] = useState(0);
  const product = SIMULATOR_PRODUCTS[selectedProdIdx];
  const [selectedVariantId, setSelectedVariantId] = useState(product.variants[0].id);
  const [quantity, setQuantity] = useState(1);
  const [previewMode, setPreviewMode] = useState<'popup' | 'expanded'>('popup');
  const [modalOpen, setModalOpen] = useState(false);

  const [values, setValues] = useState<Record<string, string>>({
    full_name: '',
    phone: '',
    address: '',
    pincode: '',
    city: '',
    state: '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submittedOrder, setSubmittedOrder] = useState<OrderDTO | null>(null);

  const idempotencyKeyRef = useRef<string>(crypto.randomUUID());
  const purchaseEventIdRef = useRef<string>(crypto.randomUUID());
  const checkoutStartedRef = useRef(false);

  const selectedVariant = useMemo(
    () => product.variants.find((v) => v.id === selectedVariantId) || product.variants[0],
    [product, selectedVariantId]
  );

  useEffect(() => {
    setSelectedVariantId(product.variants[0].id);
  }, [product]);

  // Prevent background scrolling & support Escape key when popup modal is open
  useEffect(() => {
    if (!modalOpen) return;
    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [modalOpen]);

  // Fire simulated/real ViewContent when simulator is active
  useEffect(() => {
    if (!liveSubmissionEnabled || !store) return;
    const evId = crypto.randomUUID();
    apiRequest('/api/cod/events', {
      method: 'POST',
      body: JSON.stringify({
        store_id: store.id,
        event_name: 'ViewContent',
        event_id: evId,
        product_id: product.id,
        product_title: product.title,
        value: selectedVariant.price,
        quantity: 1,
        event_source_url: `https://${store.shopify_domain}/products/simulator-preview`,
      }),
    })
      .then(() => {
        onPixelEvent?.({ eventName: 'ViewContent', eventId: evId, status: 'dispatched' });
      })
      .catch(() => {});
  }, [liveSubmissionEnabled, store?.id, product.id]);

  const total = selectedVariant.price * quantity;
  const enabledFields = config.fields.filter((f) => f.enabled);

  function handleQtyChange(delta: number) {
    const next = Math.max(1, Math.min(20, quantity + delta));
    setQuantity(next);
    if (delta > 0 && liveSubmissionEnabled && store) {
      const evId = crypto.randomUUID();
      apiRequest('/api/cod/events', {
        method: 'POST',
        body: JSON.stringify({
          store_id: store.id,
          event_name: 'AddToCart',
          event_id: evId,
          product_id: product.id,
          product_title: product.title,
          value: selectedVariant.price * next,
          quantity: next,
          event_source_url: `https://${store.shopify_domain}/products/simulator-preview`,
        }),
      })
        .then(() => {
          onPixelEvent?.({ eventName: 'AddToCart', eventId: evId, status: 'dispatched' });
        })
        .catch(() => {});
    }
  }

  function handleFormFocus() {
    if (!checkoutStartedRef.current && liveSubmissionEnabled && store) {
      checkoutStartedRef.current = true;
      const evId = crypto.randomUUID();
      apiRequest('/api/cod/events', {
        method: 'POST',
        body: JSON.stringify({
          store_id: store.id,
          event_name: 'InitiateCheckout',
          event_id: evId,
          product_id: product.id,
          product_title: product.title,
          value: total,
          quantity,
          event_source_url: `https://${store.shopify_domain}/products/simulator-preview`,
        }),
      })
        .then(() => {
          onPixelEvent?.({ eventName: 'InitiateCheckout', eventId: evId, status: 'dispatched' });
        })
        .catch(() => {});
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setError(null);

    const fieldMap = new Map(config.fields.map((f) => [f.key, f]));
    const fullName = (values.full_name || '').trim();
    const phoneDigits = (values.phone || '').replace(/\D/g, '').slice(-10);
    const address = (values.address || '').trim();
    const pincode = (values.pincode || '').trim();
    const city = (values.city || '').trim();
    const stateVal = (values.state || '').trim();

    if (fieldMap.get('full_name')?.required && fullName.length < 2) {
      return setError('Please enter your full name.');
    }
    if (!/^[6-9]\d{9}$/.test(phoneDigits)) {
      return setError('Please enter a valid 10-digit Indian mobile number starting with 6–9.');
    }
    if (fieldMap.get('address')?.required && address.length < 5) {
      return setError('Please enter your complete delivery address.');
    }
    if (fieldMap.get('pincode')?.required && !/^[1-9]\d{5}$/.test(pincode)) {
      return setError('Please enter a valid 6-digit Indian PIN code.');
    }
    if (fieldMap.get('city')?.required && city.length < 2) {
      return setError('Please enter your city.');
    }
    if (fieldMap.get('state')?.required && stateVal.length < 2) {
      return setError('Please select your state.');
    }

    if (!liveSubmissionEnabled || !store) {
      // Preview-only simulation without touching DB
      setSubmittedOrder({
        id: 'preview',
        merchant_id: '',
        store_id: config.store_id,
        order_number: 'MCOD-PREVIEW',
        shopify_order_id: null,
        shopify_order_name: '#PREVIEW',
        customer_name: fullName,
        customer_phone: phoneDigits,
        delivery_address: address,
        pincode,
        city,
        state: stateVal,
        product_id: product.id,
        product_title: product.title,
        variant_id: selectedVariant.id,
        variant_title: selectedVariant.title,
        product_image: product.image,
        unit_price: selectedVariant.price,
        quantity,
        total_amount: total,
        currency: 'INR',
        status: 'pending',
        payment_method: 'Cash on Delivery',
        financial_status: 'pending',
        is_demo: true,
        source_url: null,
        purchase_event_id: null,
        shopify_sync_status: 'demo_simulated',
        shopify_sync_error: null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiRequest<{
        order_created: boolean;
        order: OrderDTO;
        meta_purchase?: { event_id: string; status: string };
      }>('/api/cod/submit', {
        method: 'POST',
        headers: {
          'X-Idempotency-Key': idempotencyKeyRef.current,
        },
        body: JSON.stringify({
          store_id: store.id,
          idempotency_key: idempotencyKeyRef.current,
          purchase_event_id: purchaseEventIdRef.current,
          customer_name: fullName,
          customer_phone: phoneDigits,
          delivery_address: address,
          pincode,
          city,
          state: stateVal,
          product_id: product.id,
          product_title: product.title,
          variant_id: selectedVariant.id,
          variant_title: selectedVariant.title,
          product_image: product.image,
          unit_price: selectedVariant.price,
          quantity,
          total_amount: total,
          event_source_url: `https://${store.shopify_domain}/products/simulator-preview`,
        }),
      });

      if (res.order_created) {
        setSubmittedOrder(res.order);
        onOrderCreated?.(res.order);
        if (res.meta_purchase) {
          onPixelEvent?.({
            eventName: 'Purchase',
            eventId: res.meta_purchase.event_id,
            status: res.meta_purchase.status,
          });
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Order submission failed.');
    } finally {
      setSubmitting(false);
    }
  }

  function resetFormForNewOrder() {
    idempotencyKeyRef.current = crypto.randomUUID();
    purchaseEventIdRef.current = crypto.randomUUID();
    checkoutStartedRef.current = false;
    setSubmittedOrder(null);
    setError(null);
  }

  function handleOpenModal() {
    setModalOpen(true);
    handleFormFocus();
  }

  const formCardContent = (inModal: boolean) => (
    <div
      className={`bg-white border border-slate-200 rounded-xl p-5 ${
        inModal ? 'shadow-2xl max-h-[90vh] overflow-y-auto w-full max-w-[540px]' : 'shadow-sm'
      }`}
    >
      <div className="flex items-start justify-between gap-3 mb-4">
        <div className="min-w-0">
          <h3
            className="font-display text-lg font-bold tracking-tight"
            style={{ color: config.accent_color }}
          >
            {config.heading}
          </h3>
          {config.subheading && (
            <p className="text-xs text-slate-500 mt-1">{config.subheading}</p>
          )}
        </div>
        {inModal && (
          <button
            type="button"
            onClick={() => setModalOpen(false)}
            aria-label="Close COD form modal"
            className="w-8 h-8 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-600 flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

        {config.show_product_card && (
          <div className="flex items-center gap-3 p-3 rounded-lg bg-slate-50 border border-slate-200 mb-4">
            <div className="w-14 h-14 rounded-md overflow-hidden border border-slate-200 bg-white shrink-0 flex items-center justify-center">
              <img
                src={product.image}
                alt={product.title}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-sm font-semibold text-slate-900 truncate">{product.title}</div>
              <div className="flex items-center justify-between gap-2 mt-1">
                <span className="text-xs text-slate-500 truncate">{selectedVariant.title}</span>
                <span className="text-sm font-bold text-slate-900 tabular-nums shrink-0">
                  {formatINR(selectedVariant.price)}
                </span>
              </div>
            </div>
          </div>
        )}

        {submittedOrder ? (
          <div className="p-5 rounded-xl bg-emerald-50 border border-emerald-200 text-center space-y-2.5">
            <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto" />
            <div className="font-display text-base font-bold text-emerald-950">
              {config.success_title}
            </div>
            <p className="text-xs text-emerald-800 leading-relaxed">{config.success_message}</p>
            <div className="font-mono text-xs font-semibold text-emerald-900 pt-1">
              Order Ref: {submittedOrder.shopify_order_name || submittedOrder.order_number} ·{' '}
              {formatINR(submittedOrder.total_amount)}
            </div>
            <button
              type="button"
              onClick={resetFormForNewOrder}
              className="mt-2 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:text-emerald-950 underline cursor-pointer"
            >
              Place another test order
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} onFocus={handleFormFocus} noValidate className="space-y-3.5">
            {/* Variant & Quantity Row */}
            <div className="flex flex-wrap gap-2.5">
              <div className="flex-1 min-w-[160px]">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Variant
                </label>
                <select
                  value={selectedVariantId}
                  onChange={(e) => setSelectedVariantId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900"
                >
                  {product.variants.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.title} — {formatINR(v.price)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="w-28">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Quantity
                </label>
                <div className="flex items-center border border-slate-300 rounded-lg overflow-hidden h-[38px]">
                  <button
                    type="button"
                    onClick={() => handleQtyChange(-1)}
                    aria-label="Decrease quantity"
                    className="w-9 h-full flex items-center justify-center bg-slate-50 hover:bg-slate-100 text-slate-700 cursor-pointer"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <span className="flex-1 text-center text-sm font-semibold tabular-nums">
                    {quantity}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleQtyChange(1)}
                    aria-label="Increase quantity"
                    className="w-9 h-full flex items-center justify-center bg-slate-50 hover:bg-slate-100 text-slate-700 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>

            {/* Dynamic Customer Fields */}
            <div
              className={`grid gap-3 ${
                config.layout === 'compact' ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'
              }`}
            >
              {enabledFields.map((field) => {
                const isFullSpan = field.key === 'address' && config.layout === 'compact';
                return (
                  <div key={field.key} className={isFullSpan ? 'sm:col-span-2' : ''}>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {field.label}{' '}
                      {field.required && <span className="text-red-600">*</span>}
                    </label>

                    {field.key === 'phone' ? (
                      <div className="flex items-stretch border border-slate-300 rounded-lg overflow-hidden bg-white focus-within:ring-2 focus-within:ring-emerald-600">
                        <span className="px-2.5 bg-slate-100 text-slate-700 text-xs font-semibold flex items-center border-r border-slate-300">
                          +91
                        </span>
                        <input
                          type="tel"
                          inputMode="numeric"
                          maxLength={10}
                          value={values.phone}
                          onChange={(e) =>
                            setValues((v) => ({
                              ...v,
                              phone: e.target.value.replace(/\D/g, '').slice(0, 10),
                            }))
                          }
                          placeholder={field.placeholder}
                          className="w-full px-3 py-2 text-sm focus:outline-none tabular-nums"
                        />
                      </div>
                    ) : field.key === 'address' ? (
                      <textarea
                        rows={2}
                        value={values.address}
                        onChange={(e) => setValues((v) => ({ ...v, address: e.target.value }))}
                        placeholder={field.placeholder}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                      />
                    ) : field.key === 'state' ? (
                      <select
                        value={values.state}
                        onChange={(e) => setValues((v) => ({ ...v, state: e.target.value }))}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                      >
                        <option value="">Select State</option>
                        {INDIAN_STATES.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type="text"
                        inputMode={field.key === 'pincode' ? 'numeric' : 'text'}
                        maxLength={field.key === 'pincode' ? 6 : 120}
                        value={values[field.key] || ''}
                        onChange={(e) =>
                          setValues((v) => ({
                            ...v,
                            [field.key]:
                              field.key === 'pincode'
                                ? e.target.value.replace(/\D/g, '').slice(0, 6)
                                : e.target.value,
                          }))
                        }
                        placeholder={field.placeholder}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                      />
                    )}
                  </div>
                );
              })}
            </div>

            {config.show_order_summary && (
              <div className="border-t border-b border-slate-200 py-2.5 space-y-1.5 text-xs">
                <div className="flex justify-between text-slate-600">
                  <span>Payment Method</span>
                  <span className="font-semibold text-slate-900">Cash on Delivery</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Shipping</span>
                  <span className="font-semibold text-emerald-700">FREE</span>
                </div>
                <div className="flex justify-between text-sm font-bold text-slate-900 pt-1.5 border-t border-dashed border-slate-200">
                  <span>Total Payable</span>
                  <span className="tabular-nums">{formatINR(total)}</span>
                </div>
              </div>
            )}

            {error && (
              <div className="flex items-start gap-2 p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              style={{ backgroundColor: config.button_color }}
              className="w-full py-3 px-4 rounded-lg text-white text-sm font-bold flex items-center justify-center gap-2 hover:opacity-95 disabled:opacity-60 transition-opacity cursor-pointer"
            >
              <ShoppingBag className="w-4 h-4" />
              <span>
                {submitting ? 'Placing COD Order...' : `${config.button_text} · ${formatINR(total)}`}
              </span>
            </button>

            <div className="flex items-center justify-center gap-1.5 text-[11px] text-slate-500">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
              <span>Pay safely by Cash or UPI on delivery</span>
            </div>
          </form>
        )}
      </div>
  );

  return (
    <div className="space-y-3">
      {/* Product & Preview Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
        <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-md">
          {SIMULATOR_PRODUCTS.map((p, idx) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setSelectedProdIdx(idx)}
              className={`px-2.5 py-1 rounded text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                selectedProdIdx === idx
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {idx === 0 ? 'Saffron Serum' : 'ANC Earbuds'}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-md">
          <button
            type="button"
            onClick={() => setPreviewMode('popup')}
            className={`px-2.5 py-1 rounded text-xs font-medium cursor-pointer whitespace-nowrap ${
              previewMode === 'popup'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Popup Modal
          </button>
          <button
            type="button"
            onClick={() => {
              setModalOpen(false);
              setPreviewMode('expanded');
            }}
            className={`px-2.5 py-1 rounded text-xs font-medium cursor-pointer whitespace-nowrap ${
              previewMode === 'expanded'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Expanded Form
          </button>
        </div>
      </div>

      {previewMode === 'popup' ? (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          {/* Simulated Shopify Product Page Card with Order Now Button */}
          <div className="flex items-center gap-4">
            <img
              src={product.image}
              alt={product.title}
              referrerPolicy="no-referrer"
              className="w-20 h-20 rounded-lg object-cover border border-slate-200 shrink-0"
            />
            <div className="flex-1 min-w-0">
              <div className="text-sm font-bold text-slate-900">{product.title}</div>
              <div className="text-xs text-slate-500 mt-0.5">{selectedVariant.title}</div>
              <div className="text-base font-bold text-slate-900 mt-1 tabular-nums">
                {formatINR(selectedVariant.price)}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Theme Variant
              </label>
              <select
                value={selectedVariantId}
                onChange={(e) => setSelectedVariantId(e.target.value)}
                className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white text-slate-900"
              >
                {product.variants.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.title} — {formatINR(v.price)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Theme Quantity
              </label>
              <div className="flex items-center border border-slate-300 rounded-lg overflow-hidden h-[34px]">
                <button
                  type="button"
                  onClick={() => handleQtyChange(-1)}
                  className="w-8 h-full flex items-center justify-center bg-slate-50 hover:bg-slate-100 text-slate-700 cursor-pointer"
                >
                  <Minus className="w-3 h-3" />
                </button>
                <span className="flex-1 text-center text-xs font-semibold tabular-nums">
                  {quantity}
                </span>
                <button
                  type="button"
                  onClick={() => handleQtyChange(1)}
                  className="w-8 h-full flex items-center justify-center bg-slate-50 hover:bg-slate-100 text-slate-700 cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                </button>
              </div>
            </div>
          </div>

          <div className="space-y-2 pt-1">
            <button
              type="button"
              className="w-full py-2.5 px-4 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-semibold cursor-default"
            >
              Shopify Theme: Add to cart
            </button>
            <button
              type="button"
              onClick={handleOpenModal}
              style={{ backgroundColor: config.button_color }}
              className="w-full py-3 px-4 rounded-xl text-white flex flex-col items-center justify-center gap-0.5 shadow-md hover:opacity-95 transition-opacity cursor-pointer"
            >
              <span className="flex items-center gap-2 text-sm font-bold">
                <ShoppingBag className="w-4 h-4" />
                <span>Order Now · {formatINR(total)}</span>
              </span>
              <span className="text-[11px] opacity-90 font-medium">
                Cash on Delivery · Fast Dispatch
              </span>
            </button>
          </div>
        </div>
      ) : (
        formCardContent(false)
      )}

      {modalOpen && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setModalOpen(false);
          }}
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-2 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          {formCardContent(true)}
        </div>
      )}
    </div>
  );
};
