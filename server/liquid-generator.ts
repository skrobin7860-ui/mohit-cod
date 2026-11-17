import type { FormConfig, MetaEventsEnabled } from '../src/types';

const INDIAN_STATES = [
  'Andhra Pradesh',
  'Arunachal Pradesh',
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
  'Manipur',
  'Meghalaya',
  'Mizoram',
  'Nagaland',
  'Odisha',
  'Punjab',
  'Rajasthan',
  'Sikkim',
  'Tamil Nadu',
  'Telangana',
  'Tripura',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
];

export function generateShopifyLiquidSnippet(params: {
  storeId: string;
  appUrl: string;
  config: FormConfig;
  metaPixelId?: string | null;
  metaEventsEnabled: MetaEventsEnabled;
}): string {
  const { storeId, appUrl, config, metaPixelId, metaEventsEnabled } = params;
  const apiBase = appUrl.replace(/\/+$/, '');
  const enabledFields = config.fields.filter((f) => f.enabled);

  const fieldsMarkup = enabledFields
    .map((field) => {
      const reqAttr = field.required ? 'required' : '';
      const reqStar = field.required ? '<span class="mcod-req">*</span>' : '';

      if (field.key === 'phone') {
        return `
          <div class="mcod-field">
            <label class="mcod-label" for="mcod-phone">${escapeHtml(field.label)} ${reqStar}</label>
            <div class="mcod-phone-wrap">
              <span class="mcod-prefix">+91</span>
              <input id="mcod-phone" name="phone" type="tel" inputmode="numeric" maxlength="10" pattern="[6-9][0-9]{9}" autocomplete="tel-national" placeholder="${escapeHtml(field.placeholder)}" ${reqAttr} class="mcod-input mcod-phone-input" />
            </div>
          </div>`;
      }

      if (field.key === 'pincode') {
        return `
          <div class="mcod-field">
            <label class="mcod-label" for="mcod-pincode">${escapeHtml(field.label)} ${reqStar}</label>
            <input id="mcod-pincode" name="pincode" type="text" inputmode="numeric" maxlength="6" pattern="[1-9][0-9]{5}" autocomplete="postal-code" placeholder="${escapeHtml(field.placeholder)}" ${reqAttr} class="mcod-input" />
          </div>`;
      }

      if (field.key === 'address') {
        return `
          <div class="mcod-field mcod-full">
            <label class="mcod-label" for="mcod-address">${escapeHtml(field.label)} ${reqStar}</label>
            <textarea id="mcod-address" name="address" rows="2" autocomplete="street-address" placeholder="${escapeHtml(field.placeholder)}" ${reqAttr} class="mcod-input mcod-textarea"></textarea>
          </div>`;
      }

      if (field.key === 'state') {
        const options = INDIAN_STATES.map((s) => `<option value="${s}">${s}</option>`).join('');
        return `
          <div class="mcod-field">
            <label class="mcod-label" for="mcod-state">${escapeHtml(field.label)} ${reqStar}</label>
            <select id="mcod-state" name="state" autocomplete="address-level1" ${reqAttr} class="mcod-input">
              <option value="">Select State</option>
              ${options}
            </select>
          </div>`;
      }

      return `
          <div class="mcod-field">
            <label class="mcod-label" for="mcod-${field.key}">${escapeHtml(field.label)} ${reqStar}</label>
            <input id="mcod-${field.key}" name="${field.key}" type="text" autocomplete="${field.key === 'full_name' ? 'name' : field.key === 'city' ? 'address-level2' : 'on'}" placeholder="${escapeHtml(field.placeholder)}" ${reqAttr} class="mcod-input" />
          </div>`;
    })
    .join('\n');

  const fieldRulesJson = JSON.stringify(
    enabledFields.map((f) => ({ key: f.key, label: f.label, required: f.required }))
  );

  return `{% comment %}
  Mohit COD — Smart Cash on Delivery Popup Modal (Online Store 2.0 Custom Liquid)
  Store ID: ${storeId}
  Install: Online Store -> Themes -> Customize -> Product page -> Add block -> Custom Liquid
{% endcomment %}

{% assign mcod_variant = product.selected_or_first_available_variant %}
<div
  id="mohit-cod-root"
  class="mcod-launcher-wrap"
  data-store-id="${storeId}"
  data-api-base="${escapeHtml(apiBase)}"
  data-pixel-id="${escapeHtml(metaPixelId || '')}"
  data-product-id="{{ product.id }}"
>
  <button
    type="button"
    id="mcod-open-btn"
    class="mcod-trigger-btn"
    aria-haspopup="dialog"
    aria-expanded="false"
    aria-controls="mcod-modal-backdrop"
  >
    <span class="mcod-trigger-main">
      <svg class="mcod-trigger-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"></path>
        <path d="M3 6h18"></path>
        <path d="M16 10a4 4 0 0 1-8 0"></path>
      </svg>
      <span>Order Now</span>
      <span class="mcod-trigger-price" id="mcod-trigger-price">· ₹{{ mcod_variant.price | money_without_currency }}</span>
    </span>
    <span class="mcod-trigger-sub">Cash on Delivery · Fast Dispatch</span>
  </button>

  <div
    id="mcod-modal-backdrop"
    class="mcod-backdrop"
    role="dialog"
    aria-modal="true"
    aria-labelledby="mcod-modal-title"
    aria-hidden="true"
    hidden
    data-mcod-owner="${storeId}"
  >
    <div id="mcod-modal-dialog" class="mcod-card mcod-modal-dialog">
      <div class="mcod-header">
        <div class="mcod-header-text">
          <h3 id="mcod-modal-title" class="mcod-heading">${escapeHtml(config.heading)}</h3>
          {% if '${escapeHtml(config.subheading)}' != blank %}
            <p class="mcod-subheading">${escapeHtml(config.subheading)}</p>
          {% endif %}
        </div>
        <button
          type="button"
          id="mcod-close-btn"
          class="mcod-close-btn"
          aria-label="Close Cash on Delivery form"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M18 6 6 18"></path>
            <path d="m6 6 12 12"></path>
          </svg>
        </button>
      </div>

      ${
        config.show_product_card
          ? `<div class="mcod-product">
        <img id="mcod-prod-img" src="{{ mcod_variant.featured_image | default: product.featured_image | image_url: width: 240 }}" alt="{{ product.title | escape }}" class="mcod-prod-img" />
        <div class="mcod-prod-info">
          <div class="mcod-prod-title">{{ product.title | escape }}</div>
          <div class="mcod-prod-meta">
            <span id="mcod-variant-label">{{ mcod_variant.title | escape }}</span>
            <span class="mcod-price" id="mcod-unit-price">₹{{ mcod_variant.price | money_without_currency }}</span>
          </div>
        </div>
      </div>`
          : ''
      }

      <form id="mohit-cod-form" novalidate>
        <div class="mcod-controls-row">
          {% if product.has_only_default_variant == false %}
          <div class="mcod-field mcod-grow">
            <label class="mcod-label" for="mcod-variant-select">Select Variant</label>
            <select id="mcod-variant-select" class="mcod-input">
              {% for v in product.variants %}
                <option value="{{ v.id }}" data-price="{{ v.price | divided_by: 100.0 }}" data-title="{{ v.title | escape }}" data-img="{{ v.featured_image | default: product.featured_image | image_url: width: 240 }}" {% if v.id == mcod_variant.id %}selected{% endif %} {% unless v.available %}disabled{% endunless %}>
                  {{ v.title }} — ₹{{ v.price | money_without_currency }}{% unless v.available %} (Sold out){% endunless %}
                </option>
              {% endfor %}
            </select>
          </div>
          {% endif %}

          <div class="mcod-field mcod-qty-field">
            <label class="mcod-label" for="mcod-qty-val">Quantity</label>
            <div class="mcod-qty">
              <button type="button" id="mcod-qty-dec" aria-label="Decrease quantity">−</button>
              <input id="mcod-qty-val" type="number" min="1" max="20" value="1" readonly />
              <button type="button" id="mcod-qty-inc" aria-label="Increase quantity">+</button>
            </div>
          </div>
        </div>

        <div class="mcod-grid ${config.layout === 'compact' ? 'mcod-grid-compact' : 'mcod-grid-stacked'}">
          ${fieldsMarkup}
        </div>

        ${
          config.show_order_summary
            ? `<div class="mcod-summary">
          <div class="mcod-summary-row"><span>Payment Method</span><strong>Cash on Delivery (COD)</strong></div>
          <div class="mcod-summary-row"><span>Shipping</span><strong class="mcod-free">FREE</strong></div>
          <div class="mcod-summary-total"><span>Total Payable</span><strong id="mcod-total-price">₹{{ mcod_variant.price | money_without_currency }}</strong></div>
        </div>`
            : ''
        }

        <div id="mcod-error-box" class="mcod-error" role="alert" style="display:none;"></div>

        <button type="submit" id="mcod-submit-btn" class="mcod-submit">
          <span id="mcod-btn-label">${escapeHtml(config.button_text)}</span>
          <span id="mcod-btn-total"></span>
        </button>
      </form>

      <div id="mcod-success-box" class="mcod-success" style="display:none;">
        <div class="mcod-success-badge" aria-hidden="true">✓</div>
        <div class="mcod-success-title">${escapeHtml(config.success_title)}</div>
        <p class="mcod-success-msg">${escapeHtml(config.success_message)}</p>
        <div class="mcod-order-ref" id="mcod-order-ref"></div>
        <button type="button" id="mcod-done-btn" class="mcod-done-btn">Continue Shopping</button>
      </div>
    </div>
  </div>
</div>

<style>
  .mcod-launcher-wrap { margin: 12px 0; font-family: inherit; }
  .mcod-trigger-btn {
    width: 100%;
    padding: 13px 18px;
    border: none;
    border-radius: 10px;
    background: ${config.button_color};
    color: #ffffff;
    cursor: pointer;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 3px;
    box-shadow: 0 4px 14px rgba(15, 23, 42, 0.14);
    transition: transform 0.14s ease, opacity 0.14s ease, box-shadow 0.14s ease;
  }
  .mcod-trigger-btn:hover { opacity: 0.95; transform: translateY(-1px); box-shadow: 0 6px 18px rgba(15, 23, 42, 0.18); }
  .mcod-trigger-btn:active { transform: translateY(0); }
  .mcod-trigger-main { display: inline-flex; align-items: center; justify-content: center; gap: 8px; font-size: 16px; font-weight: 700; letter-spacing: 0.01em; }
  .mcod-trigger-icon { flex-shrink: 0; }
  .mcod-trigger-price { font-weight: 700; opacity: 0.96; }
  .mcod-trigger-sub { font-size: 11px; font-weight: 500; opacity: 0.9; letter-spacing: 0.02em; }

  .mcod-backdrop[hidden] { display: none !important; }
  .mcod-backdrop {
    position: fixed;
    inset: 0;
    z-index: 2147483000;
    background: rgba(15, 23, 42, 0.62);
    backdrop-filter: blur(2px);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 16px;
    box-sizing: border-box;
    touch-action: none;
  }
  .mcod-card.mcod-modal-dialog {
    width: 100%;
    max-width: 540px;
    max-height: calc(100vh - 32px);
    max-height: calc(100dvh - 32px);
    overflow-y: auto;
    overscroll-behavior: contain;
    touch-action: pan-y;
    border: 1px solid #e2e8f0;
    border-radius: 14px;
    padding: 20px;
    background: #ffffff;
    color: #0f172a;
    font-family: inherit;
    box-sizing: border-box;
    box-shadow: 0 24px 48px rgba(15, 23, 42, 0.25);
    margin: 0;
  }
  .mcod-header { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; margin-bottom: 14px; }
  .mcod-header-text { flex: 1; min-width: 0; }
  .mcod-heading { margin: 0 0 4px; font-size: 18px; font-weight: 700; color: ${config.accent_color}; line-height: 1.3; }
  .mcod-subheading { margin: 0; font-size: 13px; color: #475569; line-height: 1.4; }
  .mcod-close-btn {
    width: 34px;
    height: 34px;
    border-radius: 8px;
    border: 1px solid #e2e8f0;
    background: #f8fafc;
    color: #334155;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    flex-shrink: 0;
    transition: background-color 0.14s, color 0.14s;
  }
  .mcod-close-btn:hover { background: #e2e8f0; color: #0f172a; }
  .mcod-product { display: flex; align-items: center; gap: 12px; padding: 10px; border: 1px solid #e2e8f0; border-radius: 8px; background: #f8fafc; margin-bottom: 14px; }
  .mcod-prod-img { width: 56px; height: 56px; border-radius: 6px; object-fit: cover; background: #fff; border: 1px solid #e2e8f0; flex-shrink: 0; }
  .mcod-prod-info { flex: 1; min-width: 0; }
  .mcod-prod-title { font-weight: 600; font-size: 14px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; color: #0f172a; }
  .mcod-prod-meta { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-top: 4px; font-size: 13px; color: #475569; }
  .mcod-price { font-weight: 700; color: #0f172a; white-space: nowrap; }
  .mcod-controls-row { display: flex; gap: 10px; margin-bottom: 12px; flex-wrap: wrap; }
  .mcod-grow { flex: 1; min-width: 180px; }
  .mcod-qty-field { width: 124px; }
  .mcod-grid { display: grid; gap: 10px; margin-bottom: 14px; }
  .mcod-grid-stacked { grid-template-columns: 1fr; }
  .mcod-grid-compact { grid-template-columns: 1fr 1fr; }
  .mcod-full { grid-column: 1 / -1; }
  .mcod-field { display: flex; flex-direction: column; gap: 4px; }
  .mcod-label { font-size: 12px; font-weight: 600; color: #334155; }
  .mcod-req { color: #dc2626; }
  .mcod-input { width: 100%; box-sizing: border-box; border: 1px solid #cbd5e1; border-radius: 8px; padding: 10px 12px; font-size: 14px; background: #fff; color: #0f172a; }
  .mcod-input:focus { outline: 2px solid ${config.button_color}; outline-offset: -1px; border-color: ${config.button_color}; }
  .mcod-phone-wrap { display: flex; align-items: stretch; border: 1px solid #cbd5e1; border-radius: 8px; overflow: hidden; background: #fff; }
  .mcod-prefix { display: flex; align-items: center; padding: 0 10px; background: #f1f5f9; color: #334155; font-size: 13px; font-weight: 600; border-right: 1px solid #cbd5e1; }
  .mcod-phone-input { border: none !important; border-radius: 0 !important; }
  .mcod-phone-input:focus { outline: none !important; }
  .mcod-qty { display: flex; border: 1px solid #cbd5e1; border-radius: 8px; overflow: hidden; height: 40px; }
  .mcod-qty button { width: 36px; border: none; background: #f8fafc; font-size: 16px; font-weight: 700; cursor: pointer; color: #0f172a; }
  .mcod-qty input { width: 48px; text-align: center; border: none; border-left: 1px solid #cbd5e1; border-right: 1px solid #cbd5e1; font-weight: 600; font-size: 14px; background: #fff; color: #0f172a; }
  .mcod-summary { border-top: 1px solid #e2e8f0; border-bottom: 1px solid #e2e8f0; padding: 10px 0; margin-bottom: 14px; font-size: 13px; display: flex; flex-direction: column; gap: 6px; }
  .mcod-summary-row, .mcod-summary-total { display: flex; justify-content: space-between; align-items: center; }
  .mcod-free { color: #047857; }
  .mcod-summary-total { font-size: 15px; padding-top: 4px; border-top: 1px dashed #e2e8f0; }
  .mcod-submit { width: 100%; padding: 13px 18px; border: none; border-radius: 8px; background: ${config.button_color}; color: #ffffff; font-size: 15px; font-weight: 700; cursor: pointer; display: flex; justify-content: center; align-items: center; gap: 8px; transition: opacity 0.15s; }
  .mcod-submit:disabled { opacity: 0.65; cursor: not-allowed; }
  .mcod-error { background: #fef2f2; border: 1px solid #fecaca; color: #b91c1c; border-radius: 8px; padding: 10px 12px; font-size: 13px; margin-bottom: 12px; line-height: 1.4; }
  .mcod-success { background: #ecfdf5; border: 1px solid #a7f3d0; border-radius: 10px; padding: 20px; text-align: center; }
  .mcod-success-badge { width: 38px; height: 38px; border-radius: 9999px; background: #059669; color: #fff; font-size: 20px; font-weight: 700; display: inline-flex; align-items: center; justify-content: center; margin-bottom: 10px; }
  .mcod-success-title { font-size: 17px; font-weight: 700; color: #065f46; margin-bottom: 6px; }
  .mcod-success-msg { font-size: 13px; color: #047857; margin: 0 0 10px; line-height: 1.5; }
  .mcod-order-ref { font-family: monospace; font-size: 13px; font-weight: 600; color: #064e3b; margin-bottom: 14px; }
  .mcod-done-btn { padding: 9px 16px; border-radius: 8px; border: 1px solid #10b981; background: #ffffff; color: #065f46; font-size: 13px; font-weight: 600; cursor: pointer; }
  .mcod-done-btn:hover { background: #d1fae5; }

  @media (max-width: 640px) {
    .mcod-backdrop { padding: 8px; align-items: flex-end; }
    .mcod-card.mcod-modal-dialog { max-width: 100%; max-height: 92dvh; padding: 16px; border-radius: 14px; }
    .mcod-grid-compact { grid-template-columns: 1fr; }
    .mcod-input { font-size: 16px; }
  }
</style>

${
  metaPixelId
    ? `<script>
  if (!window.fbq) {
    !function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?
    n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;
    n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;
    t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,
    document,'script','https://connect.facebook.net/en_US/fbevents.js');
    fbq('init', '${escapeHtml(metaPixelId)}');
  }
</script>`
    : ''
}

<script>
(function() {
  var root = document.getElementById('mohit-cod-root');
  if (!root || root.getAttribute('data-mcod-init') === '1') return;
  root.setAttribute('data-mcod-init', '1');

  var storeId = root.getAttribute('data-store-id') || '';
  var apiBase = (root.getAttribute('data-api-base') || '').replace(/\\/+$/, '');
  var pixelId = root.getAttribute('data-pixel-id') || '';
  var enabledEvents = ${JSON.stringify(metaEventsEnabled)};
  var fieldRules = ${fieldRulesJson};

  // Tear down any orphaned modal or listeners from an earlier Theme Customizer section render
  if (typeof window.__mohitCodCleanup === 'function') {
    try { window.__mohitCodCleanup(); } catch (e) {}
  }

  var backdrop = root.querySelector('#mcod-modal-backdrop');
  if (!backdrop) return;

  // Move backdrop to document.body so Shopify theme CSS transform/overflow never traps position:fixed
  var staleBackdrops = document.querySelectorAll('#mcod-modal-backdrop[data-mcod-owner]');
  for (var sb = 0; sb < staleBackdrops.length; sb++) {
    if (staleBackdrops[sb] !== backdrop && staleBackdrops[sb].parentNode) {
      staleBackdrops[sb].parentNode.removeChild(staleBackdrops[sb]);
    }
  }
  if (backdrop.parentNode !== document.body) {
    document.body.appendChild(backdrop);
  }

  var openBtn = root.querySelector('#mcod-open-btn');
  var closeBtn = backdrop.querySelector('#mcod-close-btn');
  var doneBtn = backdrop.querySelector('#mcod-done-btn');
  var form = backdrop.querySelector('#mohit-cod-form');
  var varSelect = backdrop.querySelector('#mcod-variant-select');
  var qtyInput = backdrop.querySelector('#mcod-qty-val');
  var qtyDec = backdrop.querySelector('#mcod-qty-dec');
  var qtyInc = backdrop.querySelector('#mcod-qty-inc');
  var errBox = backdrop.querySelector('#mcod-error-box');
  var submitBtn = backdrop.querySelector('#mcod-submit-btn');
  var btnLabel = backdrop.querySelector('#mcod-btn-label');

  var state = {
    productId: '{{ product.id }}',
    productTitle: {{ product.title | json }},
    productImage: '{{ mcod_variant.featured_image | default: product.featured_image | image_url: width: 400 }}',
    variantId: '{{ mcod_variant.id }}',
    variantTitle: {{ mcod_variant.title | json }},
    unitPrice: {{ mcod_variant.price | divided_by: 100.0 }},
    quantity: 1,
    isOpen: false,
    submitting: false,
    checkoutStarted: false,
    idempotencyKey: genUUID(),
    purchaseEventId: genUUID(),
    prevHtmlOverflow: '',
    prevBodyOverflow: ''
  };

  function genUUID() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return 'mcod-' + Date.now() + '-' + Math.random().toString(36).slice(2, 10);
  }

  function getCookie(name) {
    var m = document.cookie.match(new RegExp('(?:^|; )' + name + '=([^;]*)'));
    return m ? decodeURIComponent(m[1]) : '';
  }

  function getFbc() {
    var cookie = getCookie('_fbc');
    if (cookie) return cookie;
    var params = new URLSearchParams(window.location.search);
    var fbclid = params.get('fbclid');
    return fbclid ? ('fb.1.' + Date.now() + '.' + fbclid) : '';
  }

  function validateApiBase(url) {
    if (!url || url.charAt(0) === '/') {
      return 'COD backend API URL is not configured as an absolute HTTPS endpoint.';
    }
    if (url.indexOf('YOUR-PUBLIC-HTTPS-BACKEND.com') !== -1) {
      return 'COD backend URL placeholder detected. Configure your live HTTPS backend URL in Mohit COD -> Form Builder and republish the snippet.';
    }
    if (/^https?:\\/\\/(localhost|127\\.0\\.0\\.1|0\\.0\\.0\\.0)(:|\\/|$)/i.test(url)) {
      return 'Invalid storefront COD endpoint (' + url + '). Localhost cannot be reached from a live Shopify storefront.';
    }
    if (/^https?:\\/\\/ais-(dev|pre)-[^/]+\\.run\\.app/i.test(url)) {
      return 'Invalid storefront COD endpoint (' + url + '). Google AI Studio preview URLs require login redirects that block storefront fetch calls. Set your public HTTPS backend URL in Mohit COD Settings.';
    }
    if (window.location.protocol === 'https:' && url.indexOf('https://') !== 0) {
      return 'Mixed content blocked: Storefront is HTTPS, so the COD backend URL must also use HTTPS.';
    }
    return null;
  }

  function trackMetaEvent(eventName, eventId, customData) {
    if (!enabledEvents[eventName]) return;
    if (window.fbq && pixelId) {
      window.fbq('track', eventName, customData || {}, { eventID: eventId });
    }
    if (eventName !== 'Purchase' && !validateApiBase(apiBase)) {
      fetch(apiBase + '/api/cod/events', {
        method: 'POST',
        mode: 'cors',
        credentials: 'omit',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          store_id: storeId,
          event_name: eventName,
          event_id: eventId,
          product_id: state.productId,
          product_title: state.productTitle,
          value: customData && customData.value ? customData.value : state.unitPrice * state.quantity,
          quantity: state.quantity,
          fbp: getCookie('_fbp'),
          fbc: getFbc(),
          event_source_url: window.location.href
        })
      }).catch(function() {});
    }
  }

  function formatINR(num) {
    return '₹' + Number(num || 0).toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  }

  function renderPrices() {
    var total = state.unitPrice * state.quantity;
    var triggerPriceEl = root.querySelector('#mcod-trigger-price');
    var unitEl = backdrop.querySelector('#mcod-unit-price');
    var totalEl = backdrop.querySelector('#mcod-total-price');
    var btnTotalEl = backdrop.querySelector('#mcod-btn-total');
    var varLabel = backdrop.querySelector('#mcod-variant-label');
    if (triggerPriceEl) triggerPriceEl.textContent = '· ' + formatINR(state.unitPrice * state.quantity);
    if (unitEl) unitEl.textContent = formatINR(state.unitPrice);
    if (totalEl) totalEl.textContent = formatINR(total);
    if (btnTotalEl) btnTotalEl.textContent = '· ' + formatINR(total);
    if (varLabel) varLabel.textContent = state.variantTitle;
    if (qtyInput) qtyInput.value = String(state.quantity);
  }

  function findThemeProductScope() {
    var scopedSection = root.closest('.shopify-section, product-info, main');
    if (scopedSection) {
      var scopedForm = scopedSection.querySelector('form[action*="/cart/add"]');
      if (scopedForm) return scopedSection;
    }
    return document;
  }

  function applyVariantById(nextVariantId) {
    if (!nextVariantId) return;
    if (varSelect) {
      for (var i = 0; i < varSelect.options.length; i++) {
        if (String(varSelect.options[i].value) === String(nextVariantId) && !varSelect.options[i].disabled) {
          varSelect.selectedIndex = i;
          var opt = varSelect.options[i];
          state.variantId = opt.value;
          state.variantTitle = opt.getAttribute('data-title') || opt.textContent;
          state.unitPrice = parseFloat(opt.getAttribute('data-price') || state.unitPrice);
          var img = opt.getAttribute('data-img');
          if (img) {
            state.productImage = img;
            var imgEl = backdrop.querySelector('#mcod-prod-img');
            if (imgEl) imgEl.src = img;
          }
          break;
        }
      }
    } else {
      state.variantId = String(nextVariantId);
    }
  }

  function syncFromTheme() {
    var scope = findThemeProductScope();
    var variantInput =
      scope.querySelector('form[action*="/cart/add"] [name="id"]') ||
      document.querySelector('form[action*="/cart/add"] [name="id"]');

    var urlVariant = new URLSearchParams(window.location.search).get('variant');
    var activeVariantId = (variantInput && variantInput.value) || urlVariant;
    if (activeVariantId) {
      applyVariantById(activeVariantId);
    }

    var themeQtyInput =
      scope.querySelector('input[name="quantity"]') ||
      document.querySelector('.product-form__quantity input[name="quantity"], quantity-input input[name="quantity"], form[action*="/cart/add"] input[name="quantity"]');
    if (themeQtyInput) {
      var parsedQty = parseInt(themeQtyInput.value, 10);
      if (!isNaN(parsedQty) && parsedQty >= 1) {
        state.quantity = Math.min(20, parsedQty);
      }
    }

    renderPrices();
  }

  function openModal() {
    if (state.isOpen) return;
    syncFromTheme();
    state.isOpen = true;
    state.prevHtmlOverflow = document.documentElement.style.overflow;
    state.prevBodyOverflow = document.body.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    document.body.style.overflow = 'hidden';

    backdrop.removeAttribute('hidden');
    backdrop.setAttribute('aria-hidden', 'false');
    if (openBtn) openBtn.setAttribute('aria-expanded', 'true');

    if (!state.checkoutStarted) {
      state.checkoutStarted = true;
      trackMetaEvent('InitiateCheckout', genUUID(), {
        content_ids: [String(state.productId)],
        content_name: state.productTitle,
        content_type: 'product',
        currency: 'INR',
        value: state.unitPrice * state.quantity
      });
    }

    if (closeBtn) {
      try { closeBtn.focus({ preventScroll: true }); } catch (e) {}
    }
  }

  function closeModal() {
    if (!state.isOpen) return;
    state.isOpen = false;
    backdrop.setAttribute('hidden', '');
    backdrop.setAttribute('aria-hidden', 'true');
    if (openBtn) {
      openBtn.setAttribute('aria-expanded', 'false');
      try { openBtn.focus({ preventScroll: true }); } catch (e) {}
    }
    document.documentElement.style.overflow = state.prevHtmlOverflow || '';
    document.body.style.overflow = state.prevBodyOverflow || '';
  }

  function showErr(msg) {
    if (!errBox) return;
    errBox.textContent = msg;
    errBox.style.display = 'block';
  }

  // Initial sync (keeps modal completely hidden while binding current variant + quantity price on Order Now button)
  syncFromTheme();

  // Fire PageView + ViewContent once on product page load
  trackMetaEvent('PageView', genUUID(), {});
  trackMetaEvent('ViewContent', genUUID(), {
    content_ids: [String(state.productId)],
    content_name: state.productTitle,
    content_type: 'product',
    currency: 'INR',
    value: state.unitPrice * state.quantity
  });

  function onOpenClick() { openModal(); }
  function onCloseClick() { closeModal(); }
  function onBackdropClick(e) {
    if (e.target === backdrop) closeModal();
  }
  function onKeyDown(e) {
    if (!document.body.contains(root)) {
      cleanup();
      return;
    }
    if (e.key === 'Escape' && state.isOpen) {
      e.preventDefault();
      closeModal();
    }
  }

  function onThemeChange(e) {
    if (!e || !e.target) return;
    var name = e.target.name || '';
    if (name === 'id' || name === 'quantity' || (e.target.closest && e.target.closest('variant-selects, variant-radios, quantity-input, form[action*="/cart/add"]'))) {
      setTimeout(syncFromTheme, 0);
    }
  }

  function onVarSelectChange() {
    if (!varSelect) return;
    var opt = varSelect.options[varSelect.selectedIndex];
    if (!opt) return;
    state.variantId = opt.value;
    state.variantTitle = opt.getAttribute('data-title') || opt.textContent;
    state.unitPrice = parseFloat(opt.getAttribute('data-price') || state.unitPrice);
    var img = opt.getAttribute('data-img');
    if (img) {
      state.productImage = img;
      var imgEl = backdrop.querySelector('#mcod-prod-img');
      if (imgEl) imgEl.src = img;
    }
    renderPrices();
  }

  function onQtyDec() {
    if (state.quantity > 1) {
      state.quantity--;
      renderPrices();
    }
  }

  function onQtyInc() {
    if (state.quantity < 20) {
      state.quantity++;
      renderPrices();
      trackMetaEvent('AddToCart', genUUID(), {
        content_ids: [String(state.productId)],
        content_name: state.productTitle,
        content_type: 'product',
        currency: 'INR',
        value: state.unitPrice * state.quantity
      });
    }
  }

  function onFormSubmit(e) {
    e.preventDefault();
    if (state.submitting) return;
    if (errBox) errBox.style.display = 'none';

    var endpointErr = validateApiBase(apiBase);
    if (endpointErr) {
      showErr(endpointErr);
      return;
    }

    var getVal = function(name) {
      var el = form.querySelector('[name="' + name + '"]');
      return el ? el.value.trim() : '';
    };

    var reqMap = {};
    for (var i = 0; i < fieldRules.length; i++) {
      reqMap[fieldRules[i].key] = fieldRules[i];
    }

    var fullName = getVal('full_name');
    var phone = getVal('phone').replace(/\\D/g, '').slice(-10);
    var address = getVal('address');
    var pincode = getVal('pincode');
    var city = getVal('city');
    var stateName = getVal('state');

    if (reqMap.full_name && reqMap.full_name.required && fullName.length < 2) {
      return showErr('Please enter your full name.');
    }
    if (!/^[6-9][0-9]{9}$/.test(phone)) {
      return showErr('Please enter a valid 10-digit Indian mobile number starting with 6–9.');
    }
    if (reqMap.address && reqMap.address.required && address.length < 5) {
      return showErr('Please enter your complete delivery address.');
    }
    if ((reqMap.pincode && reqMap.pincode.required) || pincode.length > 0) {
      if (!/^[1-9][0-9]{5}$/.test(pincode)) {
        return showErr('Please enter a valid 6-digit Indian PIN code.');
      }
    }
    if (reqMap.city && reqMap.city.required && city.length < 2) {
      return showErr('Please enter your city.');
    }
    if (reqMap.state && reqMap.state.required && stateName.length < 2) {
      return showErr('Please select your state.');
    }

    var totalAmount = Number((state.unitPrice * state.quantity).toFixed(2));
    state.submitting = true;
    var prevLabel = btnLabel ? btnLabel.textContent : 'Complete COD Order';
    if (submitBtn) submitBtn.disabled = true;
    if (btnLabel) btnLabel.textContent = 'Placing COD Order...';

    var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timeoutId = controller ? setTimeout(function() { controller.abort(); }, 20000) : null;

    fetch(apiBase + '/api/cod/submit', {
      method: 'POST',
      mode: 'cors',
      credentials: 'omit',
      signal: controller ? controller.signal : undefined,
      headers: {
        'Content-Type': 'application/json',
        'X-Idempotency-Key': state.idempotencyKey
      },
      body: JSON.stringify({
        store_id: storeId,
        idempotency_key: state.idempotencyKey,
        purchase_event_id: state.purchaseEventId,
        customer_name: fullName,
        customer_phone: phone,
        delivery_address: address,
        pincode: pincode,
        city: city,
        state: stateName,
        product_id: String(state.productId),
        product_title: state.productTitle,
        variant_id: String(state.variantId),
        variant_title: state.variantTitle,
        product_image: state.productImage,
        unit_price: state.unitPrice,
        quantity: state.quantity,
        total_amount: totalAmount,
        fbp: getCookie('_fbp'),
        fbc: getFbc(),
        event_source_url: window.location.href
      })
    })
    .then(function(r) {
      return r.text().then(function(txt) {
        var parsed = {};
        if (txt) {
          try { parsed = JSON.parse(txt); } catch (e) { parsed = { raw: txt.slice(0, 180) }; }
        }
        return { ok: r.ok, status: r.status, data: parsed };
      });
    })
    .then(function(res) {
      if (timeoutId) clearTimeout(timeoutId);
      if (!res.ok || !res.data || !res.data.order_created) {
        var errMsg = (res.data && res.data.error)
          ? res.data.error
          : ('Order request failed (HTTP ' + res.status + '). Please verify backend connectivity and store permissions.');
        throw new Error(errMsg);
      }

      // CRITICAL: Fire Purchase ONLY AFTER server confirms Shopify COD order creation
      if (enabledEvents.Purchase && window.fbq && pixelId) {
        window.fbq('track', 'Purchase', {
          content_ids: [String(state.productId)],
          content_name: state.productTitle,
          content_type: 'product',
          currency: 'INR',
          value: res.data.order.total_amount,
          num_items: state.quantity,
          order_id: res.data.order.shopify_order_id || res.data.order.order_number
        }, { eventID: state.purchaseEventId });
      }

      state.submitting = false;
      form.style.display = 'none';
      var sBox = backdrop.querySelector('#mcod-success-box');
      var refEl = backdrop.querySelector('#mcod-order-ref');
      if (refEl) {
        refEl.textContent = 'Order Reference: ' + (res.data.order.shopify_order_name || res.data.order.order_number);
      }
      if (sBox) sBox.style.display = 'block';
    })
    .catch(function(err) {
      if (timeoutId) clearTimeout(timeoutId);
      state.submitting = false;
      if (submitBtn) submitBtn.disabled = false;
      if (btnLabel) btnLabel.textContent = prevLabel;

      var msg = err && err.message ? err.message : 'Unable to place COD order.';
      if (err && err.name === 'AbortError') {
        msg = 'Order request timed out reaching ' + apiBase + '. Please try again.';
      } else if (err && (msg === 'Failed to fetch' || /NetworkError|Load failed/i.test(msg))) {
        msg = 'Unable to connect to COD backend (' + apiBase + '). Confirm the backend URL is publicly reachable over HTTPS (not localhost or an AI Studio preview URL) and permits CORS for ' + window.location.origin + '.';
      }
      showErr(msg);
    });
  }

  if (openBtn) openBtn.addEventListener('click', onOpenClick);
  if (closeBtn) closeBtn.addEventListener('click', onCloseClick);
  if (doneBtn) doneBtn.addEventListener('click', onCloseClick);
  backdrop.addEventListener('click', onBackdropClick);
  document.addEventListener('keydown', onKeyDown);
  document.addEventListener('change', onThemeChange);
  if (varSelect) varSelect.addEventListener('change', onVarSelectChange);
  if (qtyDec) qtyDec.addEventListener('click', onQtyDec);
  if (qtyInc) qtyInc.addEventListener('click', onQtyInc);
  if (form) form.addEventListener('submit', onFormSubmit);

  function cleanup() {
    if (state.isOpen) closeModal();
    if (openBtn) openBtn.removeEventListener('click', onOpenClick);
    if (closeBtn) closeBtn.removeEventListener('click', onCloseClick);
    if (doneBtn) doneBtn.removeEventListener('click', onCloseClick);
    backdrop.removeEventListener('click', onBackdropClick);
    document.removeEventListener('keydown', onKeyDown);
    document.removeEventListener('change', onThemeChange);
    if (varSelect) varSelect.removeEventListener('change', onVarSelectChange);
    if (qtyDec) qtyDec.removeEventListener('click', onQtyDec);
    if (qtyInc) qtyInc.removeEventListener('click', onQtyInc);
    if (form) form.removeEventListener('submit', onFormSubmit);
    if (backdrop.parentNode === document.body && !document.body.contains(root)) {
      document.body.removeChild(backdrop);
    }
  }

  window.__mohitCodCleanup = cleanup;
})();
</script>`;
}

function escapeHtml(str: string): string {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
