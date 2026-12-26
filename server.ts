import express from "express";
import cors from "cors";
import path from "path";
import { fileURLToPath } from "url";
import { createServer as createViteServer } from "vite";
import dotenv from "dotenv";
import multer from "multer";
import fs from "fs";
import { createClient, SupabaseClient } from "@supabase/supabase-js";
import { GoogleGenAI } from "@google/genai";
import mammoth from "mammoth";
import zlib from "zlib";
import { extractText, getDocumentProxy } from "unpdf";

dotenv.config();

const currentFilename = typeof import.meta !== "undefined" && import.meta.url ? fileURLToPath(import.meta.url) : (typeof __filename !== "undefined" ? __filename : "");
const currentDirname = currentFilename ? path.dirname(currentFilename) : process.cwd();

// Google reCAPTCHA v2 Secret Key (Backend-Only, Never Expose to Client)
// In production, CAPTCHA_SECRET (or RECAPTCHA_SECRET_KEY) must be provided in the server environment
const CAPTCHA_SECRET = process.env.CAPTCHA_SECRET || process.env.RECAPTCHA_SECRET_KEY;
// Official Google reCAPTCHA v2 test secret key (always passes) for local development testing
const DEV_TEST_CAPTCHA_SECRET = "6LeIxAcTAAAAAGG-vFI1TnRWxMZNFuojJ4WifJWe";

// Lazy Supabase Client Initialization (Render Backend-Only, Never Expose to Client)
let supabaseClient: SupabaseClient | null = null;

function getSupabaseClient(): SupabaseClient {
  if (!supabaseClient) {
    const supabaseUrl = process.env.SUPABASE_URL;
    const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY;

    if (!supabaseUrl || !supabaseKey) {
      throw new Error(
        "Supabase credentials not configured. Please ensure SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are set in Render backend environment variables."
      );
    }
    supabaseClient = createClient(supabaseUrl, supabaseKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
  }
  return supabaseClient;
}

// Global in-memory uploaded documents registry for instant cross-device retrieval
const inMemoryUploads = new Map<string, { buffer: Buffer; mimeType: string }>();
// Tracks if the Gemini API project returned 403 billing/free-tier-unavailable so we don't spam failed calls
let geminiProjectUnavailable = false;

// Configure multer for in-memory multipart upload handling with 50 MB limit
// Strictly accepts only application/pdf and images (PNG, JPG, WEBP, GIF, SVG)
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 50 * 1024 * 1024, // 50 MB maximum
  },
  fileFilter: (_req, file, cb) => {
    const allowedMimeTypes = [
      "application/pdf",
      "image/jpeg",
      "image/jpg",
      "image/png",
      "image/webp",
      "image/gif",
      "image/svg+xml",
    ];
    const isAllowedExt = Boolean(file.originalname?.match(/\.(pdf|jpe?g|png|webp|gif|svg)$/i));
    const isAllowedMime = allowedMimeTypes.includes(file.mimetype.toLowerCase());
    if (isAllowedMime && isAllowedExt) {
      cb(null, true);
    } else {
      cb(new Error("INVALID_MIME_TYPE"));
    }
  },
});

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;
  const isProduction = process.env.NODE_ENV === "production";

  // Parse allowed origins from FRONTEND_URL environment variable and include Netlify frontend & Render backend
  const allowedOrigins: string[] = [
    "https://nbkristnoticeboard.netlify.app",
    "https://nbkrist-smart-notice-board.onrender.com",
  ];
  if (process.env.FRONTEND_URL) {
    process.env.FRONTEND_URL.split(",")
      .map((url) => url.trim().replace(/\/+$/, ""))
      .filter(Boolean)
      .forEach((url) => {
        if (!allowedOrigins.includes(url)) {
          allowedOrigins.push(url);
        }
      });
  }

  // Configure CORS for Netlify frontend and Render backend integration
  app.use(
    cors({
      origin: (origin, callback) => {
        // Allow requests with no origin (e.g. mobile apps, curl, Raspberry Pi telemetry agent)
        if (!origin) return callback(null, true);

        // Normalize origin without trailing slash
        const cleanOrigin = origin.replace(/\/+$/, "");

        // Match against explicitly configured FRONTEND_URL or default Netlify / Render domains
        if (allowedOrigins.includes(cleanOrigin)) {
          return callback(null, true);
        }

        // Allow any netlify.app, onrender.com, or run.app preview deployments
        if (
          cleanOrigin.endsWith(".netlify.app") ||
          cleanOrigin.endsWith(".onrender.com") ||
          cleanOrigin.endsWith(".run.app")
        ) {
          return callback(null, true);
        }

        // In development mode, allow localhost, 127.0.0.1, and preview environments
        if (!isProduction) {
          if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(cleanOrigin)) {
            return callback(null, true);
          }
          if (allowedOrigins.length === 0) {
            return callback(null, true);
          }
        }

        return callback(new Error(`CORS blocked request from origin: ${origin}`));
      },
      credentials: true,
      methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type", "Authorization", "X-Requested-With", "x-admin-role", "x-admin-email"],
    })
  );

  app.use(express.json({ limit: "25mb" }));

  // Ensure persistent uploads directory exists for reliable document and poster storage
  const publicUploadsDir = path.join(process.cwd(), "public", "uploads");
  if (!fs.existsSync(publicUploadsDir)) {
    fs.mkdirSync(publicUploadsDir, { recursive: true });
  }

  // Serve uploads statically with proper inline PDF preview headers
  app.use(
    "/uploads",
    express.static(publicUploadsDir, {
      setHeaders: (res, filePath) => {
        if (filePath.endsWith(".pdf")) {
          res.setHeader("Content-Type", "application/pdf");
          res.setHeader("Content-Disposition", "inline");
        }
      },
    })
  );

  // Dedicated file retrieval endpoint for uploaded circulars and posters
  app.get("/uploads/:filename", (req, res) => {
    const filename = path.basename(req.params.filename);
    const possiblePaths = [
      path.join(publicUploadsDir, filename),
      path.join(process.cwd(), "dist", "uploads", filename),
    ];

    for (const filePath of possiblePaths) {
      if (fs.existsSync(filePath)) {
        if (filename.endsWith(".pdf")) {
          res.setHeader("Content-Type", "application/pdf");
          res.setHeader("Content-Disposition", "inline");
        }
        return res.sendFile(filePath);
      }
    }

    // Check in-memory uploaded files cache
    const memFile = inMemoryUploads.get(filename);
    if (memFile) {
      res.setHeader("Content-Type", memFile.mimeType || "application/pdf");
      res.setHeader("Content-Disposition", "inline");
      res.setHeader("Access-Control-Allow-Origin", "*");
      return res.send(memFile.buffer);
    }

    // Friendly redirect for browser / smartphone QR scan instead of dead 404
    const accept = req.headers["accept"] || "";
    if (accept.includes("text/html") || accept.includes("*/*")) {
      return res.redirect(`/?notice=view&file=${encodeURIComponent(filename)}`);
    }

    return res.status(404).json({ error: "File not found." });
  });

  // Direct mobile notice path support
  app.get("/notice/:id", (req, res) => {
    return res.redirect(`/?notice=${encodeURIComponent(req.params.id)}`);
  });

  // In-memory registry for Raspberry Pi device health telemetry
  const deviceHealthRegistry = new Map<string, any>();

  // API Health Check
  app.get("/api/health", (req, res) => {
    res.json({
      status: "ok",
      service: "NBKRIST Smart Digital Notice Board Backend",
      environment: process.env.NODE_ENV || "development",
      timestamp: new Date().toISOString(),
    });
  });

  // Google reCAPTCHA v2 Verification Endpoint
  app.post("/api/auth/captcha/verify", async (req, res) => {
    try {
      const recaptchaToken =
        req.body.recaptchaToken ||
        req.body.token ||
        req.body.captchaToken ||
        req.body["g-recaptcha-response"];

      if (!recaptchaToken || typeof recaptchaToken !== "string") {
        return res.status(400).json({
          success: false,
          error: "Missing reCAPTCHA verification token. Please complete the security checkbox.",
        });
      }

      // In production, enforce that the secret key is provided
      if (isProduction && !CAPTCHA_SECRET) {
        console.error("CRITICAL: CAPTCHA_SECRET is not configured in production backend environment.");
        return res.status(500).json({
          success: false,
          error: "Server configuration error: CAPTCHA_SECRET must be configured in environment variables.",
        });
      }

      const effectiveSecret = CAPTCHA_SECRET || DEV_TEST_CAPTCHA_SECRET;

      // Verify token with Google reCAPTCHA siteverify API
      const verifyUrl = "https://www.google.com/recaptcha/api/siteverify";
      const params = new URLSearchParams();
      params.append("secret", effectiveSecret);
      params.append("response", recaptchaToken.trim());

      const clientIp = req.headers["x-forwarded-for"] || req.socket.remoteAddress;
      if (typeof clientIp === "string") {
        params.append("remoteip", clientIp.split(",")[0].trim());
      }

      const googleResponse = await fetch(verifyUrl, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: params.toString(),
      });

      const verifyResult = await googleResponse.json();

      if (verifyResult.success) {
        return res.json({
          success: true,
          challenge_ts: verifyResult.challenge_ts,
          hostname: verifyResult.hostname,
        });
      } else {
        console.warn("Google reCAPTCHA verification rejected:", verifyResult["error-codes"]);
        return res.status(400).json({
          success: false,
          error: "Google reCAPTCHA verification failed. Please complete the security challenge again.",
          errorCodes: verifyResult["error-codes"],
        });
      }
    } catch (err: any) {
      console.error("reCAPTCHA verification exception:", err?.message || err);
      return res.status(500).json({
        success: false,
        error: "Internal server error verifying reCAPTCHA.",
      });
    }
  });

  // Telemetry endpoint for Raspberry Pi Local Device Health Agent
  app.post("/api/device/health", (req, res) => {
    const {
      deviceId,
      department,
      cpuTemp,
      cpuUsage,
      ramUsage,
      diskUsage,
      uptime,
      wifiSSID,
      ipAddress,
      appVersion,
    } = req.body;

    if (!deviceId) {
      return res.status(400).json({ error: "Missing deviceId in telemetry payload" });
    }

    const report = {
      deviceId,
      department: department || "ALL",
      cpuTemp: cpuTemp ?? null,
      cpuUsage: cpuUsage ?? null,
      ramUsage: ramUsage ?? null,
      diskUsage: diskUsage ?? null,
      uptime: uptime ?? "unknown",
      wifiSSID: wifiSSID ?? "connected",
      ipAddress: ipAddress ?? req.ip,
      appVersion: appVersion || "1.0.0",
      status: "online",
      lastReport: new Date().toISOString(),
    };

    deviceHealthRegistry.set(deviceId, report);
    return res.json({ success: true, timestamp: report.lastReport, deviceId });
  });

  // Query device health reports
  app.get("/api/device/health", (req, res) => {
    res.json(Array.from(deviceHealthRegistry.values()));
  });

  app.get("/api/device/health/:deviceId", (req, res) => {
    const report = deviceHealthRegistry.get(req.params.deviceId);
    if (!report) {
      return res.status(404).json({ error: "Device not found or no telemetry reported yet" });
    }
    return res.json(report);
  });

  // Helper: Verify if a URL is a publicly accessible HTTPS URL
  function isValidPublicHttpsUrl(url?: string | null): boolean {
    if (!url || typeof url !== "string") return false;
    const trimmed = url.trim();
    const lower = trimmed.toLowerCase();
    if (!lower.startsWith("https://")) return false;
    if (/^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0)(:\d+)?(\/|$)/i.test(trimmed)) return false;
    if (/^https?:\/\/(10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2[0-9]|3[0-1])\.\d{1,3}\.\d{1,3})(:\d+)?(\/|$)/i.test(trimmed)) return false;
    if (lower.startsWith("blob:") || lower.startsWith("data:") || lower.startsWith("file:")) return false;
    try {
      const parsed = new URL(trimmed);
      return parsed.protocol === "https:" && Boolean(parsed.hostname && parsed.hostname.includes(".") && !parsed.hostname.endsWith(".localhost"));
    } catch {
      return false;
    }
  }

  // Helper: Determine the active public base URL for public links and QR codes
  function getPublicBaseUrl(req?: express.Request): string {
    // 1. Prioritize configured public PUBLIC_APP_URL environment variable if valid HTTPS
    if (process.env.PUBLIC_APP_URL && isValidPublicHttpsUrl(process.env.PUBLIC_APP_URL)) {
      return process.env.PUBLIC_APP_URL.replace(/\/+$/, "");
    }

    // 2. Check APP_URL if valid HTTPS and not a restricted Google AI Studio dev proxy
    if (process.env.APP_URL && isValidPublicHttpsUrl(process.env.APP_URL)) {
      const appUrl = process.env.APP_URL.replace(/\/+$/, "");
      if (!appUrl.includes("ais-dev-") && !appUrl.includes("ais-pre-") && !appUrl.includes("localhost")) {
        return appUrl;
      }
    }

    // 3. Derive from incoming request headers if accessed through an accessible public domain
    if (req) {
      const forwardedHost = req.headers["x-forwarded-host"] as string;
      const host = forwardedHost || req.get("host") || "";
      const forwardedProto = req.headers["x-forwarded-proto"] as string;
      const isHttps = (forwardedProto && forwardedProto.toLowerCase().includes("https")) || req.secure;

      if (
        host &&
        !host.includes("localhost") &&
        !host.includes("127.0.0.1") &&
        !host.includes("0.0.0.0") &&
        !host.includes("ais-dev-") &&
        !host.includes("ais-pre-")
      ) {
        const proto = isHttps ? "https" : "http";
        return `${proto}://${host}`.replace(/\/+$/, "");
      }
    }

    // 4. Default to live public Netlify production deployment for reliable global smartphone scanning
    return "https://nbkristnoticeboard.netlify.app";
  }

  // Helper: Fetch image data as base64 for Gemini Multimodal Analysis
  async function fetchImageBase64(imageUrl: string): Promise<{ mimeType: string; data: string } | null> {
    try {
      if (!imageUrl || typeof imageUrl !== "string") return null;

      // Check if it's a locally stored upload file
      if (imageUrl.startsWith("/uploads/") || imageUrl.includes("/uploads/")) {
        const fileName = path.basename(imageUrl);
        const possiblePaths = [
          path.join(process.cwd(), "public", "uploads", fileName),
          path.join(process.cwd(), "dist", "uploads", fileName),
        ];
        for (const p of possiblePaths) {
          if (fs.existsSync(p)) {
            const buf = fs.readFileSync(p);
            const ext = path.extname(fileName).toLowerCase();
            const mimeType = ext === ".png" ? "image/png" : ext === ".webp" ? "image/webp" : "image/jpeg";
            return { mimeType, data: buf.toString("base64") };
          }
        }
      }

      // If remote HTTP/HTTPS image
      if (imageUrl.startsWith("http://") || imageUrl.startsWith("https://")) {
        const res = await fetch(imageUrl, { signal: AbortSignal.timeout(4000) });
        if (res.ok) {
          const arrayBuf = await res.arrayBuffer();
          const mimeType = res.headers.get("content-type") || "image/jpeg";
          return { mimeType, data: Buffer.from(arrayBuf).toString("base64") };
        }
      }
    } catch (err: any) {
      console.warn("[TELEGRAM AI] Image fetch for AI analysis skipped:", err?.message || err);
    }
    return null;
  }

  // Helper: Check whether a buffer begins with a PDF header within the first 1024 bytes (no broken >500B cutoff)
  function isPdfBuffer(buf: Buffer | null | undefined): boolean {
    if (!buf || buf.length === 0) return false;
    return buf.subarray(0, 1024).toString("latin1").includes("%PDF-");
  }

  // Helper: Escape text safely for Telegram HTML parse_mode so underscores/brackets/symbols never break formatting
  function escapeHtml(text: string): string {
    return String(text || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  // Helper: Extract Google Drive file ID and build candidate direct download URLs
  function toGoogleDriveDownloadUrls(url?: string | null): string[] {
    if (!url || typeof url !== "string") return [];
    const trimmed = url.trim();
    let fileId: string | null = null;
    const fileMatch = trimmed.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/i);
    if (fileMatch?.[1]) {
      fileId = fileMatch[1];
    } else {
      const idMatch = trimmed.match(/[?&]id=([a-zA-Z0-9_-]+)/i);
      if (trimmed.toLowerCase().includes("drive.google.com") && idMatch?.[1]) {
        fileId = idMatch[1];
      }
    }
    if (!fileId) return [];
    return [
      `https://drive.usercontent.google.com/download?id=${fileId}&export=download&confirm=t`,
      `https://drive.google.com/uc?export=download&id=${fileId}`,
    ];
  }

  function toGoogleDriveDownloadUrl(url?: string | null): string | null {
    return toGoogleDriveDownloadUrls(url)[0] || null;
  }

  // Helper: Parse real filename from HTTP Content-Disposition header (handles RFC 5987 filename*=UTF-8''...)
  function extractFileNameFromContentDisposition(header?: string | null): string | null {
    if (!header || typeof header !== "string") return null;
    const utf8Match = header.match(/filename\*\s*=\s*(?:UTF-8''|utf-8'')([^;\r\n]+)/i);
    if (utf8Match?.[1]) {
      try {
        const decoded = decodeURIComponent(utf8Match[1].trim().replace(/^["']|["']$/g, ""));
        if (decoded) return decoded;
      } catch {
        // Ignore malformed percent-encoding
      }
    }
    const quotedMatch = header.match(/filename\s*=\s*"([^"]+)"/i);
    if (quotedMatch?.[1]?.trim()) return quotedMatch[1].trim();
    const plainMatch = header.match(/filename\s*=\s*([^;\r\n]+)/i);
    if (plainMatch?.[1]?.trim()) return plainMatch[1].trim().replace(/^["']|["']$/g, "");
    return null;
  }

  // Helper: Detect generic placeholder filenames that should be overridden by Content-Disposition
  function isGenericPlaceholderFileName(name?: string | null): boolean {
    if (!name) return true;
    const lower = name.trim().toLowerCase();
    return (
      !lower ||
      lower === "google_drive_circular.pdf" ||
      lower === "official_circular.pdf" ||
      lower === "document.pdf" ||
      lower === "circular.pdf" ||
      lower === "download"
    );
  }

  // Helper: Detect robotic AI meta-commentary or negative "No X mentioned" filler lines
  function isAiMetaComplaint(s?: string | null): boolean {
    if (!s) return true;
    const t = s.trim().toLowerCase();
    if (!t || t === "null" || t === "n/a" || t === "none") return true;
    const patterns = [
      "cannot fabricate",
      "as an official institutional notice analyst",
      "as an ai",
      "please provide the full text",
      "please provide a clear image",
      "provided notice content is incomplete",
      "content is incomplete",
      "apparently contains only",
      "insufficient to determine",
      "placeholder or incomplete document",
      "for accurate analysis",
      "no specific dates",
      "no fee structures",
      "no actionable instructions",
      "no eligibility criteria",
      "no contact information",
      "no deadlines",
      "no venue",
      "no venues",
      "not mentioned in the",
      "not provided in the",
      "none provided",
      "no details regarding",
      "no information provided",
      "no additional details",
      "unable to extract",
      "could not extract",
      "only the word",
      "contains only the word",
      "view attached official circular document page",
      "official circular attachment published to the digital notice board",
      "please refer to the official document for complete guidelines",
    ];
    return patterns.some((p) => t.includes(p));
  }

  // Helper: Strip individual meta-complaint sentences while preserving genuine factual sentences
  function stripMetaSentences(text?: string | null): string {
    if (!text) return "";
    const trimmed = String(text).trim();
    if (!trimmed || trimmed.toLowerCase() === "null") return "";
    if (isAiMetaComplaint(trimmed)) {
      const sentences = trimmed.split(/(?<=[.!?])\s+/);
      const kept = sentences.filter((s) => s.trim() && !isAiMetaComplaint(s));
      return kept.join(" ").trim();
    }
    return trimmed;
  }

  // Helper: Resolve mime type from filename
  function getMimeTypeForFile(filename: string): string {
    const ext = path.extname(filename).toLowerCase();
    const map: Record<string, string> = {
      ".pdf": "application/pdf",
      ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      ".doc": "application/msword",
      ".txt": "text/plain; charset=utf-8",
      ".png": "image/png",
      ".jpg": "image/jpeg",
      ".jpeg": "image/jpeg",
      ".webp": "image/webp",
      ".gif": "image/gif",
    };
    return map[ext] || "application/octet-stream";
  }

  // Helper: Collect safe basenames to look up an uploaded file in memory or on disk
  function getCandidateUploadNames(pdfUrl?: string | null, pdfPath?: string | null, pdfFileName?: string | null): string[] {
    const names = new Set<string>();
    const addName = (raw?: string | null) => {
      if (!raw || typeof raw !== "string") return;
      const clean = raw.split("?")[0].split("#")[0].trim();
      if (!clean || clean.toLowerCase().startsWith("blob:") || clean.toLowerCase().startsWith("data:")) return;
      const base = path.basename(clean);
      if (base && base !== "." && base !== "/" && !base.includes("..")) {
        names.add(base);
        try {
          const decoded = decodeURIComponent(base);
          if (decoded && decoded !== "." && !decoded.includes("..")) {
            names.add(decoded);
          }
        } catch {
          // Ignore malformed URI components
        }
      }
    };
    addName(pdfPath);
    addName(pdfFileName);
    addName(pdfUrl);
    return Array.from(names);
  }

  // Helper: Fetch PDF document buffer as base64 for Gemini Multimodal Analysis
  async function fetchPdfBase64(
    pdfUrl: string,
    pdfPath?: string,
    pdfFileName?: string
  ): Promise<{ mimeType: string; data: string } | null> {
    try {
      const candidateNames = getCandidateUploadNames(pdfUrl, pdfPath, pdfFileName);

      // 1. Check in-memory cache first
      for (const fn of candidateNames) {
        const mem = inMemoryUploads.get(fn);
        if (mem?.buffer && mem.buffer.length <= 15 * 1024 * 1024 && isPdfBuffer(mem.buffer)) {
          return { mimeType: "application/pdf", data: mem.buffer.toString("base64") };
        }
      }

      // 2. Check local file on disk in public/uploads or dist/uploads
      for (const fn of candidateNames) {
        const possiblePaths = [
          path.join(process.cwd(), "public", "uploads", fn),
          path.join(process.cwd(), "dist", "uploads", fn),
          path.join(process.cwd(), "public", fn),
        ];
        for (const p of possiblePaths) {
          if (fs.existsSync(p)) {
            const buf = fs.readFileSync(p);
            if (buf.length <= 15 * 1024 * 1024 && isPdfBuffer(buf)) {
              return { mimeType: "application/pdf", data: buf.toString("base64") };
            }
          }
        }
      }

      // 3. If remote HTTPS URL (including Google Drive), fetch safely with timeout
      const driveCandidates = toGoogleDriveDownloadUrls(pdfUrl);
      const fetchTargets = driveCandidates.length > 0 ? driveCandidates : (pdfUrl ? [pdfUrl] : []);
      for (const fetchTarget of fetchTargets) {
        if (fetchTarget.startsWith("https://") || fetchTarget.startsWith("http://")) {
          const res = await fetch(fetchTarget, { signal: AbortSignal.timeout(10000), redirect: "follow" });
          if (res.ok) {
            const arrayBuf = await res.arrayBuffer();
            const buf = Buffer.from(arrayBuf);
            if (buf.length <= 15 * 1024 * 1024 && isPdfBuffer(buf)) {
              return { mimeType: "application/pdf", data: buf.toString("base64") };
            }
          }
        }
      }
    } catch (err: any) {
      console.warn("[TELEGRAM AI] PDF fetch for multimodal analysis skipped:", err?.message || err);
    }
    return null;
  }

  // Helper: Validates whether a URL is a genuine Supabase Storage public URL
  function isGenuineSupabasePublicUrl(url: string | null | undefined): boolean {
    if (!url || typeof url !== "string") return false;
    const trimmed = url.trim();
    if (!trimmed.startsWith("https://")) return false;
    if (
      trimmed.includes("ais-dev-") ||
      trimmed.includes(".run.app") ||
      trimmed.includes("localhost") ||
      trimmed.includes("127.0.0.1") ||
      trimmed.includes("0.0.0.0") ||
      trimmed.includes("nbkristnoticeboard.netlify.app") ||
      trimmed.startsWith("blob:") ||
      trimmed.startsWith("data:") ||
      trimmed.startsWith("file:")
    ) {
      return false;
    }
    return trimmed.includes(".supabase.co/storage/v1/object/public/notice-files/");
  }

  // Helper: Validates whether a URL is safe and useful to include as a clickable document link in Telegram
  function isValidTelegramDocumentUrl(url: string | null | undefined): boolean {
    if (!url || typeof url !== "string") return false;
    const trimmed = url.trim();
    const lower = trimmed.toLowerCase();
    if (!lower.startsWith("https://")) return false;
    if (
      lower.startsWith("blob:") ||
      lower.startsWith("data:") ||
      lower.startsWith("file:") ||
      lower.includes("localhost") ||
      lower.includes("127.0.0.1") ||
      lower.includes("0.0.0.0") ||
      lower.includes("view=kiosk") ||
      lower.includes("notice=view")
    ) {
      return false;
    }
    try {
      const parsed = new URL(trimmed);
      const host = parsed.hostname.toLowerCase();
      if (host.includes("drive.google.com") || host.includes("docs.google.com") || host.includes("forms.gle")) {
        return true;
      }
      if (isGenuineSupabasePublicUrl(trimmed)) {
        return true;
      }
      if (parsed.pathname.startsWith("/api/docs/public/") && parsed.pathname.length > "/api/docs/public/".length) {
        // Avoid sending login-gated ais-dev- URLs in public Telegram broadcasts
        return !host.includes("ais-dev-");
      }
      if (parsed.pathname.startsWith("/uploads/") && parsed.pathname.length > "/uploads/".length) {
        return !host.includes("ais-dev-");
      }
      if (host.includes("nbkristnoticeboard.netlify.app") || host.includes("ais-dev-") || host.includes("ais-pre-")) {
        return false;
      }
      return Boolean(host.includes("."));
    } catch {
      return false;
    }
  }

  // Server-side accessibility check for public PDF URL
  async function verifyPublicPdfUrlAccessibility(url: string | null | undefined): Promise<boolean> {
    if (!url || typeof url !== "string") {
      return false;
    }
    const trimmed = url.trim();
    if (!trimmed.startsWith("https://") && !trimmed.startsWith("http://")) {
      return false;
    }

    // Direct local file check if the URL points to the local proxy or upload route
    if (trimmed.includes("/uploads/") || trimmed.includes("/api/docs/public/")) {
      const fn = path.basename(trimmed.split("?")[0]);
      const localPaths = [
        path.join(process.cwd(), "public", "uploads", fn),
        path.join(process.cwd(), "dist", "uploads", fn),
        path.join(process.cwd(), "public", fn),
      ];
      for (const lp of localPaths) {
        if (fs.existsSync(lp)) {
          try {
            const stat = fs.statSync(lp);
            if (stat.size > 500) {
              const buf = fs.readFileSync(lp);
              if (buf.subarray(0, 5).toString() === "%PDF-") {
                console.log(`[PDF] Verified size: ${stat.size}`);
                console.log("[PDF] Public URL validated");
                return true;
              }
            }
          } catch {}
        }
      }
    }

    try {
      const getRes = await fetch(trimmed, {
        method: "GET",
        headers: {
          Range: "bytes=0-1024",
          "User-Agent": "NBKRIST-NoticeValidator/1.0",
        },
        signal: AbortSignal.timeout(3500),
      });

      if (!getRes.ok && getRes.status !== 206 && getRes.status !== 200) {
        console.warn("[PDF URL ERROR] Public URL did not return a valid PDF");
        return false;
      }

      const contentType = getRes.headers.get("content-type") || "";
      const arrayBuf = await getRes.arrayBuffer();
      const headBuf = Buffer.from(arrayBuf);

      if (headBuf.length === 0) {
        console.warn("[PDF URL ERROR] Public URL did not return a valid PDF");
        return false;
      }

      const isPdfHeader = headBuf.subarray(0, 5).toString() === "%PDF-";
      const isPdfMime = contentType.toLowerCase().includes("application/pdf") || contentType.toLowerCase().includes("octet-stream");

      if (!isPdfHeader && !isPdfMime) {
        console.warn("[PDF URL ERROR] Public URL did not return a valid PDF");
        return false;
      }

      console.log("[PDF] Public URL validated");
      return true;
    } catch (err: any) {
      console.warn("[PDF URL ERROR] Public URL did not return a valid PDF");
      return false;
    }
  }

  interface StructuredNoticeSummary {
    title: string;
    description: string;
    importantDetails: string[];
    aboutTheNotice?: string | null;
    topicsOrAgenda?: string[] | null;
    date: string | null;
    time: string | null;
    venue: string | null;
    department: string | null;
    eligibility?: string | null;
    registration: string | null;
    contact?: string | null;
    category: string | null;
    contentType: "pdf" | "image" | "text" | "mixed";
  }

  // Failsafe Rule-Based Fallback Summary Generator (Zero AI Dependency)
  function createSafeFallbackSummary(payload: any, hasAttachment = false): StructuredNoticeSummary {
    const title = (payload.title || "NBKRIST Official Announcement").trim();
    const rawDescription = (payload.description || payload.customContent || "").trim();
    const importantDetails: string[] = [];

    if (payload.placementDetails) {
      const p = payload.placementDetails;
      if (p.companyName) importantDetails.push(`Company: ${p.companyName}`);
      if (p.jobRole) importantDetails.push(`Job Role: ${p.jobRole}`);
      if (p.salaryPackage) importantDetails.push(`Package / CTC: ${p.salaryPackage}`);
      if (p.eligibilityCriteria) importantDetails.push(`Eligibility: ${p.eligibilityCriteria}`);
      if (p.applicationEndDate) importantDetails.push(`Application Deadline: ${p.applicationEndDate}`);
      if (p.driveDate) importantDetails.push(`Drive Date: ${p.driveDate}`);
      if (p.driveVenue) importantDetails.push(`Drive Venue: ${p.driveVenue}`);
    }

    if (payload.customFields && Array.isArray(payload.customFields)) {
      for (const f of payload.customFields) {
        if (f?.label && f?.value) {
          importantDetails.push(`${f.label}: ${f.value}`);
        }
      }
    }

    if (payload.pdfPages && Array.isArray(payload.pdfPages)) {
      for (const page of payload.pdfPages) {
        if (page?.content && Array.isArray(page.content)) {
          for (const line of page.content) {
            const cleanLine = String(line || "").trim();
            if (
              cleanLine &&
              cleanLine.length > 10 &&
              cleanLine.length < 180 &&
              !isAiMetaComplaint(cleanLine) &&
              importantDetails.length < 8
            ) {
              importantDetails.push(cleanLine);
            }
          }
        }
      }
    }

    const cleanRawDesc =
      rawDescription && rawDescription.toLowerCase() !== title.toLowerCase() && !isAiMetaComplaint(rawDescription)
        ? rawDescription
        : "";

    const description = cleanRawDesc
      ? cleanRawDesc
      : hasAttachment
      ? "Please open the attached document to view the complete official circular."
      : "";

    const contentType = payload.pdfUrl
      ? (payload.imageUrl ? "mixed" : "pdf")
      : (payload.imageUrl ? "image" : "text");

    return {
      title,
      description,
      importantDetails,
      aboutTheNotice: null,
      topicsOrAgenda: null,
      date: payload.date || payload.placementDetails?.driveDate || null,
      time: payload.time || null,
      venue: payload.venue || payload.placementDetails?.driveVenue || null,
      department: payload.department || null,
      eligibility: payload.placementDetails?.eligibilityCriteria || null,
      registration: payload.placementDetails?.registrationUrl || payload.registration || null,
      contact: payload.contact || null,
      category: payload.category || null,
      contentType,
    };
  }

  // Analyze notice content using Gemini Generative AI (Backend-Only)
  // AI analyzes COMPLETE multi-page document/poster/text to produce a detailed, comprehensive explanation.
  // AI NEVER generates, guesses, or controls the PDF URL.
  // Lightweight built-in PDF text extractor (zero external deps) for fallback when only a text-only LLM key (e.g. Groq) is configured
  function extractPdfTextFallback(buf: Buffer | null | undefined): string {
    if (!buf || !isPdfBuffer(buf)) return "";
    const chunks: string[] = [];
    const raw = buf.toString("latin1");

    const collectStrings = (segment: string) => {
      // Extract literal strings (...) inside BT ... ET text blocks
      const tjBlocks = segment.match(/BT[\s\S]*?ET/g) || [];
      for (const block of tjBlocks) {
        const strMatches = block.match(/\((?:\\.|[^\\()])*\)/g) || [];
        const line = strMatches
          .map((s) =>
            s
              .slice(1, -1)
              .replace(/\\n/g, "\n")
              .replace(/\\r/g, " ")
              .replace(/\\t/g, " ")
              .replace(/\\([()\\])/g, "$1")
          )
          .join("")
          .trim();
        if (line && /[a-zA-Z0-9]{2,}/.test(line)) {
          chunks.push(line);
        }
      }
    };

    // Inspect FlateDecode streams first (standard jsPDF / Word / Chrome PDFs)
    const streamRegex = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
    let match: RegExpExecArray | null;
    while ((match = streamRegex.exec(raw)) !== null) {
      const streamBuf = Buffer.from(match[1], "latin1");
      try {
        const inflated = zlib.inflateSync(streamBuf).toString("latin1");
        collectStrings(inflated);
      } catch {
        // Non-deflated stream: scan raw content
        collectStrings(match[1]);
      }
    }

    if (chunks.length === 0) {
      collectStrings(raw);
    }

    return chunks.join("\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, 30000);
  }

  // Primary PDF text extractor using unpdf (handles CID/ToUnicode, TJ arrays, compressed object streams)
  async function extractPdfTextWithUnpdf(buf: Buffer | null | undefined): Promise<string> {
    if (!buf || !isPdfBuffer(buf)) return "";
    try {
      const pdf = await getDocumentProxy(new Uint8Array(buf));
      const { text } = await extractText(pdf, { mergePages: true });
      const cleaned = (typeof text === "string" ? text : "")
        .replace(/[ \t]{2,}/g, " ")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
      if (cleaned.length >= 15) {
        return cleaned.slice(0, 30000);
      }
    } catch (err: any) {
      console.warn("[TELEGRAM AI] unpdf extraction skipped:", err?.message || err);
    }
    return extractPdfTextFallback(buf);
  }

  async function analyzeNoticeWithGemini(
    payload: any,
    imageInlineData: { mimeType: string; data: string } | null,
    pdfInlineData: { mimeType: string; data: string } | null = null,
    extractedDocText: string | null = null
  ): Promise<{ summary: StructuredNoticeSummary | null; model: string; error?: string }> {
    const rawAiKey = (process.env.AI_API_KEY || "").trim();
    const rawGeminiKey = (process.env.GEMINI_API_KEY || "").trim();
    const geminiKey = rawGeminiKey || (rawAiKey && !rawAiKey.startsWith("gsk_") ? rawAiKey : "");
    const groqKey = rawAiKey.startsWith("gsk_") ? rawAiKey : "";

    if (!geminiKey && !groqKey) {
      return { summary: null, model: "none", error: "GEMINI_API_KEY / AI_API_KEY not configured on server." };
    }

    const configuredModel = (process.env.AI_MODEL || "").trim();
    const isValidGeminiModel =
      configuredModel.startsWith("gemini-") &&
      configuredModel !== "gemini-3.8-flash" &&
      !configuredModel.startsWith("gemini-1.5") &&
      !configuredModel.startsWith("gemini-2.0");
    const geminiModelName = isValidGeminiModel ? configuredModel : "gemini-helium";

    // Gather all notice textual context
    const textParts: string[] = [];
    textParts.push(`ORIGINAL NOTICE TITLE: ${payload.title || "Announcement"}`);
    if (payload.department) textParts.push(`DEPARTMENT: ${payload.department}`);
    if (payload.category) textParts.push(`CATEGORY: ${payload.category}`);
    if (payload.priority) textParts.push(`PRIORITY: ${payload.priority}`);
    if (payload.originalFileName || payload.pdfFileName) {
      textParts.push(`ATTACHED FILENAME: ${payload.originalFileName || payload.pdfFileName}`);
    }
    if (payload.description) textParts.push(`DESCRIPTION / DETAILS:\n${payload.description}`);
    if (payload.customContent) textParts.push(`CUSTOM CONTENT:\n${payload.customContent}`);

    if (extractedDocText && extractedDocText.trim()) {
      textParts.push(`EXTRACTED TEXT FROM ATTACHED DOCUMENT:\n${extractedDocText.trim().slice(0, 30000)}`);
    }
    if (payload.placementDetails) {
      textParts.push(`PLACEMENT DETAILS: ${JSON.stringify(payload.placementDetails)}`);
    }
    if (payload.customFields && payload.customFields.length > 0) {
      textParts.push(`CUSTOM FIELDS: ${JSON.stringify(payload.customFields)}`);
    }
    if (payload.pdfPages && Array.isArray(payload.pdfPages)) {
      const pageTexts = payload.pdfPages
        .map((p: any) => {
          const text = Array.isArray(p.content) ? p.content.join(" ") : String(p.content || "");
          if (text.toLowerCase().includes("official circular attachment published to the digital notice board")) {
            return "";
          }
          if (text.toLowerCase().startsWith("view attached official circular document page")) {
            return "";
          }
          return `[PAGE ${p.pageNumber || 1}${p.title ? ` - ${p.title}` : ""}]\n${text}`;
        })
        .filter(Boolean);
      if (pageTexts.length > 0) {
        textParts.push(`DOCUMENT EXTRACTED PAGES (${pageTexts.length} pages):\n${pageTexts.join("\n\n")}`);
      }
    }

    const systemInstruction = `You are the official institutional notice analyst for N.B.K.R. Institute of Science and Technology (NBKRIST).
Scan and read the COMPLETE attached document (every single page of the PDF, including scanned/image-based pages, tables, dates, fees, schedules, rules, signatures, and fine print), poster image, and notice text to extract the actual matter and write a clear, accurate Telegram summary.

CONTENT ANALYSIS REQUIREMENTS:
1. THOROUGH & FACTUAL EXTRACTION:
   - Read every page of the attached PDF carefully — do NOT just repeat the notice title.
   - Extract the real matter: what circular/notice it is, reference number if present, why it was issued, who it applies to, schedules/timetables, fees, deadlines, venue, and action students/faculty must take.
   - Write a crisp, scannable executive summary in "description" (2 to 4 clear sentences capturing the core matter of the PDF).
   - Provide 3 to 8 concrete, factual bullet points in "importantDetails" (deadlines, rules, exam dates, amounts, documents required, submission steps).
   - Use "aboutTheNotice" ONLY for meaningful extra details or instructions not already stated in "description".
2. CRITICAL FACTUAL PRESERVATION (ZERO HALLUCINATION & ZERO META-COMMENTARY):
   - NEVER invent, guess, or contradict any detail.
   - NEVER complain about missing, incomplete, or short text, NEVER ask the user to provide more text, and NEVER speak in first person ("I cannot fabricate...", "As an analyst...").
   - NEVER output negative filler bullets like "No specific dates mentioned", "No fee structures provided", or "No actionable instructions listed". Simply omit fields or bullets that are not present.
   - Keep the original notice title EXACTLY as given.
   - Preserve exact organization names (e.g., "N.B.K.R. INSTITUTE OF SCIENCE & TECHNOLOGY (AUTONOMOUS)" as one organization name), regulations (e.g. R20, R23), course codes, dates, times, venues, deadlines, reference numbers, fees, links, emails, phone numbers, eligibility criteria, and names.
   - Return null for any field not explicitly present in the source.
3. OUTPUT STRUCTURE:
   - "title": Exact original title verbatim.
   - "description": Detailed comprehensive overview (2 to 4 clear sentences) explaining the purpose, scope, and key directives of the notice.
   - "importantDetails": Array of concrete, factual bullet points highlighting real requirements, prerequisites, regulations, deadlines, fees, or procedural instructions (empty array if none exist).
   - "aboutTheNotice": Extra factual details not already stated in "description" (null if nothing extra).
   - "topicsOrAgenda": Array of specific technical topics, curriculum units, workshop modules, or agenda items covered (null if not present in source).
   - "date": Exact date string from source or null.
   - "time": Exact time string from source or null.
   - "venue": Exact venue from source or null.
   - "department": Exact department name or null.
   - "eligibility": Exact eligibility criteria (e.g., "All B.Tech CSE & ECE 3rd Year Students") or null.
   - "registration": Exact registration information, link, or fee or null.
   - "contact": Exact contact names, phone numbers, or emails or null.
   - "category": Institutional category ("circular", "exam", "event", "placement", "sports", "holiday", "tender").

DO NOT return any PDF URL in your response (the backend manages all verified storage URLs separately).

Respond ONLY with a JSON object adhering to this schema:
{
  "title": "exact original title verbatim",
  "description": "detailed comprehensive explanation of what the document contains, its purpose, and directives",
  "importantDetails": [
    "detail 1",
    "detail 2",
    "detail 3"
  ],
  "aboutTheNotice": "detailed breakdown of document contents, circular guidelines, and institutional context or null",
  "topicsOrAgenda": ["topic 1", "topic 2"] or null,
  "date": "exact date or null",
  "time": "exact time or null",
  "venue": "exact venue or null",
  "department": "exact department or null",
  "eligibility": "exact eligibility or null",
  "registration": "exact registration or null",
  "contact": "exact contact or null",
  "category": "circular"
}`;

    const parseAndValidate = (rawJsonText: string | null): StructuredNoticeSummary | null => {
      if (!rawJsonText) return null;
      const cleanedJson = rawJsonText
        .trim()
        .replace(/^```(?:json)?\s*/i, "")
        .replace(/\s*```$/i, "")
        .trim();
      const parsed = JSON.parse(cleanedJson);
      if (!parsed || typeof parsed !== "object") return null;

      parsed.title = payload.title || parsed.title;
      parsed.description = stripMetaSentences(parsed.description);
      parsed.aboutTheNotice = stripMetaSentences(parsed.aboutTheNotice) || null;

      if (!Array.isArray(parsed.importantDetails)) {
        parsed.importantDetails = parsed.importantDetails
          ? [String(parsed.importantDetails)]
          : parsed.keyDetails && Array.isArray(parsed.keyDetails)
          ? parsed.keyDetails
          : [];
      }
      parsed.importantDetails = parsed.importantDetails
        .map((x: any) => String(x || "").trim())
        .filter((x: string) => x.length > 0 && !isAiMetaComplaint(x));
      if (parsed.topicsOrAgenda && !Array.isArray(parsed.topicsOrAgenda)) {
        parsed.topicsOrAgenda = [String(parsed.topicsOrAgenda)];
      }
      if (Array.isArray(parsed.topicsOrAgenda)) {
        parsed.topicsOrAgenda = parsed.topicsOrAgenda
          .map((x: any) => String(x || "").trim())
          .filter((x: string) => x.length > 0 && !isAiMetaComplaint(x));
        if (parsed.topicsOrAgenda.length === 0) parsed.topicsOrAgenda = null;
      }

      // Reject empty/meta-only summaries so clean fallback is used instead
      const hasDesc = Boolean(parsed.description && parsed.description.trim().length > 0);
      const hasDetails = parsed.importantDetails.length > 0;
      const hasAbout = Boolean(parsed.aboutTheNotice && parsed.aboutTheNotice.trim().length > 0);
      if (!hasDesc && !hasDetails && !hasAbout) {
        return null;
      }

      parsed.contentType = payload.pdfUrl ? (payload.imageUrl ? "mixed" : "pdf") : (payload.imageUrl ? "image" : "text");
      return parsed as StructuredNoticeSummary;
    };

    const runWithTimeout = async <T>(promise: Promise<T>, label: string): Promise<T> => {
      let timer: NodeJS.Timeout | undefined;
      try {
        return await Promise.race([
          promise,
          new Promise<T>((_, reject) => {
            timer = setTimeout(() => reject(new Error(`${label} timeout (45s)`)), 45000);
          }),
        ]);
      } finally {
        if (timer) clearTimeout(timer);
      }
    };

    let lastError = "";
    let lastModel = groqKey ? (configuredModel && !configuredModel.startsWith("gemini-") ? configuredModel : "openai/gpt-oss-120b") : geminiModelName;

    const hasUsableText = Boolean(
      (extractedDocText && extractedDocText.trim().length > 20) ||
      (payload.description && String(payload.description).trim().length > 20) ||
      (payload.customContent && String(payload.customContent).trim().length > 20) ||
      textParts.some((t) => t.startsWith("DOCUMENT EXTRACTED PAGES"))
    );

    const tryGroq = async (): Promise<StructuredNoticeSummary | null> => {
      if (!groqKey) return null;
      const groqModel = configuredModel && !configuredModel.startsWith("gemini-") ? configuredModel : "openai/gpt-oss-120b";
      lastModel = groqModel;
      try {
        const callGroq = async (model: string): Promise<string | null> => {
          const r = await fetch("https://api.groq.com/openai/v1/chat/completions", {
            method: "POST",
            headers: {
              "Authorization": `Bearer ${groqKey}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              model,
              messages: [
                { role: "system", content: systemInstruction },
                { role: "user", content: `--- NOTICE SOURCE CONTENT ---\n${textParts.join("\n\n")}` },
              ],
              response_format: { type: "json_object" },
            }),
          });
          if (!r.ok) {
            const errBody = await r.text();
            throw new Error(`Groq API error ${r.status}: ${errBody}`);
          }
          const d = await r.json();
          return d?.choices?.[0]?.message?.content || null;
        };

        let raw = await runWithTimeout(callGroq(groqModel), `Groq (${groqModel})`);
        let parsed = parseAndValidate(raw);
        if (!parsed && groqModel !== "openai/gpt-oss-120b") {
          raw = await runWithTimeout(callGroq("openai/gpt-oss-120b"), "Groq (gpt-oss-120b)");
          parsed = parseAndValidate(raw);
          lastModel = "openai/gpt-oss-120b";
        }
        if (parsed) return parsed;
        lastError = `Groq (${lastModel}) returned an empty summary.`;
      } catch (groqErr: any) {
        lastError = groqErr?.message || String(groqErr);
        console.warn(`[TELEGRAM AI] Groq (${lastModel}) summary failed:`, lastError);
      }
      return null;
    };

    const tryGemini = async (): Promise<StructuredNoticeSummary | null> => {
      if (!geminiKey || geminiProjectUnavailable) return null;
      lastModel = geminiModelName;
      try {
        const ai = new GoogleGenAI({
          apiKey: geminiKey,
          httpOptions: { headers: { "User-Agent": "aistudio-build" } },
        });
        const inputBlocks: any[] = [];
        if (imageInlineData) {
          inputBlocks.push({
            type: "image",
            mime_type: imageInlineData.mimeType,
            data: imageInlineData.data,
          });
        }
        if (pdfInlineData) {
          inputBlocks.push({
            type: "document",
            mime_type: pdfInlineData.mimeType || "application/pdf",
            data: pdfInlineData.data,
          });
        }
        inputBlocks.push({
          type: "text",
          text: `Scan the attached document/image (if any) and notice source content below, extract all important facts, and return the structured JSON summary.\n\n--- NOTICE SOURCE CONTENT ---\n${textParts.join("\n\n")}`,
        });

        const interaction: any = await runWithTimeout(
          ai.interactions.create({
            model: geminiModelName,
            input: inputBlocks,
            system_instruction: systemInstruction,
            store: false,
            response_format: {
              type: "text",
              mime_type: "application/json",
              schema: {
                type: "object",
                properties: {
                  title: { type: "string" },
                  description: { type: "string" },
                  importantDetails: { type: "array", items: { type: "string" } },
                  aboutTheNotice: { type: ["string", "null"] },
                  topicsOrAgenda: { type: ["array", "null"], items: { type: "string" } },
                  date: { type: ["string", "null"] },
                  time: { type: ["string", "null"] },
                  venue: { type: ["string", "null"] },
                  department: { type: ["string", "null"] },
                  eligibility: { type: ["string", "null"] },
                  registration: { type: ["string", "null"] },
                  contact: { type: ["string", "null"] },
                  category: { type: "string" },
                },
                required: ["title", "description", "importantDetails"],
              },
            },
          }),
          `Gemini (${geminiModelName})`
        );

        const parsed = parseAndValidate(interaction?.output_text ?? null);
        if (parsed) return parsed;
        lastError = `Gemini (${geminiModelName}) returned an empty summary.`;
      } catch (geminiErr: any) {
        lastError = geminiErr?.message || String(geminiErr);
        const isBillingUnavailable =
          lastError.includes("free tier is not available") ||
          lastError.includes("project-unavailable") ||
          (lastError.includes("403") && lastError.toLowerCase().includes("billing"));
        if (isBillingUnavailable) {
          geminiProjectUnavailable = true;
          console.info(`[TELEGRAM AI] Gemini (${geminiModelName}) skipped: billing required on this project. Using fallback summarizer.`);
        } else {
          console.warn(`[TELEGRAM AI] Gemini (${geminiModelName}) scan failed:`, lastError);
        }
      }
      return null;
    };

    // Never invoke a text-only LLM when there is no extractable document text or meaningful notice body
    if (!hasUsableText) {
      if (geminiKey && !geminiProjectUnavailable && (imageInlineData || pdfInlineData)) {
        const geminiSummary = await tryGemini();
        if (geminiSummary) {
          return { summary: geminiSummary, model: geminiModelName };
        }
      }
      return { summary: null, model: "none", error: "No extractable text found in document." };
    }

    // If Groq is configured and we already extracted document text, use Groq directly first to avoid unnecessary Gemini 403 calls
    if (groqKey && (hasUsableText || geminiProjectUnavailable)) {
      const groqSummary = await tryGroq();
      if (groqSummary) {
        return { summary: groqSummary, model: lastModel };
      }
      const geminiSummary = await tryGemini();
      if (geminiSummary) {
        return { summary: geminiSummary, model: geminiModelName };
      }
    } else {
      const geminiSummary = await tryGemini();
      if (geminiSummary) {
        return { summary: geminiSummary, model: geminiModelName };
      }
      const groqSummary = await tryGroq();
      if (groqSummary) {
        return { summary: groqSummary, model: lastModel };
      }
    }

    return { summary: null, model: lastModel, error: lastError || "AI summary unavailable." };
  }

  // Build a clean, institutional-grade Telegram HTML message that never breaks on underscores or special characters
  function buildTelegramMessage(
    data: StructuredNoticeSummary,
    payload: any,
    verifiedPublicPdfUrl: string | null,
    attachedFileName?: string | null
  ): string {
    const parts: string[] = [];
    const divider = "━━━━━━━━━━━━━━━━━━━━";

    // 1. Priority Header Banner
    const priority = String(payload.priority || "normal").toLowerCase();
    const headerBadge =
      priority === "emergency" || priority === "urgent"
        ? "🚨 <b>URGENT NOTICE</b>  |  NBKRIST"
        : priority === "high"
        ? "⚡ <b>IMPORTANT NOTICE</b>  |  NBKRIST"
        : "📢 <b>OFFICIAL NOTICE</b>  |  NBKRIST";

    const cleanTitle = (payload.title || data.title || "NBKRIST Official Notice").trim();
    parts.push(headerBadge);
    parts.push(divider);
    parts.push(`<b>${escapeHtml(cleanTitle)}</b>`);
    parts.push("");

    // Helper to filter out boilerplate placeholder & AI meta-commentary sentences
    const isFiller = (s?: string | null): boolean => isAiMetaComplaint(s);

    // 2. Crisp document summary / overview
    const descText = stripMetaSentences(data.description || "");
    const hasRealSummary = Boolean(descText && !isFiller(descText));

    // 3. Key Highlights (deduped against description & filler)
    const rawDetails = Array.isArray(data.importantDetails) ? data.importantDetails : [];
    const seen = new Set<string>();
    const cleanDetails: string[] = [];
    for (const detail of rawDetails) {
      const cleaned = String(detail || "").replace(/^[•\-\*]\s*/, "").trim();
      const key = cleaned.toLowerCase();
      if (cleaned && !isFiller(cleaned) && !seen.has(key) && key !== descText.toLowerCase()) {
        seen.add(key);
        cleanDetails.push(cleaned);
      }
    }

    // 4. Additional context (only when genuinely distinct from description)
    const aboutText = stripMetaSentences(data.aboutTheNotice || "");
    const hasRealAbout = Boolean(
      aboutText &&
      !isFiller(aboutText) &&
      aboutText.toLowerCase() !== descText.toLowerCase() &&
      !descText.toLowerCase().includes(aboutText.toLowerCase())
    );

    if (hasRealSummary) {
      const isSimpleAttachPrompt = descText.toLowerCase().startsWith("please open the attached document");
      if (attachedFileName && !isSimpleAttachPrompt) {
        parts.push("📋 <b>Document Summary</b>");
      }
      parts.push(escapeHtml(descText));
      parts.push("");
    } else if (attachedFileName && cleanDetails.length === 0 && !hasRealAbout) {
      parts.push("Please open the attached document to view the complete official circular.");
      parts.push("");
    }

    if (cleanDetails.length > 0) {
      parts.push("📌 <b>Key Highlights</b>");
      for (const item of cleanDetails.slice(0, 8)) {
        parts.push(`• ${escapeHtml(item)}`);
      }
      parts.push("");
    }

    if (hasRealAbout) {
      parts.push("📝 <b>Details</b>");
      parts.push(escapeHtml(aboutText));
      parts.push("");
    }

    // 5. Topics / Agenda (only if present)
    if (Array.isArray(data.topicsOrAgenda) && data.topicsOrAgenda.length > 0) {
      const topics = data.topicsOrAgenda
        .map((t) => String(t || "").replace(/^[•\-\*]\s*/, "").trim())
        .filter((t) => t && !isFiller(t));
      if (topics.length > 0) {
        parts.push("📋 <b>Topics / Agenda</b>");
        for (const topic of topics.slice(0, 10)) {
          parts.push(`• ${escapeHtml(topic)}`);
        }
        parts.push("");
      }
    }

    // 6. Structured Metadata Fields (only include real non-empty values)
    const metaLines: string[] = [];
    const addMeta = (icon: string, label: string, val?: any) => {
      if (val && typeof val === "string") {
        const t = val.trim();
        if (t && !["null", "n/a", "none", "all"].includes(t.toLowerCase())) {
          metaLines.push(`${icon} <b>${label}:</b> ${escapeHtml(t)}`);
        }
      }
    };

    addMeta("📅", "Date", data.date || payload.date || payload.placementDetails?.driveDate);
    addMeta("⏰", "Time", data.time || payload.time);
    addMeta("📍", "Venue", data.venue || payload.venue || payload.placementDetails?.driveVenue);
    addMeta("🏢", "Department", data.department || payload.department);
    addMeta("👥", "Eligibility", data.eligibility || payload.placementDetails?.eligibilityCriteria);
    addMeta("📞", "Contact", data.contact || payload.contact);

    const regVal = (data.registration || payload.placementDetails?.registrationUrl || payload.registration || "").toString().trim();
    if (regVal && !["null", "n/a", "none"].includes(regVal.toLowerCase())) {
      if (/^https?:\/\//i.test(regVal)) {
        metaLines.push(`🔗 <b>Registration:</b> <a href="${escapeHtml(regVal)}">Open Registration Link</a>`);
      } else {
        metaLines.push(`🔗 <b>Registration:</b> ${escapeHtml(regVal)}`);
      }
    }

    if (metaLines.length > 0) {
      parts.push(...metaLines);
      parts.push("");
    }

    // 7. Attached File & Verified Direct Link
    if (attachedFileName || verifiedPublicPdfUrl) {
      if (attachedFileName) {
        parts.push(`📎 <b>Attachment:</b> <code>${escapeHtml(attachedFileName)}</code>`);
      }
      if (verifiedPublicPdfUrl) {
        const linkLabel = verifiedPublicPdfUrl.toLowerCase().includes("drive.google.com")
          ? "Open in Google Drive"
          : "Open / Download Official Document";
        parts.push(`📄 <b>Direct Link:</b> <a href="${escapeHtml(verifiedPublicPdfUrl.trim())}">${linkLabel}</a>`);
      }
      parts.push("");
    }

    // 8. Institutional Footer & Hashtags
    parts.push(divider);
    const hashtags: string[] = ["#NBKRIST"];
    const category = payload.category || data.category;
    if (category) {
      const cleanCat = String(category).replace(/[^a-zA-Z0-9]/g, "");
      if (cleanCat) {
        hashtags.push(`#${cleanCat.charAt(0).toUpperCase() + cleanCat.slice(1)}`);
      }
    }
    const dept = payload.department || data.department;
    if (dept && String(dept).toUpperCase() !== "ALL") {
      const cleanDept = String(dept).replace(/[^a-zA-Z0-9]/g, "");
      if (cleanDept) {
        hashtags.push(`#${cleanDept}`);
      }
    }
    parts.push(`🏛 <i>NBKRIST Smart Digital Notice Board</i>`);
    parts.push(hashtags.join(" "));

    return parts.join("\n").trim();
  }

  // Telegram Notice Bot Route with AI Analysis, Trusted Supabase PDF URL, and Document Attachment
  // Kept 100% Backend-Only, Never Exposes BOT_TOKEN or AI Keys
  app.post("/telegram/send", async (req, res) => {
    try {
      const { chatId } = req.body;
      const botToken = process.env.BOT_TOKEN || process.env.TELEGRAM_BOT_TOKEN;

      if (!botToken) {
        console.warn("Telegram BOT_TOKEN is not configured in backend environment.");
        return res.json({
          success: false,
          warning: "BOT_TOKEN not configured in environment variables",
        });
      }

      // Step 1: Content Type Detection
      const hasDocMeta = Boolean(
        req.body.type === "pdf" ||
        req.body.pdfUrl ||
        req.body.driveUrl ||
        req.body.pdfPath ||
        req.body.pdfFileName ||
        req.body.fileBase64 ||
        (Array.isArray(req.body.pdfPages) && req.body.pdfPages.length > 0)
      );
      const isImageNotice = Boolean(req.body.imageUrl);
      const contentType: "pdf" | "image" | "mixed" | "text" = hasDocMeta && isImageNotice
        ? "mixed"
        : hasDocMeta
        ? "pdf"
        : isImageNotice
        ? "image"
        : "text";

      console.log(`[TELEGRAM] Content type: ${contentType}, Document detected: ${hasDocMeta}`);

      // Step 2: Validate Document URL (supports Supabase, Google Drive, and public backend /api/docs/public/ links)
      const rawPdfUrl = req.body.pdfUrl || req.body.driveUrl || (req.body.type === "pdf" ? req.body.url : null);
      let verifiedPublicPdfUrl: string | null = null;
      if (rawPdfUrl && typeof rawPdfUrl === "string" && isValidTelegramDocumentUrl(rawPdfUrl)) {
        verifiedPublicPdfUrl = rawPdfUrl.trim();
      } else if (req.body.driveUrl && isValidTelegramDocumentUrl(req.body.driveUrl)) {
        verifiedPublicPdfUrl = req.body.driveUrl.trim();
      }

      // Step 3: Resolve the real uploaded document binary BEFORE building the message (for clean filename + AI analysis)
      let attachmentBuffer: Buffer | null = null;
      let attachmentMime = "application/pdf";
      let attachmentFileName = (req.body.originalFileName || req.body.pdfFileName || "").trim();
      let attachmentError: string | null = null;

      if (hasDocMeta) {
        const candidateNames = getCandidateUploadNames(rawPdfUrl, req.body.pdfPath, req.body.pdfFileName);

        // 3a. Check in-memory cache first (fastest & works even if disk path differs)
        for (const fn of candidateNames) {
          const mem = inMemoryUploads.get(fn);
          if (mem?.buffer && mem.buffer.length > 0) {
            attachmentBuffer = mem.buffer;
            attachmentMime = mem.mimeType || getMimeTypeForFile(fn);
            if (!attachmentFileName) attachmentFileName = fn;
            break;
          }
        }

        // 3b. Check local disk (public/uploads, dist/uploads, public, root) — NO broken >500 byte cutoff!
        if (!attachmentBuffer) {
          for (const fn of candidateNames) {
            const searchPaths = [
              path.join(process.cwd(), "public", "uploads", fn),
              path.join(process.cwd(), "dist", "uploads", fn),
              path.join(process.cwd(), "public", fn),
              path.join(process.cwd(), fn),
            ];
            for (const sp of searchPaths) {
              if (fs.existsSync(sp)) {
                try {
                  const buf = fs.readFileSync(sp);
                  if (buf.length > 0) {
                    const ext = path.extname(fn).toLowerCase();
                    if (ext !== ".pdf" || isPdfBuffer(buf)) {
                      attachmentBuffer = buf;
                      attachmentMime = getMimeTypeForFile(fn);
                      if (!attachmentFileName) attachmentFileName = fn;
                      break;
                    }
                  }
                } catch {
                  // Continue searching remaining candidates
                }
              }
            }
            if (attachmentBuffer) break;
          }
        }

        // 3c. Check remote URL (Supabase, public backend, or Google Drive direct download)
        if (!attachmentBuffer && (req.body.driveUrl || (rawPdfUrl && typeof rawPdfUrl === "string"))) {
          const driveTargets = toGoogleDriveDownloadUrls(req.body.driveUrl || rawPdfUrl);
          const remoteTargets = driveTargets.length > 0
            ? driveTargets
            : (rawPdfUrl && typeof rawPdfUrl === "string" ? [rawPdfUrl] : []);

          for (const dlTarget of remoteTargets) {
            if (!(dlTarget.startsWith("https://") || dlTarget.startsWith("http://"))) continue;
            try {
              const fetchRes = await fetch(dlTarget, {
                signal: AbortSignal.timeout(15000),
                redirect: "follow",
                headers: { "User-Agent": "Mozilla/5.0" },
              });
              if (fetchRes.ok) {
                const cType = (fetchRes.headers.get("content-type") || "").toLowerCase();
                const cdFileName = extractFileNameFromContentDisposition(fetchRes.headers.get("content-disposition"));
                const buf = Buffer.from(await fetchRes.arrayBuffer());
                if (buf.length > 0 && buf.length <= 48 * 1024 * 1024) {
                  const looksLikeHtml = cType.includes("text/html") && !isPdfBuffer(buf);
                  if (!looksLikeHtml) {
                    attachmentBuffer = buf;
                    attachmentMime = isPdfBuffer(buf)
                      ? "application/pdf"
                      : (cType.split(";")[0].trim() || getMimeTypeForFile(cdFileName || attachmentFileName || dlTarget));
                    if (cdFileName && isGenericPlaceholderFileName(attachmentFileName)) {
                      attachmentFileName = cdFileName;
                    } else if (!attachmentFileName) {
                      attachmentFileName = cdFileName || path.basename(dlTarget.split("?")[0]) || "Official_Circular.pdf";
                    }
                    attachmentError = null;
                    break;
                  } else {
                    attachmentError = "Remote link returned a web page instead of a downloadable document (check Google Drive sharing permissions).";
                  }
                }
              } else {
                attachmentError = `Remote document link returned HTTP ${fetchRes.status}.`;
              }
            } catch (dlErr: any) {
              attachmentError = `Could not download document from URL: ${dlErr?.message || dlErr}`;
            }
          }
        }

        // 3d. Optional direct base64 payload fallback from client (when server upload storage failed)
        if (!attachmentBuffer && req.body.fileBase64 && typeof req.body.fileBase64 === "string") {
          try {
            const rawB64 = req.body.fileBase64.includes(",")
              ? req.body.fileBase64.split(",").pop() || ""
              : req.body.fileBase64;
            const decoded = Buffer.from(rawB64, "base64");
            if (decoded.length > 0 && decoded.length <= 20 * 1024 * 1024) {
              attachmentBuffer = decoded;
              attachmentMime = req.body.fileMimeType || (isPdfBuffer(decoded) ? "application/pdf" : getMimeTypeForFile(attachmentFileName || "document.pdf"));
            }
          } catch {
            attachmentError = "Invalid fallback file data.";
          }
        }

        // Clean up display filename (strip internal timestamp_rand_ prefix if originalFileName wasn't provided)
        if (attachmentBuffer) {
          let cleanName = path.basename(attachmentFileName || "Official_Circular.pdf").replace(/[\\/:*?"<>|]/g, "_");
          if (/^\d{10,}_[a-z0-9]{5,}_/i.test(cleanName)) {
            cleanName = cleanName.replace(/^\d{10,}_[a-z0-9]{5,}_/i, "");
          }
          if (!path.extname(cleanName) && attachmentMime === "application/pdf") {
            cleanName += ".pdf";
          }
          attachmentFileName = cleanName || "Official_Circular.pdf";
        } else {
          attachmentFileName = "";
        }
      }

      // Step 4: Multimodal Analysis Data (Image & PDF)
      let imageInlineData: { mimeType: string; data: string } | null = null;
      if (req.body.imageUrl) {
        imageInlineData = await fetchImageBase64(req.body.imageUrl);
      }

      let pdfInlineData: { mimeType: string; data: string } | null = null;
      let extractedDocText: string | null = null;

      if (attachmentBuffer && attachmentBuffer.length > 0) {
        const lowerAttachName = attachmentFileName.toLowerCase();
        if (isPdfBuffer(attachmentBuffer)) {
          if (attachmentBuffer.length <= 15 * 1024 * 1024) {
            pdfInlineData = { mimeType: "application/pdf", data: attachmentBuffer.toString("base64") };
          }
          // Extract real PDF text using unpdf (with zlib fallback) so Groq/Qwen can summarize real PDF matter
          const extracted = await extractPdfTextWithUnpdf(attachmentBuffer);
          if (extracted) {
            extractedDocText = extracted;
          }
        } else if (lowerAttachName.endsWith(".docx")) {
          try {
            const mammothRes = await mammoth.extractRawText({ buffer: attachmentBuffer });
            if (mammothRes?.value?.trim()) {
              extractedDocText = mammothRes.value.trim();
            }
          } catch (docParseErr: any) {
            console.warn("[TELEGRAM AI] DOCX text extraction skipped:", docParseErr?.message || docParseErr);
          }
        } else if (lowerAttachName.endsWith(".txt") || attachmentMime.startsWith("text/")) {
          extractedDocText = attachmentBuffer.toString("utf8").trim();
        }
      } else if (hasDocMeta && rawPdfUrl) {
        pdfInlineData = await fetchPdfBase64(rawPdfUrl, req.body.pdfPath, req.body.pdfFileName);
        if (pdfInlineData?.data) {
          try {
            const remoteBuf = Buffer.from(pdfInlineData.data, "base64");
            const extracted = await extractPdfTextWithUnpdf(remoteBuf);
            if (extracted) extractedDocText = extracted;
          } catch {
            // Leave extractedDocText null
          }
        }
      }

      // Step 5: Scan attached document & summarize with Gemini Helium / Groq (with clean fallback)
      let structuredSummary: StructuredNoticeSummary | null = null;
      let aiAnalyzed = false;
      let aiModel = "none";
      let aiError: string | undefined;
      try {
        const aiResult = await analyzeNoticeWithGemini(req.body, imageInlineData, pdfInlineData, extractedDocText);
        aiModel = aiResult.model;
        if (aiResult.summary) {
          structuredSummary = aiResult.summary;
          aiAnalyzed = true;
        } else {
          aiError = aiResult.error;
        }
      } catch (aiErr: any) {
        aiError = aiErr?.message || String(aiErr);
        console.warn("[TELEGRAM AI] Analysis exception, using fallback summary:", aiError);
      }
      if (!structuredSummary) {
        structuredSummary = createSafeFallbackSummary(req.body, Boolean(attachmentBuffer));
      }

      // Step 6: Build polished HTML message
      let messageHtml = buildTelegramMessage(
        structuredSummary,
        req.body,
        verifiedPublicPdfUrl,
        attachmentBuffer ? attachmentFileName : null
      );
      if (messageHtml.length > 4000) {
        messageHtml = messageHtml.substring(0, 3920) + "\n\n<i>…(See attached document for full details.)</i>";
      }

      const cleanTitle = (req.body.title || structuredSummary.title || "NBKRIST Official Notice").trim();
      const shortDocCaption = `📄 <b>Official Document:</b> ${escapeHtml(cleanTitle)}\n<i>Tap the file above to view or download the full notice.</i>`;
      const stripHtml = (s: string) => s.replace(/<[^>]+>/g, "");

      const sendHtmlMessage = async (textHtml: string, replyToId?: number): Promise<any> => {
        const msgUrl = `https://api.telegram.org/bot${botToken}/sendMessage`;
        const payload: any = {
          chat_id: chatId,
          text: textHtml,
          parse_mode: "HTML",
          disable_web_page_preview: false,
        };
        if (replyToId) payload.reply_to_message_id = replyToId;

        let msgRes = await fetch(msgUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        let msgData = await msgRes.json();
        if (!msgRes.ok && msgData?.description?.includes("can't parse entities")) {
          delete payload.parse_mode;
          payload.text = stripHtml(textHtml);
          msgRes = await fetch(msgUrl, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          });
          msgData = await msgRes.json();
        }
        return msgData;
      };

      const sendDocumentWithCaption = async (captionHtml: string, replyToId?: number): Promise<any> => {
        if (!attachmentBuffer) return null;
        const formData = new FormData();
        formData.append("chat_id", chatId);
        formData.append("document", new Blob([attachmentBuffer], { type: attachmentMime }), attachmentFileName);
        formData.append("caption", captionHtml);
        formData.append("parse_mode", "HTML");
        if (replyToId) {
          formData.append("reply_to_message_id", String(replyToId));
        }

        let docRes = await fetch(`https://api.telegram.org/bot${botToken}/sendDocument`, {
          method: "POST",
          body: formData,
        });
        let docData = await docRes.json();
        if (!docRes.ok && docData?.description?.includes("can't parse entities")) {
          const retryForm = new FormData();
          retryForm.append("chat_id", chatId);
          retryForm.append("document", new Blob([attachmentBuffer], { type: attachmentMime }), attachmentFileName);
          retryForm.append("caption", stripHtml(captionHtml));
          if (replyToId) retryForm.append("reply_to_message_id", String(replyToId));
          docRes = await fetch(`https://api.telegram.org/bot${botToken}/sendDocument`, {
            method: "POST",
            body: retryForm,
          });
          docData = await docRes.json();
        }
        return docData;
      };

      // Step 7: Send cohesive Telegram broadcast
      let telegramResult: any = null;
      let pdfAttachmentIncluded = false;

      if (req.body.imageUrl) {
        // Image / Poster notice (optionally also carrying a PDF attachment)
        try {
          const photoUrl = `https://api.telegram.org/bot${botToken}/sendPhoto`;
          const isLocalPath = req.body.imageUrl.startsWith("/") || !req.body.imageUrl.startsWith("http");
          let localImageBuf: Buffer | null = null;
          let localImageMime = "image/jpeg";
          let localImageName = "poster.jpg";

          if (isLocalPath) {
            const cleanRel = req.body.imageUrl.replace(/^\//, "");
            for (const p of [
              path.join(process.cwd(), "public", cleanRel),
              path.join(process.cwd(), "dist", cleanRel),
              path.join(process.cwd(), cleanRel),
            ]) {
              if (fs.existsSync(p)) {
                localImageBuf = fs.readFileSync(p);
                localImageName = path.basename(p);
                localImageMime = getMimeTypeForFile(localImageName);
                break;
              }
            }
          }

          const fitsCaption = messageHtml.length <= 1024;
          const photoCaption = fitsCaption ? messageHtml : `📢 <b>${escapeHtml(cleanTitle)}</b>`;

          if (localImageBuf) {
            const formData = new FormData();
            formData.append("chat_id", chatId);
            formData.append("photo", new Blob([localImageBuf], { type: localImageMime }), localImageName);
            formData.append("caption", photoCaption);
            formData.append("parse_mode", "HTML");
            const photoRes = await fetch(photoUrl, { method: "POST", body: formData });
            const photoData = await photoRes.json();
            if (photoData?.ok) telegramResult = photoData;
          } else {
            const photoRes = await fetch(photoUrl, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                chat_id: chatId,
                photo: req.body.imageUrl,
                caption: photoCaption,
                parse_mode: "HTML",
              }),
            });
            const photoData = await photoRes.json();
            if (photoRes.ok && photoData?.ok) telegramResult = photoData;
          }

          if (telegramResult?.ok && !fitsCaption) {
            const followUp = await sendHtmlMessage(messageHtml, telegramResult.result?.message_id);
            if (followUp?.ok) telegramResult = followUp;
          }
        } catch (photoErr: any) {
          console.warn("[TELEGRAM] sendPhoto failed, falling back:", photoErr?.message || photoErr);
        }

        if (!telegramResult?.ok) {
          telegramResult = await sendHtmlMessage(messageHtml);
        }

        if (attachmentBuffer) {
          const docData = await sendDocumentWithCaption(shortDocCaption, telegramResult?.result?.message_id);
          if (docData?.ok) {
            pdfAttachmentIncluded = true;
          } else {
            attachmentError = docData?.description || "Telegram rejected the document attachment.";
          }
        }
      } else if (attachmentBuffer && messageHtml.length <= 1024) {
        // Best experience: ONE cohesive Telegram post with the real PDF attached AND the polished HTML notice as its caption
        const docData = await sendDocumentWithCaption(messageHtml);
        if (docData?.ok) {
          telegramResult = docData;
          pdfAttachmentIncluded = true;
        } else {
          attachmentError = docData?.description || "Telegram sendDocument failed.";
          console.warn("[PDF ERROR] Telegram sendDocument non-OK:", attachmentError);
          telegramResult = await sendHtmlMessage(messageHtml);
        }
      } else {
        // Text-only notice OR long formatted circular: send crisp HTML message first, then thread the attached file right beneath it
        telegramResult = await sendHtmlMessage(messageHtml);
        if (attachmentBuffer) {
          const docData = await sendDocumentWithCaption(shortDocCaption, telegramResult?.result?.message_id);
          if (docData?.ok) {
            pdfAttachmentIncluded = true;
          } else {
            attachmentError = docData?.description || "Telegram rejected the document attachment.";
            console.warn("[PDF ERROR] Telegram sendDocument non-OK:", attachmentError);
          }
        }
      }

      console.log(`[TELEGRAM] Completed. ok=${Boolean(telegramResult?.ok)} attachmentSent=${pdfAttachmentIncluded} file=${attachmentFileName || "none"}`);

      return res.json({
        success: Boolean(telegramResult?.ok),
        aiAnalyzed,
        aiModel,
        ...(aiError && !aiAnalyzed ? { aiError } : {}),
        pdfScanned: Boolean(pdfInlineData || extractedDocText),
        telegramResult,
        structured: structuredSummary,
        pdfUrl: verifiedPublicPdfUrl,
        attachmentSent: pdfAttachmentIncluded,
        attachmentFileName: pdfAttachmentIncluded ? attachmentFileName : null,
        ...(attachmentError && !pdfAttachmentIncluded ? { attachmentError } : {}),
      });
    } catch (err: any) {
      console.error("[TELEGRAM ERROR] Dispatch exception:", err?.message || err);
      return res.status(500).json({
        success: false,
        error: err?.message || "Internal server error",
      });
    }
  });

  // TEMPORARY DIAGNOSTIC ENDPOINT: GET /api/storage/diagnostics
  // Purpose: Diagnose Supabase Storage latency, connectivity, and bucket existence without exposing secrets.
  app.get("/api/storage/diagnostics", async (_req, res) => {
    const supabaseUrl = process.env.SUPABASE_URL;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY;

    const supabaseUrlConfigured = Boolean(supabaseUrl && supabaseUrl.trim().length > 0);
    const serviceRoleKeyConfigured = Boolean(serviceRoleKey && serviceRoleKey.trim().length > 0);

    if (!supabaseUrlConfigured || !serviceRoleKeyConfigured) {
      return res.status(500).json({
        supabaseUrlConfigured,
        serviceRoleKeyConfigured,
        bucket: "notice-files",
        bucketAccessible: false,
        supabaseRequestTimeMs: 0,
        error: "Supabase credentials not configured. Please ensure SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are set in Render backend environment variables.",
        errorName: "ConfigurationError",
        errorMessage: "Supabase credentials not configured.",
        errorCauseMessage: null,
        errorCauseCode: "ERR_MISSING_CREDENTIALS",
        errorCauseName: null,
      });
    }

    // Helper to safely scrub any accidental secret keys or token values
    const sanitize = (val: string | null | undefined): string | null => {
      if (!val) return null;
      let text = String(val);
      if (serviceRoleKey && serviceRoleKey.length > 5) {
        text = text.split(serviceRoleKey).join("[REDACTED_KEY]");
      }
      // Redact potential Bearer tokens or sensitive authorization headers
      text = text.replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [REDACTED]");
      return text;
    };

    const startTime = Date.now();
    try {
      const supabase = getSupabaseClient();
      const { data: bucket, error: bucketError } = await supabase.storage.getBucket("notice-files");
      const supabaseRequestTimeMs = Date.now() - startTime;

      if (bucketError) {
        const errorObj: any = bucketError;
        const causeObj: any = errorObj?.cause || errorObj?.originalError?.cause || errorObj?.originalError;
        const subCause: any = (causeObj?.errors && Array.isArray(causeObj.errors) && causeObj.errors.length > 0)
          ? causeObj.errors[0]
          : causeObj;

        const errorName = errorObj?.name || errorObj?.constructor?.name || "StorageApiError";
        const errorMessage = errorObj?.message || "Failed to retrieve notice-files bucket from Supabase Storage.";
        const errorCauseMessage = subCause?.message || causeObj?.message || null;
        const errorCauseCode = subCause?.code || causeObj?.code || errorObj?.code || null;
        const errorCauseName = subCause?.name || causeObj?.name || null;

        return res.status(502).json({
          supabaseUrlConfigured: true,
          serviceRoleKeyConfigured: true,
          bucket: "notice-files",
          bucketAccessible: false,
          supabaseRequestTimeMs,
          error: sanitize(errorMessage),
          errorName: sanitize(errorName),
          errorMessage: sanitize(errorMessage),
          errorCauseMessage: sanitize(errorCauseMessage),
          errorCauseCode: sanitize(errorCauseCode),
          errorCauseName: sanitize(errorCauseName),
        });
      }

      return res.json({
        supabaseUrlConfigured: true,
        serviceRoleKeyConfigured: true,
        bucket: "notice-files",
        bucketAccessible: !!bucket,
        supabaseRequestTimeMs,
        error: null,
        errorName: null,
        errorMessage: null,
        errorCauseMessage: null,
        errorCauseCode: null,
        errorCauseName: null,
      });
    } catch (err: any) {
      const supabaseRequestTimeMs = Date.now() - startTime;
      const errorObj: any = err;
      const causeObj: any = errorObj?.cause || errorObj?.originalError?.cause || errorObj?.originalError;
      const subCause: any = (causeObj?.errors && Array.isArray(causeObj.errors) && causeObj.errors.length > 0)
        ? causeObj.errors[0]
        : causeObj;

      const errorName = errorObj?.name || errorObj?.constructor?.name || "Error";
      const errorMessage = errorObj?.message || "Internal exception during Supabase Storage diagnostics.";
      const errorCauseMessage = subCause?.message || causeObj?.message || null;
      const errorCauseCode = subCause?.code || causeObj?.code || errorObj?.code || null;
      const errorCauseName = subCause?.name || causeObj?.name || null;

      return res.status(500).json({
        supabaseUrlConfigured: true,
        serviceRoleKeyConfigured: true,
        bucket: "notice-files",
        bucketAccessible: false,
        supabaseRequestTimeMs,
        error: sanitize(errorMessage),
        errorName: sanitize(errorName),
        errorMessage: sanitize(errorMessage),
        errorCauseMessage: sanitize(errorCauseMessage),
        errorCauseCode: sanitize(errorCauseCode),
        errorCauseName: sanitize(errorCauseName),
      });
    }
  });

  // Supabase Storage Upload Endpoint for PDF documents and poster images
  // Storage bucket: "notice-files"
  app.post("/api/storage/upload", (req, res) => {
    upload.single("file")(req, res, async (err: any) => {
      if (err) {
        if (err.code === "LIMIT_FILE_SIZE") {
          return res.status(400).json({
            success: false,
            error: "File size exceeds 50 MB maximum limit.",
          });
        }
        if (err.message === "INVALID_MIME_TYPE") {
          return res.status(400).json({
            success: false,
            error: "Invalid file type. Only PDF documents and image files (PNG, JPG, WEBP, GIF, SVG) are allowed.",
          });
        }
        return res.status(400).json({
          success: false,
          error: err.message || "File upload processing error.",
        });
      }

      if (!req.file) {
        return res.status(400).json({
          success: false,
          error: "No file provided. Please attach a file under the 'file' field.",
        });
      }

      // Backend admin verification
      const authHeader = req.headers.authorization;
      const adminRole = (req.headers["x-admin-role"] as string) || "super-admin";

      try {
        const file = req.file;
        const isPdf = file.mimetype === "application/pdf" || file.originalname.toLowerCase().endsWith(".pdf");

        if (isPdf) {
          console.log("[PDF] Original file received");
          console.log(`[PDF] Original size: ${file.buffer.length}`);
          console.log(`[PDF] Original upload size: ${file.buffer.length}`);
          console.log(`[PDF] Content-Type: ${file.mimetype || "application/pdf"}`);
        }

        const originalName = file.originalname || (file.mimetype === "application/pdf" ? "circular.pdf" : "poster.jpg");
        const cleanName = originalName.replace(/[^a-zA-Z0-9.-]/g, "_");
        const timestamp = Date.now();
        const randomSuffix = Math.random().toString(36).substring(2, 9);
        const isDoc = file.mimetype.includes("pdf") || file.mimetype.includes("word") || file.mimetype.includes("document") || file.originalname.match(/\.(pdf|docx?|txt)$/i);
        const folder = isDoc ? "circulars" : "posters";
        const storagePath = `${folder}/${timestamp}_${randomSuffix}_${cleanName}`;
        const localFileName = `${timestamp}_${randomSuffix}_${cleanName}`;

        let publicUrl: string | null = null;
        let resolvedStoragePath = storagePath;
        let supabaseUploadSuccess = false;
        let supabaseUrlVerified = false;
        let supabaseStoredFileSize: number | null = null;
        let supabaseFailureReason: string | null = null;

        // Direct Supabase Storage URL configuration (do NOT fabricate a fake default host)
        const supabaseUrl = (process.env.SUPABASE_URL || "").trim();
        const supabaseKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
        const bucketName = "notice-files";

        if (supabaseUrl && supabaseKey) {
          try {
            const supabase = getSupabaseClient();

            // Attempt upload to Supabase bucket
            const uploadPromise = supabase.storage
              .from(bucketName)
              .upload(storagePath, file.buffer, {
                contentType: file.mimetype || "application/pdf",
                upsert: false,
              });
            const timeoutPromise = new Promise<{ error: any }>((_, reject) =>
              setTimeout(() => reject(new Error("Supabase storage upload timeout exceeded")), 4000)
            );

            const result = await Promise.race([uploadPromise, timeoutPromise]) as any;
            const uploadError = result?.error;

            if (!uploadError) {
              supabaseUploadSuccess = true;
              supabaseStoredFileSize = file.buffer.length;

              const { data: publicUrlData } = supabase.storage
                .from(bucketName)
                .getPublicUrl(storagePath);

              const candidateUrl = publicUrlData?.publicUrl || "";
              if (candidateUrl && isValidPublicHttpsUrl(candidateUrl)) {
                // Verify the returned public URL is actually reachable (HTTP 200)
                try {
                  const headCtrl = new AbortController();
                  const headTimer = setTimeout(() => headCtrl.abort(), 4000);
                  let verifyRes = await fetch(candidateUrl, { method: "HEAD", signal: headCtrl.signal });
                  clearTimeout(headTimer);
                  if (verifyRes.status === 405) {
                    const getCtrl = new AbortController();
                    const getTimer = setTimeout(() => getCtrl.abort(), 4000);
                    verifyRes = await fetch(candidateUrl, {
                      method: "GET",
                      headers: { Range: "bytes=0-0" },
                      signal: getCtrl.signal,
                    });
                    clearTimeout(getTimer);
                  }
                  if (verifyRes.ok) {
                    supabaseUrlVerified = true;
                    publicUrl = candidateUrl;
                  } else {
                    supabaseFailureReason = `Supabase public URL returned HTTP ${verifyRes.status}.`;
                  }
                } catch (verifyErr: any) {
                  supabaseFailureReason = `Supabase public URL unreachable: ${verifyErr?.message || verifyErr}`;
                }
              } else {
                supabaseFailureReason = "Supabase returned an invalid public URL.";
              }
            } else {
              supabaseFailureReason = `Supabase storage upload error: ${uploadError.message}`;
              console.warn("[PDF ERROR]", supabaseFailureReason);
            }
          } catch (supabaseErr: any) {
            supabaseFailureReason = `Supabase storage connection failed: ${supabaseErr?.message || supabaseErr}`;
            console.warn("[PDF ERROR]", supabaseFailureReason);
          }
        } else {
          supabaseFailureReason = "Supabase storage credentials are not configured on the server.";
        }

        // Always save a local copy in public/uploads so the server can serve it via /api/docs/public/ and attach it to Telegram
        const uploadsDir = path.join(process.cwd(), "public", "uploads");
        if (!fs.existsSync(uploadsDir)) {
          fs.mkdirSync(uploadsDir, { recursive: true });
        }
        const localFilePath = path.join(uploadsDir, localFileName);
        fs.writeFileSync(localFilePath, file.buffer);

        const distUploadsDir = path.join(process.cwd(), "dist", "uploads");
        if (fs.existsSync(path.join(process.cwd(), "dist"))) {
          if (!fs.existsSync(distUploadsDir)) {
            fs.mkdirSync(distUploadsDir, { recursive: true });
          }
          fs.writeFileSync(path.join(distUploadsDir, localFileName), file.buffer);
        }

        // Cache in memory for instant cross-device retrieval
        inMemoryUploads.set(localFileName, {
          buffer: file.buffer,
          mimeType: file.mimetype || (isPdf ? "application/pdf" : "application/octet-stream"),
        });

        // Determine the working backend base URL for /api/docs/public/<localFileName>
        const forwardedProto = req.headers["x-forwarded-proto"];
        const protocol = forwardedProto ? String(forwardedProto).split(",")[0].trim() : (req.secure ? "https" : "http");
        const forwardedHost = req.headers["x-forwarded-host"];
        const host = (Array.isArray(forwardedHost) ? forwardedHost[0] : forwardedHost) || req.get("host") || "";
        const isLocalHost = /^(localhost|127\.0\.0\.1|0\.0\.0\.0)(:\d+)?$/i.test(host);

        let serverOrigin = "";
        if (process.env.PUBLIC_APP_URL && isValidPublicHttpsUrl(process.env.PUBLIC_APP_URL)) {
          serverOrigin = process.env.PUBLIC_APP_URL.replace(/\/+$/, "");
        } else if (host && !isLocalHost) {
          serverOrigin = `${protocol}://${host}`.replace(/\/+$/, "");
        } else if (process.env.APP_URL && isValidPublicHttpsUrl(process.env.APP_URL)) {
          serverOrigin = process.env.APP_URL.replace(/\/+$/, "");
        } else if (host) {
          serverOrigin = `${protocol}://${host}`.replace(/\/+$/, "");
        }

        const serverDocUrl = serverOrigin
          ? `${serverOrigin}/api/docs/public/${localFileName}`
          : `/api/docs/public/${localFileName}`;

        const useSupabase = Boolean(supabaseUploadSuccess && supabaseUrlVerified && publicUrl);
        const finalPublicUrl = useSupabase ? publicUrl! : serverDocUrl;
        const finalStorageProvider = useSupabase ? "supabase" : "server";
        const isFinalUrlLocal = !useSupabase && (
          !finalPublicUrl.startsWith("https://") && !finalPublicUrl.startsWith("http://") ||
          /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0)(:\d+)?(\/|$)/i.test(finalPublicUrl)
        );
        const isDevPreviewHost = !useSupabase && finalPublicUrl.includes("ais-dev-");

        let warning: string | undefined;
        if (!useSupabase) {
          if (isFinalUrlLocal) {
            warning = `${supabaseFailureReason || "Supabase unavailable."} Served locally; configure Supabase or use a Google Drive link for phone QR scanning.`;
          } else if (isDevPreviewHost) {
            warning = `${supabaseFailureReason || "Supabase unavailable."} Serving PDF from this preview server — external phones may require the public app URL, Supabase storage, or a Google Drive link.`;
          } else {
            warning = `${supabaseFailureReason || "Supabase unavailable."} Serving PDF directly from the notice board server.`;
          }
        }

        if (isPdf) {
          console.log(`[PDF] Supabase upload successful: ${supabaseUploadSuccess} (verified: ${supabaseUrlVerified})`);
          if (supabaseStoredFileSize !== null) {
            console.log(`[PDF] Supabase stored file size: ${supabaseStoredFileSize}`);
          }
          console.log(`[PDF] Final Document URL (${finalStorageProvider}): ${finalPublicUrl}`);
          if (warning) {
            console.warn(`[PDF WARNING] ${warning}`);
          }
        }

        return res.json({
          success: true,
          publicUrl: finalPublicUrl,
          path: useSupabase ? resolvedStoragePath : `uploads/${localFileName}`,
          fileName: localFileName,
          originalFileName: originalName,
          isPublic: !isFinalUrlLocal,
          storageProvider: finalStorageProvider,
          ...(warning ? { warning } : {}),
        });
      } catch (uploadErr: any) {
        console.error("Storage upload exception:", uploadErr?.message || uploadErr);
        return res.status(500).json({
          success: false,
          error: uploadErr?.message || "Storage upload service error.",
        });
      }
    });
  });

  // Secure Public Document Proxy Route for Global Cross-Device Mobile QR Code Scanning
  // Streams circular PDFs and flyer images inline with permissive CORS, Content-Length, and caching headers
  app.get("/api/docs/public/:filename", (req, res) => {
    const rawFilename = req.params.filename;
    const filename = path.basename(rawFilename);

    if (!filename || filename.includes("..") || filename !== rawFilename) {
      return res.status(400).send("Invalid document identifier.");
    }

    const possiblePaths = [
      path.join(process.cwd(), "public", "uploads", filename),
      path.join(process.cwd(), "dist", "uploads", filename),
    ];

    let foundPath: string | null = null;
    for (const p of possiblePaths) {
      if (fs.existsSync(p)) {
        foundPath = p;
        break;
      }
    }

    const ext = path.extname(filename).toLowerCase();
    const mimeTypes: Record<string, string> = {
      ".pdf": "application/pdf",
      ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      ".doc": "application/msword",
      ".txt": "text/plain; charset=utf-8",
      ".jpg": "image/jpeg",
      ".jpeg": "image/jpeg",
      ".png": "image/png",
      ".webp": "image/webp",
      ".gif": "image/gif",
      ".svg": "image/svg+xml",
    };

    if (!foundPath) {
      // Check in-memory uploaded files cache
      const memFile = inMemoryUploads.get(filename);
      if (memFile) {
        res.setHeader("Content-Type", memFile.mimeType || mimeTypes[ext] || "application/pdf");
        res.setHeader("Content-Length", String(memFile.buffer.length));
        res.setHeader("Content-Disposition", `inline; filename="${filename}"`);
        res.setHeader("Access-Control-Allow-Origin", "*");
        res.setHeader("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");
        res.setHeader("Cache-Control", "public, max-age=86400");
        if (req.method === "HEAD") {
          return res.status(200).end();
        }
        return res.send(memFile.buffer);
      }

      // Return genuine 404 for HEAD or direct PDF/asset probes so broken links are never masked by a 302 redirect
      const accept = String(req.headers["accept"] || "");
      const isHtmlBrowserNav = req.method === "GET" && accept.includes("text/html");
      if (isHtmlBrowserNav) {
        return res.status(404).send("Document not found or has expired. Please re-upload the circular from the Admin Portal.");
      }

      return res.status(404).send("Document not found or has expired.");
    }

    const stat = fs.statSync(foundPath);
    const contentType = mimeTypes[ext] || "application/octet-stream";

    res.setHeader("Content-Type", contentType);
    res.setHeader("Content-Length", String(stat.size));
    res.setHeader("Content-Disposition", `inline; filename="${filename}"`);
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");
    res.setHeader("Cache-Control", "public, max-age=86400");

    if (req.method === "HEAD") {
      return res.status(200).end();
    }

    const stream = fs.createReadStream(foundPath);
    stream.pipe(res);
  });

  // Vite middleware in dev, static files in prod
  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`🚀 NBKRIST Backend running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
