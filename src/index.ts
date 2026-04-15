/**
 * keyvalue.cloud Node.js / TypeScript SDK
 *
 * @example
 * ```ts
 * import { KvClient } from 'keyvalue.cloud';
 *
 * const kv = new KvClient({ apiKey: process.env.KV_API_KEY! });
 *
 * await kv.set('hello', 'world', { storeId: 'my-store' });
 * const entry = await kv.get('hello', 'my-store');
 * console.log(entry.value); // 'world'
 * ```
 */

export { KvClient, KvStore } from './client.js';
export {
  KvError,
  KvUnauthorizedError,
  KvForbiddenError,
  KvNotFoundError,
  KvConflictError,
  KvBadRequestError,
  KvServerError,
  KvNetworkError,
} from './errors.js';
export type {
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
  KvErrorCode,
} from './types.js';
