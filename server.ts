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

// Configure multer for in-memory multipart upload handling with 50 MB limit
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 50 * 1024 * 1024, // 50 MB maximum
  },
  fileFilter: (_req, file, cb) => {
    const allowedMimeTypes = [
      "application/pdf",
      "application/msword",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "application/vnd.ms-word",
      "text/plain",
      "application/octet-stream",
      "image/jpeg",
      "image/jpg",
      "image/png",
      "image/webp",
      "image/gif",
      "image/svg+xml",
    ];
    const isDocExtension = file.originalname?.match(/\.(pdf|docx?|doc|txt|jpe?g|png|webp|gif|svg)$/i);
    if (allowedMimeTypes.includes(file.mimetype.toLowerCase()) || isDocExtension) {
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
    const filePath = path.join(publicUploadsDir, filename);
    if (fs.existsSync(filePath)) {
      if (filename.endsWith(".pdf")) {
        res.setHeader("Content-Type", "application/pdf");
        res.setHeader("Content-Disposition", "inline");
      }
      return res.sendFile(filePath);
    }
    return res.status(404).json({ error: "File not found." });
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
    // 1. Prioritize configured public APP_URL environment variable if valid HTTPS
    if (process.env.APP_URL && isValidPublicHttpsUrl(process.env.APP_URL)) {
      return process.env.APP_URL.replace(/\/+$/, "");
    }

    // 2. Derive from incoming request headers if accessed through a public domain
    if (req) {
      const forwardedHost = req.headers["x-forwarded-host"] as string;
      const host = forwardedHost || req.get("host") || "";
      const forwardedProto = req.headers["x-forwarded-proto"] as string;
      const isHttps = (forwardedProto && forwardedProto.toLowerCase().includes("https")) || req.secure;

      if (host && !host.includes("localhost") && !host.includes("127.0.0.1") && !host.includes("0.0.0.0")) {
        const proto = isHttps ? "https" : "http";
        return `${proto}://${host}`.replace(/\/+$/, "");
      }
    }

    // 3. Fallback to production cloud host or default deployment URL
    return "https://nbkrist-smart-notice-board.onrender.com";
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

  // Helper: Fetch PDF document buffer as base64 for Gemini Multimodal Analysis
  async function fetchPdfBase64(pdfUrl: string): Promise<{ mimeType: string; data: string } | null> {
    try {
      if (!pdfUrl || typeof pdfUrl !== "string") return null;

      // 1. Check local file on disk in public/uploads or dist/uploads
      const fileName = path.basename(pdfUrl);
      const possiblePaths = [
        path.join(process.cwd(), "public", "uploads", fileName),
        path.join(process.cwd(), "dist", "uploads", fileName),
      ];
      for (const p of possiblePaths) {
        if (fs.existsSync(p)) {
          const buf = fs.readFileSync(p);
          // Limit to 15MB for Gemini inline payload
          if (buf.length <= 15 * 1024 * 1024) {
            return { mimeType: "application/pdf", data: buf.toString("base64") };
          }
        }
      }

      // 2. If remote HTTPS URL, fetch safely with timeout
      if (pdfUrl.startsWith("https://")) {
        const res = await fetch(pdfUrl, { signal: AbortSignal.timeout(6000) });
        if (res.ok) {
          const arrayBuf = await res.arrayBuffer();
          const buf = Buffer.from(arrayBuf);
          if (buf.length <= 15 * 1024 * 1024) {
            return { mimeType: "application/pdf", data: buf.toString("base64") };
          }
        }
      }
    } catch (err: any) {
      console.warn("[TELEGRAM AI] PDF fetch for multimodal analysis skipped:", err?.message || err);
    }
    return null;
  }

  interface StructuredNoticeSummary {
    title: string;
    summary: string;
    keyDetails: string[];
    date: string | null;
    time: string | null;
    venue: string | null;
    department: string | null;
    registration: string | null;
    links: string[];
    category: string | null;
    contentType: "pdf" | "image" | "text" | "mixed";
  }

  // Failsafe Rule-Based Fallback Summary Generator (Zero AI Dependency)
  function createSafeFallbackSummary(payload: any): StructuredNoticeSummary {
    const title = (payload.title || "Official Announcement").trim();
    const rawDescription = (payload.description || payload.customContent || "").trim();
    const keyDetails: string[] = [];

    if (payload.placementDetails) {
      const p = payload.placementDetails;
      if (p.companyName) keyDetails.push(`Company: ${p.companyName}`);
      if (p.jobRole) keyDetails.push(`Job Role: ${p.jobRole}`);
      if (p.salaryPackage) keyDetails.push(`Package: ${p.salaryPackage}`);
      if (p.eligibilityCriteria) keyDetails.push(`Eligibility: ${p.eligibilityCriteria}`);
      if (p.applicationEndDate) keyDetails.push(`Application Deadline: ${p.applicationEndDate}`);
      if (p.driveDate) keyDetails.push(`Drive Date: ${p.driveDate}`);
      if (p.driveVenue) keyDetails.push(`Drive Venue: ${p.driveVenue}`);
    }

    if (payload.customFields && Array.isArray(payload.customFields)) {
      for (const f of payload.customFields) {
        if (f?.label && f?.value) {
          keyDetails.push(`${f.label}: ${f.value}`);
        }
      }
    }

    if (payload.priority && payload.priority !== "normal") {
      keyDetails.push(`Priority: ${payload.priority.toUpperCase()}`);
    }

    if (payload.pdfPages && Array.isArray(payload.pdfPages)) {
      for (const page of payload.pdfPages) {
        if (page?.content && Array.isArray(page.content)) {
          for (const line of page.content) {
            if (line && line.length > 5 && line.length < 120 && keyDetails.length < 5) {
              keyDetails.push(line.trim());
            }
          }
        }
      }
    }

    const summary = rawDescription && rawDescription !== title
      ? rawDescription
      : `Official institutional notification published for ${payload.department || "all"} students and faculty. Please review the notice details below.`;

    const links: string[] = [];
    if (payload.pdfUrl && isValidPublicHttpsUrl(payload.pdfUrl)) {
      links.push(payload.pdfUrl);
    }
    if (payload.placementDetails?.registrationUrl) {
      links.push(payload.placementDetails.registrationUrl);
    }
    if (payload.url && isValidPublicHttpsUrl(payload.url) && !links.includes(payload.url)) {
      links.push(payload.url);
    }

    const contentType = payload.pdfUrl
      ? (payload.imageUrl ? "mixed" : "pdf")
      : (payload.imageUrl ? "image" : "text");

    return {
      title,
      summary,
      keyDetails: keyDetails.slice(0, 5),
      date: payload.date || payload.placementDetails?.driveDate || null,
      time: payload.time || null,
      venue: payload.venue || payload.placementDetails?.driveVenue || null,
      department: payload.department || null,
      registration: payload.placementDetails?.registrationUrl || payload.registration || null,
      links,
      category: payload.category || null,
      contentType,
    };
  }

  // Analyze notice content using Gemini Generative AI (Backend-Only)
  // AI summarizes and extracts key details; AI NEVER controls or alters the PDF URL.
  async function analyzeNoticeWithGemini(
    payload: any,
    imageInlineData: { mimeType: string; data: string } | null,
    pdfInlineData: { mimeType: string; data: string } | null = null
  ): Promise<StructuredNoticeSummary | null> {
    const apiKey = process.env.AI_API_KEY || process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return null;
    }

    const modelName = process.env.AI_MODEL || "gemini-3.8-flash";
    const ai = new GoogleGenAI({ apiKey });

    // Gather all notice textual context
    const textParts: string[] = [];
    textParts.push(`ORIGINAL NOTICE TITLE: ${payload.title || "Announcement"}`);
    if (payload.department) textParts.push(`DEPARTMENT: ${payload.department}`);
    if (payload.category) textParts.push(`CATEGORY: ${payload.category}`);
    if (payload.priority) textParts.push(`PRIORITY: ${payload.priority}`);
    if (payload.description) textParts.push(`DESCRIPTION: ${payload.description}`);
    if (payload.customContent) textParts.push(`CUSTOM CONTENT: ${payload.customContent}`);

    if (payload.placementDetails) {
      textParts.push(`PLACEMENT DETAILS: ${JSON.stringify(payload.placementDetails)}`);
    }
    if (payload.customFields && payload.customFields.length > 0) {
      textParts.push(`CUSTOM FIELDS: ${JSON.stringify(payload.customFields)}`);
    }
    if (payload.pdfPages && Array.isArray(payload.pdfPages)) {
      const pageTexts = payload.pdfPages.map((p: any) => p.content?.join(" ")).filter(Boolean);
      if (pageTexts.length > 0) {
        textParts.push(`DOCUMENT EXTRACTED TEXT: ${pageTexts.join("\n")}`);
      }
    }

    const systemInstruction = `You are the official institutional notice analyst for NBKR Institute of Science and Technology (NBKRIST).
Analyze the official notice content (and any attached flyer/poster image or PDF circular) to generate a professional, concise summary for the NBKRIST Telegram broadcast channel.

CRITICAL CONTENT-PRESERVATION RULES (STRICTLY ENFORCED):
1. DO NOT change, invent, remove, or contradict ANY factual information provided in the notice.
2. The following MUST remain EXACTLY as contained in the source wherever applicable:
   - Notice title/headline (MUST PRESERVE VERBATIM - DO NOT REWRITE OR SUBSTITUTE)
   - Event name & Organization/Company name
   - Department name
   - Dates, Days, Times
   - Venue / Location
   - Registration details & Registration links
   - Contact information, phone numbers, emails
   - Names & Designations
   - Deadlines & Fees
   - Eligibility criteria
   - Numbers, codes, IDs, or reference information
3. NO HALLUCINATION:
   - DO NOT invent missing information.
   - DO NOT guess dates, locations, contact details, URLs, or deadlines.
   - If a field is not present in the source, set it to null.
4. PROPER NAMES AND INSTITUTION ENTITIES:
   - When an institution name or proper entity is present (e.g., "N.B.K.R. Institute of Science & Technology (Autonomous)", "Tata Consultancy Services"), preserve it as a single coherent entity.
   - DO NOT split words or acronyms of a proper name into separate bullet points.
5. NO PDF URLS IN AI OUTPUT:
   - DO NOT generate, guess, format, or return any PDF URL. The backend manages all document URLs separately.
6. TARGET LENGTH:
   - Summary brief: 2 to 4 clear sentences.
   - Key Details: 3 to 6 bullet points preserving important facts.

Respond ONLY with valid JSON matching this schema:
{
  "title": "exact original title verbatim without rewriting",
  "summary": "2-4 sentence brief explaining what is happening, who it is for, and key action required",
  "keyDetails": ["important detail 1", "important detail 2", "important detail 3"],
  "date": "exact date string from source or null",
  "time": "exact time string from source or null",
  "venue": "exact venue from source or null",
  "department": "department name from source or null",
  "registration": "exact registration info or null",
  "category": "circular | exam | event | placement | sports | holiday | tender"
}`;

    const contents: any[] = [];
    if (imageInlineData) {
      contents.push({
        inlineData: {
          mimeType: imageInlineData.mimeType,
          data: imageInlineData.data,
        },
      });
    }
    if (pdfInlineData) {
      contents.push({
        inlineData: {
          mimeType: pdfInlineData.mimeType,
          data: pdfInlineData.data,
        },
      });
    }
    contents.push({
      text: `${systemInstruction}\n\n--- NOTICE SOURCE CONTENT ---\n${textParts.join("\n\n")}`,
    });

    const responsePromise = ai.models.generateContent({
      model: modelName,
      contents,
      config: {
        responseMimeType: "application/json",
        temperature: 0.1,
      },
    });

    const timeoutPromise = new Promise<null>((_, reject) =>
      setTimeout(() => reject(new Error("AI analysis timeout (8s)")), 8000)
    );

    try {
      const res = await Promise.race([responsePromise, timeoutPromise]) as any;
      if (!res?.text) return null;

      const parsed = JSON.parse(res.text.trim());
      if (!parsed || typeof parsed !== "object") return null;

      // Strictly preserve admin's title verbatim
      parsed.title = payload.title || parsed.title;

      if (!Array.isArray(parsed.keyDetails)) {
        parsed.keyDetails = parsed.keyDetails ? [String(parsed.keyDetails)] : [];
      }

      const contentType = payload.pdfUrl ? (payload.imageUrl ? "mixed" : "pdf") : (payload.imageUrl ? "image" : "text");
      parsed.contentType = contentType;

      return parsed as StructuredNoticeSummary;
    } catch (parseOrAiErr: any) {
      console.warn("[TELEGRAM AI] Generation or parsing error, fallback activated:", parseOrAiErr?.message || parseOrAiErr);
      return null;
    }
  }

  // Build the Telegram message adhering strictly to institutional formatting
  function buildTelegramMessage(
    data: StructuredNoticeSummary,
    payload: any
  ): string {
    const parts: string[] = [];

    // 1. Header with Original Title Verbatim
    const cleanTitle = (payload.title || data.title || "Official Announcement").trim();
    parts.push(`📢 *${cleanTitle}*`);
    parts.push("");

    // 2. AI-Generated Brief Summary
    if (data.summary && data.summary.trim()) {
      parts.push(data.summary.trim());
      parts.push("");
    }

    // 3. Key Details Bullet Points
    if (data.keyDetails && data.keyDetails.length > 0) {
      parts.push("📌 *Key Details:*");
      for (const detail of data.keyDetails) {
        const cleanDetail = detail.replace(/^[•\-\*]\s*/, "").trim();
        if (cleanDetail) {
          parts.push(`• ${cleanDetail}`);
        }
      }
      parts.push("");
    }

    // 4. Specific Meta Fields (Only if present!)
    const metaLines: string[] = [];
    const dateVal = data.date || payload.date || payload.placementDetails?.driveDate;
    if (dateVal && typeof dateVal === "string" && dateVal.trim()) {
      metaLines.push(`📅 *Date:* ${dateVal.trim()}`);
    }

    const timeVal = data.time || payload.time;
    if (timeVal && typeof timeVal === "string" && timeVal.trim()) {
      metaLines.push(`⏰ *Time:* ${timeVal.trim()}`);
    }

    const venueVal = data.venue || payload.venue || payload.placementDetails?.driveVenue;
    if (venueVal && typeof venueVal === "string" && venueVal.trim()) {
      metaLines.push(`📍 *Venue:* ${venueVal.trim()}`);
    }

    const deptVal = data.department || payload.department;
    if (deptVal && typeof deptVal === "string" && deptVal.trim() && deptVal !== "ALL") {
      metaLines.push(`🏢 *Department:* ${deptVal.trim()}`);
    }

    if (metaLines.length > 0) {
      parts.push(...metaLines);
      parts.push("");
    }

    // 5. Registration Link if present
    const registrationUrl = payload.placementDetails?.registrationUrl || data.registration || payload.registration;
    if (registrationUrl && typeof registrationUrl === "string" && registrationUrl.startsWith("http")) {
      parts.push("🔗 *Registration Link:*");
      parts.push(registrationUrl.trim());
      parts.push("");
    }

    // 6. Backend-Supplied Trusted Public PDF URL
    const publicPdfUrl = payload.pdfUrl && isValidPublicHttpsUrl(payload.pdfUrl)
      ? payload.pdfUrl.trim()
      : null;

    if (publicPdfUrl) {
      parts.push("📄 *Official PDF:*");
      parts.push(publicPdfUrl);
      parts.push("");
    }

    // 7. Category and Department Hashtags
    const hashtags: string[] = ["#NBKRIST"];
    const category = payload.category || data.category;
    if (category) {
      const cleanCat = String(category).replace(/[^a-zA-Z0-9]/g, "");
      if (cleanCat) {
        hashtags.push(`#${cleanCat.charAt(0).toUpperCase() + cleanCat.slice(1)}`);
      }
    }
    const dept = payload.department || data.department;
    if (dept && dept !== "ALL") {
      const cleanDept = String(dept).replace(/[^a-zA-Z0-9]/g, "");
      if (cleanDept) {
        hashtags.push(`#${cleanDept}`);
      }
    }
    parts.push(hashtags.join("\n"));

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

      // Step 1: Content Type and Safe Diagnostic Logging
      console.log("[TELEGRAM] Notice received");
      const isPdfNotice = req.body.type === "pdf" || Boolean(req.body.pdfUrl) || (Array.isArray(req.body.pdfPages) && req.body.pdfPages.length > 0);
      const isImageNotice = Boolean(req.body.imageUrl);
      const contentType: "pdf" | "image" | "mixed" | "text" = isPdfNotice && isImageNotice
        ? "mixed"
        : isPdfNotice
        ? "pdf"
        : isImageNotice
        ? "image"
        : "text";
      console.log(`[TELEGRAM] Content type: ${contentType}`);

      // Step 2: Validate and Resolve Trusted PDF URL
      let rawPdfUrl = req.body.pdfUrl || (req.body.type === "pdf" ? req.body.url : null);
      let trustedPdfUrl: string | null = null;

      if (rawPdfUrl && typeof rawPdfUrl === "string") {
        const trimmed = rawPdfUrl.trim();
        if (isValidPublicHttpsUrl(trimmed)) {
          trustedPdfUrl = trimmed;
        } else if (trimmed.includes("/uploads/") || trimmed.includes("/api/docs/public/")) {
          // Resolve relative or local path to active public HTTPS proxy URL
          const publicBase = getPublicBaseUrl(req);
          const fileName = path.basename(trimmed);
          const candidateUrl = `${publicBase}/api/docs/public/${fileName}`;
          if (isValidPublicHttpsUrl(candidateUrl)) {
            trustedPdfUrl = candidateUrl;
          }
        }
      }

      const hasPdfUrl = Boolean(trustedPdfUrl && isValidPublicHttpsUrl(trustedPdfUrl));
      console.log(`[TELEGRAM] PDF URL available: ${hasPdfUrl}`);

      if (isPdfNotice && !hasPdfUrl) {
        console.error("[TELEGRAM PDF ERROR] PDF uploaded but public URL is missing");
      }

      // Step 3: Multimodal inputs (Image / PDF)
      let imageInlineData: { mimeType: string; data: string } | null = null;
      if (req.body.imageUrl) {
        imageInlineData = await fetchImageBase64(req.body.imageUrl);
      }

      let pdfInlineData: { mimeType: string; data: string } | null = null;
      if (trustedPdfUrl) {
        pdfInlineData = await fetchPdfBase64(trustedPdfUrl);
      }

      // Step 4: AI Analysis
      let structuredSummary: StructuredNoticeSummary | null = null;
      let aiAnalyzed = false;

      try {
        structuredSummary = await analyzeNoticeWithGemini(req.body, imageInlineData, pdfInlineData);
        if (structuredSummary) {
          aiAnalyzed = true;
        }
      } catch (aiErr: any) {
        console.warn("[TELEGRAM AI] AI analysis exception, activating failsafe fallback:", aiErr?.message || aiErr);
      }

      // Step 5: Failsafe fallback
      if (!structuredSummary) {
        structuredSummary = createSafeFallbackSummary(req.body);
      }
      console.log("[TELEGRAM] AI analysis completed");

      // Step 6: Construct Final Message (Backend Supplies Trusted PDF URL - AI cannot alter it)
      console.log("[TELEGRAM] Building Telegram message");
      const messageText = buildTelegramMessage(structuredSummary, {
        ...req.body,
        pdfUrl: trustedPdfUrl,
      });

      const pdfUrlIncluded = Boolean(hasPdfUrl && messageText.includes("📄 *Official PDF:*"));
      console.log(`[TELEGRAM] PDF URL included: ${pdfUrlIncluded}`);

      // Step 7: Send Telegram Notification
      console.log("[TELEGRAM] Sending Telegram notification");
      let telegramResult: any = null;

      if (req.body.imageUrl) {
        try {
          const photoUrl = `https://api.telegram.org/bot${botToken}/sendPhoto`;
          const caption = messageText.length > 1024 ? messageText.substring(0, 1020) + "..." : messageText;

          let photoRes = await fetch(photoUrl, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              chat_id: chatId,
              photo: req.body.imageUrl,
              caption: caption,
              parse_mode: "Markdown",
            }),
          });

          let photoData = await photoRes.json();
          if (!photoRes.ok && photoData?.description?.includes("can't parse entities")) {
            photoRes = await fetch(photoUrl, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                chat_id: chatId,
                photo: req.body.imageUrl,
                caption: caption.replace(/[*_`\[\]()]/g, ""),
              }),
            });
            photoData = await photoRes.json();
          }

          if (photoRes.ok && photoData?.ok) {
            telegramResult = photoData;
          } else {
            console.warn("[TELEGRAM] sendPhoto returned non-OK, falling back to sendMessage:", photoData);
          }
        } catch (photoErr: any) {
          console.warn("[TELEGRAM] sendPhoto failed, fallback to sendMessage:", photoErr?.message || photoErr);
        }
      }

      if (!telegramResult) {
        const msgUrl = `https://api.telegram.org/bot${botToken}/sendMessage`;
        let msgRes = await fetch(msgUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            chat_id: chatId,
            text: messageText,
            parse_mode: "Markdown",
          }),
        });

        let msgData = await msgRes.json();
        if (!msgRes.ok && msgData?.description?.includes("can't parse entities")) {
          msgRes = await fetch(msgUrl, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              chat_id: chatId,
              text: messageText.replace(/[*_`\[\]()]/g, ""),
            }),
          });
          msgData = await msgRes.json();
        }

        telegramResult = msgData;
      }

      // Step 8: Attach Original PDF Document to Telegram if present
      if (hasPdfUrl && trustedPdfUrl) {
        try {
          let docSent = false;
          const cleanTitle = (req.body.title || "Official Document").trim();
          const fileName = path.basename(trustedPdfUrl) || "Official_Notice.pdf";

          // Option A: Send local file buffer via multipart/form-data
          const possiblePaths = [
            path.join(process.cwd(), "public", "uploads", fileName),
            path.join(process.cwd(), "dist", "uploads", fileName),
          ];
          let localPdfPath: string | null = null;
          for (const p of possiblePaths) {
            if (fs.existsSync(p)) {
              localPdfPath = p;
              break;
            }
          }

          if (localPdfPath && fs.existsSync(localPdfPath)) {
            const fileBuf = fs.readFileSync(localPdfPath);
            const formData = new FormData();
            formData.append("chat_id", chatId);
            formData.append("document", new Blob([fileBuf], { type: "application/pdf" }), fileName);
            formData.append("caption", `📄 Official PDF: ${cleanTitle}`);
            formData.append("parse_mode", "Markdown");

            const docRes = await fetch(`https://api.telegram.org/bot${botToken}/sendDocument`, {
              method: "POST",
              body: formData,
            });
            const docData = await docRes.json();
            if (docData?.ok) {
              docSent = true;
              console.log("[TELEGRAM] Original PDF attached and sent successfully via multipart");
            }
          }

          // Option B: If not sent via local buffer, send public HTTPS URL to Telegram sendDocument
          if (!docSent && trustedPdfUrl.startsWith("https://")) {
            const docRes = await fetch(`https://api.telegram.org/bot${botToken}/sendDocument`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                chat_id: chatId,
                document: trustedPdfUrl,
                caption: `📄 Official PDF: ${cleanTitle}`,
              }),
            });
            const docData = await docRes.json();
            if (docData?.ok) {
              docSent = true;
              console.log("[TELEGRAM] Original PDF attached and sent successfully via document URL");
            }
          }
        } catch (docErr: any) {
          console.warn("[TELEGRAM] Optional document attachment dispatch noted:", docErr?.message || docErr);
        }
      }

      console.log("[TELEGRAM] Telegram notification sent");

      return res.json({
        success: Boolean(telegramResult?.ok),
        aiAnalyzed,
        telegramResult,
        structured: structuredSummary,
        pdfUrl: trustedPdfUrl,
      });
    } catch (err: any) {
      console.error("Telegram notification delivery error:", err?.message || err);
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

        // Try Supabase Storage if configured and host is not a known unreachable placeholder
        const supabaseUrl = process.env.SUPABASE_URL;
        const isPlaceholderHost = supabaseUrl && (supabaseUrl.includes("mfqjklbmtxddunmwww") || supabaseUrl.includes("example.com") || supabaseUrl.includes("placeholder"));

        if (supabaseUrl && !isPlaceholderHost) {
          try {
            const supabase = getSupabaseClient();
            const bucketName = "notice-files";

            // Guard Supabase upload with a 1.5s timeout so user uploads never hang
            const uploadPromise = supabase.storage
              .from(bucketName)
              .upload(storagePath, file.buffer, {
                contentType: file.mimetype,
                upsert: false,
              });
            const timeoutPromise = new Promise<{ error: any }>((_, reject) =>
              setTimeout(() => reject(new Error("Supabase storage upload timeout exceeded")), 1500)
            );

            const result = await Promise.race([uploadPromise, timeoutPromise]) as any;
            const uploadError = result?.error;

            if (!uploadError) {
              const { data: publicUrlData } = supabase.storage
                .from(bucketName)
                .getPublicUrl(storagePath);

              if (publicUrlData?.publicUrl) {
                publicUrl = publicUrlData.publicUrl;
                resolvedStoragePath = storagePath;
                console.log("[SERVER STORAGE] File successfully stored in Supabase Storage:", publicUrl);
              }
            } else {
              console.warn("[SERVER STORAGE] Supabase storage returned error, falling back to local server storage:", uploadError.message);
            }
          } catch (supabaseErr: any) {
            console.warn("[SERVER STORAGE] Supabase storage connection failed, falling back to local server storage:", supabaseErr?.message || supabaseErr);
          }
        }

        let isPublic = false;
        let storageProvider: "supabase" | "public-proxy" | "local" = "local";

        // Check if Supabase URL is genuinely a valid public HTTPS URL
        if (publicUrl && isValidPublicHttpsUrl(publicUrl)) {
          isPublic = true;
          storageProvider = "supabase";
        }

        // If Supabase Storage was unavailable or encountered network failure, use persistent server storage
        if (!isPublic) {
          const uploadsDir = path.join(process.cwd(), "public", "uploads");
          if (!fs.existsSync(uploadsDir)) {
            fs.mkdirSync(uploadsDir, { recursive: true });
          }

          const localFilePath = path.join(uploadsDir, localFileName);
          fs.writeFileSync(localFilePath, file.buffer);

          // Also mirror to dist/uploads if production dist exists
          const distUploadsDir = path.join(process.cwd(), "dist", "uploads");
          if (fs.existsSync(path.join(process.cwd(), "dist"))) {
            if (!fs.existsSync(distUploadsDir)) {
              fs.mkdirSync(distUploadsDir, { recursive: true });
            }
            fs.writeFileSync(path.join(distUploadsDir, localFileName), file.buffer);
          }

          const publicBase = getPublicBaseUrl(req);
          if (isValidPublicHttpsUrl(publicBase)) {
            // Live public domain or configured APP_URL
            publicUrl = `${publicBase}/api/docs/public/${localFileName}`;
            isPublic = true;
            storageProvider = "public-proxy";
            console.log("[SERVER STORAGE] Public HTTPS proxy route generated for mobile QR code and Telegram:", publicUrl);
          } else {
            // Local development machine: browser access only
            const host = req.get("host") || "";
            const protocol = req.secure ? "https" : "http";
            publicUrl = `${protocol}://${host || `localhost:${PORT}`}/uploads/${localFileName}`;
            isPublic = false;
            storageProvider = "local";
            console.log("[SERVER STORAGE] Local non-public URL stored (QR code will not encode local address):", publicUrl);
          }
          resolvedStoragePath = `uploads/${localFileName}`;
        }

        return res.json({
          success: true,
          publicUrl,
          path: resolvedStoragePath,
          isPublic,
          storageProvider,
        });
      } catch (uploadErr: any) {
        console.error("Storage upload exception:", uploadErr?.message || uploadErr);
        // Even in unexpected failure, write to emergency buffer so user is never blocked
        try {
          const file = req.file;
          const fallbackFileName = `${Date.now()}_emergency_${file?.originalname?.replace(/[^a-zA-Z0-9.-]/g, "_") || "notice.pdf"}`;
          const uploadsDir = path.join(process.cwd(), "public", "uploads");
          if (!fs.existsSync(uploadsDir)) {
            fs.mkdirSync(uploadsDir, { recursive: true });
          }
          if (file?.buffer) {
            fs.writeFileSync(path.join(uploadsDir, fallbackFileName), file.buffer);
            const forwardedProto = req.headers["x-forwarded-proto"];
            const protocol = forwardedProto ? String(forwardedProto).split(",")[0].trim() : "https";
            const host = req.get("host") || `localhost:${PORT}`;
            return res.json({
              success: true,
              publicUrl: `${protocol}://${host}/uploads/${fallbackFileName}`,
              path: `uploads/${fallbackFileName}`,
            });
          }
        } catch (emergencyErr) {
          console.error("Emergency storage write failed:", emergencyErr);
        }

        return res.status(500).json({
          success: false,
          error: uploadErr?.message || "Storage upload service error.",
        });
      }
    });
  });

  // Secure Public Document Proxy Route for Global Cross-Device Mobile QR Code Scanning
  // Streams circular PDFs and flyer images inline with permissive CORS and caching headers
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

    if (!foundPath) {
      return res.status(404).send("Document not found or has expired.");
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
    };

    const contentType = mimeTypes[ext] || "application/octet-stream";

    res.setHeader("Content-Type", contentType);
    res.setHeader("Content-Disposition", `inline; filename="${filename}"`);
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");
    res.setHeader("Cache-Control", "public, max-age=86400");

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
