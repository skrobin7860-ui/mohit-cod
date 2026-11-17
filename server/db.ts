import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';
import type { FormConfig, FormFieldConfig, MetaEventsEnabled } from '../src/types';

const DATA_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'mohit-cod.db');
export const db = new Database(DB_PATH);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS merchants (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    business_name TEXT NOT NULL,
    public_api_url TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS stores (
    id TEXT PRIMARY KEY,
    merchant_id TEXT NOT NULL,
    store_name TEXT NOT NULL,
    shopify_domain TEXT NOT NULL,
    custom_domain TEXT,
    api_version TEXT NOT NULL DEFAULT '2025-01',
    shopify_client_id TEXT,
    shopify_client_secret_enc TEXT,
    shopify_access_token_enc TEXT,
    shopify_token_expires_at TEXT,
    connection_status TEXT NOT NULL DEFAULT 'disconnected',
    last_tested_at TEXT,
    last_error TEXT,
    granted_scopes_json TEXT NOT NULL DEFAULT '[]',
    demo_mode INTEGER NOT NULL DEFAULT 0,
    meta_pixel_id TEXT,
    meta_capi_token_enc TEXT,
    meta_pixel_status TEXT NOT NULL DEFAULT 'not_configured',
    meta_capi_status TEXT NOT NULL DEFAULT 'not_configured',
    meta_test_event_code TEXT,
    meta_events_enabled_json TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (merchant_id) REFERENCES merchants(id) ON DELETE CASCADE,
    UNIQUE(merchant_id, shopify_domain)
  );

  CREATE TABLE IF NOT EXISTS form_configs (
    store_id TEXT PRIMARY KEY,
    heading TEXT NOT NULL,
    subheading TEXT NOT NULL,
    button_text TEXT NOT NULL,
    button_color TEXT NOT NULL,
    accent_color TEXT NOT NULL,
    layout TEXT NOT NULL DEFAULT 'stacked',
    show_product_card INTEGER NOT NULL DEFAULT 1,
    show_order_summary INTEGER NOT NULL DEFAULT 1,
    success_title TEXT NOT NULL,
    success_message TEXT NOT NULL,
    fields_json TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS orders (
    id TEXT PRIMARY KEY,
    merchant_id TEXT NOT NULL,
    store_id TEXT NOT NULL,
    order_number TEXT NOT NULL,
    shopify_order_id TEXT,
    shopify_order_name TEXT,
    customer_name TEXT NOT NULL,
    customer_phone TEXT NOT NULL,
    delivery_address TEXT NOT NULL,
    pincode TEXT NOT NULL,
    city TEXT NOT NULL,
    state TEXT NOT NULL,
    product_id TEXT NOT NULL,
    product_title TEXT NOT NULL,
    variant_id TEXT NOT NULL,
    variant_title TEXT NOT NULL,
    product_image TEXT,
    unit_price REAL NOT NULL,
    quantity INTEGER NOT NULL,
    total_amount REAL NOT NULL,
    currency TEXT NOT NULL DEFAULT 'INR',
    status TEXT NOT NULL DEFAULT 'pending',
    payment_method TEXT NOT NULL DEFAULT 'Cash on Delivery',
    financial_status TEXT NOT NULL DEFAULT 'pending',
    is_demo INTEGER NOT NULL DEFAULT 0,
    source_url TEXT,
    purchase_event_id TEXT,
    shopify_sync_status TEXT NOT NULL DEFAULT 'synced',
    shopify_sync_error TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (merchant_id) REFERENCES merchants(id) ON DELETE CASCADE,
    FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_orders_merchant_created ON orders(merchant_id, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_orders_store ON orders(store_id);
  CREATE INDEX IF NOT EXISTS idx_orders_phone_product ON orders(store_id, customer_phone, product_id, created_at);

  CREATE TABLE IF NOT EXISTS idempotency_keys (
    idempotency_key TEXT NOT NULL,
    store_id TEXT NOT NULL,
    order_id TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (store_id, idempotency_key),
    FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS meta_events (
    id TEXT PRIMARY KEY,
    merchant_id TEXT NOT NULL,
    store_id TEXT NOT NULL,
    order_id TEXT,
    shopify_order_id TEXT,
    event_name TEXT NOT NULL,
    event_id TEXT NOT NULL,
    source TEXT NOT NULL DEFAULT 'capi',
    status TEXT NOT NULL,
    dedup_status TEXT NOT NULL,
    http_status INTEGER,
    fbtrace_id TEXT,
    response_summary TEXT NOT NULL,
    event_value REAL,
    currency TEXT NOT NULL DEFAULT 'INR',
    is_test INTEGER NOT NULL DEFAULT 0,
    is_demo INTEGER NOT NULL DEFAULT 0,
    event_source_url TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (merchant_id) REFERENCES merchants(id) ON DELETE CASCADE,
    FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE CASCADE
  );

  CREATE UNIQUE INDEX IF NOT EXISTS idx_meta_events_dedup
    ON meta_events(store_id, event_name, event_id);
  CREATE INDEX IF NOT EXISTS idx_meta_events_merchant_created
    ON meta_events(merchant_id, created_at DESC);
`);

// Safe migrations for existing databases created prior to Client Credentials Grant update
const storeColumns = db.prepare('PRAGMA table_info(stores)').all() as Array<{ name: string }>;
const storeColNames = new Set(storeColumns.map((c) => c.name));
if (!storeColNames.has('shopify_client_id')) {
  db.exec('ALTER TABLE stores ADD COLUMN shopify_client_id TEXT;');
}
if (!storeColNames.has('shopify_client_secret_enc')) {
  db.exec('ALTER TABLE stores ADD COLUMN shopify_client_secret_enc TEXT;');
}
if (!storeColNames.has('shopify_token_expires_at')) {
  db.exec('ALTER TABLE stores ADD COLUMN shopify_token_expires_at TEXT;');
}

const merchantColumns = db
  .prepare('PRAGMA table_info(merchants)')
  .all() as Array<{ name: string }>;
const merchantColNames = new Set(merchantColumns.map((c) => c.name));
if (!merchantColNames.has('public_api_url')) {
  db.exec('ALTER TABLE merchants ADD COLUMN public_api_url TEXT;');
}

export const DEFAULT_META_EVENTS_ENABLED: MetaEventsEnabled = {
  PageView: true,
  ViewContent: true,
  AddToCart: true,
  InitiateCheckout: true,
  Purchase: true,
};

export const DEFAULT_FORM_FIELDS: FormFieldConfig[] = [
  {
    key: 'full_name',
    label: 'Full Name',
    placeholder: 'e.g. Aarav Sharma',
    required: true,
    enabled: true,
  },
  {
    key: 'phone',
    label: 'Mobile Number (10-digit)',
    placeholder: '10-digit Indian mobile number',
    required: true,
    enabled: true,
  },
  {
    key: 'address',
    label: 'Full Delivery Address',
    placeholder: 'House / Flat No., Building, Street, Landmark',
    required: true,
    enabled: true,
  },
  {
    key: 'pincode',
    label: 'PIN Code',
    placeholder: '6-digit PIN code (e.g. 400001)',
    required: true,
    enabled: true,
  },
  {
    key: 'city',
    label: 'City',
    placeholder: 'e.g. Mumbai',
    required: true,
    enabled: true,
  },
  {
    key: 'state',
    label: 'State',
    placeholder: 'e.g. Maharashtra',
    required: true,
    enabled: true,
  },
];

export function defaultFormConfig(storeId: string): FormConfig {
  return {
    store_id: storeId,
    heading: 'Order with Cash on Delivery',
    subheading: 'Pay in cash when your parcel arrives at your doorstep.',
    button_text: 'Complete COD Order',
    button_color: '#059669',
    accent_color: '#0B1528',
    layout: 'stacked',
    show_product_card: true,
    show_order_summary: true,
    success_title: 'COD Order Confirmed!',
    success_message:
      'Thank you! Your Cash on Delivery order has been placed. Our team will dispatch it shortly.',
    fields: DEFAULT_FORM_FIELDS,
  };
}
