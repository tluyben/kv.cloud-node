# keyvalue.cloud Node.js SDK

Official TypeScript/JavaScript SDK for **[keyvalue.cloud](https://keyvalue.cloud)** — a fast, simple key-value store API.

```bash
npm install keyvalue.cloud
```

---

## Features

- **Full TypeScript support** — strict types, generics, declaration maps
- **Dual ESM + CJS** — works in both ES modules and CommonJS
- **User-level & store-scoped keys** — full management or limited read/write
- **Rich error types** — catch specific errors with `instanceof`
- **CLI** — `kv` command-line tool for all operations
- **TUI** — blessed terminal browser for your stores
- **Examples** — Todo app and Webshop, both Express + HTML/CSS/JS

---

## Quick Start

```ts
import { KvClient } from 'keyvalue.cloud';

const kv = new KvClient({ apiKey: process.env.KV_API_KEY! });

// Set a value
await kv.set('hello', 'world', { storeId: 'my-store-id' });

// Get a value
const entry = await kv.get('hello', 'my-store-id');
console.log(entry.value); // 'world'

// With default store — skip storeId every time
const kv2 = new KvClient({
  apiKey: process.env.KV_API_KEY!,
  storeId: 'my-store-id',
});
await kv2.set('count', 42);
```

---

## Authentication

keyvalue.cloud uses two types of API keys:

| Key type | Prefix | Capabilities |
|---|---|---|
| **User-level** | `kv_...` | Full access: create/delete stores, manage keys, all KV ops |
| **Store-scoped** | `kv_...` | KV operations on one specific store only |

```ts
// User-level key — full access
const kv = new KvClient({ apiKey: 'kv_your_user_key' });

// Store-scoped key — limited to one store
const kv = new KvClient({
  apiKey: 'kv_your_store_key',
  storeId: 'the-store-this-key-belongs-to',
});
```

Store-scoped key limitations throw `KvForbiddenError`:
- Cannot list, create, or delete stores
- Cannot manage API keys
- Cannot access any store other than its own

---

## API Reference

### Constructor

```ts
const kv = new KvClient({
  apiKey: string,          // Required
  baseUrl?: string,        // Default: https://keyvalue.cloud
  storeId?: string,        // Optional default store ID
  timeout?: number,        // Request timeout in ms (default: 10000)
});
```

### KV Operations

All KV methods accept an optional `storeId` parameter. If omitted, the `storeId` from the constructor is used.

```ts
// Get a value — throws KvNotFoundError if not found
const entry = await kv.get<MyType>('key', storeId?);

// Get or null — never throws for missing keys
const entry = await kv.getOrNull<MyType>('key', storeId?);

// Set a value (any JSON-serializable value)
const entry = await kv.set('key', value, {
  storeId?: string,
  expiresAt?: Date | string,  // ISO 8601 or Date object
});

// Delete a key
const result = await kv.delete('key', storeId?);
// → { deleted: true, key: 'key' }

// Find keys by wildcard pattern (* = any characters)
const result = await kv.find(storeId?, {
  pattern?: string,  // e.g. 'user:*', default: '*'
  limit?: number,    // default: 500, max: 5000
});
// → { results: KvEntry[], count: number }
```

### Scoped Store Accessor

Bind a client to a specific store:

```ts
const store = kv.store('my-store-id');

await store.set('session:abc', { userId: 42 }, {
  expiresAt: new Date(Date.now() + 3600_000),
});

const entry = await store.get('session:abc');
const result = await store.find({ pattern: 'session:*' });
await store.delete('session:abc');
```

### Store Management

Requires a user-level key. Throws `KvForbiddenError` otherwise.

```ts
// List all stores
const stores = await kv.listStores();

// Create a store (name: 1-64 chars, [a-zA-Z0-9_-])
const store = await kv.createStore({ name: 'my-store', description?: '...' });

// Delete a store and all its data
await kv.deleteStore(storeId);
```

### API Key Management

Requires a user-level key. Throws `KvForbiddenError` otherwise.

```ts
// User-level keys
const keys = await kv.listKeys();
const key  = await kv.createKey({ name?: 'My key' });
// key.key — raw key, shown ONCE only. Save it immediately!
await kv.revokeKey(key.id);

// Store-scoped keys
const keys = await kv.listStoreKeys(storeId?);
const key  = await kv.createStoreKey(storeId?, { name?: 'Store key' });
await kv.revokeStoreKey(storeId, key.id);
```

---

## Error Handling

```ts
import {
  KvError,
  KvUnauthorizedError,  // 401 — invalid/revoked key
  KvForbiddenError,     // 403 — insufficient permissions
  KvNotFoundError,      // 404 — key/store not found
  KvConflictError,      // 409 — store name taken
  KvBadRequestError,    // 400 — bad input
  KvServerError,        // 500 — server error
  KvNetworkError,       // network/timeout failure
} from 'keyvalue.cloud';

try {
  await kv.get('my-key', storeId);
} catch (err) {
  if (err instanceof KvNotFoundError) {
    console.log('Key not found');
  } else if (err instanceof KvForbiddenError) {
    console.log('Need a user-level key for this operation');
  } else if (err instanceof KvError) {
    console.log(`API error [${err.code}]: ${err.message}`);
  }
}
```

All error classes inherit from `KvError` and expose:
- `err.code` — `'unauthorized' | 'forbidden' | 'not_found' | 'conflict' | 'bad_request' | 'server_error' | 'network_error' | 'unknown'`
- `err.statusCode` — HTTP status (if applicable)

---

## CLI

Install globally or use via `npx`:

```bash
npm install -g keyvalue.cloud
# or: npx keyvalue.cloud
```

Set your API key via environment variable:

```bash
export KV_API_KEY=kv_your_key_here
export KV_BASE_URL=https://keyvalue.cloud  # optional
export KV_STORE_ID=your-store-id           # optional default store
```

### Commands

```bash
# Stores
kv stores list
kv stores create my-store --description "My store"
kv stores delete <storeId>

# API Keys
kv keys list
kv keys create --name "My key"
kv keys revoke <keyId>

# Store-scoped keys
kv store-keys list [storeId]
kv store-keys create [storeId] --name "Store key"

# KV operations
kv kv get <key> [storeId]
kv kv set <key> <value> [storeId]          # value auto-parsed as JSON
kv kv set <key> '{"json": true}' [storeId]
kv kv set <key> <value> --expires 2025-12-31T23:59:59Z
kv kv delete <key> [storeId]
kv kv find [storeId] --pattern 'user:*' --limit 100

# Global flags
kv --key kv_xxx <command>     # override API key
kv --url http://localhost:3000 <command>  # override base URL
kv --json <command>           # output raw JSON
```

---

## TUI (Terminal UI)

A blessed-based terminal browser for your stores:

```bash
KV_API_KEY=kv_... tsx examples/tui/index.ts
```

**Controls:**
- `Tab` — switch between Stores / Keys / Value panes
- `Enter` / arrow keys — navigate items
- `e` — edit selected value
- `d` — delete selected key
- `n` — create new key
- `r` — refresh
- `q` — quit

---

## Examples

### Todo App

A full-featured todo list backed by keyvalue.cloud:

```bash
KV_API_KEY=kv_...       \
KV_STORE_ID=<storeId>   \
tsx examples/todo/server.ts
# → http://localhost:3001
```

### Webshop

A product catalog with shopping cart and order history:

```bash
KV_API_KEY=kv_...       \
KV_STORE_ID=<storeId>   \
tsx examples/webshop/server.ts
# → http://localhost:3002
```

---

## Environment Variables

| Variable | Description |
|---|---|
| `KV_API_KEY` | API key (user-level or store-scoped) |
| `KV_BASE_URL` | Instance URL (default: `https://keyvalue.cloud`) |
| `KV_STORE_ID` | Default store ID |

Copy `.env.example` to `.env` and fill in your values.

---

## Development

```bash
git clone https://github.com/keyvalue-cloud/keyvalue.cloud-node
cd keyvalue.cloud-node
npm install

# Build
npm run build

# Watch mode
npm run build:watch

# Run tests (requires .env with KV_USER_KEY, KV_STORE_KEY, KV_TEST_URL)
npm test

# Type-check
npm run typecheck
```

---

## Publishing to npm

```bash
# Login to npm
npm login

# Build and publish
npm run prepublishOnly
npm publish
```

The `prepublishOnly` script runs `build` and `typecheck` automatically.

---

## License

MIT
