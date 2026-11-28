export interface OAuthCallbackError {
  message: string;
  cleanHref: string;
}

const OAUTH_ERROR_KEYS = ["error", "error_code", "error_description"];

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

  if (!hasError) {
    return null;
  }

  const message =
    errorCode === "identity_already_exists"
      ? "이 구글 계정은 이미 다른 기록과 연결돼 있어요. '이미 연결한 계정이 있어요'로 들어가 주세요."
      : "구글 계정을 연결하지 못했어요. 다시 시도해 주세요.";

  for (const key of OAUTH_ERROR_KEYS) {
    url.searchParams.delete(key);
    hashParams.delete(key);
  }

  const nextSearch = url.searchParams.toString();
  const nextHash = hashParams.toString();
  const cleanHref = `${url.pathname}${nextSearch ? `?${nextSearch}` : ""}${nextHash ? `#${nextHash}` : ""}`;

  return { message, cleanHref };
}
