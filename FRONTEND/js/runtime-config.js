// ---------------------------------------------------------------------------
// Runtime API configuration (safe default)
// ---------------------------------------------------------------------------
// Local development: leave API_BASE_URL empty. js/api.js auto-detects the
// Laravel host (127.0.0.1:8000, Laragon, etc.).
//
// Vercel: the build step (scripts/vercel-build.js) regenerates this file from
// the API_BASE_URL environment variable in Project Settings, e.g.
//   API_BASE_URL = https://YOUR-NGROK-DOMAIN.ngrok-free.app/api
//
// Never put database credentials, APP_KEY, or your ngrok authtoken here.
// ---------------------------------------------------------------------------
window.__APP_CONFIG__ = window.__APP_CONFIG__ || {
  API_BASE_URL: ''
};
