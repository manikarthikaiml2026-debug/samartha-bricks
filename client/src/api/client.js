const DEFAULT_API_BASE = (import.meta.env.VITE_API_URL || '/api').replace(/\/+$/, '');

export function getApiBase() {
  const custom = localStorage.getItem('samartha_api_url');
  return (custom || DEFAULT_API_BASE).replace(/\/+$/, '');
}

export function setApiBase(url) {
  const clean = String(url || '').trim().replace(/\/+$/, '');
  if (clean) localStorage.setItem('samartha_api_url', clean);
  else localStorage.removeItem('samartha_api_url');
}

export function getToken() {
  return localStorage.getItem('smartbrick_token');
}

export function setToken(token) {
  if (token) localStorage.setItem('smartbrick_token', token);
  else localStorage.removeItem('smartbrick_token');
}

export function generateRequestKey() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

async function request(path, options = {}) {
  const token = getToken();
  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers || {}),
  };

  const res = await fetch(`${getApiBase()}${path}`, {
    ...options,
    headers,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && path !== '/auth/login') {
      setToken(null);
      window.dispatchEvent(new Event('smartbrick-unauthorized'));
    }
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

export const api = {
  get: (path) => request(path),
  post: (path, body) => request(path, { method: 'POST', body: JSON.stringify(body) }),
  put: (path, body) => request(path, { method: 'PUT', body: JSON.stringify(body) }),
  del: (path) => request(path, { method: 'DELETE' }),
};

export function formatINR(val) {
  const num = Number(val || 0);
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
}

export function formatNum(val) {
  return new Intl.NumberFormat('en-IN').format(Number(val || 0));
}

export function getTodayLocalIso() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}
