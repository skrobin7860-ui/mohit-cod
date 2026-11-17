export type OrderStatus = 'pending' | 'confirmed' | 'delivered' | 'cancelled';

export type FormFieldKey =
  | 'full_name'
  | 'phone'
  | 'address'
  | 'pincode'
  | 'city'
  | 'state';

export interface FormFieldConfig {
  key: FormFieldKey;
  label: string;
  placeholder: string;
  required: boolean;
  enabled: boolean;
}

export interface FormConfig {
  store_id: string;
  heading: string;
  subheading: string;
  button_text: string;
  button_color: string;
  accent_color: string;
  layout: 'stacked' | 'compact';
  show_product_card: boolean;
  show_order_summary: boolean;
  success_title: string;
  success_message: string;
  fields: FormFieldConfig[];
  updated_at?: string;
}

export interface MetaEventsEnabled {
  PageView: boolean;
  ViewContent: boolean;
  AddToCart: boolean;
  InitiateCheckout: boolean;
  Purchase: boolean;
}

export interface StoreDTO {
  id: string;
  merchant_id: string;
  store_name: string;
  shopify_domain: string;
  custom_domain: string | null;
  api_version: string;
  shopify_client_id: string | null;
  has_shopify_secret: boolean;
  shopify_secret_masked: string | null;
  has_shopify_token: boolean;
  shopify_token_expires_at: string | null;
  connection_status: 'connected' | 'disconnected' | 'error' | 'demo';
  last_tested_at: string | null;
  last_error: string | null;
  granted_scopes: string[];
  demo_mode: boolean;
  meta_pixel_id: string | null;
  has_meta_token: boolean;
  meta_token_masked: string | null;
  meta_pixel_status: 'configured' | 'not_configured';
  meta_capi_status: 'connected' | 'error' | 'not_configured';
  meta_test_event_code: string | null;
  meta_events_enabled: MetaEventsEnabled;
  created_at: string;
  updated_at: string;
}

export interface OrderDTO {
  id: string;
  merchant_id: string;
  store_id: string;
  store_name?: string;
  shopify_domain?: string;
  order_number: string;
  shopify_order_id: string | null;
  shopify_order_name: string | null;
  customer_name: string;
  customer_phone: string;
  delivery_address: string;
  pincode: string;
  city: string;
  state: string;
  product_id: string;
  product_title: string;
  variant_id: string;
  variant_title: string;
  product_image: string | null;
  unit_price: number;
  quantity: number;
  total_amount: number;
  currency: string;
  status: OrderStatus;
  payment_method: string;
  financial_status: string;
  is_demo: boolean;
  source_url: string | null;
  purchase_event_id: string | null;
  shopify_sync_status: 'synced' | 'demo_simulated' | 'failed';
  shopify_sync_error: string | null;
  created_at: string;
  updated_at: string;
}

export interface MetaEventLogDTO {
  id: string;
  merchant_id: string;
  store_id: string;
  store_name?: string;
  order_id: string | null;
  shopify_order_id: string | null;
  event_name: 'PageView' | 'ViewContent' | 'AddToCart' | 'InitiateCheckout' | 'Purchase';
  event_id: string;
  source: 'capi' | 'pixel+capi';
  status: 'sent' | 'failed' | 'demo_simulated';
  dedup_status: 'unique_deduplicated' | 'duplicate_blocked' | 'test_event';
  http_status: number | null;
  fbtrace_id: string | null;
  response_summary: string;
  event_value: number | null;
  currency: string;
  is_test: boolean;
  is_demo: boolean;
  event_source_url: string | null;
  created_at: string;
}

export interface MerchantDTO {
  id: string;
  name: string;
  email: string;
  business_name: string;
  public_api_url?: string | null;
  created_at: string;
}

export interface ApiBaseStatus {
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
}

export interface DashboardSummaryDTO {
  orders_today: number;
  orders_month: number;
  total_cod_revenue: number;
  connected_stores: number;
  pending_orders: number;
  confirmed_orders: number;
  delivered_orders: number;
  cancelled_orders: number;
  recent_orders: OrderDTO[];
  store_performance: Array<{
    store_id: string;
    store_name: string;
    shopify_domain: string;
    demo_mode: boolean;
    total_orders: number;
    confirmed_or_delivered: number;
    revenue: number;
  }>;
  meta_overview: {
    total_events: number;
    successful_events: number;
    failed_events: number;
    purchase_events: number;
    deduplicated_purchases: number;
  };
}
