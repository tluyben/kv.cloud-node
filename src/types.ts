/**
 * Core type definitions for the keyvalue.cloud SDK
 */

// ─── Configuration ───────────────────────────────────────────────────────────

export interface KvClientOptions {
  /** Your API key (user-level or store-scoped) */
  apiKey: string;
  /** Base URL of the keyvalue.cloud instance (default: https://keyvalue.cloud) */
  baseUrl?: string;
  /**
   * Optional default store ID. If provided, KV methods can be called without
   * specifying a storeId. Required when using a store-scoped key.
   */
  storeId?: string;
  /** Request timeout in milliseconds (default: 10000) */
  timeout?: number;
}

// ─── Stores ──────────────────────────────────────────────────────────────────

export interface Store {
  id: string;
  name: string;
  description: string | null;
  created_at: string;
  key_count?: number;
}

export interface CreateStoreOptions {
  name: string;
  description?: string;
}

// ─── API Keys ────────────────────────────────────────────────────────────────

export interface ApiKey {
  id: string;
  /** Raw key value — only present immediately after creation */
  key?: string;
  key_prefix: string;
  name: string;
  store_id?: string;
  created_at: string;
}

export interface CreateKeyOptions {
  /** Display name for the key */
  name?: string;
}

// ─── KV Entries ──────────────────────────────────────────────────────────────

export interface KvEntry<T = unknown> {
  key: string;
  value: T;
  expires_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface KvDeleteResult {
  deleted: true;
  key: string;
}

export interface KvPutOptions {
  /**
   * ISO 8601 datetime string after which this key expires.
   * Pass a Date object or string.
   */
  expiresAt?: Date | string;
}

export interface KvFindOptions {
  /** Wildcard pattern — use `*` as wildcard (default: `*`) */
  pattern?: string;
  /** Maximum results to return (default: 500, max: 5000) */
  limit?: number;
}

export interface KvFindResult<T = unknown> {
  results: KvEntry<T>[];
  count: number;
}

// ─── Error types ─────────────────────────────────────────────────────────────

export interface KvErrorBody {
  error: string;
}

export type KvErrorCode =
  | 'unauthorized'        // 401 — invalid/missing/revoked API key
  | 'forbidden'           // 403 — store-scoped key accessing wrong store or user-only endpoint
  | 'not_found'           // 404 — key or store not found / expired
  | 'conflict'            // 409 — store name already taken
  | 'bad_request'         // 400 — invalid input
  | 'server_error'        // 500 — unexpected server error
  | 'network_error'       // fetch failed / timeout
  | 'unknown';
