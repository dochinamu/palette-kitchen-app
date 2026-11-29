export interface OAuthCallbackError {
  message: string;
  cleanHref: string;
}

const OAUTH_ERROR_KEYS = ["error", "error_code", "error_description"];

function appendDetail(message: string, detail: string | null | undefined): string {
  const trimmed = detail?.trim();
  return trimmed ? `${message} (${trimmed})` : message;
}

// 원인을 알 수 있게 에러 내용을 괄호로 덧붙인다.
export function withErrorDetail(message: string, error: unknown): string {
  const detail =
    error instanceof Error
      ? error.message
      : typeof error === "string"
        ? error
        : "";
  return appendDetail(message, detail);
}

// 다른 기기에서 이미 연결한 구글 계정이면 연결 대신 그 계정으로 들어간다.
// 그런 경우면 에러 파라미터를 지운 주소를 돌려준다.
export function getIdentityAlreadyExistsCleanHref(href: string): string | null {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return null;
  }
  const rawHash = url.hash.startsWith("#") ? url.hash.slice(1) : url.hash;
  const hashParams = new URLSearchParams(rawHash);
  const code =
    url.searchParams.get("error_code") || hashParams.get("error_code");
  if (code !== "identity_already_exists") {
    return null;
  }
  for (const key of OAUTH_ERROR_KEYS) {
    url.searchParams.delete(key);
    hashParams.delete(key);
  }
  const nextSearch = url.searchParams.toString();
  const nextHash = hashParams.toString();
  return `${url.origin}${url.pathname}${nextSearch ? `?${nextSearch}` : ""}${nextHash ? `#${nextHash}` : ""}`;
}

export function parseOAuthErrorFromUrl(href: string): OAuthCallbackError | null {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return null;
  }

  const queryErrorCode = url.searchParams.get("error_code");
  const queryError = url.searchParams.get("error");
  const queryErrorDescription = url.searchParams.get("error_description");

  const rawHash = url.hash.startsWith("#") ? url.hash.slice(1) : url.hash;
  const hashParams = new URLSearchParams(rawHash);
  const hashErrorCode = hashParams.get("error_code");
  const hashError = hashParams.get("error");
  const hashErrorDescription = hashParams.get("error_description");

  const errorCode = queryErrorCode || hashErrorCode;
  const hasError = Boolean(
    errorCode ||
      queryError ||
      queryErrorDescription ||
      hashError ||
      hashErrorDescription,
  );

  if (!hasError || errorCode === "identity_already_exists") {
    return null;
  }

  const message =
    errorCode === "identity_already_exists"
      ? "이 구글 계정은 이미 다른 기록과 연결돼 있어요. '이미 연결한 계정이 있어요'로 들어가 주세요."
      : appendDetail(
          "구글 계정을 연결하지 못했어요. 다시 시도해 주세요.",
          queryErrorDescription || hashErrorDescription || errorCode || queryError || hashError,
        );

  for (const key of OAUTH_ERROR_KEYS) {
    url.searchParams.delete(key);
    hashParams.delete(key);
  }

  const nextSearch = url.searchParams.toString();
  const nextHash = hashParams.toString();
  const cleanHref = `${url.pathname}${nextSearch ? `?${nextSearch}` : ""}${nextHash ? `#${nextHash}` : ""}`;

  return { message, cleanHref };
}
