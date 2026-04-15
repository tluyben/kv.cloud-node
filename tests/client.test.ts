/**
 * Integration tests for the keyvalue.cloud SDK.
 *
 * Requires a running keyvalue.cloud instance and valid keys in .env:
 *   KV_USER_KEY  — user-level key with full access
 *   KV_STORE_KEY — store-scoped key limited to one store
 *   KV_TEST_URL  — base URL of the instance
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import {
  KvClient,
  KvForbiddenError,
  KvNotFoundError,
  KvConflictError,
  KvUnauthorizedError,
} from '../src/index.js';

// ─── Test config ─────────────────────────────────────────────────────────────

const USER_KEY = process.env.KV_USER_KEY;
const STORE_KEY = process.env.KV_STORE_KEY;
const BASE_URL = process.env.KV_TEST_URL ?? process.env.KV_BASE_URL ?? 'http://localhost:3000';

if (!USER_KEY) throw new Error('KV_USER_KEY must be set in .env to run integration tests');
if (!STORE_KEY) throw new Error('KV_STORE_KEY must be set in .env to run integration tests');

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** Unique prefix for test isolation */
const TEST_PREFIX = `test-sdk-${Date.now()}`;
function testKey(k: string) { return `${TEST_PREFIX}:${k}`; }

// ─── User-level client tests ─────────────────────────────────────────────────

describe('KvClient — user-level key', () => {
  const kv = new KvClient({ apiKey: USER_KEY, baseUrl: BASE_URL });
  let testStoreId: string;
  let testStoreName: string;

  beforeAll(async () => {
    testStoreName = `sdk-test-${Date.now()}`;
    const store = await kv.createStore({ name: testStoreName, description: 'SDK integration test store' });
    testStoreId = store.id;
  });

  afterAll(async () => {
    // Clean up test store
    try { await kv.deleteStore(testStoreId); } catch {}
  });

  // ── Stores ─────────────────────────────────────────────────────────────────

  it('lists stores', async () => {
    const stores = await kv.listStores();
    expect(Array.isArray(stores)).toBe(true);
    const found = stores.find((s) => s.id === testStoreId);
    expect(found).toBeDefined();
    expect(found?.name).toBe(testStoreName);
  });

  it('creates a store', async () => {
    // already created in beforeAll; just verify shape
    const stores = await kv.listStores();
    const store = stores.find((s) => s.id === testStoreId);
    expect(store?.id).toBeTruthy();
    expect(store?.name).toBe(testStoreName);
    expect(store?.description).toBe('SDK integration test store');
  });

  it('rejects duplicate store name', async () => {
    await expect(kv.createStore({ name: testStoreName }))
      .rejects.toBeInstanceOf(KvConflictError);
  });

  // ── KV operations ──────────────────────────────────────────────────────────

  it('sets and gets a string value', async () => {
    const key = testKey('string');
    await kv.set(key, 'hello world', { storeId: testStoreId });
    const entry = await kv.get<string>(key, testStoreId);
    expect(entry.key).toBe(key);
    expect(entry.value).toBe('hello world');
    expect(entry.expires_at).toBeNull();
  });

  it('sets and gets a JSON object', async () => {
    const key = testKey('object');
    const obj = { name: 'Alice', age: 30, tags: ['dev', 'ts'] };
    await kv.set(key, obj, { storeId: testStoreId });
    const entry = await kv.get<typeof obj>(key, testStoreId);
    expect(entry.value).toEqual(obj);
  });

  it('sets a value with TTL', async () => {
    const key = testKey('ttl');
    const expires = new Date(Date.now() + 60_000);
    await kv.set(key, 'expires soon', { storeId: testStoreId, expiresAt: expires });
    const entry = await kv.get(key, testStoreId);
    expect(entry.expires_at).toBeTruthy();
    expect(new Date(entry.expires_at!).getTime()).toBeCloseTo(expires.getTime(), -3);
  });

  it('overrides an existing value', async () => {
    const key = testKey('override');
    await kv.set(key, 'first', { storeId: testStoreId });
    await kv.set(key, 'second', { storeId: testStoreId });
    const entry = await kv.get(key, testStoreId);
    expect(entry.value).toBe('second');
  });

  it('deletes a key', async () => {
    const key = testKey('delete');
    await kv.set(key, 'to be deleted', { storeId: testStoreId });
    const result = await kv.delete(key, testStoreId);
    expect(result.deleted).toBe(true);
    expect(result.key).toBe(key);

    await expect(kv.get(key, testStoreId)).rejects.toBeInstanceOf(KvNotFoundError);
  });

  it('getOrNull returns null for missing key', async () => {
    const entry = await kv.getOrNull('nonexistent-key-xyz', testStoreId);
    expect(entry).toBeNull();
  });

  it('finds keys by pattern', async () => {
    const prefix = testKey('find');
    await kv.set(`${prefix}:a`, 1, { storeId: testStoreId });
    await kv.set(`${prefix}:b`, 2, { storeId: testStoreId });
    await kv.set(`${prefix}:c`, 3, { storeId: testStoreId });

    const result = await kv.find(testStoreId, { pattern: `${prefix}:*` });
    expect(result.count).toBe(3);
    expect(result.results.map((e) => e.key).sort()).toEqual(
      [`${prefix}:a`, `${prefix}:b`, `${prefix}:c`].sort(),
    );
  });

  it('find with limit', async () => {
    const result = await kv.find(testStoreId, { pattern: `${TEST_PREFIX}:*`, limit: 2 });
    expect(result.results.length).toBeLessThanOrEqual(2);
  });

  it('scoped store accessor works', async () => {
    const store = kv.store(testStoreId);
    const key = testKey('scoped');
    await store.set(key, { via: 'store accessor' });
    const entry = await store.get(key);
    expect(entry.value).toEqual({ via: 'store accessor' });
    await store.delete(key);
    expect(await store.getOrNull(key)).toBeNull();
  });

  // ── API Key management ────────────────────────────────────────────────────

  it('lists user-level keys', async () => {
    const keys = await kv.listKeys();
    expect(Array.isArray(keys)).toBe(true);
    // At least one key (the one we're using)
    expect(keys.length).toBeGreaterThanOrEqual(1);
  });

  it('creates and revokes a user-level key', async () => {
    const key = await kv.createKey({ name: 'SDK test key' });
    expect(key.key).toMatch(/^kv_/);
    expect(key.name).toBe('SDK test key');

    // Revoke it
    await kv.revokeKey(key.id);

    // Using it should fail
    const badClient = new KvClient({ apiKey: key.key!, baseUrl: BASE_URL });
    await expect(badClient.listStores()).rejects.toBeInstanceOf(KvUnauthorizedError);
  });

  it('creates and revokes a store-scoped key', async () => {
    const key = await kv.createStoreKey(testStoreId, { name: 'Test store key' });
    expect(key.key).toMatch(/^kv_/);
    expect(key.store_id).toBe(testStoreId);

    await kv.revokeStoreKey(testStoreId, key.id);

    const badClient = new KvClient({ apiKey: key.key!, baseUrl: BASE_URL });
    await expect(badClient.get('any-key', testStoreId)).rejects.toBeInstanceOf(KvUnauthorizedError);
  });
});

// ─── Store-scoped key tests ───────────────────────────────────────────────────

describe('KvClient — store-scoped key', () => {
  // The store-scoped key is pre-created and tied to a specific store
  // We need to discover which store it belongs to first
  let scopedStoreId: string;
  let scopedKv: KvClient;
  let userKv: KvClient;

  beforeAll(async () => {
    userKv = new KvClient({ apiKey: USER_KEY, baseUrl: BASE_URL });

    // Find the store this scoped key belongs to by checking the user's stores
    // We test by trying each store — the scoped key will only work on its own store
    const stores = await userKv.listStores();

    // Try to set a value in each store until one works with the store key
    for (const store of stores) {
      try {
        const testClient = new KvClient({ apiKey: STORE_KEY, baseUrl: BASE_URL, storeId: store.id });
        await testClient.find({ pattern: 'probe:*', limit: 1 });
        scopedStoreId = store.id;
        break;
      } catch {
        // Not this store
      }
    }

    if (!scopedStoreId) {
      // Create a fresh store and create a scoped key for it
      const store = await userKv.createStore({ name: `sdk-scoped-${Date.now()}` });
      scopedStoreId = store.id;
    }

    scopedKv = new KvClient({ apiKey: STORE_KEY, baseUrl: BASE_URL, storeId: scopedStoreId });
  });

  it('can read and write to its own store', async () => {
    const key = `scoped-test-${Date.now()}`;
    await scopedKv.set(key, { scoped: true });
    const entry = await scopedKv.get(key);
    expect(entry.value).toEqual({ scoped: true });
    await scopedKv.delete(key);
  });

  it('can find keys in its own store', async () => {
    const result = await scopedKv.find({ pattern: '*' });
    expect(typeof result.count).toBe('number');
  });

  it('cannot list stores (requires user-level key)', async () => {
    await expect(scopedKv.listStores()).rejects.toBeInstanceOf(KvForbiddenError);
  });

  it('cannot create a store (requires user-level key)', async () => {
    await expect(scopedKv.createStore({ name: 'should-fail' })).rejects.toBeInstanceOf(KvForbiddenError);
  });

  it('cannot list user-level API keys (requires user-level key)', async () => {
    await expect(scopedKv.listKeys()).rejects.toBeInstanceOf(KvForbiddenError);
  });

  it('cannot create user-level API keys (requires user-level key)', async () => {
    await expect(scopedKv.createKey()).rejects.toBeInstanceOf(KvForbiddenError);
  });

  it('cannot create store-scoped keys (requires user-level key)', async () => {
    await expect(scopedKv.createStoreKey(scopedStoreId)).rejects.toBeInstanceOf(KvForbiddenError);
  });

  it('cannot access a different store', async () => {
    // Create another store with user key
    const otherStore = await userKv.createStore({ name: `sdk-other-${Date.now()}` });
    try {
      await expect(
        scopedKv.get('anything', otherStore.id),
      ).rejects.toBeInstanceOf(KvForbiddenError);
    } finally {
      await userKv.deleteStore(otherStore.id);
    }
  });
});

// ─── Auth error tests ─────────────────────────────────────────────────────────

describe('KvClient — authentication errors', () => {
  it('throws KvUnauthorizedError for invalid key', async () => {
    const bad = new KvClient({ apiKey: 'kv_bad_key_that_does_not_exist', baseUrl: BASE_URL });
    await expect(bad.listStores()).rejects.toBeInstanceOf(KvUnauthorizedError);
  });

  it('throws KvNotFoundError for non-existent key', async () => {
    const kv = new KvClient({ apiKey: USER_KEY, baseUrl: BASE_URL });
    const stores = await kv.listStores();
    if (stores.length === 0) return; // No stores to test with

    const store = stores[0];
    await expect(
      kv.get(`definitely-does-not-exist-${Date.now()}`, store.id),
    ).rejects.toBeInstanceOf(KvNotFoundError);
  });
});
