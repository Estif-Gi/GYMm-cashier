# Gym Cashier PWA (`@gym/cashier-pwa`)

Installable front-desk Progressive Web App for gym cashiers. Designed for desktop front-desk computers, tablets, and phones.

## Setup & Local Development

1. Copy `.env.example` to `.env` if you need to override the API base URL:
   ```bash
   cp apps/cashier-pwa/.env.example apps/cashier-pwa/.env
   ```
2. Install dependencies from the workspace root:
   ```bash
   bun install
   ```
   *(On Windows OneDrive folders, if Bun reports a link/EBUSY error, run `bun install --ignore-scripts --backend=copyfile`.)*
3. Start the development server (port `5175`):
   ```bash
   bun run dev
   ```
4. Type-check and build for production:
   ```bash
   bun run typecheck
   bun run build
   ``` 

## API Base URL, Proxy, and Allowed Origins

- **Default (`VITE_API_BASE_URL=/api/v1`)**: `vite.config.ts` proxies `/api` to `http://localhost:3000` with `changeOrigin: false` in both `vite dev` (port `5175`) and `vite preview` (port `4175`).
- **Backend `ALLOWED_ORIGINS`**: When running `cashier-pwa` against the backend API, include `http://localhost:5175` (dev) and `http://localhost:4175` (preview) — or your deployed HTTPS origin — in the backend's `ALLOWED_ORIGINS` environment variable so credentialed cookie refresh (`/api/v1/auth/refresh`) and CORS requests are permitted.
- **Cross-origin deployments**: Set `VITE_API_BASE_URL=https://api.example.com/api/v1` and ensure the backend cookie/CORS configuration allows the PWA origin.

## HTTPS & Camera Access on Phones

Browsers only expose `navigator.mediaDevices.getUserMedia` (rear camera QR scanning) in **secure contexts** (`https://...` or `http://localhost`). When testing on a physical phone over LAN, serve the app behind HTTPS (for example via a local TLS reverse proxy or tunnel) and add that HTTPS origin to `ALLOWED_ORIGINS`. If camera permission is denied or unavailable, cashiers can use manual member check-in or paste a QR token.

## Offline & Privacy Rules

- `public/sw.js` caches only static assets (`/offline.html`, icons, manifest, and built `/assets/*.js|css|woff2`).
- `/api/` requests and requests carrying `Authorization` headers are never cached.
- Access tokens, invitation tokens, receipt images, and QR tokens are kept in memory only and never persisted to `localStorage`, `sessionStorage`, or URLs.

## Backend Gaps Documented

1. **Cashier-safe trainer lookup (`GET /gyms/:gymId/trainers`)**:
   - Currently restricted to `["OWNER"]` in `controllers/people.controller.ts`.
   - Impact: Cashiers cannot browse or pick a trainer for manual check-in, and the read-only Sessions agenda cannot resolve `trainerGymUserIds` to trainer names.
   - Mitigation in Cashier PWA: Trainer QR scanning (`POST /gyms/:gymId/attendance` with `qrToken`) remains enabled and verified; the manual trainer picker is omitted until a cashier-authorized trainer lookup endpoint is added.
2. **Server-side member search (`GET /gyms/:gymId/members`)**:
   - Currently supports cursor pagination (`limit`, `after`) without a server-side search query parameter.
   - Mitigation in Cashier PWA: Uses cursor pagination ("Load more members") and clearly displays the loaded search scope when filtering by `displayName` or `memberNumber`.
