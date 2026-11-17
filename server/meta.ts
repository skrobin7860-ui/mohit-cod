import crypto from 'crypto';
import { db } from './db';
import { decryptToken, normalizeAndHashIndianPhone, sha256Meta } from './crypto';
import type { MetaEventsEnabled } from '../src/types';

export type MetaEventName =
  | 'PageView'
  | 'ViewContent'
  | 'AddToCart'
  | 'InitiateCheckout'
  | 'Purchase';

export interface DispatchMetaEventInput {
  storeRow: {
    id: string;
    merchant_id: string;
    meta_pixel_id: string | null;
    meta_capi_token_enc: string | null;
    meta_test_event_code: string | null;
    meta_events_enabled_json: string;
    demo_mode: number;
  };
  eventName: MetaEventName;
  eventId: string;
  eventSourceUrl?: string;
  clientIpAddress?: string;
  clientUserAgent?: string;
  fbp?: string;
  fbc?: string;
  productId?: string;
  productTitle?: string;
  orderId?: string | null;
  shopifyOrderId?: string | null;
  value?: number;
  quantity?: number;
  customerName?: string;
  customerPhone?: string;
  city?: string;
  state?: string;
  pincode?: string;
  isTest?: boolean;
  explicitTestCode?: string;
  source?: 'capi' | 'pixel+capi';
}

export interface DispatchMetaEventResult {
  ok: boolean;
  dedupStatus: 'unique_deduplicated' | 'duplicate_blocked' | 'test_event';
  status: 'sent' | 'failed' | 'demo_simulated';
  httpStatus: number | null;
  fbtraceId: string | null;
  responseSummary: string;
  logId?: string;
}

function splitName(fullName?: string): { fn?: string; ln?: string } {
  if (!fullName || !fullName.trim()) return {};
  const parts = fullName.trim().split(/\s+/);
  return {
    fn: parts[0],
    ln: parts.length > 1 ? parts.slice(1).join(' ') : undefined,
  };
}

export async function dispatchMetaCapiEvent(
  input: DispatchMetaEventInput
): Promise<DispatchMetaEventResult> {
  const { storeRow, eventName, eventId } = input;

  // Check if this event type is enabled
  let enabledMap: MetaEventsEnabled = {
    PageView: true,
    ViewContent: true,
    AddToCart: true,
    InitiateCheckout: true,
    Purchase: true,
  };
  try {
    enabledMap = { ...enabledMap, ...JSON.parse(storeRow.meta_events_enabled_json) };
  } catch {
    // fallback to defaults
  }

  if (!input.isTest && enabledMap[eventName] === false) {
    return {
      ok: true,
      dedupStatus: 'unique_deduplicated',
      status: 'demo_simulated',
      httpStatus: null,
      fbtraceId: null,
      responseSummary: `${eventName} event tracking is disabled for this store.`,
    };
  }

  // Strict deduplication check (unless it's a manual test run with a new eventId)
  const existing = db
    .prepare('SELECT id FROM meta_events WHERE store_id = ? AND event_name = ? AND event_id = ?')
    .get(storeRow.id, eventName, eventId) as { id: string } | undefined;

  if (existing) {
    return {
      ok: false,
      dedupStatus: 'duplicate_blocked',
      status: 'failed',
      httpStatus: 409,
      fbtraceId: null,
      responseSummary: `Duplicate ${eventName} blocked for event_id=${eventId}.`,
    };
  }

  // Also prevent duplicate Purchase per order_id
  if (eventName === 'Purchase' && input.orderId && !input.isTest) {
    const existingPurchase = db
      .prepare(
        "SELECT id FROM meta_events WHERE store_id = ? AND order_id = ? AND event_name = 'Purchase' AND status = 'sent'"
      )
      .get(storeRow.id, input.orderId) as { id: string } | undefined;

    if (existingPurchase) {
      return {
        ok: false,
        dedupStatus: 'duplicate_blocked',
        status: 'failed',
        httpStatus: 409,
        fbtraceId: null,
        responseSummary: `Duplicate Purchase prevented for order_id=${input.orderId}.`,
      };
    }
  }

  const pixelId = storeRow.meta_pixel_id?.trim();
  const capiToken = decryptToken(storeRow.meta_capi_token_enc);
  const logId = `mev_${crypto.randomUUID()}`;
  const dedupStatus: 'unique_deduplicated' | 'test_event' = input.isTest
    ? 'test_event'
    : 'unique_deduplicated';

  // If store is in demo mode AND has no real Meta credentials configured, record simulated demo log
  if (storeRow.demo_mode === 1 && (!pixelId || !capiToken) && !input.isTest) {
    const summary = `Demo mode simulation (${eventName}) — configure Pixel ID & CAPI Token to dispatch live to Meta Graph API.`;
    db.prepare(`
      INSERT INTO meta_events (
        id, merchant_id, store_id, order_id, shopify_order_id, event_name, event_id,
        source, status, dedup_status, http_status, fbtrace_id, response_summary,
        event_value, currency, is_test, is_demo, event_source_url
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'INR', ?, ?, ?)
    `).run(
      logId,
      storeRow.merchant_id,
      storeRow.id,
      input.orderId || null,
      input.shopifyOrderId || null,
      eventName,
      eventId,
      input.source || 'pixel+capi',
      'demo_simulated',
      dedupStatus,
      null,
      null,
      summary,
      input.value ?? null,
      input.isTest ? 1 : 0,
      storeRow.demo_mode === 1 ? 1 : 0,
      input.eventSourceUrl || null
    );

    return {
      ok: true,
      dedupStatus,
      status: 'demo_simulated',
      httpStatus: null,
      fbtraceId: null,
      responseSummary: summary,
      logId,
    };
  }

  if (!pixelId || !capiToken) {
    const summary = !pixelId
      ? 'Meta Pixel ID is not configured.'
      : 'Meta Conversions API access token is not configured.';
    db.prepare(`
      INSERT INTO meta_events (
        id, merchant_id, store_id, order_id, shopify_order_id, event_name, event_id,
        source, status, dedup_status, http_status, fbtrace_id, response_summary,
        event_value, currency, is_test, is_demo, event_source_url
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'failed', ?, NULL, NULL, ?, ?, 'INR', ?, ?, ?)
    `).run(
      logId,
      storeRow.merchant_id,
      storeRow.id,
      input.orderId || null,
      input.shopifyOrderId || null,
      eventName,
      eventId,
      input.source || 'capi',
      dedupStatus,
      summary,
      input.value ?? null,
      input.isTest ? 1 : 0,
      storeRow.demo_mode === 1 ? 1 : 0,
      input.eventSourceUrl || null
    );

    return {
      ok: false,
      dedupStatus,
      status: 'failed',
      httpStatus: null,
      fbtraceId: null,
      responseSummary: summary,
      logId,
    };
  }

  const { fn, ln } = splitName(input.customerName);
  const hashedPhone = normalizeAndHashIndianPhone(input.customerPhone);

  const userData: Record<string, unknown> = {
    country: [sha256Meta('in')],
  };
  if (hashedPhone) userData.ph = [hashedPhone];
  if (fn) userData.fn = [sha256Meta(fn)];
  if (ln) userData.ln = [sha256Meta(ln)];
  if (input.city) userData.ct = [sha256Meta(input.city.replace(/\s+/g, ''))];
  if (input.state) userData.st = [sha256Meta(input.state.replace(/\s+/g, ''))];
  if (input.pincode) userData.zp = [sha256Meta(input.pincode.trim())];
  if (input.clientIpAddress) userData.client_ip_address = input.clientIpAddress;
  if (input.clientUserAgent) userData.client_user_agent = input.clientUserAgent;
  if (input.fbp) userData.fbp = input.fbp;
  if (input.fbc) userData.fbc = input.fbc;

  const customData: Record<string, unknown> = {
    currency: 'INR',
  };
  if (typeof input.value === 'number' && !Number.isNaN(input.value)) {
    customData.value = Number(input.value.toFixed(2));
  }
  if (input.productId) {
    customData.content_ids = [String(input.productId)];
    customData.content_type = 'product';
  }
  if (input.productTitle) {
    customData.content_name = input.productTitle;
  }
  if (typeof input.quantity === 'number') {
    customData.num_items = input.quantity;
  }
  if (input.shopifyOrderId || input.orderId) {
    customData.order_id = input.shopifyOrderId || input.orderId;
  }

  const eventPayload: Record<string, unknown> = {
    event_name: eventName,
    event_time: Math.floor(Date.now() / 1000),
    event_id: eventId,
    action_source: 'website',
    user_data: userData,
    custom_data: customData,
  };
  if (input.eventSourceUrl) {
    eventPayload.event_source_url = input.eventSourceUrl;
  }

  const graphBody: Record<string, unknown> = {
    data: [eventPayload],
  };

  const testCode = input.explicitTestCode?.trim() || storeRow.meta_test_event_code?.trim();
  if (input.isTest && testCode) {
    graphBody.test_event_code = testCode;
  }

  let status: 'sent' | 'failed' = 'failed';
  let httpStatus: number | null = null;
  let fbtraceId: string | null = null;
  let responseSummary = '';

  try {
    const res = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(pixelId)}/events?access_token=${encodeURIComponent(capiToken)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(graphBody),
        signal: AbortSignal.timeout(12000),
      }
    );

    httpStatus = res.status;
    const json = (await res.json().catch(() => ({}))) as {
      events_received?: number;
      fbtrace_id?: string;
      error?: { message?: string; code?: number; fbtrace_id?: string };
    };

    fbtraceId = json.fbtrace_id || json.error?.fbtrace_id || null;

    if (res.ok && (json.events_received ?? 0) >= 1) {
      status = 'sent';
      responseSummary = `Meta CAPI accepted ${json.events_received} ${eventName} event(s).${testCode && input.isTest ? ` Test code: ${testCode}.` : ''}`;
      db.prepare(
        "UPDATE stores SET meta_capi_status = 'connected', updated_at = datetime('now') WHERE id = ?"
      ).run(storeRow.id);
    } else {
      status = 'failed';
      responseSummary =
        json.error?.message || `Meta Graph API returned HTTP ${res.status}`;
      db.prepare(
        "UPDATE stores SET meta_capi_status = 'error', updated_at = datetime('now') WHERE id = ?"
      ).run(storeRow.id);
    }
  } catch (err) {
    status = 'failed';
    responseSummary = err instanceof Error ? err.message : 'Network error calling Meta Graph API.';
  }

  db.prepare(`
    INSERT INTO meta_events (
      id, merchant_id, store_id, order_id, shopify_order_id, event_name, event_id,
      source, status, dedup_status, http_status, fbtrace_id, response_summary,
      event_value, currency, is_test, is_demo, event_source_url
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'INR', ?, ?, ?)
  `).run(
    logId,
    storeRow.merchant_id,
    storeRow.id,
    input.orderId || null,
    input.shopifyOrderId || null,
    eventName,
    eventId,
    input.source || 'pixel+capi',
    status,
    dedupStatus,
    httpStatus,
    fbtraceId,
    responseSummary,
    input.value ?? null,
    input.isTest ? 1 : 0,
    storeRow.demo_mode === 1 ? 1 : 0,
    input.eventSourceUrl || null
  );

  return {
    ok: status === 'sent',
    dedupStatus,
    status,
    httpStatus,
    fbtraceId,
    responseSummary,
    logId,
  };
}
