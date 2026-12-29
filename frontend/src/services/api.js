const API_BASE_URL = (import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000/api').replace(/\/$/, '');

let unauthorizedHandler = null;

// Deduplicación de peticiones GET simultáneas y caché en memoria de corta duración
const inFlightGets = new Map();
const responseCache = new Map();

const CATALOG_PATHS = ['/barbers', '/services', '/holidays', '/products', '/el-valle/services', '/public/showcase'];

function getCacheTtlMs(path) {
  if (path.startsWith('/availability') || path.startsWith('/el-valle/availability') || path.startsWith('/auth/')) {
    return 0;
  }
  if (path.startsWith('/notifications')) {
    return 10000; // 10s
  }
  if (CATALOG_PATHS.some((p) => path === p || path.startsWith(`${p}?`))) {
    return 120000; // 2 min para catálogos estables
  }
  return 25000; // 25s para vistas dinámicas (citas, clientes, rentas, estadísticas)
}

export function clearApiCache(prefix = null) {
  if (!prefix) {
    responseCache.clear();
    return;
  }
  for (const key of responseCache.keys()) {
    if (key.includes(prefix)) {
      responseCache.delete(key);
    }
  }
}

export function setUnauthorizedHandler(handler) {
  unauthorizedHandler = handler;
}

export function getStoredToken() {
  return localStorage.getItem('mb_token');
}

export function setStoredToken(token) {
  clearApiCache();
  inFlightGets.clear();
  try {
    Object.keys(sessionStorage).forEach((k) => {
      if (k.startsWith('mb_inactive_reminder_')) {
        sessionStorage.removeItem(k);
      }
    });
  } catch {
    // ignore storage errors
  }
  if (token) {
    localStorage.setItem('mb_token', token);
  } else {
    localStorage.removeItem('mb_token');
  }
}

export class ApiError extends Error {
  constructor(message, status, errors = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.errors = errors;
  }
}

export function extractErrorMessage(err, fallback = 'Ocurrió un error inesperado.') {
  if (err instanceof ApiError) {
    if (err.errors) {
      const firstField = Object.values(err.errors)[0];
      if (Array.isArray(firstField) && firstField.length > 0) {
        return firstField[0];
      }
    }
    return err.message || fallback;
  }
  return err?.message || fallback;
}

function buildUrl(path, query) {
  let url = `${API_BASE_URL}${path.startsWith('/') ? path : `/${path}`}`;
  if (query) {
    const params = new URLSearchParams();
    Object.entries(query)
      .sort(([a], [b]) => a.localeCompare(b))
      .forEach(([key, value]) => {
        if (value !== undefined && value !== null && value !== '') {
          params.append(key, String(value));
        }
      });
    const qs = params.toString();
    if (qs) {
      url += `?${qs}`;
    }
  }
  return url;
}

async function request(path, options = {}) {
  const { method = 'GET', body = null, query = null, isFormData = false, fresh = false } = options;

  const url = buildUrl(path, query);
  const token = getStoredToken();
  const isGet = method === 'GET';
  const cacheKey = isGet ? `${token || 'anon'}::${url}` : null;
  const ttlMs = isGet ? getCacheTtlMs(path) : 0;

  if (isGet && !fresh && ttlMs > 0) {
    const cached = responseCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data;
    }
  }

  if (isGet && !fresh && inFlightGets.has(cacheKey)) {
    return inFlightGets.get(cacheKey);
  }

  const headers = {
    Accept: 'application/json',
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  let fetchBody = undefined;
  if (body !== null && body !== undefined) {
    if (isFormData) {
      fetchBody = body;
    } else {
      headers['Content-Type'] = 'application/json';
      fetchBody = JSON.stringify(body);
    }
  }

  const promise = (async () => {
    const response = await fetch(url, {
      method,
      headers,
      body: fetchBody,
    });

    const text = await response.text();
    let data = null;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = { message: text };
      }
    }

    if (!response.ok) {
      if (response.status === 401 && unauthorizedHandler && !path.includes('/auth/login')) {
        unauthorizedHandler();
      }
      throw new ApiError(
        data?.message || `Error ${response.status}`,
        response.status,
        data?.errors || null
      );
    }

    if (isGet) {
      if (ttlMs > 0) {
        responseCache.set(cacheKey, { data, expiresAt: Date.now() + ttlMs });
      }
    } else {
      // Cualquier mutación (POST/PUT/PATCH/DELETE) invalida la caché de lecturas
      clearApiCache();
    }

    return data;
  })();

  if (isGet) {
    inFlightGets.set(cacheKey, promise);
    promise.finally(() => {
      if (inFlightGets.get(cacheKey) === promise) {
        inFlightGets.delete(cacheKey);
      }
    });
  }

  return promise;
}

export const api = {
  get: (path, query, options = {}) => request(path, { method: 'GET', query, ...options }),
  post: (path, body) => request(path, { method: 'POST', body }),
  postForm: (path, formData) => request(path, { method: 'POST', body: formData, isFormData: true }),
  put: (path, body) => request(path, { method: 'PUT', body }),
  patch: (path, body) => request(path, { method: 'PATCH', body }),
  delete: (path) => request(path, { method: 'DELETE' }),
};
