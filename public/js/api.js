/* ═══════════════════════════════════════════════════
   GymOS — API Helper & Security Utils
   ═══════════════════════════════════════════════════ */

const API = (() => {
  const BASE = '/api';

  function getToken() {
    return sessionStorage.getItem('gymos_token');
  }

  // Escape HTML entities to prevent XSS when inserting dynamic text into innerHTML
  function esc(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // Validate hex color values before placing them into inline style attributes
  function safeColor(value, fallback = '#00ff41') {
    return /^#[0-9a-f]{6}$/i.test(String(value || '').trim())
      ? String(value).trim()
      : fallback;
  }

  async function request(method, path, body) {
    const headers = { 'Content-Type': 'application/json' };
    const token = getToken();
    if (token) headers['Authorization'] = 'Bearer ' + token;

    const opts = { method, headers };
    if (body) opts.body = JSON.stringify(body);

    const res = await fetch(BASE + path, opts);
    const data = await res.json().catch(() => ({}));

    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
    return data;
  }

  return {
    get:    (path)       => request('GET',    path),
    post:   (path, body) => request('POST',   path, body),
    put:    (path, body) => request('PUT',    path, body),
    delete: (path)       => request('DELETE', path),

    esc,
    safeColor,

    setToken(t) { sessionStorage.setItem('gymos_token', t); },
    clearToken() { sessionStorage.removeItem('gymos_token'); },
    getToken,
  };
})();
