const YOUTUBE_VIDEO_ID_PATTERN = /^[a-zA-Z0-9_-]{11}$/;

const ALLOWED_YOUTUBE_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "music.youtube.com",
  "youtu.be",
  "www.youtu.be",
]);

function isValidVideoId(value: string | null | undefined): value is string {
  return typeof value === "string" && YOUTUBE_VIDEO_ID_PATTERN.test(value);
}

/**
 * Extracts the 11-character YouTube video ID from watch, shorts, youtu.be,
 * embed, or live URLs. Returns null if the input is not a valid YouTube video URL.
 */
export function extractYouTubeVideoId(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return null;
  }

  const normalizedInput = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;

  let parsed: URL;
  try {
    parsed = new URL(normalizedInput);
  } catch {
    return null;
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return null;
  }

  const hostname = parsed.hostname.toLowerCase();
  if (!ALLOWED_YOUTUBE_HOSTS.has(hostname)) {
    return null;
  }

  const pathSegments = parsed.pathname.split("/").filter(Boolean);

  if (hostname === "youtu.be" || hostname === "www.youtu.be") {
    const candidate = pathSegments[0];
    return isValidVideoId(candidate) ? candidate : null;
  }

  if (pathSegments[0] === "watch") {
    const candidate = parsed.searchParams.get("v");
    return isValidVideoId(candidate) ? candidate : null;
  }

  if (
    pathSegments[0] === "shorts" ||
    pathSegments[0] === "embed" ||
    pathSegments[0] === "live"
  ) {
    const candidate = pathSegments[1];
    return isValidVideoId(candidate) ? candidate : null;
  }

  return null;
}

export function toCanonicalYouTubeUrl(videoId: string): string {
  return `https://www.youtube.com/watch?v=${videoId}`;
}

/**
 * Converts a timestamp string ("mm:ss" or "hh:mm:ss") into total seconds.
 * Returns null if the timestamp cannot be parsed.
 */
export function parseTimestampToSeconds(
  timestamp: string | null | undefined,
): number | null {
  if (!timestamp) {
    return null;
  }

  const trimmed = timestamp.trim();
  if (!trimmed) {
    return null;
  }

  const parts = trimmed.split(":");
  if (parts.length !== 2 && parts.length !== 3) {
    return null;
  }

  const numbers = parts.map((part) => {
    if (!/^\d+$/.test(part)) {
      return Number.NaN;
    }
    return Number.parseInt(part, 10);
  });

  if (numbers.some((num) => Number.isNaN(num) || num < 0)) {
    return null;
  }

  if (numbers.length === 2) {
    const [minutes, seconds] = numbers;
    if (seconds >= 60) {
      return null;
    }
    return minutes * 60 + seconds;
  }

  const [hours, minutes, seconds] = numbers;
  if (minutes >= 60 || seconds >= 60) {
    return null;
  }
  return hours * 3600 + minutes * 60 + seconds;
}
