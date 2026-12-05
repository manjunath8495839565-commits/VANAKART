import { LanguageCode } from '../services/i18n';

export interface ApiErrorPayload {
  code?: string;
  message?: string;
  attempts_remaining?: number;
  retry_after_seconds?: number;
}

export class ApiError extends Error {
  status: number;
  code: string;
  payload: ApiErrorPayload;

  constructor(status: number, payload: ApiErrorPayload) {
    super(payload.message || `Request failed (${status})`);
    this.status = status;
    this.code = payload.code || 'API_ERROR';
    this.payload = payload;
  }
}

export interface ArtisanSummary {
  artisan_id: string;
  user_id: string;
  artisan_code: string;
  display_name: string;
  preferred_language: LanguageCode;
  community_tribe?: string | null;
  village?: string | null;
  created_at: string;
}

export interface ArtisanProfile extends ArtisanSummary {
  whatsapp_number?: string | null;
  upi_id?: string | null;
}

export interface ProductImage {
  id: string;
  original_url: string;
  cleaned_url?: string | null;
  bg_removal_status: string;
  bg_removal_note?: string | null;
  use_cleaned_as_primary: boolean;
  is_primary: boolean;
  mime_type: string;
  byte_size: number;
}

export interface Product {
  id: string;
  artisan_id: string;
  idempotency_key?: string | null;
  status: 'draft' | 'published' | 'sold_out' | 'removed';
  title_en?: string | null;
  category?: string | null;
  material?: string | null;
  price_inr?: number | null;
  quantity?: number | null;
  unit: string;
  description_en?: string | null;
  maker_story_en?: string | null;
  source_language: LanguageCode;
  original_transcript?: string | null;
  uncertain_fields: string[];
  missing_fields: string[];
  images: ProductImage[];
  published_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface OrderItem {
  id: string;
  order_number: string;
  product_id: string;
  product_title_en?: string | null;
  quantity: number;
  unit_price_inr: number;
  total_inr: number;
  status: string;
  buyer_name?: string | null;
  delivery_address?: string | null;
  buyer_contact?: string | null;
  is_demo_fixture: boolean;
  cancellation_reason?: string | null;
  payment?: {
    method: string;
    status: string;
    amount_inr: number;
    upi_reference?: string | null;
  } | null;
  shipment?: {
    carrier: string;
    tracking_number?: string | null;
    shipped_date?: string | null;
    status: string;
  } | null;
  created_at: string;
  updated_at: string;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api/v1${path}`, {
    credentials: 'include',
    ...init,
  });

  if (!res.ok) {
    let payload: ApiErrorPayload = {};
    try {
      payload = (await res.json()) as ApiErrorPayload;
    } catch {
      payload = { message: res.statusText };
    }
    throw new ApiError(res.status, payload);
  }

  return (await res.json()) as T;
}

export const api = {
  register(body: {
    display_name: string;
    preferred_language: LanguageCode;
    pin: string;
    community_tribe?: string;
    village?: string;
  }) {
    return request<{ artisan: ArtisanSummary; recovery_code: string; message: string }>('/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  },

  login(body: { artisan_code: string; pin: string }) {
    return request<{ artisan: ArtisanSummary; message: string }>('/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  },

  recoverPin(body: { artisan_code: string; recovery_code: string; new_pin: string }) {
    return request<{ message: string; new_recovery_code: string }>('/auth/recover-pin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  },

  logout() {
    return request<{ message: string }>('/auth/logout', { method: 'POST' });
  },

  me() {
    return request<ArtisanSummary>('/auth/me');
  },

  getProfile() {
    return request<ArtisanProfile>('/artisans/me/profile');
  },

  updateProfile(body: Partial<{
    display_name: string;
    preferred_language: LanguageCode;
    community_tribe: string;
    village: string;
    whatsapp_number: string;
    upi_id: string;
  }>) {
    return request<ArtisanProfile>('/artisans/me/profile', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  },

  listProducts() {
    return request<Product[]>('/products');
  },

  getProduct(id: string) {
    return request<Product>(`/products/${id}`);
  },

  createDraft(body: {
    idempotency_key?: string;
    source_language: LanguageCode;
    title_en?: string;
    category?: string;
    price_inr?: number;
    quantity?: number;
    unit?: string;
  }) {
    return request<Product>('/products', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  },

  updateProduct(id: string, body: Record<string, unknown>) {
    return request<Product>(`/products/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  },

  publishProduct(id: string) {
    return request<Product>(`/products/${id}/publish`, { method: 'POST' });
  },

  markSoldOut(id: string) {
    return request<Product>(`/products/${id}/sold-out`, { method: 'POST' });
  },

  deleteProduct(id: string) {
    return request<Product>(`/products/${id}`, { method: 'DELETE' });
  },

  uploadImage(productId: string, imageBlob: Blob, filename = 'photo.jpg') {
    const fd = new FormData();
    fd.append('image', imageBlob, filename);
    return request<Product>(`/products/${productId}/image`, { method: 'POST', body: fd });
  },

  uploadVoiceDraft(productId: string, audioBlob: Blob, sourceLanguage: LanguageCode) {
    const ext = audioBlob.type.includes('mp4') ? 'm4a' : audioBlob.type.includes('ogg') ? 'ogg' : 'webm';
    const fd = new FormData();
    fd.append('audio', audioBlob, `voice.${ext}`);
    fd.append('source_language', sourceLanguage);
    return request<Product>(`/products/${productId}/voice-draft`, { method: 'POST', body: fd });
  },

  syncOfflineCapture(fd: FormData) {
    return request<Product>('/sync/capture', { method: 'POST', body: fd });
  },

  listOrders() {
    return request<OrderItem[]>('/orders');
  },

  seedDemoOrders() {
    return request<OrderItem[]>('/orders/demo-seed', { method: 'POST' });
  },

  confirmOrder(orderId: string) {
    return request<OrderItem>(`/orders/${orderId}/confirm`, { method: 'POST' });
  },

  cancelOrder(orderId: string, reason?: string) {
    return request<OrderItem>(`/orders/${orderId}/cancel`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason }),
    });
  },

  updateShipment(orderId: string, body: { carrier: string; tracking_number: string; shipped_date: string }) {
    return request<OrderItem>(`/orders/${orderId}/shipment`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  },
};
