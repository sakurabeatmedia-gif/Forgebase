// ForgeBase Console — API endpoint configuration.
//
// This file is loaded BEFORE the console bundle (see index.html), so the
// API base URL can be changed WITHOUT rebuilding the console: edit the
// one line below, re-upload this file, hard-refresh the console.
//
// HOW TO POINT THE CONSOLE AT A REAL BACKEND:
//   1. Set window.__FORGEBASE_API__ to the public base URL of the
//      ForgeBase API (no trailing slash, no path suffix — the console
//      appends paths like /auth/login, /api/v1/... itself).
//      Example: window.__FORGEBASE_API__ = "https://forge.example.com";
//   2. Leave it as the placeholder below and the console shows the
//      placeholder on its Settings page ("API base URL") and every API
//      call fails with a network error until a real URL is set.
//   3. Set it to "" (empty string) to use same-origin: the console calls
//      the API on the same host that serves this page.
//
// PLACEHOLDER (to be filled in by Tim API Endpoint + QA — do NOT ship
// a real backend URL here without their sign-off):
window.__FORGEBASE_API__ = "https://api.forgebase.example.com";
