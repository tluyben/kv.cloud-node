import { createErrorFromStatus, KvNetworkError, KvForbiddenError } from './errors.js';
import type {
  KvClientOptions,
  Store,
  CreateStoreOptions,
  ApiKey,
  CreateKeyOptions,
  KvEntry,
  KvDeleteResult,
  KvPutOptions,
  KvFindOptions,
  KvFindResult,
  KvErrorBody,
} from './types.js';

const DEFAULT_BASE_URL = 'https://keyvalue.cloud';
const DEFAULT_TIMEOUT = 10_000;

// ─── Http helper ─────────────────────────────────────────────────────────────

async function parseResponse<T>(res: Response): Promise<T> {
  const text = await res.text();
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    body = { error: text || `HTTP ${res.status}` };
  }

  if (!res.ok) {
    const errBody = body as KvErrorBody;
    throw createErrorFromStatus(res.status, errBody?.error ?? `HTTP ${res.status}`);
  }

  return body as T;
}

// ─── Client ──────────────────────────────────────────────────────────────────

/**
 * keyvalue.cloud SDK client.
 *
 * ```ts
 * // User-level key — full access
 * const kv = new KvClient({ apiKey: 'kv_...' });
 *
 * // Store-scoped key — limited to one store
 * const kv = new KvClient({ apiKey: 'kv_...', storeId: 'my-store-id' });
 * ```
 */
export class KvClient {
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly defaultStoreId: string | undefined;
  private readonly timeout: number;

  constructor(options: KvClientOptions) {
    if (!options.apiKey) throw new Error('apiKey is required');
    this.apiKey = options.apiKey;
    this.baseUrl = (options.baseUrl ?? DEFAULT_BASE_URL).replace(/\/$/, '');
    this.defaultStoreId = options.storeId;
    this.timeout = options.timeout ?? DEFAULT_TIMEOUT;
  }

  // ─── Internal fetch ────────────────────────────────────────────────────────

  private async fetch<T>(
    path: string,
    init: RequestInit = {},
  ): Promise<T> {
    const url = `${this.baseUrl}${path}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeout);

    try {
      const res = await fetch(url, {
        ...init,
        signal: controller.signal,
        headers: {
          'Authorization': `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json',
          'Accept': 'application/json',
          ...init.headers,
        },
      });
      return await parseResponse<T>(res);
    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'AbortError') {
        throw new KvNetworkError(`Request timed out after ${this.timeout}ms`, err);
      }
      // Re-throw SDK errors as-is
      if ((err as { code?: string })?.code) throw err;
      throw new KvNetworkError(`Network request failed: ${(err as Error).message}`, err);
    } finally {
      clearTimeout(timer);
    }
  }

  /** Resolve storeId — use provided or fall back to default, throw if neither */
  private resolveStore(storeId?: string): string {
    const id = storeId ?? this.defaultStoreId;
    if (!id) {
      throw new Error(
        'storeId is required. Pass it to the method or set a default in KvClient options.',
      );
    }
    return id;
  }

  // ─── Stores ───────────────────────────────────────────────────────────────

  /**
   * List all stores for the authenticated user.
   * Requires a user-level key.
   */
  async listStores(): Promise<Store[]> {
    const data = await this.fetch<{ stores: Store[] }>('/api/v1/stores');
    return data.stores;
  }

  /**
   * Create a new store.
   * Requires a user-level key.
   */
  async createStore(options: CreateStoreOptions): Promise<Store> {
    const data = await this.fetch<{ store: Store }>('/api/v1/stores', {
      method: 'POST',
      body: JSON.stringify(options),
    });
    return data.store;
  }

  /**
   * Delete a store and all its keys.
   * Requires a user-level key.
   */
  async deleteStore(storeId: string): Promise<void> {
    await this.fetch<unknown>(`/api/v1/stores/${encodeURIComponent(storeId)}`, {
      method: 'DELETE',
    });
  }

  // ─── User-level API keys ──────────────────────────────────────────────────

  /**
   * List all user-level API keys.
   * Requires a user-level key.
   */
  async listKeys(): Promise<ApiKey[]> {
    const data = await this.fetch<{ keys: ApiKey[] }>('/api/v1/keys');
    return data.keys;
  }

  /**
   * Create a new user-level API key.
   * Requires a user-level key.
   * **Save the returned `key` immediately — it will not be shown again.**
   */
  async createKey(options?: CreateKeyOptions): Promise<ApiKey> {
    const data = await this.fetch<{ key: ApiKey }>('/api/v1/keys', {
      method: 'POST',
      body: JSON.stringify(options ?? {}),
    });
    return data.key;
  }

  /**
   * Revoke a user-level API key by ID.
   * Requires a user-level key.
   */
  async revokeKey(keyId: string): Promise<void> {
    await this.fetch<unknown>(`/api/v1/keys/${encodeURIComponent(keyId)}`, {
      method: 'DELETE',
    });
  }

  // ─── Store-scoped API keys ────────────────────────────────────────────────

  /**
   * List store-scoped API keys for a specific store.
   * Requires a user-level key.
   */
  async listStoreKeys(storeId?: string): Promise<ApiKey[]> {
    const id = this.resolveStore(storeId);
    const data = await this.fetch<{ keys: ApiKey[] }>(
      `/api/v1/stores/${encodeURIComponent(id)}/keys`,
    );
    return data.keys;
  }

  /**
   * Create a store-scoped API key.
   * Requires a user-level key.
   * **Save the returned `key` immediately — it will not be shown again.**
   */
  async createStoreKey(storeId?: string, options?: CreateKeyOptions): Promise<ApiKey> {
    const id = this.resolveStore(storeId);
    const data = await this.fetch<{ key: ApiKey }>(
      `/api/v1/stores/${encodeURIComponent(id)}/keys`,
      {
        method: 'POST',
        body: JSON.stringify(options ?? {}),
      },
    );
    return data.key;
  }

  /**
   * Revoke a store-scoped API key.
   * Requires a user-level key.
   */
  async revokeStoreKey(storeId: string, keyId: string): Promise<void> {
    await this.fetch<unknown>(
      `/api/v1/stores/${encodeURIComponent(storeId)}/keys/${encodeURIComponent(keyId)}`,
      { method: 'DELETE' },
    );
  }

  // ─── KV operations ────────────────────────────────────────────────────────

  /**
   * Get a value by key.
   * Works with both user-level and store-scoped keys.
   * Throws `KvNotFoundError` if the key doesn't exist or has expired.
   */
  async get<T = unknown>(key: string, storeId?: string): Promise<KvEntry<T>> {
    const id = this.resolveStore(storeId);
    return this.fetch<KvEntry<T>>(
      `/api/v1/kv/${encodeURIComponent(id)}/${encodeURIComponent(key)}`,
    );
  }

  /**
   * Get a value by key, returning `null` instead of throwing if not found.
   */
  async getOrNull<T = unknown>(key: string, storeId?: string): Promise<KvEntry<T> | null> {
    try {
      return await this.get<T>(key, storeId);
    } catch (err: unknown) {
      if ((err as { code?: string })?.code === 'not_found') return null;
      throw err;
    }
  }

  /**
   * Store or update a value.
   * Works with both user-level and store-scoped keys.
   *
   * Pass `value: null` or call `delete()` to remove a key.
   */
  async set<T = unknown>(
    key: string,
    value: T,
    options?: KvPutOptions & { storeId?: string },
  ): Promise<KvEntry<T>> {
    const id = this.resolveStore(options?.storeId);
    const body: Record<string, unknown> = { value };
    if (options?.expiresAt) {
      body.expires_at =
        options.expiresAt instanceof Date
          ? options.expiresAt.toISOString()
          : options.expiresAt;
    }
    return this.fetch<KvEntry<T>>(
      `/api/v1/kv/${encodeURIComponent(id)}/${encodeURIComponent(key)}`,
      { method: 'PUT', body: JSON.stringify(body) },
    );
  }

  /**
   * Delete a key.
   * Works with both user-level and store-scoped keys.
   * Does not throw if the key does not exist.
   */
  async delete(key: string, storeId?: string): Promise<KvDeleteResult> {
    const id = this.resolveStore(storeId);
    return this.fetch<KvDeleteResult>(
      `/api/v1/kv/${encodeURIComponent(id)}/${encodeURIComponent(key)}`,
      { method: 'DELETE' },
    );
  }

  /**
   * Find/list keys matching a wildcard pattern.
   * Works with both user-level and store-scoped keys.
   *
   * @example
   * // List all keys starting with "user:"
   * await kv.find('my-store', { pattern: 'user:*' });
   *
   * // List all keys
   * await kv.find('my-store');
   */
  async find<T = unknown>(
    storeIdOrOptions?: string | KvFindOptions,
    options?: KvFindOptions,
  ): Promise<KvFindResult<T>> {
    let storeId: string | undefined;
    let opts: KvFindOptions | undefined;

    if (typeof storeIdOrOptions === 'string') {
      storeId = storeIdOrOptions;
      opts = options;
    } else {
      opts = storeIdOrOptions;
    }

    const id = this.resolveStore(storeId);
    const params = new URLSearchParams();
    if (opts?.pattern) params.set('pattern', opts.pattern);
    if (opts?.limit != null) params.set('limit', String(opts.limit));

    const qs = params.toString() ? `?${params}` : '';
    return this.fetch<KvFindResult<T>>(`/api/v1/kv/${encodeURIComponent(id)}${qs}`);
  }

  // ─── Convenience: scoped store accessor ──────────────────────────────────

  /**
   * Returns a scoped client bound to a specific store.
   * Useful when working with multiple stores.
   *
   * @example
   * const store = kv.store('my-store-id');
   * await store.set('hello', 'world');
   * await store.get('hello');
   */
  store(storeId: string): KvStore {
    return new KvStore(this, storeId);
  }

  // ─── Introspection ────────────────────────────────────────────────────────

  /** Returns the configured base URL */
  get url(): string {
    return this.baseUrl;
  }

  /** Returns the key prefix (first 10 chars + '...') for display purposes */
  get keyPrefix(): string {
    return this.apiKey.slice(0, 10) + '...';
  }
}

// ─── Scoped store accessor ────────────────────────────────────────────────────

/**
 * A thin wrapper around `KvClient` bound to a specific store.
 * All KV operations on this object automatically use the bound `storeId`.
 */
export class KvStore {
  constructor(
    private readonly client: KvClient,
    private readonly storeId: string,
  ) {}

  get id(): string {
    return this.storeId;
  }

  get<T = unknown>(key: string): Promise<KvEntry<T>> {
    return this.client.get<T>(key, this.storeId);
  }

  getOrNull<T = unknown>(key: string): Promise<KvEntry<T> | null> {
    return this.client.getOrNull<T>(key, this.storeId);
  }

  set<T = unknown>(key: string, value: T, options?: KvPutOptions): Promise<KvEntry<T>> {
    return this.client.set<T>(key, value, { ...options, storeId: this.storeId });
  }

  delete(key: string): Promise<KvDeleteResult> {
    return this.client.delete(key, this.storeId);
  }

  find<T = unknown>(options?: KvFindOptions): Promise<KvFindResult<T>> {
    return this.client.find<T>(this.storeId, options);
  }

  listApiKeys(): Promise<ApiKey[]> {
    return this.client.listStoreKeys(this.storeId);
  }

  createApiKey(options?: CreateKeyOptions): Promise<ApiKey> {
    return this.client.createStoreKey(this.storeId, options);
  }

  revokeApiKey(keyId: string): Promise<void> {
    return this.client.revokeStoreKey(this.storeId, keyId);
  }
}
