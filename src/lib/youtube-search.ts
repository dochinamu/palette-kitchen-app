import type { CourseVideo } from "@/types/recipe";

const YOUTUBE_SEARCH_ENDPOINT = "https://www.googleapis.com/youtube/v3/search";
const YOUTUBE_VIDEOS_ENDPOINT = "https://www.googleapis.com/youtube/v3/videos";
const REQUEST_TIMEOUT_MS = 15_000;
const MIN_VIEW_COUNT = 10_000;
const MAX_DURATION_SECONDS = 30 * 60;

export type YouTubeMenuSearchResult =
  | { ok: true; video: CourseVideo | null; quotaExceeded: false }
  | { ok: false; video: null; quotaExceeded: true }
  | { ok: false; video: null; quotaExceeded: false; error: string };

interface YouTubeErrorPayload {
  error?: {
    code?: number;
    message?: string;
    errors?: Array<{
      reason?: string;
      message?: string;
    }>;
  };
}

interface YouTubeSearchItem {
  id?: {
    videoId?: string;
  };
  snippet?: {
    title?: string;
    channelTitle?: string;
    thumbnails?: {
      high?: { url?: string };
      medium?: { url?: string };
      default?: { url?: string };
    };
  };
}

interface YouTubeSearchResponse {
  items?: YouTubeSearchItem[];
}

interface YouTubeVideoDetailItem {
  id?: string;
  statistics?: {
    viewCount?: string;
  };
  contentDetails?: {
    duration?: string;
  };
}

interface YouTubeVideosResponse {
  items?: YouTubeVideoDetailItem[];
}

function getYouTubeApiKey(): string {
  const apiKey = process.env.YOUTUBE_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("YOUTUBE_API_KEY environment variable is not configured.");
  }
  return apiKey;
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex: string) =>
      String.fromCodePoint(Number.parseInt(hex, 16)),
    )
    .replace(/&#(\d+);/g, (_m, dec: string) =>
      String.fromCodePoint(Number.parseInt(dec, 10)),
    );
}

/**
 * Parses an ISO 8601 YouTube duration (e.g. "PT12M34S", "PT1H2M") into seconds.
 * Returns null if the duration cannot be parsed or is 0 (e.g. live streams).
 */
export function parseIso8601DurationSeconds(duration: string): number | null {
  const match = /^P(?:(\d+)D)?T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/i.exec(
    duration.trim(),
  );
  if (!match) {
    return null;
  }

  const days = Number.parseInt(match[1] ?? "0", 10);
  const hours = Number.parseInt(match[2] ?? "0", 10);
  const minutes = Number.parseInt(match[3] ?? "0", 10);
  const seconds = Number.parseInt(match[4] ?? "0", 10);

  const total = days * 86_400 + hours * 3_600 + minutes * 60 + seconds;
  return Number.isFinite(total) && total > 0 ? total : null;
}

function isQuotaExceededResponse(
  status: number,
  payload: YouTubeErrorPayload | null,
): boolean {
  if (status !== 403 || !payload?.error) {
    return false;
  }

  const errors = payload.error.errors;
  if (Array.isArray(errors)) {
    return errors.some((entry) => entry?.reason === "quotaExceeded");
  }

  return false;
}

async function fetchJsonWithTimeout(url: string): Promise<{
  status: number;
  ok: boolean;
  data: unknown;
}> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: "application/json",
      },
    });
    const data = (await response.json().catch(() => null)) as unknown;
    return {
      status: response.status,
      ok: response.ok,
      data,
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function searchTopYouTubeRecipeVideo(
  menuName: string,
): Promise<YouTubeMenuSearchResult> {
  const apiKey = getYouTubeApiKey();
  const trimmedMenu = menuName.trim();
  if (!trimmedMenu) {
    return { ok: true, video: null, quotaExceeded: false };
  }

  const searchParams = new URLSearchParams({
    part: "snippet",
    type: "video",
    videoEmbeddable: "true",
    maxResults: "5",
    regionCode: "KR",
    relevanceLanguage: "ko",
    safeSearch: "moderate",
    q: `${trimmedMenu} 레시피`,
    key: apiKey,
  });

  let searchResponse;
  try {
    searchResponse = await fetchJsonWithTimeout(
      `${YOUTUBE_SEARCH_ENDPOINT}?${searchParams.toString()}`,
    );
  } catch (error) {
    console.error("[youtube-search] search request failed:", error);
    return {
      ok: false,
      video: null,
      quotaExceeded: false,
      error: "유튜브 영상을 찾는 중 문제가 생겼어요",
    };
  }

  if (!searchResponse.ok) {
    const errorPayload = searchResponse.data as YouTubeErrorPayload | null;
    if (isQuotaExceededResponse(searchResponse.status, errorPayload)) {
      console.warn("[youtube-search] YouTube API quota exceeded during search");
      return { ok: false, video: null, quotaExceeded: true };
    }

    console.error("[youtube-search] search API error:", {
      status: searchResponse.status,
      error: errorPayload?.error?.message,
    });
    return {
      ok: false,
      video: null,
      quotaExceeded: false,
      error: "유튜브 영상을 찾는 중 문제가 생겼어요",
    };
  }

  const searchPayload = searchResponse.data as YouTubeSearchResponse | null;
  const searchItems = Array.isArray(searchPayload?.items)
    ? searchPayload.items
    : [];

  const snippetById = new Map<
    string,
    {
      title: string;
      channelTitle: string;
      thumbnailUrl: string;
    }
  >();

  for (const item of searchItems) {
    const videoId = item.id?.videoId?.trim();
    if (!videoId || snippetById.has(videoId)) {
      continue;
    }

    const title = decodeHtmlEntities(item.snippet?.title?.trim() ?? "");
    const channelTitle = decodeHtmlEntities(
      item.snippet?.channelTitle?.trim() ?? "",
    );
    const thumbnailUrl =
      item.snippet?.thumbnails?.high?.url?.trim() ||
      item.snippet?.thumbnails?.medium?.url?.trim() ||
      `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

    snippetById.set(videoId, {
      title,
      channelTitle,
      thumbnailUrl,
    });
  }

  if (snippetById.size === 0) {
    return { ok: true, video: null, quotaExceeded: false };
  }

  const videoIds = Array.from(snippetById.keys());
  const videosParams = new URLSearchParams({
    part: "statistics,contentDetails",
    id: videoIds.join(","),
    key: apiKey,
  });

  let videosResponse;
  try {
    videosResponse = await fetchJsonWithTimeout(
      `${YOUTUBE_VIDEOS_ENDPOINT}?${videosParams.toString()}`,
    );
  } catch (error) {
    console.error("[youtube-search] videos request failed:", error);
    return {
      ok: false,
      video: null,
      quotaExceeded: false,
      error: "유튜브 영상을 찾는 중 문제가 생겼어요",
    };
  }

  if (!videosResponse.ok) {
    const errorPayload = videosResponse.data as YouTubeErrorPayload | null;
    if (isQuotaExceededResponse(videosResponse.status, errorPayload)) {
      console.warn("[youtube-search] YouTube API quota exceeded during videos");
      return { ok: false, video: null, quotaExceeded: true };
    }

    console.error("[youtube-search] videos API error:", {
      status: videosResponse.status,
      error: errorPayload?.error?.message,
    });
    return {
      ok: false,
      video: null,
      quotaExceeded: false,
      error: "유튜브 영상을 찾는 중 문제가 생겼어요",
    };
  }

  const videosPayload = videosResponse.data as YouTubeVideosResponse | null;
  const detailItems = Array.isArray(videosPayload?.items)
    ? videosPayload.items
    : [];

  let bestVideo: CourseVideo | null = null;

  for (const item of detailItems) {
    const videoId = item.id?.trim();
    if (!videoId) {
      continue;
    }

    const snippet = snippetById.get(videoId);
    if (!snippet) {
      continue;
    }

    const viewCount = Number.parseInt(item.statistics?.viewCount ?? "0", 10);
    if (!Number.isFinite(viewCount) || viewCount < MIN_VIEW_COUNT) {
      continue;
    }

    const durationSeconds = parseIso8601DurationSeconds(
      item.contentDetails?.duration ?? "",
    );
    if (durationSeconds === null || durationSeconds > MAX_DURATION_SECONDS) {
      continue;
    }

    if (!bestVideo || viewCount > bestVideo.view_count) {
      bestVideo = {
        video_id: videoId,
        title: snippet.title,
        channel_title: snippet.channelTitle,
        thumbnail_url: snippet.thumbnailUrl,
        view_count: viewCount,
        url: `https://www.youtube.com/watch?v=${videoId}`,
      };
    }
  }

  return { ok: true, video: bestVideo, quotaExceeded: false };
}

/**
 * Returns whether a YouTube video can be played inside an iframe on other sites.
 * Falls back to true when the check itself fails, so the player is still tried.
 */
export async function fetchYouTubeEmbeddable(videoId: string): Promise<boolean> {
  const trimmedId = videoId.trim();
  if (!trimmedId) {
    return true;
  }

  let apiKey: string;
  try {
    apiKey = getYouTubeApiKey();
  } catch {
    return true;
  }

  const params = new URLSearchParams({
    part: "status",
    id: trimmedId,
    key: apiKey,
  });

  try {
    const response = await fetchJsonWithTimeout(
      `${YOUTUBE_VIDEOS_ENDPOINT}?${params.toString()}`,
    );
    if (!response.ok || !response.data || typeof response.data !== "object") {
      return true;
    }

    const items = (response.data as { items?: unknown }).items;
    if (!Array.isArray(items) || items.length === 0) {
      return true;
    }

    const status = (items[0] as { status?: { embeddable?: unknown } }).status;
    return status?.embeddable !== false;
  } catch (error) {
    console.error("[youtube-search] embeddable check failed:", error);
    return true;
  }
}
