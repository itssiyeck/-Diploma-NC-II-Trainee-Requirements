// KM100 OJT Document Management Portal - Laravel API Service
// Connected to Laragon / Laravel backend (MySQL: ojt_db)
(function (root, factory) {
  if (typeof define === 'function' && define.amd) {
    define([], factory);
  } else if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.api = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {

  // Accept "https://host", "https://host/api", a trailing slash, or a bare
  // "host/api" (as entered in Vercel env vars), and always return an absolute
  // base ending in "/api". Without a scheme the browser would treat the value
  // as a path on the page's own host and request e.g.
  // https://site.vercel.app/HOST/api/login -> Vercel 404.
  const normaliseApiBase = (value) => {
    const raw = String(value || '').trim();
    if (!raw) return '';
    let base = raw.replace(/\/+$/, '');
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(base)) {
      const isLoopback = /^(localhost|127\.0\.0\.1|\[::1\]|::1)([:/]|$)/i.test(base);
      base = `${isLoopback ? 'http' : 'https'}://${base}`;
    }
    if (!/\/api$/i.test(base)) base += '/api';
    return base;
  };

  // Configured base (Vercel build / window.__APP_CONFIG__) wins over guessing.
  const runtimeApiBase = () => {
    if (typeof window !== 'undefined' && window.__APP_CONFIG__) {
      return normaliseApiBase(window.__APP_CONFIG__.API_BASE_URL);
    }
    return '';
  };

  const isLocalHost = () => {
    if (typeof window === 'undefined' || !window.location) return true;
    const loc = window.location;
    if (loc.protocol === 'file:') return true;
    const host = (loc.hostname || '').toLowerCase();
    return host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]';
  };

  const resolveApiBaseUrl = () => {
    // 0. Explicit configuration (production / ngrok tunnel).
    const configured = runtimeApiBase();
    if (configured) return configured;

    if (typeof window !== 'undefined' && window.location) {
      const loc = window.location;
      const pathLower = (loc.pathname || '').toLowerCase();
      // 1. If running under Laragon Apache subfolder /OJT/public (any casing)
      if (pathLower.includes('/ojt/public')) {
        const idx = pathLower.indexOf('/ojt/public');
        const prefix = loc.pathname.substring(0, idx + 11);
        return `${loc.origin}${prefix}/api`;
      }
      if (pathLower.includes('/ojt')) {
        return `${loc.origin}/OJT/public/api`;
      }
      // 2. If running under Laragon virtual host (e.g. http://ojt.test)
      if (loc.hostname.endsWith('.test')) {
        return `${loc.origin}/api`;
      }
      // 3. If running on frontend dev server or file protocol
      if (loc.protocol === 'file:' || loc.port === '3000' || loc.port === '5173' || loc.port === '19006') {
        return 'http://localhost/OJT/public/api';
      }
      // 4. If running directly under localhost:8000
      if (loc.port === '8000') {
        return `${loc.origin}/api`;
      }
      // 5. Deployed static host (e.g. Vercel) with no API_BASE_URL set. Same
      //    origin is the least surprising default; set API_BASE_URL to tunnel.
      if (!isLocalHost()) {
        return `${loc.origin}/api`;
      }
      return `${loc.origin}/OJT/public/api`;
    }
    return 'http://localhost/OJT/public/api';
  };

  const API_BASE_URL = resolveApiBaseUrl();
  // Only ever used as a local-development convenience fallback.
  const FALLBACK_API_URL = 'http://localhost:8000/api';

  // APIs can return an error as a string, {"message": ...}, or (Vercel) a
  // nested {"error": {"code", "message"}}. Always hand callers a string so a
  // raw object can never be rendered by React.
  const errorMessage = (value, fallback) => {
    if (value === null || value === undefined || value === '') return fallback;
    if (typeof value === 'string') return value;
    if (typeof value === 'object') {
      return errorMessage(value.message, null)
        || errorMessage(value.error, null)
        || errorMessage(value.msg, null)
        || fallback;
    }
    return String(value);
  };

  // ngrok's free tier answers browser-like requests with an HTML warning page.
  // This header opts API calls out of that interstitial. It is ignored by
  // Laravel and by any other host.
  const withTunnelHeaders = (options = {}) => {
    const headers = new Headers(options.headers || {});
    if (!headers.has('Accept')) headers.set('Accept', 'application/json');
    if (!headers.has('ngrok-skip-browser-warning')) {
      headers.set('ngrok-skip-browser-warning', 'true');
    }
    return { ...options, headers };
  };

  // Bearer token issued by /auth/login, held for Super Admin write requests.
  const authHeaders = () => {
    let token = '';
    try {
      token = localStorage.getItem('auth_token') || '';
    } catch (e) { }
    return token ? { Authorization: `Bearer ${token}` } : {};
  };

  const fetchWithFallback = async (endpoint, options = {}) => {
    const requestOptions = withTunnelHeaders(options);
    try {
      const res = await fetch(`${API_BASE_URL}${endpoint}`, requestOptions);
      // These are real application responses (validation, auth, duplicate...).
      // Return them so callers can show the server's message instead of a bare
      // "HTTP 403/409" after a pointless fallback retry.
      if (res.ok || [400, 401, 403, 404, 409, 422].includes(res.status)) {
        return res;
      }
      throw new Error(`HTTP ${res.status}`);
    } catch (err) {
      // If primary URL failed, try the local fallback. Only do this on a local
      // machine: from a deployed site "localhost" is the visitor's own computer.
      if (isLocalHost() && API_BASE_URL !== FALLBACK_API_URL) {
        try {
          return await fetch(`${FALLBACK_API_URL}${endpoint}`, requestOptions);
        } catch (fallbackErr) {
          throw err;
        }
      }
      throw err;
    }
  };

  const api = {
    baseUrl: API_BASE_URL,

    // Relative document paths in ojt_db ("documents/2026/...") are served by
    // Laravel's public/ folder, not by the static frontend host. Resolve them
    // against the API origin so scans still open when the UI is on Vercel.
    resolveDocumentUrl: (value) => {
      const raw = String(value || '').trim();
      if (!raw) return raw;
      if (/^(https?:|data:|blob:)/i.test(raw)) return raw;
      try {
        const origin = new URL(API_BASE_URL, window.location.href).origin;
        return `${origin}/${raw.replace(/^\/+/, '')}`;
      } catch (e) {
        return raw;
      }
    },

    // Health check & probe connection to Laragon MySQL
    health: async () => {
      try {
        const res = await fetchWithFallback('/health');
        if (!res.ok) throw new Error('Health check failed');
        return await res.json();
      } catch (e) {
        return {
          status: 'error',
          backend: 'Laragon / Laravel',
          database: 'Backend offline or unreachable',
          error: e.message
        };
      }
    },

    // Search Intern Requirements by Batch Number and Full Name
    searchIntern: async (batchNumber, fullName) => {
      try {
        const params = new URLSearchParams({
          batch_number: (batchNumber || '').trim(),
          name: (fullName || '').trim()
        });
        const res = await fetchWithFallback(`/interns/search?${params.toString()}`);
        const data = await res.json();
        if (!res.ok) {
          return { found: false, message: data.message || 'No record found' };
        }
        return data;
      } catch (e) {
        console.warn("Search API network error:", e);
        return {
          found: false,
          message: `Could not connect to Laravel backend at ${API_BASE_URL}. Ensure Laragon is running.`
        };
      }
    },

    // List all interns (optionally filtered by batch)
    listInterns: async (batch = '') => {
      try {
        const qs = batch ? `?batch=${encodeURIComponent(batch)}` : '';
        const res = await fetchWithFallback(`/interns${qs}`);
        if (!res.ok) throw new Error('Failed to fetch interns');
        return await res.json();
      } catch (e) {
        console.warn("List interns error:", e);
        return [];
      }
    },

    // Super Admin: create a student/trainee batch or trainer roster in ojt_db
    createBatch: async (batchData) => {
      try {
        const res = await fetchWithFallback('/batches', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            ...authHeaders()
          },
          body: JSON.stringify(batchData)
        });
        const data = await res.json();
        if (!res.ok) return { error: errorMessage(data && (data.error || data.message), 'Failed to create batch.') };
        return data;
      } catch (e) {
        return { error: e.message };
      }
    },

    // Super Admin: add or assign a trainer account to an existing batch
    assignTrainer: async (trainerData) => {
      try {
        const res = await fetchWithFallback('/trainers', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            ...authHeaders()
          },
          body: JSON.stringify(trainerData)
        });
        const data = await res.json();
        if (!res.ok) return { error: errorMessage(data && (data.error || data.message), 'Failed to assign trainer.') };
        return data;
      } catch (e) {
        return { error: e.message };
      }
    },

    // Trainer roster, read live from ojt_db
    listTrainers: async () => {
      try {
        const res = await fetchWithFallback('/trainers');
        if (!res.ok) throw new Error('Failed to fetch trainers');
        return await res.json();
      } catch (e) {
        console.warn("List trainers error:", e);
        return [];
      }
    },

    // Fetch batch-grouped student data file
    getBatches: async () => {
      try {
        const res = await fetchWithFallback('/batches');
        if (!res.ok) throw new Error('Failed to fetch batches');
        return await res.json();
      } catch (e) {
        console.warn("Get batches error:", e);
        return null;
      }
    },

    // Store new intern
    createIntern: async (internData) => {
      try {
        const res = await fetchWithFallback('/interns', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(internData)
        });
        return await res.json();
      } catch (e) {
        return { error: e.message };
      }
    },

    // Admin: Update Intern Credentials
    updateInternCredentials: async (internId, updates) => {
      try {
        const res = await fetchWithFallback(`/interns/${internId}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(updates)
        });
        return await res.json();
      } catch (e) {
        return { error: e.message };
      }
    },

    // Requirement: Add new requirement
    addRequirement: async (internId, reqData) => {
      try {
        const res = await fetchWithFallback('/requirements', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ intern_id: internId, ...reqData })
        });
        return await res.json();
      } catch (e) {
        return { error: e.message };
      }
    },

    // Requirement: Update Status, Remarks, or Document URL
    updateRequirement: async (reqId, updates) => {
      try {
        const res = await fetchWithFallback(`/requirements/${reqId}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(updates)
        });
        return await res.json();
      } catch (e) {
        return { error: e.message };
      }
    },

    // Requirement: Delete requirement
    deleteRequirement: async (reqId) => {
      try {
        const res = await fetchWithFallback(`/requirements/${reqId}`, {
          method: 'DELETE'
        });
        return await res.json();
      } catch (e) {
        return { error: e.message };
      }
    },

    // Upload a scanned document and return its stored relative path
    uploadDocument: async (file) => {
      try {
        const form = new FormData();
        form.append('file', file);
        const res = await fetchWithFallback('/uploads', { method: 'POST', body: form });
        const data = await res.json();
        if (!res.ok) return { error: errorMessage(data && (data.error || data.message), 'Upload failed') };
        return data;
      } catch (e) {
        return { error: e.message };
      }
    },

    // User / Admin Login
    login: async (email, password) => {
      try {
        const res = await fetchWithFallback('/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, password })
        });
        const data = await res.json();
        if (!res.ok) {
          return { error: errorMessage(data && (data.error || data.message), 'Login failed') };
        }
        if (data.token) {
          try {
            localStorage.setItem('auth_token', data.token);
          } catch (e) { }
        }
        return data;
      } catch (e) {
        return { error: 'Unable to connect to Laravel server. Check Laragon status.' };
      }
    },

    // User Registration / Sign Up
    signup: async (userData) => {
      try {
        const res = await fetchWithFallback('/auth/signup', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(userData)
        });
        const data = await res.json();
        if (!res.ok) {
          return { error: errorMessage(data && (data.error || data.message), 'Registration failed') };
        }
        return data;
      } catch (e) {
        return { error: 'Unable to connect to Laravel server. Check Laragon status.' };
      }
    },

    // Change Password
    changePassword: async (userId, email, currentPassword, newPassword) => {
      try {
        const res = await fetchWithFallback('/auth/change-password', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            user_id: userId,
            email: email,
            current_password: currentPassword,
            new_password: newPassword
          })
        });
        const data = await res.json();
        if (!res.ok) {
          return { error: errorMessage(data && (data.error || data.message), 'Failed to update password') };
        }
        return data;
      } catch (e) {
        return { error: e.message };
      }
    },

    // Reset / Forgot Password
    resetPassword: async (email, newPassword) => {
      try {
        const res = await fetchWithFallback('/auth/reset-password', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: email,
            new_password: newPassword
          })
        });
        const data = await res.json();
        if (!res.ok) {
          return { error: errorMessage(data && (data.error || data.message), 'Failed to reset password') };
        }
        return data;
      } catch (e) {
        return { error: e.message };
      }
    }
  };

  if (typeof window !== 'undefined') {
    window.api = api;
  }

  return api;
});
