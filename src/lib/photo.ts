import {
  ensureAnonymousSession,
  getSupabaseAccessToken,
  getSupabaseClient,
} from "@/lib/supabase";

const BUCKET_NAME = "recipe-photos";
const MAX_PHOTO_SIDE = 1600;
const JPEG_QUALITY = 0.85;

function loadImageElement(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new window.Image();

    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("Failed to load image."));
    };

    img.src = objectUrl;
  });
}

/**
 * Resizes an image file so its longest side is at most `maxSide` pixels
 * and encodes it as JPEG for fast upload and display.
 */
export async function resizeImageToMaxSide(
  file: File,
  maxSide: number = MAX_PHOTO_SIDE,
): Promise<Blob> {
  const img = await loadImageElement(file);
  const { naturalWidth, naturalHeight } = img;

  const longestSide = Math.max(naturalWidth, naturalHeight);
  const scale = longestSide > maxSide ? maxSide / longestSide : 1;

  const targetWidth = Math.max(1, Math.round(naturalWidth * scale));
  const targetHeight = Math.max(1, Math.round(naturalHeight * scale));

  const canvas = document.createElement("canvas");
  canvas.width = targetWidth;
  canvas.height = targetHeight;

  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("Canvas 2D context is unavailable.");
  }

  context.drawImage(img, 0, 0, targetWidth, targetHeight);

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error("Failed to encode image."));
          return;
        }
        resolve(blob);
      },
      "image/jpeg",
      JPEG_QUALITY,
    );
  });
}

function extractStoragePathFromPublicUrl(publicUrl: string): string | null {
  const marker = `/storage/v1/object/public/${BUCKET_NAME}/`;
  const markerIndex = publicUrl.indexOf(marker);
  if (markerIndex === -1) {
    return null;
  }

  const rawPath = publicUrl.slice(markerIndex + marker.length).split("?")[0];
  return rawPath ? decodeURIComponent(rawPath) : null;
}

export async function uploadRecipePhoto(
  file: File,
  userId?: string | null,
): Promise<{ publicUrl: string; path: string }> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error("Supabase is not configured.");
  }

  let activeUserId = userId ?? null;
  if (!activeUserId) {
    const anonymousUser = await ensureAnonymousSession();
    activeUserId = anonymousUser?.id ?? null;
  }

  if (!activeUserId) {
    throw new Error("Anonymous user session is unavailable.");
  }

  const resizedBlob = await resizeImageToMaxSide(file, MAX_PHOTO_SIDE);
  const uniqueId =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : Math.random().toString(36).slice(2, 10);
  const filePath = `${activeUserId}/${Date.now()}-${uniqueId}.jpg`;

  const { error: uploadError } = await supabase.storage
    .from(BUCKET_NAME)
    .upload(filePath, resizedBlob, {
      contentType: "image/jpeg",
      upsert: false,
    });

  if (uploadError) {
    throw uploadError;
  }

  const {
    data: { publicUrl },
  } = supabase.storage.from(BUCKET_NAME).getPublicUrl(filePath);

  return { publicUrl, path: filePath };
}

export async function deleteRecipePhotoByUrl(
  publicUrl: string | null | undefined,
): Promise<void> {
  if (!publicUrl) {
    return;
  }

  const supabase = getSupabaseClient();
  if (!supabase) {
    return;
  }

  const path = extractStoragePathFromPublicUrl(publicUrl);
  if (!path) {
    return;
  }

  await supabase.storage.from(BUCKET_NAME).remove([path]);
}

/**
 * Copies a remote image URL (such as TikTok thumbnail_url or webpage og:image)
 * into the user's recipe-photos bucket via the server route to avoid CORS issues.
 */
export async function copyExternalPhotoToStorage(
  imageUrl: string | null | undefined,
): Promise<string | null> {
  const trimmed = imageUrl?.trim();
  if (!trimmed) {
    return null;
  }

  try {
    const accessToken = await getSupabaseAccessToken();
    if (!accessToken) {
      return null;
    }

    const response = await fetch("/api/copy-photo", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ imageUrl: trimmed }),
    });

    if (!response.ok) {
      return null;
    }

    const data = (await response.json()) as { publicUrl?: unknown };
    return typeof data.publicUrl === "string" ? data.publicUrl : null;
  } catch (error) {
    console.error("Failed to copy external photo:", error);
    return null;
  }
}
