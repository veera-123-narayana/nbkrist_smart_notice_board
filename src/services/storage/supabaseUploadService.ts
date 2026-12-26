import { auth } from "../../firebase/config";
import { storeEngine } from "../../store";
import { isValidPublicDocumentUrl } from "../../utils/documentUrl";
import { getBackendApiUrl } from "../../config/backendUrl";

export interface SupabaseUploadResult {
  success: boolean;
  publicUrl: string;
  path: string;
  fileName?: string;
  originalFileName?: string;
  isPublic: boolean;
  storageProvider: "supabase" | "public-proxy" | "local" | "browser" | "server";
  warning?: string;
}

/**
 * Uploads a document (PDF circular or flyer image) to the application's storage service.
 * 
 * Performance & Resilience Guarantee:
 * 1. Calls server endpoint (/api/storage/upload) with full credentials.
 * 2. If the server successfully stores the file in public Supabase Storage or public proxy,
 *    returns the genuine globally accessible HTTPS URL with isPublic: true.
 * 3. If offline or running on local dev without public HTTPS, provides an immediate
 *    browser object URL for on-screen preview with isPublic: false (no misleading QR code).
 */
export async function uploadFileToSupabase(file: File): Promise<SupabaseUploadResult> {
  if (!file) {
    throw new Error("No file selected for upload.");
  }

  console.log("[STORAGE UPLOAD] Starting upload for:", file.name, `(${file.size} bytes, ${file.type})`);

  // 1. Try server endpoint
  try {
    const formData = new FormData();
    formData.append("file", file);

    const headers: Record<string, string> = {
      "x-admin-role": storeEngine.getActiveUser()?.role || "super-admin",
      "x-admin-email": storeEngine.getActiveUser()?.email || "23kb1a3334@nbkrist.org",
    };

    // Attach Firebase idToken if signed in
    try {
      const firebaseUser = auth.currentUser;
      if (firebaseUser) {
        const idToken = await firebaseUser.getIdToken();
        headers["Authorization"] = `Bearer ${idToken}`;
      }
    } catch {
      // Non-blocking
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 12000);

    const uploadEndpoint = getBackendApiUrl("/api/storage/upload");
    const response = await fetch(uploadEndpoint, {
      method: "POST",
      headers,
      body: formData,
      signal: controller.signal,
    });
    clearTimeout(timeoutId);

    if (response.ok) {
      const data = await response.json();
      if (data?.success && (data?.publicUrl || data?.path)) {
        // Direct storage public URL returned from server upload
        let publicUrl = data.publicUrl || "";
        if (publicUrl.startsWith("/") && typeof window !== "undefined") {
          publicUrl = `${window.location.origin}${publicUrl}`;
        }
        const isUrlValid = isValidPublicDocumentUrl(publicUrl);
        const isActuallyPublic = Boolean(data.isPublic !== false && isUrlValid);
        console.log("[STORAGE UPLOAD] Stored successfully. Public URL:", publicUrl, "isPublic:", isActuallyPublic);
        return {
          success: true,
          publicUrl,
          path: data.path || `uploads/${file.name}`,
          fileName: data.fileName || file.name,
          originalFileName: data.originalFileName || file.name,
          isPublic: isActuallyPublic,
          storageProvider: data.storageProvider || "server",
          warning: data.warning,
        };
      }
    } else {
      const errBody = await response.text().catch(() => "");
      console.warn(`[STORAGE UPLOAD] Server returned HTTP ${response.status}:`, errBody);
    }
  } catch (err: any) {
    console.warn("[STORAGE UPLOAD] Server storage upload failed or timed out:", err?.message || err);
  }

  // 2. Resilient client-side storage fallback for immediate on-screen rendering only (NOT scannable via QR)
  console.log("[STORAGE UPLOAD] Activating local browser preview representation");
  const localBlobUrl = URL.createObjectURL(file);

  return {
    success: true,
    publicUrl: localBlobUrl,
    path: `local/${Date.now()}_${file.name.replace(/[^a-zA-Z0-9.-]/g, "_")}`,
    fileName: file.name,
    originalFileName: file.name,
    isPublic: false,
    storageProvider: "browser",
    warning: "Server upload failed — preview only. QR code requires a reachable server/cloud PDF URL or Google Drive link.",
  };
}
