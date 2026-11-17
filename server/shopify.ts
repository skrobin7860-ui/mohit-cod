import crypto from 'crypto';
import { decryptToken, encryptToken } from './crypto';
import { db } from './db';

export const DEFAULT_SHOPIFY_API_VERSION = '2025-01';
export const REQUIRED_SHOPIFY_SCOPES = ['write_orders', 'read_orders'];
const TOKEN_REFRESH_BUFFER_MS = 10 * 60 * 1000; // Refresh 10 minutes before 24h expiry

const inFlightTokenRefreshes = new Map<string, Promise<ClientCredentialsResult>>();

export function normalizeShopifyDomain(input: string): string {
  let cleaned = input.trim().toLowerCase();
  cleaned = cleaned.replace(/^https?:\/\//, '');
  cleaned = cleaned.split('/')[0];
  cleaned = cleaned.replace(/:\d+$/, '');
  return cleaned;
}

export function isValidShopifyDomain(domain: string): boolean {
  return /^[a-z0-9][a-z0-9-]*\.myshopify\.com$/i.test(domain);
}

export type ShopifyApiContext =
  | 'token_exchange'
  | 'shop_probe'
  | 'scopes_probe'
  | 'orders_probe'
  | 'order_create'
  | 'order_sync'
  | 'orders_pull';

function extractShopifyErrorSnippet(rawText: string): string {
  if (!rawText) return '';
  try {
    const parsed = JSON.parse(rawText) as {
      error?: string;
      error_description?: string;
      errors?: unknown;
    };
    if (parsed.error_description) return String(parsed.error_description);
    if (parsed.error) return String(parsed.error);
    if (parsed.errors) {
      return typeof parsed.errors === 'string'
        ? parsed.errors
        : JSON.stringify(parsed.errors).slice(0, 220);
    }
  } catch {
    // non-JSON response (HTML 404/502 page or plain text)
  }
  return rawText.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200);
}

export function formatShopifyHttpError(params: {
  status: number;
  context: ShopifyApiContext;
  rawBody?: string;
  domain?: string;
  apiVersion?: string;
  statusText?: string;
}): string {
  const { status, context, rawBody = '', domain, apiVersion, statusText } = params;
  const detail = extractShopifyErrorSnippet(rawBody) || statusText || '';
  const suffix = detail ? ` Details: ${detail}` : '';

  if (status === 401) {
    if (context === 'token_exchange') {
      return `Shopify authentication failed (HTTP 401): Invalid Shopify Client ID or Client Secret, or app credentials were rotated.${suffix}`;
    }
    return `Shopify Admin API unauthorized (HTTP 401): Access token was rejected, expired, or revoked by ${domain || 'the store'}.${suffix}`;
  }

  if (status === 403) {
    if (context === 'orders_probe' || context === 'orders_pull') {
      return `Shopify denied access to orders (HTTP 403): Missing required 'read_orders' scope. Enable both 'write_orders' and 'read_orders' in Shopify Dev Dashboard → App Version → Access Scopes and reinstall/release the app.${suffix}`;
    }
    if (context === 'order_create' || context === 'order_sync') {
      return `Shopify denied order write permission (HTTP 403): Missing required 'write_orders' scope or protected customer data access.${suffix}`;
    }
    if (context === 'token_exchange') {
      return `Shopify Client Credentials Grant forbidden (HTTP 403): Ensure the app is installed on ${domain || 'this store'} and Client Credentials Grant is enabled.${suffix}`;
    }
    return `Shopify Admin API access forbidden (HTTP 403): App lacks required permissions or is not installed on ${domain || 'this store'}.${suffix}`;
  }

  if (status === 404) {
    if (context === 'token_exchange') {
      return `Shopify store not found (HTTP 404): '${domain || 'shop.myshopify.com'}' did not expose /admin/oauth/access_token. Verify the exact *.myshopify.com domain.`;
    }
    return `Shopify endpoint not found (HTTP 404): Check that '${domain || 'the store'}' exists and Admin API version '${apiVersion || DEFAULT_SHOPIFY_API_VERSION}' is supported.${suffix}`;
  }

  if (status === 422) {
    return `Shopify rejected order data (HTTP 422):${detail ? ` ${detail}` : ' Check product variant ID, shipping address/state, phone number, or inventory policy.'}`;
  }

  if (status === 429) {
    return `Shopify API rate limit reached (HTTP 429). Please wait a moment and retry.${suffix}`;
  }

  if (status >= 500) {
    return `Shopify server error (HTTP ${status}): Shopify Admin API is temporarily unavailable or returned an upstream error. Please retry shortly.${suffix}`;
  }

  return `Shopify API returned HTTP ${status}${detail ? `: ${detail}` : '.'}`;
}

export interface ClientCredentialsResult {
  ok: boolean;
  accessToken?: string;
  expiresAt?: string;
  scopes?: string[];
  httpStatus?: number;
  error?: string;
}

export async function requestShopifyClientCredentialsToken(params: {
  domain: string;
  clientId: string;
  clientSecret: string;
}): Promise<ClientCredentialsResult> {
  const domain = normalizeShopifyDomain(params.domain);
  if (!isValidShopifyDomain(domain)) {
    return {
      ok: false,
      error: 'Shopify domain must be a valid *.myshopify.com domain.',
    };
  }

  const formBody = new URLSearchParams({
    grant_type: 'client_credentials',
    client_id: params.clientId.trim(),
    client_secret: params.clientSecret.trim(),
  });

  try {
    const res = await fetch(`https://${domain}/admin/oauth/access_token`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: formBody.toString(),
      signal: AbortSignal.timeout(12000),
    });

    const rawText = await res.text().catch(() => '');
    let parsed: {
      access_token?: string;
      scope?: string;
      expires_in?: number;
      error?: string;
      error_description?: string;
    } = {};

    if (rawText) {
      try {
        parsed = JSON.parse(rawText);
      } catch {
        // ignore non-JSON body
      }
    }

    if (!res.ok || !parsed.access_token) {
      return {
        ok: false,
        httpStatus: res.status,
        error: formatShopifyHttpError({
          status: res.status,
          context: 'token_exchange',
          rawBody: rawText,
          domain,
          statusText: res.statusText,
        }),
      };
    }

    const expiresInSeconds =
      typeof parsed.expires_in === 'number' && parsed.expires_in > 0
        ? parsed.expires_in
        : 86400; // Default 24 hours per Shopify Dev Dashboard spec
    const expiresAt = new Date(Date.now() + expiresInSeconds * 1000).toISOString();
    const scopes = (parsed.scope || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    return {
      ok: true,
      accessToken: parsed.access_token,
      expiresAt,
      scopes,
      httpStatus: res.status,
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : 'Network error contacting Shopify OAuth token endpoint.',
    };
  }
}

export interface StoreCredentialRow {
  id: string;
  shopify_domain: string;
  api_version: string;
  shopify_client_id: string | null;
  shopify_client_secret_enc: string | null;
  shopify_access_token_enc: string | null;
  shopify_token_expires_at: string | null;
  demo_mode: number;
}

export async function getValidShopifyAccessToken(
  storeRow: StoreCredentialRow,
  forceRefresh = false
): Promise<ClientCredentialsResult> {
  if (!forceRefresh && storeRow.shopify_access_token_enc && storeRow.shopify_token_expires_at) {
    const expMs = Date.parse(storeRow.shopify_token_expires_at);
    if (!Number.isNaN(expMs) && expMs - TOKEN_REFRESH_BUFFER_MS > Date.now()) {
      const cached = decryptToken(storeRow.shopify_access_token_enc);
      if (cached) {
        return {
          ok: true,
          accessToken: cached,
          expiresAt: storeRow.shopify_token_expires_at,
        };
      }
    }
  }

  const clientId = storeRow.shopify_client_id?.trim();
  const clientSecret = decryptToken(storeRow.shopify_client_secret_enc);

  if (!clientId || !clientSecret) {
    // Fallback for any legacy permanent token if present without client credentials
    const legacyToken = !forceRefresh ? decryptToken(storeRow.shopify_access_token_enc) : null;
    if (legacyToken && !storeRow.shopify_token_expires_at) {
      return { ok: true, accessToken: legacyToken };
    }
    return {
      ok: false,
      error: 'Shopify Client ID and Client Secret are missing for this store.',
    };
  }

  // Coalesce concurrent refreshes for the same store
  const existingRefresh = inFlightTokenRefreshes.get(storeRow.id);
  if (existingRefresh) {
    return existingRefresh;
  }

  const refreshPromise = (async () => {
    const grant = await requestShopifyClientCredentialsToken({
      domain: storeRow.shopify_domain,
      clientId,
      clientSecret,
    });

    if (grant.ok && grant.accessToken) {
      const encryptedToken = encryptToken(grant.accessToken);
      if (grant.scopes && grant.scopes.length > 0) {
        db.prepare(`
          UPDATE stores
          SET shopify_access_token_enc = ?, shopify_token_expires_at = ?,
              granted_scopes_json = ?, updated_at = datetime('now')
          WHERE id = ?
        `).run(
          encryptedToken,
          grant.expiresAt || null,
          JSON.stringify(grant.scopes),
          storeRow.id
        );
      } else {
        db.prepare(`
          UPDATE stores
          SET shopify_access_token_enc = ?, shopify_token_expires_at = ?, updated_at = datetime('now')
          WHERE id = ?
        `).run(encryptedToken, grant.expiresAt || null, storeRow.id);
      }

      // Mutate in-memory row so caller has latest encrypted token/expiry
      storeRow.shopify_access_token_enc = encryptedToken;
      storeRow.shopify_token_expires_at = grant.expiresAt || null;
    }

    return grant;
  })();

  inFlightTokenRefreshes.set(storeRow.id, refreshPromise);
  try {
    return await refreshPromise;
  } finally {
    inFlightTokenRefreshes.delete(storeRow.id);
  }
}

export interface ShopifyConnectionResult {
  ok: boolean;
  shopName?: string;
  currency?: string;
  grantedScopes: string[];
  hasRequiredScopes: boolean;
  missingScopes: string[];
  accessToken?: string;
  tokenExpiresAt?: string;
  error?: string;
  httpStatus?: number;
}

export async function verifyShopifyTokenWithSafeApiTest(params: {
  domain: string;
  accessToken: string;
  apiVersion?: string;
  tokenExpiresAt?: string;
  grantScopes?: string[];
}): Promise<ShopifyConnectionResult> {
  const domain = normalizeShopifyDomain(params.domain);
  const version = params.apiVersion || DEFAULT_SHOPIFY_API_VERSION;

  try {
    // 1. Safe read-only Shop probe
    const shopRes = await fetch(`https://${domain}/admin/api/${version}/shop.json`, {
      method: 'GET',
      headers: {
        'X-Shopify-Access-Token': params.accessToken,
        'Content-Type': 'application/json',
      },
      signal: AbortSignal.timeout(12000),
    });

    if (!shopRes.ok) {
      const bodyText = await shopRes.text().catch(() => '');
      return {
        ok: false,
        grantedScopes: params.grantScopes || [],
        hasRequiredScopes: false,
        missingScopes: REQUIRED_SHOPIFY_SCOPES,
        httpStatus: shopRes.status,
        error: formatShopifyHttpError({
          status: shopRes.status,
          context: 'shop_probe',
          rawBody: bodyText,
          domain,
          apiVersion: version,
          statusText: shopRes.statusText,
        }),
      };
    }

    const shopData = (await shopRes.json().catch(() => ({}))) as {
      shop?: { name?: string; currency?: string };
    };
    const resolvedShopName = shopData.shop?.name || domain;

    // 2. Check granted OAuth scopes + safe orders read probe (limit=1)
    let grantedScopes: string[] = params.grantScopes ? [...params.grantScopes] : [];
    const scopesRes = await fetch(`https://${domain}/admin/oauth/access_scopes.json`, {
      method: 'GET',
      headers: {
        'X-Shopify-Access-Token': params.accessToken,
        'Content-Type': 'application/json',
      },
      signal: AbortSignal.timeout(10000),
    });

    if (scopesRes.ok) {
      const scopesJson = (await scopesRes.json().catch(() => ({}))) as {
        access_scopes?: Array<{ handle: string }>;
      };
      const apiScopes = (scopesJson.access_scopes || []).map((s) => s.handle);
      if (apiScopes.length > 0) {
        grantedScopes = apiScopes;
      }
    } else if (scopesRes.status === 401 || scopesRes.status >= 500) {
      const errBody = await scopesRes.text().catch(() => '');
      return {
        ok: false,
        shopName: shopData.shop?.name,
        currency: shopData.shop?.currency,
        grantedScopes,
        hasRequiredScopes: false,
        missingScopes: REQUIRED_SHOPIFY_SCOPES,
        httpStatus: scopesRes.status,
        error: formatShopifyHttpError({
          status: scopesRes.status,
          context: 'scopes_probe',
          rawBody: errBody,
          domain,
          apiVersion: version,
          statusText: scopesRes.statusText,
        }),
      };
    }

    // 3. Live read-only Orders probe (explicitly verifies read_orders permission)
    const ordersProbe = await fetch(
      `https://${domain}/admin/api/${version}/orders.json?limit=1&status=any`,
      {
        headers: { 'X-Shopify-Access-Token': params.accessToken },
        signal: AbortSignal.timeout(8000),
      }
    );

    if (!ordersProbe.ok) {
      const ordersErrBody = await ordersProbe.text().catch(() => '');
      if (ordersProbe.status === 403) {
        const cleanedScopes = grantedScopes.filter((s) => s !== 'read_orders');
        return {
          ok: false,
          shopName: shopData.shop?.name,
          currency: shopData.shop?.currency,
          grantedScopes: cleanedScopes,
          hasRequiredScopes: false,
          missingScopes: ['read_orders'],
          httpStatus: 403,
          error: `Connected to ${resolvedShopName}, but the required 'read_orders' scope is missing or denied (HTTP 403). Enable both 'write_orders' and 'read_orders' in Shopify Dev Dashboard → App Version → Access Scopes, release the version, and reinstall on ${domain}.`,
        };
      }

      return {
        ok: false,
        shopName: shopData.shop?.name,
        currency: shopData.shop?.currency,
        grantedScopes,
        hasRequiredScopes: false,
        missingScopes: REQUIRED_SHOPIFY_SCOPES,
        httpStatus: ordersProbe.status,
        error: formatShopifyHttpError({
          status: ordersProbe.status,
          context: 'orders_probe',
          rawBody: ordersErrBody,
          domain,
          apiVersion: version,
          statusText: ordersProbe.statusText,
        }),
      };
    }

    const missingScopes =
      grantedScopes.length > 0
        ? REQUIRED_SHOPIFY_SCOPES.filter((s) => !grantedScopes.includes(s))
        : [];

    if (missingScopes.length > 0) {
      return {
        ok: false,
        shopName: shopData.shop?.name,
        currency: shopData.shop?.currency,
        grantedScopes,
        hasRequiredScopes: false,
        missingScopes,
        httpStatus: 403,
        error: `Connected to ${resolvedShopName}, but missing required scope(s): ${missingScopes.join(', ')}. Enable 'write_orders' and 'read_orders' in Shopify Dev Dashboard and release a new app version.`,
      };
    }

    return {
      ok: true,
      shopName: shopData.shop?.name,
      currency: shopData.shop?.currency,
      grantedScopes,
      hasRequiredScopes: true,
      missingScopes: [],
      accessToken: params.accessToken,
      tokenExpiresAt: params.tokenExpiresAt,
      httpStatus: 200,
    };
  } catch (err) {
    return {
      ok: false,
      grantedScopes: params.grantScopes || [],
      hasRequiredScopes: false,
      missingScopes: REQUIRED_SHOPIFY_SCOPES,
      error: err instanceof Error ? err.message : 'Network error reaching Shopify Admin API.',
    };
  }
}

export async function testShopifyClientCredentialsConnection(params: {
  domain: string;
  clientId: string;
  clientSecret: string;
  apiVersion?: string;
}): Promise<ShopifyConnectionResult> {
  const grant = await requestShopifyClientCredentialsToken({
    domain: params.domain,
    clientId: params.clientId,
    clientSecret: params.clientSecret,
  });

  if (!grant.ok || !grant.accessToken) {
    return {
      ok: false,
      grantedScopes: [],
      hasRequiredScopes: false,
      missingScopes: REQUIRED_SHOPIFY_SCOPES,
      httpStatus: grant.httpStatus,
      error: grant.error || 'Failed exchanging Client ID & Secret for Shopify access token.',
    };
  }

  const verification = await verifyShopifyTokenWithSafeApiTest({
    domain: params.domain,
    accessToken: grant.accessToken,
    apiVersion: params.apiVersion,
    tokenExpiresAt: grant.expiresAt,
    grantScopes: grant.scopes,
  });

  if (!verification.ok) {
    return {
      ...verification,
      accessToken: undefined,
      tokenExpiresAt: undefined,
    };
  }

  return verification;
}

export interface CreateShopifyOrderInput {
  customerName: string;
  customerPhone: string;
  deliveryAddress: string;
  pincode: string;
  city: string;
  state: string;
  productId: string;
  productTitle: string;
  variantId: string;
  variantTitle: string;
  unitPrice: number;
  quantity: number;
  orderNumber: string;
  sourceUrl?: string;
}

export interface CreateShopifyOrderResult {
  ok: boolean;
  shopifyOrderId: string | null;
  shopifyOrderName: string | null;
  error?: string;
  simulated?: boolean;
}

function splitName(fullName: string): { firstName: string; lastName: string } {
  const parts = fullName.trim().split(/\s+/);
  if (parts.length === 1) return { firstName: parts[0], lastName: 'Customer' };
  return {
    firstName: parts[0],
    lastName: parts.slice(1).join(' '),
  };
}

function formatIndianPhoneE164(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length === 10) return `+91${digits}`;
  if (digits.startsWith('91') && digits.length === 12) return `+${digits}`;
  return `+${digits}`;
}

export async function createShopifyCodOrder(
  storeRow: StoreCredentialRow,
  input: CreateShopifyOrderInput
): Promise<CreateShopifyOrderResult> {
  if (storeRow.demo_mode === 1) {
    const simulatedId = `demo_${Date.now()}_${crypto.randomInt(1000, 9999)}`;
    return {
      ok: true,
      shopifyOrderId: simulatedId,
      shopifyOrderName: input.orderNumber,
      simulated: true,
    };
  }

  let tokenRes = await getValidShopifyAccessToken(storeRow, false);
  if (!tokenRes.ok || !tokenRes.accessToken) {
    return {
      ok: false,
      shopifyOrderId: null,
      shopifyOrderName: null,
      error: tokenRes.error || 'Could not obtain a valid Shopify Admin API access token.',
    };
  }

  const domain = normalizeShopifyDomain(storeRow.shopify_domain);
  const version = storeRow.api_version || DEFAULT_SHOPIFY_API_VERSION;
  const { firstName, lastName } = splitName(input.customerName);
  const e164Phone = formatIndianPhoneE164(input.customerPhone);
  const numericVariantId = /^\d+$/.test(input.variantId) ? Number(input.variantId) : null;

  const lineItem = numericVariantId
    ? {
        variant_id: numericVariantId,
        quantity: input.quantity,
      }
    : {
        title: `${input.productTitle}${input.variantTitle && input.variantTitle !== 'Default Title' ? ` - ${input.variantTitle}` : ''}`,
        price: input.unitPrice.toFixed(2),
        quantity: input.quantity,
        requires_shipping: true,
      };

  const payload = {
    order: {
      line_items: [lineItem],
      customer: {
        first_name: firstName,
        last_name: lastName,
        phone: e164Phone,
      },
      shipping_address: {
        first_name: firstName,
        last_name: lastName,
        address1: input.deliveryAddress,
        city: input.city,
        province: input.state,
        zip: input.pincode,
        country: 'India',
        country_code: 'IN',
        phone: e164Phone,
      },
      billing_address: {
        first_name: firstName,
        last_name: lastName,
        address1: input.deliveryAddress,
        city: input.city,
        province: input.state,
        zip: input.pincode,
        country: 'India',
        country_code: 'IN',
        phone: e164Phone,
      },
      phone: e164Phone,
      currency: 'INR',
      financial_status: 'pending',
      gateway: 'Cash on Delivery (COD)',
      payment_gateway_names: ['Cash on Delivery (COD)'],
      tags: 'cod-form, mohit-cod',
      note: `Cash on Delivery order via Mohit COD Form (${input.orderNumber})`,
      note_attributes: [
        { name: 'Payment Method', value: 'Cash on Delivery' },
        { name: 'Mohit COD Ref', value: input.orderNumber },
        { name: 'Variant', value: input.variantTitle || 'Default' },
        ...(input.sourceUrl ? [{ name: 'Source URL', value: input.sourceUrl }] : []),
      ],
      send_receipt: false,
      send_fulfillment_receipt: false,
      inventory_behaviour: 'decrement_obeying_policy',
    },
  };

  async function postOrder(accessToken: string, orderBody = payload) {
    return fetch(`https://${domain}/admin/api/${version}/orders.json`, {
      method: 'POST',
      headers: {
        'X-Shopify-Access-Token': accessToken,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(orderBody),
      signal: AbortSignal.timeout(15000),
    });
  }

  try {
    let res = await postOrder(tokenRes.accessToken);
    if (res.status === 401) {
      // Token revoked or expired early — refresh once via Client Credentials Grant
      tokenRes = await getValidShopifyAccessToken(storeRow, true);
      if (tokenRes.ok && tokenRes.accessToken) {
        res = await postOrder(tokenRes.accessToken);
      }
    }

    let rawBody = await res.text().catch(() => '');

    // If Shopify returns 422 because a customer with this phone already exists (common for repeat COD buyers
    // when app only holds write_orders/read_orders without customer write scopes), retry without inline customer creation.
    if (
      res.status === 422 &&
      /customer|phone|already been taken/i.test(rawBody) &&
      tokenRes.accessToken
    ) {
      const { customer: _omittedCustomer, ...orderWithoutCustomer } = payload.order;
      res = await postOrder(tokenRes.accessToken, {
        order: orderWithoutCustomer as typeof payload.order,
      });
      rawBody = await res.text().catch(() => '');
    }

    let data: {
      order?: { id: number | string; name: string };
      errors?: unknown;
    } = {};
    if (rawBody) {
      try {
        data = JSON.parse(rawBody);
      } catch {
        // non-JSON response
      }
    }

    if (!res.ok || !data.order) {
      return {
        ok: false,
        shopifyOrderId: null,
        shopifyOrderName: null,
        error: formatShopifyHttpError({
          status: res.status,
          context: 'order_create',
          rawBody,
          domain,
          apiVersion: version,
          statusText: res.statusText,
        }),
      };
    }

    return {
      ok: true,
      shopifyOrderId: String(data.order.id),
      shopifyOrderName: data.order.name,
      simulated: false,
    };
  } catch (err) {
    return {
      ok: false,
      shopifyOrderId: null,
      shopifyOrderName: null,
      error: err instanceof Error ? err.message : 'Failed reaching Shopify Orders API.',
    };
  }
}

export async function syncShopifyOrderStatusToAdmin(params: {
  storeRow: StoreCredentialRow;
  shopifyOrderId: string;
  newStatus: 'pending' | 'confirmed' | 'delivered' | 'cancelled';
}): Promise<{ ok: boolean; error?: string }> {
  const { storeRow, shopifyOrderId, newStatus } = params;
  if (storeRow.demo_mode === 1 || shopifyOrderId.startsWith('demo_')) {
    return { ok: true };
  }

  let tokenRes = await getValidShopifyAccessToken(storeRow, false);
  if (!tokenRes.ok || !tokenRes.accessToken) {
    return { ok: false, error: tokenRes.error || 'Missing Shopify access token.' };
  }

  const domain = normalizeShopifyDomain(storeRow.shopify_domain);
  const version = storeRow.api_version || DEFAULT_SHOPIFY_API_VERSION;

  async function executeSync(token: string) {
    if (newStatus === 'cancelled') {
      return fetch(
        `https://${domain}/admin/api/${version}/orders/${shopifyOrderId}/cancel.json`,
        {
          method: 'POST',
          headers: {
            'X-Shopify-Access-Token': token,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ reason: 'customer', restock: true }),
          signal: AbortSignal.timeout(12000),
        }
      );
    }

    const tags = ['cod-form', 'mohit-cod', `cod-${newStatus}`].join(', ');
    return fetch(`https://${domain}/admin/api/${version}/orders/${shopifyOrderId}.json`, {
      method: 'PUT',
      headers: {
        'X-Shopify-Access-Token': token,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ order: { id: Number(shopifyOrderId), tags } }),
      signal: AbortSignal.timeout(12000),
    });
  }

  try {
    let res = await executeSync(tokenRes.accessToken);
    if (res.status === 401) {
      tokenRes = await getValidShopifyAccessToken(storeRow, true);
      if (tokenRes.ok && tokenRes.accessToken) {
        res = await executeSync(tokenRes.accessToken);
      }
    }

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      return {
        ok: false,
        error: formatShopifyHttpError({
          status: res.status,
          context: 'order_sync',
          rawBody: errText,
          domain,
          apiVersion: version,
          statusText: res.statusText,
        }),
      };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Shopify sync error' };
  }
}

export async function pullOrdersFromShopify(
  storeRow: StoreCredentialRow & { merchant_id: string }
): Promise<{ ok: boolean; syncedCount: number; error?: string }> {
  if (storeRow.demo_mode === 1) {
    return { ok: true, syncedCount: 0 };
  }

  let tokenRes = await getValidShopifyAccessToken(storeRow, false);
  if (!tokenRes.ok || !tokenRes.accessToken) {
    return { ok: false, syncedCount: 0, error: tokenRes.error || 'Missing Shopify access token.' };
  }

  const domain = normalizeShopifyDomain(storeRow.shopify_domain);
  const version = storeRow.api_version || DEFAULT_SHOPIFY_API_VERSION;

  async function fetchOrders(token: string) {
    return fetch(`https://${domain}/admin/api/${version}/orders.json?status=any&limit=50`, {
      headers: {
        'X-Shopify-Access-Token': token,
        'Content-Type': 'application/json',
      },
      signal: AbortSignal.timeout(15000),
    });
  }

  try {
    let res = await fetchOrders(tokenRes.accessToken);
    if (res.status === 401) {
      tokenRes = await getValidShopifyAccessToken(storeRow, true);
      if (tokenRes.ok && tokenRes.accessToken) {
        res = await fetchOrders(tokenRes.accessToken);
      }
    }

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      return {
        ok: false,
        syncedCount: 0,
        error: formatShopifyHttpError({
          status: res.status,
          context: 'orders_pull',
          rawBody: errText,
          domain,
          apiVersion: version,
          statusText: res.statusText,
        }),
      };
    }

    const data = (await res.json()) as {
      orders?: Array<{
        id: number;
        name: string;
        cancelled_at: string | null;
        fulfillment_status: string | null;
        financial_status: string | null;
        tags: string;
      }>;
    };

    let syncedCount = 0;
    const updateStmt = db.prepare(`
      UPDATE orders
      SET status = ?, financial_status = ?, shopify_order_name = ?, updated_at = datetime('now')
      WHERE store_id = ? AND shopify_order_id = ?
    `);

    for (const o of data.orders || []) {
      const tags = (o.tags || '').toLowerCase();
      let mappedStatus: 'pending' | 'confirmed' | 'delivered' | 'cancelled' = 'pending';
      if (o.cancelled_at) {
        mappedStatus = 'cancelled';
      } else if (o.fulfillment_status === 'fulfilled' || tags.includes('cod-delivered')) {
        mappedStatus = 'delivered';
      } else if (o.financial_status === 'paid' || tags.includes('cod-confirmed')) {
        mappedStatus = 'confirmed';
      }

      const info = updateStmt.run(
        mappedStatus,
        o.financial_status || 'pending',
        o.name,
        storeRow.id,
        String(o.id)
      );
      if (info.changes > 0) syncedCount++;
    }

    return { ok: true, syncedCount };
  } catch (err) {
    return {
      ok: false,
      syncedCount: 0,
      error: err instanceof Error ? err.message : 'Failed fetching orders from Shopify.',
    };
  }
}

export function verifyShopifyOAuthHmac(query: Record<string, string>, secret: string): boolean {
  const { hmac, ...rest } = query;
  if (!hmac) return false;
  const message = Object.keys(rest)
    .sort()
    .map((k) => `${k}=${rest[k]}`)
    .join('&');
  const computed = crypto.createHmac('sha256', secret).update(message).digest('hex');
  const a = Buffer.from(hmac);
  const b = Buffer.from(computed);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
