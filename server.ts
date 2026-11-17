import 'dotenv/config';
import crypto from 'crypto';
import path from 'path';
import cors from 'cors';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import {
  clearSessionCookie,
  createRateLimiter,
  extractMerchantFromRequest,
  hashPassword,
  requireAuth,
  setSessionCookie,
  signSessionToken,
  verifyPassword,
  type AuthenticatedRequest,
} from './server/auth';
import { decryptToken, encryptToken, maskToken } from './server/crypto';
import {
  DEFAULT_META_EVENTS_ENABLED,
  db,
  defaultFormConfig,
} from './server/db';
import { generateShopifyLiquidSnippet } from './server/liquid-generator';
import { dispatchMetaCapiEvent, type MetaEventName } from './server/meta';
import {
  DEFAULT_SHOPIFY_API_VERSION,
  REQUIRED_SHOPIFY_SCOPES,
  createShopifyCodOrder,
  getValidShopifyAccessToken,
  isValidShopifyDomain,
  normalizeShopifyDomain,
  pullOrdersFromShopify,
  syncShopifyOrderStatusToAdmin,
  testShopifyClientCredentialsConnection,
  verifyShopifyOAuthHmac,
  verifyShopifyTokenWithSafeApiTest,
} from './server/shopify';
import type {
  DashboardSummaryDTO,
  FormConfig,
  MetaEventsEnabled,
  OrderDTO,
  OrderStatus,
  StoreDTO,
} from './src/types';

const PORT = Number(process.env.PORT) || 3000;

type OrderRow = Omit<OrderDTO, 'is_demo'> & { is_demo: number };

interface StoreRow {
  id: string;
  merchant_id: string;
  store_name: string;
  shopify_domain: string;
  custom_domain: string | null;
  api_version: string;
  shopify_client_id: string | null;
  shopify_client_secret_enc: string | null;
  shopify_access_token_enc: string | null;
  shopify_token_expires_at: string | null;
  connection_status: 'connected' | 'disconnected' | 'error' | 'demo';
  last_tested_at: string | null;
  last_error: string | null;
  granted_scopes_json: string;
  demo_mode: number;
  meta_pixel_id: string | null;
  meta_capi_token_enc: string | null;
  meta_pixel_status: 'configured' | 'not_configured';
  meta_capi_status: 'connected' | 'error' | 'not_configured';
  meta_test_event_code: string | null;
  meta_events_enabled_json: string;
  created_at: string;
  updated_at: string;
}

function toStoreDTO(row: StoreRow): StoreDTO {
  const clientSecret = decryptToken(row.shopify_client_secret_enc);
  const shopifyToken = decryptToken(row.shopify_access_token_enc);
  const metaToken = decryptToken(row.meta_capi_token_enc);
  let grantedScopes: string[] = [];
  let metaEventsEnabled: MetaEventsEnabled = { ...DEFAULT_META_EVENTS_ENABLED };
  try {
    grantedScopes = JSON.parse(row.granted_scopes_json || '[]');
  } catch {
    grantedScopes = [];
  }
  try {
    metaEventsEnabled = {
      ...DEFAULT_META_EVENTS_ENABLED,
      ...JSON.parse(row.meta_events_enabled_json || '{}'),
    };
  } catch {
    metaEventsEnabled = { ...DEFAULT_META_EVENTS_ENABLED };
  }

  return {
    id: row.id,
    merchant_id: row.merchant_id,
    store_name: row.store_name,
    shopify_domain: row.shopify_domain,
    custom_domain: row.custom_domain,
    api_version: row.api_version,
    shopify_client_id: row.shopify_client_id || null,
    has_shopify_secret: Boolean(clientSecret),
    shopify_secret_masked: maskToken(clientSecret),
    has_shopify_token: Boolean(shopifyToken),
    shopify_token_expires_at: row.shopify_token_expires_at || null,
    connection_status: row.connection_status,
    last_tested_at: row.last_tested_at,
    last_error: row.last_error,
    granted_scopes: grantedScopes,
    demo_mode: row.demo_mode === 1,
    meta_pixel_id: row.meta_pixel_id,
    has_meta_token: Boolean(metaToken),
    meta_token_masked: maskToken(metaToken),
    meta_pixel_status: row.meta_pixel_status,
    meta_capi_status: row.meta_capi_status,
    meta_test_event_code: row.meta_test_event_code,
    meta_events_enabled: metaEventsEnabled,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function normalizeDomainHost(input?: string | null): string | null {
  if (!input) return null;
  let cleaned = input.trim().toLowerCase();
  if (!cleaned) return null;
  cleaned = cleaned.replace(/^https?:\/\//, '');
  cleaned = cleaned.split('/')[0];
  cleaned = cleaned.replace(/:\d+$/, '');
  return cleaned || null;
}

function classifyApiBaseUrl(rawUrl?: string | null): {
  valid: boolean;
  normalizedUrl: string;
  reason?: 'ai_studio_preview' | 'localhost' | 'http_only' | 'missing';
  message: string;
} {
  const cleaned = (rawUrl || '').trim().replace(/\/+$/, '');
  if (!cleaned || cleaned === 'MY_APP_URL') {
    return {
      valid: false,
      normalizedUrl: '',
      reason: 'missing',
      message: 'No public HTTPS backend URL is configured.',
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(cleaned);
  } catch {
    return {
      valid: false,
      normalizedUrl: cleaned,
      reason: 'missing',
      message: 'API URL must be an absolute https:// URL (never a relative path).',
    };
  }

  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '0.0.0.0' ||
    host.endsWith('.local')
  ) {
    return {
      valid: false,
      normalizedUrl: cleaned,
      reason: 'localhost',
      message: `Localhost URL (${cleaned}) cannot be reached by live Shopify storefronts.`,
    };
  }

  if (
    /^ais-(dev|pre)-.*\.run\.app$/i.test(host) ||
    host.endsWith('.aistudio.google.com') ||
    host.endsWith('.idx.google.com')
  ) {
    return {
      valid: false,
      normalizedUrl: cleaned,
      reason: 'ai_studio_preview',
      message: `Google AI Studio preview URL (${host}) redirects unauthenticated storefront requests (HTTP 302 auth check), causing "Failed to fetch" on Shopify.`,
    };
  }

  if (parsed.protocol !== 'https:') {
    return {
      valid: false,
      normalizedUrl: cleaned,
      reason: 'http_only',
      message: 'Shopify storefronts load over HTTPS; the backend API URL must use https://.',
    };
  }

  return {
    valid: true,
    normalizedUrl: `${parsed.protocol}//${parsed.host}`,
    message: 'Public HTTPS backend endpoint verified for Shopify storefronts.',
  };
}

function getAppBaseUrl(req: express.Request): string {
  const envUrl = process.env.APP_URL?.trim();
  if (envUrl && envUrl !== 'MY_APP_URL') {
    return envUrl.replace(/\/+$/, '');
  }
  const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'http';
  const host = req.headers.host || `localhost:${PORT}`;
  return `${proto}://${host}`;
}

function resolvePublicStorefrontApiBase(
  req: express.Request,
  merchantPublicUrl?: string | null
): {
  snippetApiBase: string;
  status: {
    valid: boolean;
    resolved_url: string;
    source:
      | 'merchant_setting'
      | 'env_public_api_url'
      | 'env_app_url'
      | 'request_host'
      | 'unconfigured';
    detected_runtime_url: string;
    reason?: 'ai_studio_preview' | 'localhost' | 'http_only' | 'missing';
    message: string;
  };
} {
  const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'http';
  const reqHostUrl = `${proto}://${req.headers.host || `localhost:${PORT}`}`;
  const detectedRuntimeUrl = getAppBaseUrl(req);

  const candidates: Array<{
    url?: string | null;
    source: 'merchant_setting' | 'env_public_api_url' | 'env_app_url' | 'request_host';
  }> = [
    { url: merchantPublicUrl, source: 'merchant_setting' },
    { url: process.env.PUBLIC_API_URL, source: 'env_public_api_url' },
    { url: process.env.APP_URL, source: 'env_app_url' },
    { url: reqHostUrl, source: 'request_host' },
  ];

  let firstFailure: ReturnType<typeof classifyApiBaseUrl> | null = null;
  for (const c of candidates) {
    if (!c.url || c.url === 'MY_APP_URL') continue;
    const check = classifyApiBaseUrl(c.url);
    if (check.valid) {
      return {
        snippetApiBase: check.normalizedUrl,
        status: {
          valid: true,
          resolved_url: check.normalizedUrl,
          source: c.source,
          detected_runtime_url: detectedRuntimeUrl,
          message: check.message,
        },
      };
    }
    if (!firstFailure) firstFailure = check;
  }

  return {
    snippetApiBase: 'https://YOUR-PUBLIC-HTTPS-BACKEND.com',
    status: {
      valid: false,
      resolved_url: '',
      source: 'unconfigured',
      detected_runtime_url: detectedRuntimeUrl,
      reason: firstFailure?.reason || 'missing',
      message:
        firstFailure?.message ||
        'Configure a publicly accessible HTTPS backend URL (PUBLIC_API_URL or below) before publishing to Shopify.',
    },
  };
}

function isHostMatchWithWww(hostname: string, configuredDomain?: string | null): boolean {
  const norm = normalizeDomainHost(configuredDomain);
  if (!norm) return false;
  if (hostname === norm) return true;
  const bareNorm = norm.replace(/^www\./, '');
  const bareHost = hostname.replace(/^www\./, '');
  return bareNorm === bareHost;
}

function isOriginAllowedGlobal(reqOrigin: string | undefined): boolean {
  if (!reqOrigin) return true;
  try {
    const parsed = new URL(reqOrigin);
    const hostname = parsed.hostname.toLowerCase();
    if (
      hostname === 'localhost' ||
      hostname === '127.0.0.1' ||
      hostname.endsWith('.myshopify.com') ||
      hostname.endsWith('.shopifypreview.com')
    ) {
      return true;
    }

    const envPublicHost = normalizeDomainHost(process.env.PUBLIC_API_URL);
    const envAppHost = normalizeDomainHost(
      process.env.APP_URL && process.env.APP_URL !== 'MY_APP_URL' ? process.env.APP_URL : null
    );
    if ((envPublicHost && hostname === envPublicHost) || (envAppHost && hostname === envAppHost)) {
      return true;
    }

    const customRows = db
      .prepare('SELECT custom_domain FROM stores WHERE custom_domain IS NOT NULL')
      .all() as Array<{ custom_domain: string | null }>;
    for (const r of customRows) {
      if (isHostMatchWithWww(hostname, r.custom_domain)) {
        return true;
      }
    }

    const merchantUrls = db
      .prepare('SELECT public_api_url FROM merchants WHERE public_api_url IS NOT NULL')
      .all() as Array<{ public_api_url: string | null }>;
    for (const m of merchantUrls) {
      const mHost = normalizeDomainHost(m.public_api_url);
      if (mHost && hostname === mHost) return true;
    }

    return false;
  } catch {
    return false;
  }
}

function isOriginAllowedForStore(
  req: express.Request,
  store: StoreRow
): { allowed: boolean; reason?: string } {
  const originHeader = req.headers.origin || req.headers.referer;
  if (!originHeader) {
    // Allow direct server-to-server or simulator requests without Origin header
    return { allowed: true };
  }

  try {
    const parsed = new URL(originHeader);
    const hostname = parsed.hostname.toLowerCase();
    const appHost = normalizeDomainHost(getAppBaseUrl(req));
    const publicHost = normalizeDomainHost(process.env.PUBLIC_API_URL);
    const storeHost = normalizeDomainHost(store.shopify_domain);

    if (
      hostname === 'localhost' ||
      hostname === '127.0.0.1' ||
      (appHost && hostname === appHost) ||
      (publicHost && hostname === publicHost) ||
      (storeHost && hostname === storeHost) ||
      isHostMatchWithWww(hostname, store.custom_domain) ||
      hostname.endsWith('.myshopify.com') ||
      hostname.endsWith('.shopifypreview.com')
    ) {
      return { allowed: true };
    }
    return {
      allowed: false,
      reason: `Origin '${hostname}' is not authorized for store ${store.shopify_domain}. Add it as your Custom Storefront Domain in Stores settings.`,
    };
  } catch {
    return { allowed: false, reason: 'Invalid Origin header.' };
  }
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  const codCorsMiddleware = cors({
    origin: (origin, callback) => {
      if (isOriginAllowedGlobal(origin)) {
        callback(null, true);
      } else {
        callback(null, false);
      }
    },
    methods: ['POST', 'GET', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'X-Idempotency-Key'],
    credentials: false,
    maxAge: 86400,
    optionsSuccessStatus: 204,
  });

  // Explicit CORS + preflight handling before rate limiters so Shopify storefronts succeed cleanly
  app.options('/api/cod/*', codCorsMiddleware);
  app.use('/api/cod', codCorsMiddleware);
  app.options('/api/health', cors({ origin: true, credentials: false, optionsSuccessStatus: 204 }));
  app.use('/api/health', cors({ origin: true, credentials: false }));

  const authLimiter = createRateLimiter({
    windowMs: 60_000,
    maxRequests: 30,
    keyPrefix: 'auth',
  });
  const codSubmitLimiter = createRateLimiter({
    windowMs: 60_000,
    maxRequests: 25,
    keyPrefix: 'cod_submit',
  });
  const codEventLimiter = createRateLimiter({
    windowMs: 60_000,
    maxRequests: 120,
    keyPrefix: 'cod_event',
  });

  // =========================================================================
  // HEALTH & META
  // =========================================================================
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'mohit-cod', time: new Date().toISOString() });
  });

  // =========================================================================
  // MERCHANT AUTHENTICATION
  // =========================================================================
  app.get('/api/auth/me', (req, res) => {
    const merchant = extractMerchantFromRequest(req);
    if (!merchant) {
      res.status(401).json({ error: 'Not authenticated' });
      return;
    }
    res.json({ merchant });
  });

  app.post('/api/auth/register', authLimiter, (req, res) => {
    const { name, email, password, business_name } = req.body as {
      name?: string;
      email?: string;
      password?: string;
      business_name?: string;
    };

    const cleanName = (name || '').trim();
    const cleanEmail = (email || '').trim().toLowerCase();
    const cleanBusiness = (business_name || `${cleanName}'s Store`).trim();

    if (cleanName.length < 2) {
      res.status(400).json({ error: 'Please enter your full name.' });
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    if (!password || password.length < 8) {
      res.status(400).json({ error: 'Password must be at least 8 characters.' });
      return;
    }

    const existing = db
      .prepare('SELECT id FROM merchants WHERE email = ?')
      .get(cleanEmail) as { id: string } | undefined;
    if (existing) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const id = `mrc_${crypto.randomUUID()}`;
    const passwordHash = hashPassword(password);
    db.prepare(
      'INSERT INTO merchants (id, name, email, password_hash, business_name) VALUES (?, ?, ?, ?, ?)'
    ).run(id, cleanName, cleanEmail, passwordHash, cleanBusiness);

    const token = signSessionToken(id, cleanEmail);
    setSessionCookie(req, res, token);

    const merchant = db
      .prepare('SELECT id, name, email, business_name, created_at FROM merchants WHERE id = ?')
      .get(id);
    res.status(201).json({ merchant, session_token: token });
  });

  app.post('/api/auth/login', authLimiter, (req, res) => {
    const { email, password } = req.body as { email?: string; password?: string };
    const cleanEmail = (email || '').trim().toLowerCase();

    if (!cleanEmail || !password) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }

    const row = db
      .prepare('SELECT * FROM merchants WHERE email = ?')
      .get(cleanEmail) as
      | {
          id: string;
          name: string;
          email: string;
          password_hash: string;
          business_name: string;
          created_at: string;
        }
      | undefined;

    if (!row || !verifyPassword(password, row.password_hash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const token = signSessionToken(row.id, row.email);
    setSessionCookie(req, res, token);
    res.json({
      merchant: {
        id: row.id,
        name: row.name,
        email: row.email,
        business_name: row.business_name,
        created_at: row.created_at,
      },
      session_token: token,
    });
  });

  app.post('/api/auth/logout', (req, res) => {
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  app.patch('/api/auth/profile', requireAuth, (req: AuthenticatedRequest, res) => {
    const { name, business_name, public_api_url } = req.body as {
      name?: string;
      business_name?: string;
      public_api_url?: string | null;
    };
    const cleanName = (name ?? req.merchant!.name).trim();
    const cleanBiz = (business_name ?? req.merchant!.business_name).trim();
    if (cleanName.length < 2 || cleanBiz.length < 2) {
      res.status(400).json({ error: 'Name and business name must be at least 2 characters.' });
      return;
    }

    let nextPublicApiUrl = req.merchant!.public_api_url ?? null;
    if (public_api_url !== undefined) {
      const trimmedUrl = (public_api_url || '').trim().replace(/\/+$/, '');
      if (!trimmedUrl) {
        nextPublicApiUrl = null;
      } else {
        const check = classifyApiBaseUrl(trimmedUrl);
        if (!check.valid) {
          res.status(400).json({ error: check.message });
          return;
        }
        nextPublicApiUrl = check.normalizedUrl;
      }
    }

    db.prepare(
      'UPDATE merchants SET name = ?, business_name = ?, public_api_url = ? WHERE id = ?'
    ).run(cleanName, cleanBiz, nextPublicApiUrl, req.merchant!.id);
    const merchant = db
      .prepare(
        'SELECT id, name, email, business_name, public_api_url, created_at FROM merchants WHERE id = ?'
      )
      .get(req.merchant!.id);
    res.json({ merchant });
  });

  app.post('/api/public-url/verify', requireAuth, async (req: AuthenticatedRequest, res) => {
    const { url, shopify_domain } = req.body as { url?: string; shopify_domain?: string };
    const check = classifyApiBaseUrl(url);
    if (!check.valid) {
      res.json({
        ok: false,
        reason: check.reason,
        message: check.message,
      });
      return;
    }

    const originToTest = shopify_domain
      ? `https://${normalizeShopifyDomain(shopify_domain)}`
      : 'https://negsgc-mm.myshopify.com';

    try {
      const healthRes = await fetch(`${check.normalizedUrl}/api/health`, {
        method: 'GET',
        redirect: 'manual',
        signal: AbortSignal.timeout(8000),
      });

      if (healthRes.status >= 300 && healthRes.status < 400) {
        const loc = healthRes.headers.get('location') || '';
        res.json({
          ok: false,
          http_status: healthRes.status,
          message: `Endpoint redirected (HTTP ${healthRes.status}${loc ? ` -> ${loc}` : ''}). Auth-gated redirects cause "Failed to fetch" on Shopify storefronts.`,
        });
        return;
      }

      if (!healthRes.ok) {
        res.json({
          ok: false,
          http_status: healthRes.status,
          message: `Health check failed with HTTP ${healthRes.status}. Ensure the Mohit COD backend server is running at ${check.normalizedUrl}.`,
        });
        return;
      }

      const preflightRes = await fetch(`${check.normalizedUrl}/api/cod/submit`, {
        method: 'OPTIONS',
        redirect: 'manual',
        headers: {
          Origin: originToTest,
          'Access-Control-Request-Method': 'POST',
          'Access-Control-Request-Headers': 'Content-Type, X-Idempotency-Key',
        },
        signal: AbortSignal.timeout(8000),
      });

      const allowOrigin = preflightRes.headers.get('access-control-allow-origin');
      if (preflightRes.status >= 300 || !allowOrigin) {
        res.json({
          ok: false,
          http_status: preflightRes.status,
          cors_allow_origin: allowOrigin,
          message: `CORS preflight failed (HTTP ${preflightRes.status}, Access-Control-Allow-Origin: ${allowOrigin || 'missing'}) for ${originToTest}.`,
        });
        return;
      }

      res.json({
        ok: true,
        resolved_url: check.normalizedUrl,
        cors_allow_origin: allowOrigin,
        message: `Verified public HTTPS & CORS reachability at ${check.normalizedUrl} for ${originToTest}.`,
      });
    } catch (err) {
      res.json({
        ok: false,
        message:
          err instanceof Error
            ? `Unable to reach ${check.normalizedUrl}: ${err.message}`
            : `Unable to reach ${check.normalizedUrl} over public HTTPS.`,
      });
    }
  });

  // =========================================================================
  // DASHBOARD SUMMARY (100% real stored data)
  // =========================================================================
  app.get('/api/dashboard', requireAuth, (req: AuthenticatedRequest, res) => {
    const merchantId = req.merchant!.id;
    const modeFilter = (req.query.mode as string) || 'all'; // 'all' | 'live' | 'demo'

    const modeSql =
      modeFilter === 'live'
        ? 'AND o.is_demo = 0'
        : modeFilter === 'demo'
        ? 'AND o.is_demo = 1'
        : '';

    const kpis = db
      .prepare(
        `SELECT
          SUM(CASE WHEN date(o.created_at) = date('now') THEN 1 ELSE 0 END) AS orders_today,
          SUM(CASE WHEN strftime('%Y-%m', o.created_at) = strftime('%Y-%m', 'now') THEN 1 ELSE 0 END) AS orders_month,
          COALESCE(SUM(CASE WHEN o.status != 'cancelled' THEN o.total_amount ELSE 0 END), 0) AS total_cod_revenue,
          SUM(CASE WHEN o.status = 'pending' THEN 1 ELSE 0 END) AS pending_orders,
          SUM(CASE WHEN o.status = 'confirmed' THEN 1 ELSE 0 END) AS confirmed_orders,
          SUM(CASE WHEN o.status = 'delivered' THEN 1 ELSE 0 END) AS delivered_orders,
          SUM(CASE WHEN o.status = 'cancelled' THEN 1 ELSE 0 END) AS cancelled_orders
        FROM orders o
        WHERE o.merchant_id = ? ${modeSql}`
      )
      .get(merchantId) as Record<string, number | null>;

    const connectedStoresRow = db
      .prepare(
        "SELECT COUNT(*) AS cnt FROM stores WHERE merchant_id = ? AND connection_status IN ('connected', 'demo')"
      )
      .get(merchantId) as { cnt: number };

    const recentOrders = db
      .prepare(
        `SELECT o.*, s.store_name, s.shopify_domain
         FROM orders o
         JOIN stores s ON s.id = o.store_id
         WHERE o.merchant_id = ? ${modeSql}
         ORDER BY o.created_at DESC
         LIMIT 8`
      )
      .all(merchantId) as OrderRow[];

    const storePerformance = db
      .prepare(
        `SELECT
          s.id AS store_id,
          s.store_name,
          s.shopify_domain,
          s.demo_mode,
          COUNT(o.id) AS total_orders,
          SUM(CASE WHEN o.status IN ('confirmed', 'delivered') THEN 1 ELSE 0 END) AS confirmed_or_delivered,
          COALESCE(SUM(CASE WHEN o.status != 'cancelled' THEN o.total_amount ELSE 0 END), 0) AS revenue
        FROM stores s
        LEFT JOIN orders o ON o.store_id = s.id ${modeSql}
        WHERE s.merchant_id = ?
        GROUP BY s.id
        ORDER BY revenue DESC, s.created_at DESC`
      )
      .all(merchantId) as Array<{
      store_id: string;
      store_name: string;
      shopify_domain: string;
      demo_mode: number;
      total_orders: number;
      confirmed_or_delivered: number;
      revenue: number;
    }>;

    const metaModeSql =
      modeFilter === 'live'
        ? 'AND is_demo = 0'
        : modeFilter === 'demo'
        ? 'AND is_demo = 1'
        : '';

    const metaOverview = db
      .prepare(
        `SELECT
          COUNT(*) AS total_events,
          SUM(CASE WHEN status = 'sent' THEN 1 ELSE 0 END) AS successful_events,
          SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failed_events,
          SUM(CASE WHEN event_name = 'Purchase' AND status IN ('sent', 'demo_simulated') THEN 1 ELSE 0 END) AS purchase_events,
          SUM(CASE WHEN event_name = 'Purchase' AND dedup_status = 'unique_deduplicated' THEN 1 ELSE 0 END) AS deduplicated_purchases
        FROM meta_events
        WHERE merchant_id = ? ${metaModeSql}`
      )
      .get(merchantId) as Record<string, number | null>;

    const payload: DashboardSummaryDTO = {
      orders_today: Number(kpis.orders_today || 0),
      orders_month: Number(kpis.orders_month || 0),
      total_cod_revenue: Number(kpis.total_cod_revenue || 0),
      connected_stores: Number(connectedStoresRow.cnt || 0),
      pending_orders: Number(kpis.pending_orders || 0),
      confirmed_orders: Number(kpis.confirmed_orders || 0),
      delivered_orders: Number(kpis.delivered_orders || 0),
      cancelled_orders: Number(kpis.cancelled_orders || 0),
      recent_orders: recentOrders.map((o) => ({ ...o, is_demo: Boolean(o.is_demo) })),
      store_performance: storePerformance.map((sp) => ({
        ...sp,
        demo_mode: Boolean(sp.demo_mode),
        confirmed_or_delivered: Number(sp.confirmed_or_delivered || 0),
        revenue: Number(sp.revenue || 0),
      })),
      meta_overview: {
        total_events: Number(metaOverview.total_events || 0),
        successful_events: Number(metaOverview.successful_events || 0),
        failed_events: Number(metaOverview.failed_events || 0),
        purchase_events: Number(metaOverview.purchase_events || 0),
        deduplicated_purchases: Number(metaOverview.deduplicated_purchases || 0),
      },
    };

    res.json(payload);
  });

  // =========================================================================
  // SHOPIFY STORES MANAGEMENT
  // =========================================================================
  app.get('/api/stores', requireAuth, (req: AuthenticatedRequest, res) => {
    const rows = db
      .prepare('SELECT * FROM stores WHERE merchant_id = ? ORDER BY created_at DESC')
      .all(req.merchant!.id) as StoreRow[];
    res.json({
      stores: rows.map(toStoreDTO),
      oauth_configured: Boolean(process.env.SHOPIFY_API_KEY && process.env.SHOPIFY_API_SECRET),
    });
  });

  app.post('/api/stores', requireAuth, async (req: AuthenticatedRequest, res) => {
    const {
      store_name,
      shopify_domain,
      custom_domain,
      client_id,
      client_secret,
      api_version,
      demo_mode,
    } = req.body as {
      store_name?: string;
      shopify_domain?: string;
      custom_domain?: string;
      client_id?: string;
      client_secret?: string;
      api_version?: string;
      demo_mode?: boolean;
    };

    const cleanName = (store_name || '').trim();
    const cleanDomain = normalizeShopifyDomain(shopify_domain || '');
    const isDemo = Boolean(demo_mode);
    const cleanClientId = (client_id || '').trim();
    const cleanClientSecret = (client_secret || '').trim();

    if (cleanName.length < 2) {
      res.status(400).json({ error: 'Store name must be at least 2 characters.' });
      return;
    }
    if (!isValidShopifyDomain(cleanDomain)) {
      res.status(400).json({
        error: 'Shopify domain must end with .myshopify.com (e.g. my-brand.myshopify.com).',
      });
      return;
    }
    if (!isDemo && (!cleanClientId || !cleanClientSecret)) {
      res.status(400).json({
        error:
          'Shopify Client ID and Client Secret are required for live mode (or enable Demo Mode).',
      });
      return;
    }

    const dup = db
      .prepare('SELECT id FROM stores WHERE merchant_id = ? AND shopify_domain = ?')
      .get(req.merchant!.id, cleanDomain) as { id: string } | undefined;
    if (dup) {
      res.status(409).json({ error: `Store ${cleanDomain} is already connected to your account.` });
      return;
    }

    let connectionStatus: 'connected' | 'disconnected' | 'error' | 'demo' = isDemo
      ? 'demo'
      : 'disconnected';
    let lastError: string | null = null;
    let lastTestedAt: string | null = null;
    let grantedScopes: string[] = [];
    let encryptedAccessToken: string | null = null;
    let tokenExpiresAt: string | null = null;

    if (!isDemo && cleanClientId && cleanClientSecret) {
      const testRes = await testShopifyClientCredentialsConnection({
        domain: cleanDomain,
        clientId: cleanClientId,
        clientSecret: cleanClientSecret,
        apiVersion: api_version || DEFAULT_SHOPIFY_API_VERSION,
      });
      lastTestedAt = new Date().toISOString();
      grantedScopes = testRes.grantedScopes;
      if (testRes.ok && testRes.accessToken) {
        connectionStatus = 'connected';
        encryptedAccessToken = encryptToken(testRes.accessToken);
        tokenExpiresAt = testRes.tokenExpiresAt || null;
      } else {
        connectionStatus = 'error';
        lastError =
          testRes.error || 'Failed exchanging Client ID & Secret for Shopify access token.';
      }
    }

    const storeId = `str_${crypto.randomUUID()}`;
    const encryptedSecret = cleanClientSecret ? encryptToken(cleanClientSecret) : null;

    db.prepare(`
      INSERT INTO stores (
        id, merchant_id, store_name, shopify_domain, custom_domain, api_version,
        shopify_client_id, shopify_client_secret_enc, shopify_access_token_enc, shopify_token_expires_at,
        connection_status, last_tested_at, last_error, granted_scopes_json, demo_mode, meta_events_enabled_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      storeId,
      req.merchant!.id,
      cleanName,
      cleanDomain,
      custom_domain?.trim() || null,
      api_version || DEFAULT_SHOPIFY_API_VERSION,
      cleanClientId || null,
      encryptedSecret,
      encryptedAccessToken,
      tokenExpiresAt,
      connectionStatus,
      lastTestedAt,
      lastError,
      JSON.stringify(grantedScopes),
      isDemo ? 1 : 0,
      JSON.stringify(DEFAULT_META_EVENTS_ENABLED)
    );

    const defCfg = defaultFormConfig(storeId);
    db.prepare(`
      INSERT INTO form_configs (
        store_id, heading, subheading, button_text, button_color, accent_color,
        layout, show_product_card, show_order_summary, success_title, success_message, fields_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      storeId,
      defCfg.heading,
      defCfg.subheading,
      defCfg.button_text,
      defCfg.button_color,
      defCfg.accent_color,
      defCfg.layout,
      1,
      1,
      defCfg.success_title,
      defCfg.success_message,
      JSON.stringify(defCfg.fields)
    );

    const created = db.prepare('SELECT * FROM stores WHERE id = ?').get(storeId) as StoreRow;
    res.status(201).json({ store: toStoreDTO(created) });
  });

  app.patch('/api/stores/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const row = db
      .prepare('SELECT * FROM stores WHERE id = ? AND merchant_id = ?')
      .get(req.params.id, req.merchant!.id) as StoreRow | undefined;
    if (!row) {
      res.status(404).json({ error: 'Store not found.' });
      return;
    }

    const {
      store_name,
      custom_domain,
      client_id,
      client_secret,
      api_version,
      demo_mode,
    } = req.body as {
      store_name?: string;
      custom_domain?: string | null;
      client_id?: string;
      client_secret?: string;
      api_version?: string;
      demo_mode?: boolean;
    };

    const nextDemo = typeof demo_mode === 'boolean' ? (demo_mode ? 1 : 0) : row.demo_mode;
    const nextClientId =
      client_id !== undefined ? client_id.trim() || null : row.shopify_client_id;
    const secretChanged = Boolean(client_secret && client_secret.trim());
    const clientIdChanged = client_id !== undefined && client_id.trim() !== (row.shopify_client_id || '');
    const nextSecretEnc = secretChanged
      ? encryptToken(client_secret!.trim())
      : row.shopify_client_secret_enc;

    // Clear cached 24h token if credentials changed so next call fetches a fresh token
    const nextAccessTokenEnc =
      secretChanged || clientIdChanged ? null : row.shopify_access_token_enc;
    const nextTokenExpiresAt =
      secretChanged || clientIdChanged ? null : row.shopify_token_expires_at;

    let nextStatus = row.connection_status;
    let nextLastError = row.last_error;
    if (nextDemo === 1) {
      nextStatus = 'demo';
      nextLastError = null;
    } else if (row.demo_mode === 1 && nextDemo === 0) {
      if (nextClientId && nextSecretEnc) {
        nextStatus = 'disconnected';
        nextLastError = null;
      } else {
        nextStatus = 'error';
        nextLastError =
          'Shopify Client ID and Client Secret are required for Live Mode. Add credentials and click Test Connection.';
      }
    } else if (secretChanged || clientIdChanged) {
      nextStatus = 'disconnected';
      nextLastError = null;
    }

    db.prepare(`
      UPDATE stores
      SET store_name = ?, custom_domain = ?, api_version = ?,
          shopify_client_id = ?, shopify_client_secret_enc = ?,
          shopify_access_token_enc = ?, shopify_token_expires_at = ?,
          demo_mode = ?, connection_status = ?, last_error = ?, updated_at = datetime('now')
      WHERE id = ? AND merchant_id = ?
    `).run(
      store_name?.trim() || row.store_name,
      custom_domain !== undefined ? custom_domain?.trim() || null : row.custom_domain,
      api_version || row.api_version,
      nextClientId,
      nextSecretEnc,
      nextAccessTokenEnc,
      nextTokenExpiresAt,
      nextDemo,
      nextStatus,
      nextLastError,
      row.id,
      req.merchant!.id
    );

    const updated = db.prepare('SELECT * FROM stores WHERE id = ?').get(row.id) as StoreRow;
    res.json({ store: toStoreDTO(updated) });
  });

  app.post('/api/stores/:id/test-connection', requireAuth, async (req: AuthenticatedRequest, res) => {
    const row = db
      .prepare('SELECT * FROM stores WHERE id = ? AND merchant_id = ?')
      .get(req.params.id, req.merchant!.id) as StoreRow | undefined;
    if (!row) {
      res.status(404).json({ error: 'Store not found.' });
      return;
    }

    const hasClientCreds = Boolean(
      row.shopify_client_id && decryptToken(row.shopify_client_secret_enc)
    );
    const testedAt = new Date().toISOString();

    if (row.demo_mode === 1) {
      db.prepare(`
        UPDATE stores
        SET connection_status = 'demo', last_tested_at = ?, last_error = NULL, updated_at = datetime('now')
        WHERE id = ?
      `).run(testedAt, row.id);
      const updated = db.prepare('SELECT * FROM stores WHERE id = ?').get(row.id) as StoreRow;
      res.json({
        ok: true,
        simulated: true,
        message: hasClientCreds
          ? 'Demo Mode is active (live credentials are saved & encrypted, but paused). Switch to Live Mode to test Shopify Admin API connectivity.'
          : 'Demo Mode is active. Simulated Shopify COD order creation is ready.',
        store: toStoreDTO(updated),
      });
      return;
    }

    if (!hasClientCreds) {
      const missingErr = 'Shopify Client ID and Client Secret are missing for Live Mode.';
      db.prepare(`
        UPDATE stores
        SET connection_status = 'error',
            shopify_access_token_enc = NULL,
            shopify_token_expires_at = NULL,
            last_tested_at = ?,
            last_error = ?,
            updated_at = datetime('now')
        WHERE id = ?
      `).run(testedAt, missingErr, row.id);
      const updated = db.prepare('SELECT * FROM stores WHERE id = ?').get(row.id) as StoreRow;
      res.json({
        ok: false,
        message: missingErr,
        store: toStoreDTO(updated),
      });
      return;
    }

    // Force fresh Client Credentials Grant exchange and run safe API probes
    const tokenRes = await getValidShopifyAccessToken(row, true);

    if (!tokenRes.ok || !tokenRes.accessToken) {
      const tokenErr = tokenRes.error || 'Client Credentials Grant failed.';
      db.prepare(`
        UPDATE stores
        SET connection_status = 'error',
            shopify_access_token_enc = NULL,
            shopify_token_expires_at = NULL,
            last_tested_at = ?,
            last_error = ?,
            updated_at = datetime('now')
        WHERE id = ?
      `).run(testedAt, tokenErr, row.id);
      const updated = db.prepare('SELECT * FROM stores WHERE id = ?').get(row.id) as StoreRow;
      res.json({
        ok: false,
        message: tokenErr,
        store: toStoreDTO(updated),
      });
      return;
    }

    const result = await verifyShopifyTokenWithSafeApiTest({
      domain: row.shopify_domain,
      accessToken: tokenRes.accessToken,
      apiVersion: row.api_version,
      tokenExpiresAt: tokenRes.expiresAt,
      grantScopes: tokenRes.scopes,
    });

    if (result.ok) {
      db.prepare(`
        UPDATE stores
        SET connection_status = 'connected',
            last_tested_at = ?,
            last_error = NULL,
            granted_scopes_json = ?,
            updated_at = datetime('now')
        WHERE id = ?
      `).run(testedAt, JSON.stringify(result.grantedScopes), row.id);
    } else {
      // Never mark connected or keep an unverified/missing-scope token cached
      db.prepare(`
        UPDATE stores
        SET connection_status = 'error',
            shopify_access_token_enc = NULL,
            shopify_token_expires_at = NULL,
            last_tested_at = ?,
            last_error = ?,
            granted_scopes_json = ?,
            updated_at = datetime('now')
        WHERE id = ?
      `).run(
        testedAt,
        result.error || 'Connection test failed.',
        JSON.stringify(result.grantedScopes),
        row.id
      );
    }

    const updated = db.prepare('SELECT * FROM stores WHERE id = ?').get(row.id) as StoreRow;
    res.json({
      ok: result.ok,
      shop_name: result.shopName,
      currency: result.currency,
      granted_scopes: result.grantedScopes,
      missing_scopes: result.missingScopes,
      token_expires_at: result.ok ? tokenRes.expiresAt : undefined,
      message: result.ok
        ? `Connected to ${result.shopName || row.shopify_domain} (${result.currency || 'INR'}). 24h token cached & auto-refresh armed.`
        : result.error,
      store: toStoreDTO(updated),
    });
  });

  app.post('/api/stores/:id/sync-orders', requireAuth, async (req: AuthenticatedRequest, res) => {
    const row = db
      .prepare('SELECT * FROM stores WHERE id = ? AND merchant_id = ?')
      .get(req.params.id, req.merchant!.id) as StoreRow | undefined;
    if (!row) {
      res.status(404).json({ error: 'Store not found.' });
      return;
    }

    const syncRes = await pullOrdersFromShopify(row);
    if (!syncRes.ok) {
      res.status(502).json({ error: syncRes.error || 'Failed syncing from Shopify.' });
      return;
    }
    res.json({ ok: true, synced_count: syncRes.syncedCount });
  });

  app.delete('/api/stores/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const info = db
      .prepare('DELETE FROM stores WHERE id = ? AND merchant_id = ?')
      .run(req.params.id, req.merchant!.id);
    if (info.changes === 0) {
      res.status(404).json({ error: 'Store not found.' });
      return;
    }
    res.json({ ok: true });
  });

  // Shopify OAuth Install Flow (optional when Partner credentials are set in env)
  app.get('/api/shopify/oauth/start', requireAuth, (req: AuthenticatedRequest, res) => {
    const clientId = process.env.SHOPIFY_API_KEY?.trim();
    const clientSecret = process.env.SHOPIFY_API_SECRET?.trim();
    if (!clientId || !clientSecret) {
      res.status(400).json({
        error:
          'SHOPIFY_API_KEY and SHOPIFY_API_SECRET are not configured on the server. Use a Custom App Admin API token (shpat_...) instead.',
      });
      return;
    }
    const shop = normalizeShopifyDomain(String(req.query.shop || ''));
    if (!isValidShopifyDomain(shop)) {
      res.status(400).json({ error: 'Invalid *.myshopify.com domain.' });
      return;
    }
    const state = crypto
      .createHmac('sha256', clientSecret)
      .update(`${req.merchant!.id}:${shop}`)
      .digest('hex');
    const redirectUri = `${getAppBaseUrl(req)}/api/shopify/oauth/callback`;
    const scopes = REQUIRED_SHOPIFY_SCOPES.join(',');
    const url = `https://${shop}/admin/oauth/authorize?client_id=${encodeURIComponent(clientId)}&scope=${encodeURIComponent(scopes)}&redirect_uri=${encodeURIComponent(redirectUri)}&state=${encodeURIComponent(state)}`;
    res.json({ authorize_url: url });
  });

  app.get('/api/shopify/oauth/callback', async (req, res) => {
    const clientId = process.env.SHOPIFY_API_KEY?.trim();
    const clientSecret = process.env.SHOPIFY_API_SECRET?.trim();
    if (!clientId || !clientSecret) {
      res.status(400).send('Shopify OAuth not configured.');
      return;
    }
    const query = req.query as Record<string, string>;
    if (!verifyShopifyOAuthHmac(query, clientSecret)) {
      res.status(403).send('Invalid Shopify OAuth HMAC signature.');
      return;
    }
    const shop = normalizeShopifyDomain(query.shop || '');
    const code = query.code;
    const merchant = extractMerchantFromRequest(req);
    if (!merchant || !shop || !code) {
      res.status(400).send('Missing merchant session, shop, or code.');
      return;
    }

    const tokenRes = await fetch(`https://${shop}/admin/oauth/access_token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ client_id: clientId, client_secret: clientSecret, code }),
    });
    const tokenJson = (await tokenRes.json()) as { access_token?: string; scope?: string };
    if (!tokenRes.ok || !tokenJson.access_token) {
      res.status(502).send('Failed exchanging Shopify OAuth code.');
      return;
    }

    const enc = encryptToken(tokenJson.access_token);
    const scopes = (tokenJson.scope || '').split(',').map((s) => s.trim()).filter(Boolean);
    const existing = db
      .prepare('SELECT id FROM stores WHERE merchant_id = ? AND shopify_domain = ?')
      .get(merchant.id, shop) as { id: string } | undefined;

    if (existing) {
      db.prepare(
        "UPDATE stores SET shopify_access_token_enc = ?, connection_status = 'connected', demo_mode = 0, granted_scopes_json = ?, last_tested_at = ? WHERE id = ?"
      ).run(enc, JSON.stringify(scopes), new Date().toISOString(), existing.id);
    } else {
      const storeId = `str_${crypto.randomUUID()}`;
      db.prepare(`
        INSERT INTO stores (
          id, merchant_id, store_name, shopify_domain, api_version,
          shopify_access_token_enc, connection_status, last_tested_at,
          granted_scopes_json, demo_mode, meta_events_enabled_json
        ) VALUES (?, ?, ?, ?, ?, ?, 'connected', ?, ?, 0, ?)
      `).run(
        storeId,
        merchant.id,
        shop.replace('.myshopify.com', ''),
        shop,
        DEFAULT_SHOPIFY_API_VERSION,
        enc,
        new Date().toISOString(),
        JSON.stringify(scopes),
        JSON.stringify(DEFAULT_META_EVENTS_ENABLED)
      );
      const defCfg = defaultFormConfig(storeId);
      db.prepare(`
        INSERT INTO form_configs (
          store_id, heading, subheading, button_text, button_color, accent_color,
          layout, show_product_card, show_order_summary, success_title, success_message, fields_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        storeId,
        defCfg.heading,
        defCfg.subheading,
        defCfg.button_text,
        defCfg.button_color,
        defCfg.accent_color,
        defCfg.layout,
        1,
        1,
        defCfg.success_title,
        defCfg.success_message,
        JSON.stringify(defCfg.fields)
      );
    }

    res.redirect('/?shopify_connected=1');
  });

  // =========================================================================
  // COD FORM CONFIGURATION & CUSTOM LIQUID SNIPPET GENERATOR
  // =========================================================================
  app.get('/api/stores/:id/form-config', requireAuth, (req: AuthenticatedRequest, res) => {
    const store = db
      .prepare('SELECT * FROM stores WHERE id = ? AND merchant_id = ?')
      .get(req.params.id, req.merchant!.id) as StoreRow | undefined;
    if (!store) {
      res.status(404).json({ error: 'Store not found.' });
      return;
    }

    const row = db
      .prepare('SELECT * FROM form_configs WHERE store_id = ?')
      .get(store.id) as
      | {
          store_id: string;
          heading: string;
          subheading: string;
          button_text: string;
          button_color: string;
          accent_color: string;
          layout: 'stacked' | 'compact';
          show_product_card: number;
          show_order_summary: number;
          success_title: string;
          success_message: string;
          fields_json: string;
          updated_at: string;
        }
      | undefined;

    const config: FormConfig = row
      ? {
          store_id: row.store_id,
          heading: row.heading,
          subheading: row.subheading,
          button_text: row.button_text,
          button_color: row.button_color,
          accent_color: row.accent_color,
          layout: row.layout,
          show_product_card: Boolean(row.show_product_card),
          show_order_summary: Boolean(row.show_order_summary),
          success_title: row.success_title,
          success_message: row.success_message,
          fields: JSON.parse(row.fields_json),
          updated_at: row.updated_at,
        }
      : defaultFormConfig(store.id);

    let metaEventsEnabled = { ...DEFAULT_META_EVENTS_ENABLED };
    try {
      metaEventsEnabled = {
        ...DEFAULT_META_EVENTS_ENABLED,
        ...JSON.parse(store.meta_events_enabled_json || '{}'),
      };
    } catch {
      // default
    }

    const resolvedApi = resolvePublicStorefrontApiBase(req, req.merchant!.public_api_url);

    const liquidSnippet = generateShopifyLiquidSnippet({
      storeId: store.id,
      appUrl: resolvedApi.snippetApiBase,
      config,
      metaPixelId: store.meta_pixel_id,
      metaEventsEnabled,
    });

    res.json({
      config,
      liquid_snippet: liquidSnippet,
      api_base: resolvedApi.snippetApiBase,
      api_base_status: resolvedApi.status,
      app_url: resolvedApi.snippetApiBase,
    });
  });

  app.put('/api/stores/:id/form-config', requireAuth, (req: AuthenticatedRequest, res) => {
    const store = db
      .prepare('SELECT * FROM stores WHERE id = ? AND merchant_id = ?')
      .get(req.params.id, req.merchant!.id) as StoreRow | undefined;
    if (!store) {
      res.status(404).json({ error: 'Store not found.' });
      return;
    }

    const body = req.body as Partial<FormConfig>;
    const def = defaultFormConfig(store.id);
    const config: FormConfig = {
      store_id: store.id,
      heading: (body.heading || def.heading).trim().slice(0, 120),
      subheading: (body.subheading ?? def.subheading).trim().slice(0, 220),
      button_text: (body.button_text || def.button_text).trim().slice(0, 60),
      button_color: /^#[0-9a-fA-F]{6}$/.test(body.button_color || '')
        ? body.button_color!
        : def.button_color,
      accent_color: /^#[0-9a-fA-F]{6}$/.test(body.accent_color || '')
        ? body.accent_color!
        : def.accent_color,
      layout: body.layout === 'compact' ? 'compact' : 'stacked',
      show_product_card: body.show_product_card !== false,
      show_order_summary: body.show_order_summary !== false,
      success_title: (body.success_title || def.success_title).trim().slice(0, 100),
      success_message: (body.success_message || def.success_message).trim().slice(0, 400),
      fields: Array.isArray(body.fields) && body.fields.length > 0 ? body.fields : def.fields,
    };

    db.prepare(`
      INSERT INTO form_configs (
        store_id, heading, subheading, button_text, button_color, accent_color,
        layout, show_product_card, show_order_summary, success_title, success_message, fields_json, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
      ON CONFLICT(store_id) DO UPDATE SET
        heading = excluded.heading,
        subheading = excluded.subheading,
        button_text = excluded.button_text,
        button_color = excluded.button_color,
        accent_color = excluded.accent_color,
        layout = excluded.layout,
        show_product_card = excluded.show_product_card,
        show_order_summary = excluded.show_order_summary,
        success_title = excluded.success_title,
        success_message = excluded.success_message,
        fields_json = excluded.fields_json,
        updated_at = datetime('now')
    `).run(
      store.id,
      config.heading,
      config.subheading,
      config.button_text,
      config.button_color,
      config.accent_color,
      config.layout,
      config.show_product_card ? 1 : 0,
      config.show_order_summary ? 1 : 0,
      config.success_title,
      config.success_message,
      JSON.stringify(config.fields)
    );

    let metaEventsEnabled = { ...DEFAULT_META_EVENTS_ENABLED };
    try {
      metaEventsEnabled = {
        ...DEFAULT_META_EVENTS_ENABLED,
        ...JSON.parse(store.meta_events_enabled_json || '{}'),
      };
    } catch {
      // default
    }

    const resolvedApi = resolvePublicStorefrontApiBase(req, req.merchant!.public_api_url);

    const liquidSnippet = generateShopifyLiquidSnippet({
      storeId: store.id,
      appUrl: resolvedApi.snippetApiBase,
      config,
      metaPixelId: store.meta_pixel_id,
      metaEventsEnabled,
    });

    res.json({
      config,
      liquid_snippet: liquidSnippet,
      api_base: resolvedApi.snippetApiBase,
      api_base_status: resolvedApi.status,
    });
  });

  // =========================================================================
  // META PIXEL & CONVERSIONS API SETTINGS, LOGS & TEST EVENTS
  // =========================================================================
  app.put('/api/stores/:id/meta', requireAuth, (req: AuthenticatedRequest, res) => {
    const store = db
      .prepare('SELECT * FROM stores WHERE id = ? AND merchant_id = ?')
      .get(req.params.id, req.merchant!.id) as StoreRow | undefined;
    if (!store) {
      res.status(404).json({ error: 'Store not found.' });
      return;
    }

    const {
      meta_pixel_id,
      meta_capi_token,
      meta_test_event_code,
      meta_events_enabled,
    } = req.body as {
      meta_pixel_id?: string | null;
      meta_capi_token?: string;
      meta_test_event_code?: string | null;
      meta_events_enabled?: MetaEventsEnabled;
    };

    const nextPixelId =
      meta_pixel_id !== undefined ? meta_pixel_id?.trim() || null : store.meta_pixel_id;

    if (nextPixelId && !/^\d{8,22}$/.test(nextPixelId)) {
      res.status(400).json({ error: 'Meta Pixel ID must be an 8–22 digit numeric ID.' });
      return;
    }

    const nextTokenEnc =
      meta_capi_token && meta_capi_token.trim()
        ? encryptToken(meta_capi_token.trim())
        : store.meta_capi_token_enc;

    const nextPixelStatus = nextPixelId ? 'configured' : 'not_configured';
    const nextCapiStatus =
      nextPixelId && nextTokenEnc
        ? store.meta_capi_status === 'error'
          ? 'not_configured'
          : store.meta_capi_status
        : 'not_configured';

    const nextEventsEnabled = meta_events_enabled
      ? JSON.stringify({ ...DEFAULT_META_EVENTS_ENABLED, ...meta_events_enabled })
      : store.meta_events_enabled_json;

    db.prepare(`
      UPDATE stores
      SET meta_pixel_id = ?, meta_capi_token_enc = ?, meta_pixel_status = ?,
          meta_capi_status = ?, meta_test_event_code = ?, meta_events_enabled_json = ?,
          updated_at = datetime('now')
      WHERE id = ? AND merchant_id = ?
    `).run(
      nextPixelId,
      nextTokenEnc,
      nextPixelStatus,
      nextCapiStatus,
      meta_test_event_code !== undefined
        ? meta_test_event_code?.trim() || null
        : store.meta_test_event_code,
      nextEventsEnabled,
      store.id,
      req.merchant!.id
    );

    const updated = db.prepare('SELECT * FROM stores WHERE id = ?').get(store.id) as StoreRow;
    res.json({ store: toStoreDTO(updated) });
  });

  app.post('/api/stores/:id/meta/test-event', requireAuth, async (req: AuthenticatedRequest, res) => {
    const store = db
      .prepare('SELECT * FROM stores WHERE id = ? AND merchant_id = ?')
      .get(req.params.id, req.merchant!.id) as StoreRow | undefined;
    if (!store) {
      res.status(404).json({ error: 'Store not found.' });
      return;
    }

    const { event_name, test_event_code, value } = req.body as {
      event_name?: MetaEventName;
      test_event_code?: string;
      value?: number;
    };

    const allowed: MetaEventName[] = [
      'PageView',
      'ViewContent',
      'AddToCart',
      'InitiateCheckout',
      'Purchase',
    ];
    const eventName: MetaEventName = allowed.includes(event_name as MetaEventName)
      ? (event_name as MetaEventName)
      : 'Purchase';

    const eventId = `test_${eventName.toLowerCase()}_${crypto.randomUUID()}`;
    const result = await dispatchMetaCapiEvent({
      storeRow: store,
      eventName,
      eventId,
      eventSourceUrl: `https://${store.shopify_domain}/products/test-cod-product`,
      clientIpAddress: req.ip || '103.21.244.0',
      clientUserAgent: req.headers['user-agent'] || 'Mohit-COD-Verifier/1.0',
      productId: 'test_prod_001',
      productTitle: 'Test COD Product',
      orderId: eventName === 'Purchase' ? `TEST-ORD-${Date.now().toString().slice(-5)}` : undefined,
      shopifyOrderId:
        eventName === 'Purchase' ? `test_${Date.now().toString().slice(-8)}` : undefined,
      value: typeof value === 'number' ? value : 999,
      quantity: 1,
      customerName: req.merchant!.name,
      customerPhone: '9876543210',
      city: 'Mumbai',
      state: 'Maharashtra',
      pincode: '400001',
      isTest: true,
      explicitTestCode: test_event_code,
      source: 'capi',
    });

    const updatedStore = db.prepare('SELECT * FROM stores WHERE id = ?').get(store.id) as StoreRow;
    res.json({
      result,
      event_id: eventId,
      store: toStoreDTO(updatedStore),
    });
  });

  app.get('/api/meta/events', requireAuth, (req: AuthenticatedRequest, res) => {
    const merchantId = req.merchant!.id;
    const storeId = req.query.store_id as string | undefined;
    const eventName = req.query.event_name as string | undefined;
    const status = req.query.status as string | undefined;

    const conditions = ['m.merchant_id = ?'];
    const params: unknown[] = [merchantId];

    if (storeId && storeId !== 'all') {
      conditions.push('m.store_id = ?');
      params.push(storeId);
    }
    if (eventName && eventName !== 'all') {
      conditions.push('m.event_name = ?');
      params.push(eventName);
    }
    if (status && status !== 'all') {
      conditions.push('m.status = ?');
      params.push(status);
    }

    const where = conditions.join(' AND ');
    const logs = db
      .prepare(
        `SELECT m.*, s.store_name
         FROM meta_events m
         JOIN stores s ON s.id = m.store_id
         WHERE ${where}
         ORDER BY m.created_at DESC
         LIMIT 150`
      )
      .all(...params) as Array<Record<string, unknown>>;

    const stats = db
      .prepare(
        `SELECT
          COUNT(*) AS total_events,
          SUM(CASE WHEN status = 'sent' THEN 1 ELSE 0 END) AS successful_events,
          SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failed_events,
          SUM(CASE WHEN status = 'demo_simulated' THEN 1 ELSE 0 END) AS demo_events,
          SUM(CASE WHEN event_name = 'Purchase' AND status IN ('sent', 'demo_simulated') THEN 1 ELSE 0 END) AS purchase_events,
          SUM(CASE WHEN dedup_status = 'unique_deduplicated' THEN 1 ELSE 0 END) AS unique_events,
          SUM(CASE WHEN dedup_status = 'duplicate_blocked' THEN 1 ELSE 0 END) AS duplicates_blocked
        FROM meta_events
        WHERE merchant_id = ?`
      )
      .get(merchantId) as Record<string, number | null>;

    res.json({
      events: logs.map((l) => ({
        ...l,
        is_test: Boolean(l.is_test),
        is_demo: Boolean(l.is_demo),
      })),
      stats: {
        total_events: Number(stats.total_events || 0),
        successful_events: Number(stats.successful_events || 0),
        failed_events: Number(stats.failed_events || 0),
        demo_events: Number(stats.demo_events || 0),
        purchase_events: Number(stats.purchase_events || 0),
        unique_events: Number(stats.unique_events || 0),
        duplicates_blocked: Number(stats.duplicates_blocked || 0),
      },
    });
  });

  // =========================================================================
  // PUBLIC STOREFRONT ENDPOINTS (CALLED BY CUSTOM LIQUID SNIPPET & SIMULATOR)
  // =========================================================================
  app.post('/api/cod/events', codEventLimiter, async (req, res) => {
    const body = req.body as {
      store_id?: string;
      event_name?: MetaEventName;
      event_id?: string;
      product_id?: string;
      product_title?: string;
      value?: number;
      quantity?: number;
      fbp?: string;
      fbc?: string;
      event_source_url?: string;
    };

    if (!body.store_id || !body.event_name || !body.event_id) {
      res.status(400).json({ error: 'store_id, event_name, and event_id are required.' });
      return;
    }

    // Purchase can NEVER be triggered via /api/cod/events — only after order creation!
    if (body.event_name === 'Purchase') {
      res.status(403).json({
        error: 'Purchase events can only be fired server-side after Shopify COD order creation.',
      });
      return;
    }

    const allowedPrePurchase: MetaEventName[] = [
      'PageView',
      'ViewContent',
      'AddToCart',
      'InitiateCheckout',
    ];
    if (!allowedPrePurchase.includes(body.event_name)) {
      res.status(400).json({ error: 'Unsupported Meta event name.' });
      return;
    }

    const store = db.prepare('SELECT * FROM stores WHERE id = ?').get(body.store_id) as
      | StoreRow
      | undefined;
    if (!store) {
      res.status(404).json({ error: 'Store not found.' });
      return;
    }

    const originCheck = isOriginAllowedForStore(req, store);
    if (!originCheck.allowed) {
      res.status(403).json({ error: originCheck.reason });
      return;
    }

    const clientIp =
      (req.headers['x-forwarded-for'] as string | undefined)?.split(',')[0]?.trim() ||
      req.ip ||
      undefined;

    const result = await dispatchMetaCapiEvent({
      storeRow: store,
      eventName: body.event_name,
      eventId: body.event_id,
      eventSourceUrl: body.event_source_url,
      clientIpAddress: clientIp,
      clientUserAgent: req.headers['user-agent'],
      fbp: body.fbp,
      fbc: body.fbc,
      productId: body.product_id,
      productTitle: body.product_title,
      value: body.value,
      quantity: body.quantity,
      source: 'pixel+capi',
    });

    res.json({ ok: result.ok, dedup_status: result.dedupStatus, status: result.status });
  });

  const inFlightCodSubmissions = new Map<
    string,
    Promise<{
      statusCode: number;
      body: Record<string, unknown>;
    }>
  >();

  app.post('/api/cod/submit', codSubmitLimiter, async (req, res) => {
    const body = req.body as {
      store_id?: string;
      idempotency_key?: string;
      purchase_event_id?: string;
      customer_name?: string;
      customer_phone?: string;
      delivery_address?: string;
      pincode?: string;
      city?: string;
      state?: string;
      product_id?: string;
      product_title?: string;
      variant_id?: string;
      variant_title?: string;
      product_image?: string;
      unit_price?: number;
      quantity?: number;
      total_amount?: number;
      fbp?: string;
      fbc?: string;
      event_source_url?: string;
    };

    const storeId = (body.store_id || '').trim();
    if (!storeId) {
      res.status(400).json({ error: 'store_id is required.', order_created: false });
      return;
    }

    const store = db.prepare('SELECT * FROM stores WHERE id = ?').get(storeId) as
      | StoreRow
      | undefined;
    if (!store) {
      res.status(404).json({ error: 'Connected store not found.', order_created: false });
      return;
    }

    const originCheck = isOriginAllowedForStore(req, store);
    if (!originCheck.allowed) {
      res.status(403).json({ error: originCheck.reason, order_created: false });
      return;
    }

    // Validate required fields against store's form config
    const formCfgRow = db
      .prepare('SELECT fields_json FROM form_configs WHERE store_id = ?')
      .get(store.id) as { fields_json: string } | undefined;
    const fields = formCfgRow
      ? (JSON.parse(formCfgRow.fields_json) as FormConfig['fields'])
      : defaultFormConfig(store.id).fields;
    const reqMap = new Map(fields.map((f) => [f.key, f]));

    const customerName = (body.customer_name || '').trim();
    const rawDigits = (body.customer_phone || '').replace(/\D/g, '');
    const customerPhone = rawDigits.length >= 10 ? rawDigits.slice(-10) : rawDigits;
    const deliveryAddress = (body.delivery_address || '').trim();
    const pincode = (body.pincode || '').trim();
    const city = (body.city || '').trim();
    const stateName = (body.state || '').trim();

    if (reqMap.get('full_name')?.required !== false && customerName.length < 2) {
      res.status(400).json({ error: 'Please enter a valid full name.', order_created: false });
      return;
    }
    if (!/^[6-9]\d{9}$/.test(customerPhone)) {
      res.status(400).json({
        error: 'Please enter a valid 10-digit Indian mobile number starting with 6–9.',
        order_created: false,
      });
      return;
    }
    if (reqMap.get('address')?.required !== false && deliveryAddress.length < 5) {
      res.status(400).json({
        error: 'Please enter a complete delivery address.',
        order_created: false,
      });
      return;
    }
    if (
      (reqMap.get('pincode')?.required !== false || pincode.length > 0) &&
      !/^[1-9]\d{5}$/.test(pincode)
    ) {
      res.status(400).json({
        error: 'Please enter a valid 6-digit Indian PIN code.',
        order_created: false,
      });
      return;
    }
    if (reqMap.get('city')?.required !== false && city.length < 2) {
      res.status(400).json({ error: 'Please enter your city.', order_created: false });
      return;
    }
    if (reqMap.get('state')?.required !== false && stateName.length < 2) {
      res.status(400).json({ error: 'Please select your state.', order_created: false });
      return;
    }

    const quantity = Math.floor(Number(body.quantity || 0));
    if (!Number.isFinite(quantity) || quantity < 1 || quantity > 20) {
      res.status(400).json({ error: 'Quantity must be between 1 and 20.', order_created: false });
      return;
    }

    const unitPrice = Number(body.unit_price);
    if (!Number.isFinite(unitPrice) || unitPrice <= 0) {
      res.status(400).json({ error: 'Invalid product unit price.', order_created: false });
      return;
    }

    const productId = String(body.product_id || '').trim();
    const variantId = String(body.variant_id || '').trim();
    if (!productId || !variantId) {
      res.status(400).json({
        error: 'product_id and variant_id are required for COD order creation.',
        order_created: false,
      });
      return;
    }

    const productTitle = String(body.product_title || 'Shopify Product').trim();
    const variantTitle = String(body.variant_title || 'Default Title').trim();
    const totalAmount = Number((unitPrice * quantity).toFixed(2));

    if (body.total_amount !== undefined) {
      const sentTotal = Number(body.total_amount);
      if (!Number.isFinite(sentTotal) || Math.abs(sentTotal - totalAmount) > 1) {
        res.status(400).json({
          error: 'Calculated order total does not match item price × quantity.',
          order_created: false,
        });
        return;
      }
    }

    // Idempotency key duplicate guard (prevents double-clicks / retries)
    const idempotencyKey = (
      body.idempotency_key ||
      (req.headers['x-idempotency-key'] as string | undefined) ||
      ''
    ).trim();

    if (idempotencyKey) {
      const existingIdem = db
        .prepare('SELECT order_id FROM idempotency_keys WHERE store_id = ? AND idempotency_key = ?')
        .get(store.id, idempotencyKey) as { order_id: string } | undefined;

      if (existingIdem) {
        const existingOrder = db
          .prepare('SELECT * FROM orders WHERE id = ?')
          .get(existingIdem.order_id) as OrderRow | undefined;
        if (existingOrder) {
          res.status(200).json({
            order_created: true,
            duplicate_prevented: true,
            order: { ...existingOrder, is_demo: Boolean(existingOrder.is_demo) },
          });
          return;
        }
      }
    }

    const inFlightKey = idempotencyKey ? `${store.id}:${idempotencyKey}` : '';
    if (inFlightKey && inFlightCodSubmissions.has(inFlightKey)) {
      const sharedOutcome = await inFlightCodSubmissions.get(inFlightKey)!;
      res.status(sharedOutcome.statusCode).json(sharedOutcome.body);
      return;
    }

    // Recent identical phone + product duplicate submission guard (within 30 seconds)
    const recentDup = db
      .prepare(
        `SELECT id FROM orders
         WHERE store_id = ? AND customer_phone = ? AND product_id = ?
           AND created_at >= datetime('now', '-30 seconds')
         LIMIT 1`
      )
      .get(store.id, customerPhone, productId) as { id: string } | undefined;

    if (recentDup) {
      res.status(409).json({
        order_created: false,
        error:
          'A COD order for this product and phone number was just submitted. Please wait 30 seconds before placing another order.',
      });
      return;
    }

    const executeSubmission = async (): Promise<{
      statusCode: number;
      body: Record<string, unknown>;
    }> => {
      const orderId = `ord_${crypto.randomUUID()}`;
      const orderNumber = `MCOD-${Date.now().toString().slice(-6)}${crypto.randomInt(10, 99)}`;
      const purchaseEventId = (body.purchase_event_id || `pur_${crypto.randomUUID()}`).trim();

      // Step 1: Create actual COD order in Shopify Admin API (or simulated in Demo Mode)
      const shopifyRes = await createShopifyCodOrder(store, {
        customerName,
        customerPhone,
        deliveryAddress,
        pincode,
        city,
        state: stateName,
        productId,
        productTitle,
        variantId,
        variantTitle,
        unitPrice,
        quantity,
        orderNumber,
        sourceUrl: body.event_source_url,
      });

      if (!shopifyRes.ok) {
        return {
          statusCode: 502,
          body: {
            order_created: false,
            error: shopifyRes.error || 'Failed creating COD order in Shopify Admin.',
          },
        };
      }

      // Step 2: Persist order & idempotency key in SQLite
      const insertTx = db.transaction(() => {
        db.prepare(`
          INSERT INTO orders (
            id, merchant_id, store_id, order_number, shopify_order_id, shopify_order_name,
            customer_name, customer_phone, delivery_address, pincode, city, state,
            product_id, product_title, variant_id, variant_title, product_image,
            unit_price, quantity, total_amount, currency, status, payment_method,
            financial_status, is_demo, source_url, purchase_event_id, shopify_sync_status
          ) VALUES (
            ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'INR',
            'pending', 'Cash on Delivery', 'pending', ?, ?, ?, ?
          )
        `).run(
          orderId,
          store.merchant_id,
          store.id,
          orderNumber,
          shopifyRes.shopifyOrderId,
          shopifyRes.shopifyOrderName || orderNumber,
          customerName,
          customerPhone,
          deliveryAddress,
          pincode,
          city,
          stateName,
          productId,
          productTitle,
          variantId,
          variantTitle,
          body.product_image || null,
          unitPrice,
          quantity,
          totalAmount,
          store.demo_mode === 1 ? 1 : 0,
          body.event_source_url || null,
          purchaseEventId,
          shopifyRes.simulated ? 'demo_simulated' : 'synced'
        );

        if (idempotencyKey) {
          db.prepare(
            'INSERT OR IGNORE INTO idempotency_keys (idempotency_key, store_id, order_id) VALUES (?, ?, ?)'
          ).run(idempotencyKey, store.id, orderId);
        }
      });
      insertTx();

      // Step 3: ONLY AFTER Shopify COD order is successfully created, fire Meta Purchase CAPI
      const clientIp =
        (req.headers['x-forwarded-for'] as string | undefined)?.split(',')[0]?.trim() ||
        req.ip ||
        undefined;

      const metaRes = await dispatchMetaCapiEvent({
        storeRow: store,
        eventName: 'Purchase',
        eventId: purchaseEventId,
        eventSourceUrl: body.event_source_url,
        clientIpAddress: clientIp,
        clientUserAgent: req.headers['user-agent'],
        fbp: body.fbp,
        fbc: body.fbc,
        productId,
        productTitle,
        orderId,
        shopifyOrderId: shopifyRes.shopifyOrderId || orderNumber,
        value: totalAmount,
        quantity,
        customerName,
        customerPhone,
        city,
        state: stateName,
        pincode,
        source: 'pixel+capi',
      });

      const savedOrder = db
        .prepare(
          `SELECT o.*, s.store_name, s.shopify_domain
           FROM orders o JOIN stores s ON s.id = o.store_id
           WHERE o.id = ?`
        )
        .get(orderId) as OrderRow;

      return {
        statusCode: 201,
        body: {
          order_created: true,
          order: { ...savedOrder, is_demo: Boolean(savedOrder.is_demo) },
          meta_purchase: {
            event_id: purchaseEventId,
            status: metaRes.status,
            dedup_status: metaRes.dedupStatus,
          },
        },
      };
    };

    const promise = executeSubmission();
    if (inFlightKey) {
      inFlightCodSubmissions.set(inFlightKey, promise);
    }

    try {
      const outcome = await promise;
      res.status(outcome.statusCode).json(outcome.body);
    } finally {
      if (inFlightKey) {
        inFlightCodSubmissions.delete(inFlightKey);
      }
    }
  });

  // =========================================================================
  // ORDER MANAGEMENT & CSV EXPORT
  // =========================================================================
  app.get('/api/orders', requireAuth, (req: AuthenticatedRequest, res) => {
    const merchantId = req.merchant!.id;
    const search = (req.query.search as string)?.trim();
    const storeId = req.query.store_id as string | undefined;
    const status = req.query.status as string | undefined;
    const mode = req.query.mode as string | undefined;
    const dateFrom = req.query.date_from as string | undefined;
    const dateTo = req.query.date_to as string | undefined;

    const conditions = ['o.merchant_id = ?'];
    const params: unknown[] = [merchantId];

    if (storeId && storeId !== 'all') {
      conditions.push('o.store_id = ?');
      params.push(storeId);
    }
    if (status && status !== 'all') {
      conditions.push('o.status = ?');
      params.push(status);
    }
    if (mode === 'live') {
      conditions.push('o.is_demo = 0');
    } else if (mode === 'demo') {
      conditions.push('o.is_demo = 1');
    }
    if (dateFrom) {
      conditions.push('date(o.created_at) >= date(?)');
      params.push(dateFrom);
    }
    if (dateTo) {
      conditions.push('date(o.created_at) <= date(?)');
      params.push(dateTo);
    }
    if (search) {
      conditions.push(
        '(o.order_number LIKE ? OR o.shopify_order_name LIKE ? OR o.customer_name LIKE ? OR o.customer_phone LIKE ? OR o.product_title LIKE ? OR o.pincode LIKE ?)'
      );
      const q = `%${search}%`;
      params.push(q, q, q, q, q, q);
    }

    const rows = db
      .prepare(
        `SELECT o.*, s.store_name, s.shopify_domain
         FROM orders o
         JOIN stores s ON s.id = o.store_id
         WHERE ${conditions.join(' AND ')}
         ORDER BY o.created_at DESC
         LIMIT 500`
      )
      .all(...params) as OrderRow[];

    res.json({
      orders: rows.map((r) => ({ ...r, is_demo: Boolean(r.is_demo) })),
    });
  });

  app.patch('/api/orders/:id/status', requireAuth, async (req: AuthenticatedRequest, res) => {
    const order = db
      .prepare('SELECT * FROM orders WHERE id = ? AND merchant_id = ?')
      .get(req.params.id, req.merchant!.id) as OrderRow | undefined;

    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }

    const newStatus = req.body.status as OrderStatus;
    const valid: OrderStatus[] = ['pending', 'confirmed', 'delivered', 'cancelled'];
    if (!valid.includes(newStatus)) {
      res.status(400).json({ error: 'Invalid order status.' });
      return;
    }

    const store = db.prepare('SELECT * FROM stores WHERE id = ?').get(order.store_id) as StoreRow;
    let syncStatus = order.shopify_sync_status;
    let syncError: string | null = null;

    if (order.shopify_order_id && store) {
      const syncRes = await syncShopifyOrderStatusToAdmin({
        storeRow: store,
        shopifyOrderId: order.shopify_order_id,
        newStatus,
      });
      if (!syncRes.ok) {
        syncStatus = 'failed';
        syncError = syncRes.error || 'Failed syncing status to Shopify.';
      } else {
        syncStatus = store.demo_mode === 1 ? 'demo_simulated' : 'synced';
      }
    }

    const nextFinancialStatus = newStatus === 'delivered' ? 'paid' : order.financial_status;

    db.prepare(`
      UPDATE orders
      SET status = ?, financial_status = ?, shopify_sync_status = ?, shopify_sync_error = ?, updated_at = datetime('now')
      WHERE id = ? AND merchant_id = ?
    `).run(newStatus, nextFinancialStatus, syncStatus, syncError, order.id, req.merchant!.id);

    const updated = db
      .prepare(
        `SELECT o.*, s.store_name, s.shopify_domain
         FROM orders o JOIN stores s ON s.id = o.store_id
         WHERE o.id = ?`
      )
      .get(order.id) as OrderRow;

    res.json({
      order: { ...updated, is_demo: Boolean(updated.is_demo) },
      sync_warning: syncError,
    });
  });

  app.get('/api/orders/export/csv', requireAuth, (req: AuthenticatedRequest, res) => {
    const merchantId = req.merchant!.id;
    const mode = req.query.mode as string | undefined;
    const modeSql =
      mode === 'live' ? 'AND o.is_demo = 0' : mode === 'demo' ? 'AND o.is_demo = 1' : '';

    const rows = db
      .prepare(
        `SELECT o.*, s.store_name
         FROM orders o JOIN stores s ON s.id = o.store_id
         WHERE o.merchant_id = ? ${modeSql}
         ORDER BY o.created_at DESC`
      )
      .all(merchantId) as Array<OrderRow & { store_name: string }>;

    const header = [
      'Order Number',
      'Shopify Order',
      'Mode',
      'Store',
      'Customer Name',
      'Phone',
      'Address',
      'City',
      'State',
      'PIN Code',
      'Product',
      'Variant',
      'Quantity',
      'Total INR',
      'Status',
      'Created At',
    ];

    const esc = (v: unknown) => {
      const s = String(v ?? '');
      return `"${s.replace(/"/g, '""')}"`;
    };

    const lines = [
      header.join(','),
      ...rows.map((r) =>
        [
          r.order_number,
          r.shopify_order_name || r.shopify_order_id || '',
          r.is_demo ? 'Demo' : 'Live',
          r.store_name,
          r.customer_name,
          r.customer_phone,
          r.delivery_address,
          r.city,
          r.state,
          r.pincode,
          r.product_title,
          r.variant_title,
          r.quantity,
          r.total_amount,
          r.status,
          r.created_at,
        ]
          .map(esc)
          .join(',')
      ),
    ];

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="mohit-cod-orders.csv"');
    res.send(lines.join('\n'));
  });

  // =========================================================================
  // ANALYTICS ENDPOINT (REAL AGGREGATES FROM SQLITE)
  // =========================================================================
  app.get('/api/analytics', requireAuth, (req: AuthenticatedRequest, res) => {
    const merchantId = req.merchant!.id;
    const mode = (req.query.mode as string) || 'all';
    const modeSql =
      mode === 'live' ? 'AND o.is_demo = 0' : mode === 'demo' ? 'AND o.is_demo = 1' : '';
    const metaModeSql =
      mode === 'live' ? 'AND is_demo = 0' : mode === 'demo' ? 'AND is_demo = 1' : '';

    const dailyOrders = db
      .prepare(
        `SELECT
          date(o.created_at) AS day,
          COUNT(*) AS created_count,
          SUM(CASE WHEN o.status IN ('confirmed', 'delivered') THEN 1 ELSE 0 END) AS confirmed_count,
          SUM(CASE WHEN o.status = 'delivered' THEN 1 ELSE 0 END) AS delivered_count,
          COALESCE(SUM(CASE WHEN o.status != 'cancelled' THEN o.total_amount ELSE 0 END), 0) AS revenue
        FROM orders o
        WHERE o.merchant_id = ? ${modeSql}
          AND o.created_at >= datetime('now', '-14 days')
        GROUP BY date(o.created_at)
        ORDER BY day ASC`
      )
      .all(merchantId);

    const monthlyRevenue = db
      .prepare(
        `SELECT
          strftime('%Y-%m', o.created_at) AS month,
          COUNT(*) AS orders_count,
          COALESCE(SUM(CASE WHEN o.status != 'cancelled' THEN o.total_amount ELSE 0 END), 0) AS revenue,
          COALESCE(SUM(CASE WHEN o.status = 'delivered' THEN o.total_amount ELSE 0 END), 0) AS delivered_revenue
        FROM orders o
        WHERE o.merchant_id = ? ${modeSql}
        GROUP BY strftime('%Y-%m', o.created_at)
        ORDER BY month ASC
        LIMIT 12`
      )
      .all(merchantId);

    const statusBreakdown = db
      .prepare(
        `SELECT
          COUNT(*) AS total_created,
          SUM(CASE WHEN o.status = 'pending' THEN 1 ELSE 0 END) AS pending,
          SUM(CASE WHEN o.status = 'confirmed' THEN 1 ELSE 0 END) AS confirmed,
          SUM(CASE WHEN o.status = 'delivered' THEN 1 ELSE 0 END) AS delivered,
          SUM(CASE WHEN o.status = 'cancelled' THEN 1 ELSE 0 END) AS cancelled
        FROM orders o
        WHERE o.merchant_id = ? ${modeSql}`
      )
      .get(merchantId) as Record<string, number | null>;

    const storePerformance = db
      .prepare(
        `SELECT
          s.id AS store_id,
          s.store_name,
          s.shopify_domain,
          s.demo_mode,
          COUNT(o.id) AS total_created,
          SUM(CASE WHEN o.status = 'confirmed' THEN 1 ELSE 0 END) AS confirmed,
          SUM(CASE WHEN o.status = 'delivered' THEN 1 ELSE 0 END) AS delivered,
          SUM(CASE WHEN o.status = 'cancelled' THEN 1 ELSE 0 END) AS cancelled,
          COALESCE(SUM(CASE WHEN o.status != 'cancelled' THEN o.total_amount ELSE 0 END), 0) AS revenue
        FROM stores s
        LEFT JOIN orders o ON o.store_id = s.id ${modeSql}
        WHERE s.merchant_id = ?
        GROUP BY s.id
        ORDER BY revenue DESC`
      )
      .all(merchantId);

    const metaPerformance = db
      .prepare(
        `SELECT
          event_name,
          COUNT(*) AS total,
          SUM(CASE WHEN status = 'sent' THEN 1 ELSE 0 END) AS sent,
          SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failed,
          SUM(CASE WHEN status = 'demo_simulated' THEN 1 ELSE 0 END) AS simulated
        FROM meta_events
        WHERE merchant_id = ? ${metaModeSql}
        GROUP BY event_name`
      )
      .all(merchantId);

    res.json({
      daily_orders: dailyOrders,
      monthly_revenue: monthlyRevenue,
      status_breakdown: {
        total_created: Number(statusBreakdown.total_created || 0),
        pending: Number(statusBreakdown.pending || 0),
        confirmed: Number(statusBreakdown.confirmed || 0),
        delivered: Number(statusBreakdown.delivered || 0),
        cancelled: Number(statusBreakdown.cancelled || 0),
      },
      store_performance: storePerformance,
      meta_performance: metaPerformance,
    });
  });

  // =========================================================================
  // VITE DEV MIDDLEWARE OR PRODUCTION STATIC ASSETS
  // =========================================================================
  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Mohit COD server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed starting Mohit COD server:', err);
  process.exit(1);
});
