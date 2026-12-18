/**
 * The single API client. Every request goes to the Express API (never to
 * MongoDB or Cloudinary secrets). Cookies are always sent; the standard error
 * envelope is mapped to ApiError so screens can show friendly messages.
 */
const BASE_URL = (import.meta.env.VITE_API_URL || '/api/v1').replace(/\/$/, '');

export class ApiError extends Error {
  constructor({ status = 0, code = 'NETWORK_ERROR', message = 'Network error', details } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }

  /** Map of field -> message for forms (from VALIDATION_ERROR details). */
  get fieldErrors() {
    const out = {};
    for (const d of Array.isArray(this.details) ? this.details : []) {
      if (d?.field) out[d.field.replace(/^(body|query|params)\./, '')] = d.message;
    }
    return out;
  }
}

let unauthorizedHandler = null;
/** Registered by the auth provider: called on 401 so the app can redirect to login. */
export function setUnauthorizedHandler(fn) {
  unauthorizedHandler = fn;
}

export function buildUrl(path, query) {
  const url = `${BASE_URL}${path.startsWith('/') ? path : `/${path}`}`;
  if (!query) return url;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === '') continue;
    if (Array.isArray(value)) value.forEach((v) => params.append(key, String(v)));
    else params.append(key, String(value));
  }
  const qs = params.toString();
  return qs ? `${url}?${qs}` : url;
}

/** A request that gets no answer in this time fails with TIMEOUT instead of loading forever. */
export const REQUEST_TIMEOUT_MS = 30_000;

/**
 * Writes in flight, by method + URL + body. A second identical write sent while the first is
 * still on its way (a double tap on Save / Post before the button re-renders as disabled)
 * shares the first one's result instead of saving the same thing twice. Once the first has
 * finished it is forgotten, so a later tap (a toggle back, a retry) is really sent.
 */
const inFlightWrites = new Map();

export function apiRequest(path, options = {}) {
  const { method = 'GET', body, query } = options;
  if (method === 'GET') return request(path, options);
  const key = `${method} ${buildUrl(path, query)} ${body === undefined ? '' : JSON.stringify(body)}`;
  const pending = inFlightWrites.get(key);
  if (pending) return pending;
  const p = request(path, options).finally(() => inFlightWrites.delete(key));
  inFlightWrites.set(key, p);
  return p;
}

async function request(path, { method = 'GET', body, query, signal, skipAuthRedirect, timeoutMs = REQUEST_TIMEOUT_MS } = {}) {
  // Our own controller: aborted by the caller's signal (React Query cancelling) or by the timeout.
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const onAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener('abort', onAbort, { once: true });
  }
  try {
    return await send(path, { method, body, query, skipAuthRedirect, signal: controller.signal }, () => timedOut);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

async function send(path, { method, body, query, signal, skipAuthRedirect }, timedOut) {
  const init = { method, credentials: 'include', headers: { Accept: 'application/json' }, signal };
  if (body !== undefined) {
    init.headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(body);
  }

  let response;
  try {
    response = await fetch(buildUrl(path, query), init);
  } catch (err) {
    if (timedOut()) throw new ApiError({ code: 'TIMEOUT', message: 'The server took too long to answer.' });
    if (err?.name === 'AbortError') throw err;
    throw new ApiError({ code: 'NETWORK_ERROR', message: 'Could not reach the server.' });
  }

  let json = null;
  try {
    json = await response.json();
  } catch {
    if (timedOut()) throw new ApiError({ code: 'TIMEOUT', message: 'The server took too long to answer.' });
    json = null;
  }

  if (!response.ok || !json || json.success !== true) {
    const error = new ApiError({
      status: response.status,
      code: json?.error?.code ?? (response.ok ? 'INTERNAL_ERROR' : `HTTP_${response.status}`),
      message: json?.error?.message ?? 'Unexpected server response.',
      details: json?.error?.details,
    });
    if (response.status === 401 && !skipAuthRedirect && unauthorizedHandler) unauthorizedHandler(error);
    throw error;
  }

  return { data: json.data, meta: json.meta };
}

export const api = {
  get: (path, opts) => apiRequest(path, { ...opts, method: 'GET' }),
  post: (path, body, opts) => apiRequest(path, { ...opts, method: 'POST', body }),
  patch: (path, body, opts) => apiRequest(path, { ...opts, method: 'PATCH', body }),
  delete: (path, opts) => apiRequest(path, { ...opts, method: 'DELETE' }),
};

/**
 * The server is starting up or the proxy in front of it gave up waiting (TIMEOUT, 502, 503, 504):
 * the hosted API sleeps when idle and takes a while to wake. Worth retrying; not "signed out" and
 * not "offline" (an offline device gives NETWORK_ERROR).
 */
export function isServerWaking(error) {
  return error?.code === 'TIMEOUT' || [502, 503, 504].includes(error?.status);
}

/** How long to wait for a sleeping API to wake (measured: ~2.5 minutes) before giving up. */
export const WAKE_BUDGET_MS = 3 * 60_000;

/**
 * Wait until the API answers GET /health, for at most WAKE_BUDGET_MS, asking again with growing
 * pauses (1, 2, 4, then every 5 seconds) while it is still waking. Health has no side effects, so
 * this is what is repeated, never a sign-in. Throws the last error when the server is still not
 * up, or at once for anything that is not "waking" (offline, for example).
 */
export async function waitForServer({ budgetMs = WAKE_BUDGET_MS, now = () => Date.now(), sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  const deadline = now() + budgetMs;
  for (let attempt = 0; ; attempt += 1) {
    try {
      await request('/health', { method: 'GET', skipAuthRedirect: true, timeoutMs: Math.max(1000, Math.min(REQUEST_TIMEOUT_MS, deadline - now())) });
      return;
    } catch (err) {
      if (!isServerWaking(err) || now() >= deadline) throw err;
      await sleep(Math.min(1000 * 2 ** attempt, 5000, Math.max(0, deadline - now())));
    }
  }
}

/**
 * Send a request that must not be repeated blindly (sign-in). If the server is still waking, wait
 * for it (waitForServer) and then send it once more: at most two sends, whatever happens.
 * onWaiting() is called when the wait starts, so the screen can say why it is taking long.
 */
export async function sendOnceAwake(send, { onWaiting, ...wait } = {}) {
  try {
    return await send();
  } catch (err) {
    if (!isServerWaking(err)) throw err;
    onWaiting?.();
    await waitForServer(wait);
    return send();
  }
}

/** i18n key for an error (falls back to a generic message). */
export function errorMessageKey(error) {
  const code = error?.code;
  const known = [
    'VALIDATION_ERROR',
    'UNAUTHENTICATED',
    'FORBIDDEN',
    'EMAIL_NOT_VERIFIED',
    'NOT_FOUND',
    'CONFLICT',
    'RATE_LIMITED',
    'NETWORK_ERROR',
    'TIMEOUT',
    'SERVICE_UNAVAILABLE',
  ];
  return known.includes(code) ? `errors.${code}` : 'errors.INTERNAL_ERROR';
}
