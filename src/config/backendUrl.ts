/**
 * Centralized Backend URL resolver for NBKRIST Smart Notice Board
 * 
 * Guarantees that:
 * 1. Client browsers NEVER attempt to call http://localhost:5000 (which fails with network error).
 * 2. When deployed to Netlify (nbkristnoticeboard.netlify.app) or any external web host,
 *    requests are automatically routed to the live Render backend:
 *    https://nbkrist-smart-notice-board.onrender.com
 * 3. In the AI Studio Cloud Run preview (*.run.app) or local development,
 *    requests use same-origin relative paths (e.g. /api/storage/upload),
 *    which hit the Express server running on port 3000 directly.
 */

export const RENDER_BACKEND_URL = "https://nbkrist-smart-notice-board.onrender.com";

export function getResolvedBackendBaseUrl(): string {
  const envUrl = (import.meta.env.VITE_BACKEND_URL || "").trim().replace(/\/+$/, "");

  if (typeof window !== "undefined") {
    const hostname = window.location.hostname.toLowerCase();
    const isLocalhost = hostname === "localhost" || hostname === "127.0.0.1" || hostname === "0.0.0.0";
    const isCloudRunPreview = hostname.endsWith(".run.app");

    // Case 1: Deployed on Netlify or any external domain
    if (hostname.includes("netlify.app") || (!isLocalhost && !isCloudRunPreview)) {
      // If VITE_BACKEND_URL is missing, contains localhost:5000, or has placeholder text:
      if (!envUrl || envUrl.includes("localhost") || envUrl.includes("127.0.0.1") || envUrl.includes("YOUR-BACKEND")) {
        return RENDER_BACKEND_URL;
      }
      return envUrl;
    }

    // Case 2: Running in AI Studio Cloud Run preview (ais-*.run.app) or container localhost
    // Frontend and backend run inside the same container on port 3000.
    // localhost:5000 is invalid because Vite/Express is on port 3000.
    if (envUrl.includes("localhost:5000") || envUrl.includes("YOUR-BACKEND") || isCloudRunPreview) {
      return ""; // Use relative path to hit same-origin Express server
    }
  }

  // Case 3: Valid custom remote backend URL provided
  if (envUrl && !envUrl.includes("localhost") && !envUrl.includes("YOUR-BACKEND")) {
    return envUrl;
  }

  return "";
}

export function getBackendApiUrl(endpoint: string): string {
  const cleanEndpoint = endpoint.startsWith("/") ? endpoint : `/${endpoint}`;
  const base = getResolvedBackendBaseUrl();
  return base ? `${base}${cleanEndpoint}` : cleanEndpoint;
}
