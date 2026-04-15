import type { KvErrorCode } from './types.js';

/**
 * Base error class for all keyvalue.cloud SDK errors.
 */
export class KvError extends Error {
  readonly code: KvErrorCode;
  readonly statusCode?: number;

  constructor(message: string, code: KvErrorCode, statusCode?: number) {
    super(message);
    this.name = 'KvError';
    this.code = code;
    this.statusCode = statusCode;
    // Maintain proper prototype chain in TypeScript
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Thrown when the API key is missing, invalid, or revoked (HTTP 401) */
export class KvUnauthorizedError extends KvError {
  constructor(message = 'Invalid or missing API key') {
    super(message, 'unauthorized', 401);
    this.name = 'KvUnauthorizedError';
  }
}

/**
 * Thrown when a store-scoped key tries to access a different store,
 * or when a store-scoped key is used on a user-only endpoint (HTTP 403).
 */
export class KvForbiddenError extends KvError {
  constructor(message = 'Insufficient permissions for this operation') {
    super(message, 'forbidden', 403);
    this.name = 'KvForbiddenError';
  }
}

/** Thrown when a key or store does not exist or has expired (HTTP 404) */
export class KvNotFoundError extends KvError {
  constructor(message = 'Resource not found') {
    super(message, 'not_found', 404);
    this.name = 'KvNotFoundError';
  }
}

/** Thrown when a store name is already taken (HTTP 409) */
export class KvConflictError extends KvError {
  constructor(message = 'Resource already exists') {
    super(message, 'conflict', 409);
    this.name = 'KvConflictError';
  }
}

/** Thrown when the request is malformed (HTTP 400) */
export class KvBadRequestError extends KvError {
  constructor(message = 'Bad request') {
    super(message, 'bad_request', 400);
    this.name = 'KvBadRequestError';
  }
}

/** Thrown when the server encounters an unexpected error (HTTP 500) */
export class KvServerError extends KvError {
  constructor(message = 'Internal server error') {
    super(message, 'server_error', 500);
    this.name = 'KvServerError';
  }
}

/** Thrown when the network request fails (no response received) */
export class KvNetworkError extends KvError {
  readonly cause: unknown;

  constructor(message = 'Network error', cause?: unknown) {
    super(message, 'network_error');
    this.name = 'KvNetworkError';
    this.cause = cause;
  }
}

/** Map HTTP status code to the right error class */
export function createErrorFromStatus(status: number, message: string): KvError {
  switch (status) {
    case 400: return new KvBadRequestError(message);
    case 401: return new KvUnauthorizedError(message);
    case 403: return new KvForbiddenError(message);
    case 404: return new KvNotFoundError(message);
    case 409: return new KvConflictError(message);
    case 500: return new KvServerError(message);
    default:  return new KvError(message, 'unknown', status);
  }
}
