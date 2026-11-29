// 구글 로그인 문제를 찾기 위한 임시 기록. 주소에 ?debug=1 을 붙이면 계정 시트에서 볼 수 있다.
const KEY = "pk-auth-debug";

export function pushAuthDebug(message: string) {
  try {
    const raw = window.localStorage.getItem(KEY);
    const list: string[] = raw ? (JSON.parse(raw) as string[]) : [];
    const time = new Date().toLocaleTimeString("ko-KR", { hour12: false });
    list.push(`${time} ${message}`);
    window.localStorage.setItem(KEY, JSON.stringify(list.slice(-40)));
  } catch {
    // Ignore storage errors
  }
}

export function readAuthDebug(): string[] {
  try {
    const raw = window.localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

export function describeUrlForDebug(href: string): string {
  try {
    const url = new URL(href);
    const hash = new URLSearchParams(url.hash.replace(/^#/, ""));
    const keys = [
      ...Array.from(url.searchParams.keys()).map((k) => `?${k}`),
      ...Array.from(hash.keys()).map((k) => `#${k}`),
    ];
    const code =
      url.searchParams.get("error_code") || hash.get("error_code") || "";
    const desc =
      url.searchParams.get("error_description") ||
      hash.get("error_description") ||
      "";
    return `${url.pathname} keys=[${keys.join(",")}]${code ? ` code=${code}` : ""}${desc ? ` desc=${desc}` : ""}`;
  } catch {
    return "bad-url";
  }
}
