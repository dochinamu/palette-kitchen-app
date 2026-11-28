const stack: string[] = [];
let pendingPopPathname: string | null = null;
let pendingReplacePathname: string | null = null;

export function markPopState() {
  if (typeof window !== "undefined") {
    pendingPopPathname = window.location.pathname;
  }
}

export function markReplace(pathname: string) {
  pendingReplacePathname = pathname;
}

export function recordPathname(pathname: string) {
  if (stack.length === 0) {
    stack.push(pathname);
    pendingPopPathname = null;
    pendingReplacePathname = null;
    return;
  }

  if (pendingReplacePathname === pathname) {
    stack[stack.length - 1] = pathname;
    pendingReplacePathname = null;
    pendingPopPathname = null;
    return;
  }
  pendingReplacePathname = null;

  if (pendingPopPathname === pathname) {
    pendingPopPathname = null;
    if (stack.length > 1 && stack[stack.length - 2] === pathname) {
      stack.pop();
      return;
    }
    const existingIndex = stack.lastIndexOf(pathname);
    if (existingIndex !== -1) {
      stack.length = existingIndex + 1;
      return;
    }
    stack[stack.length - 1] = pathname;
    return;
  }
  pendingPopPathname = null;

  if (stack[stack.length - 1] !== pathname) {
    stack.push(pathname);
  }
}

export function canNavigateBackInApp(): boolean {
  if (stack.length <= 1) {
    return false;
  }

  const current = stack[stack.length - 1];
  const previous = stack[stack.length - 2];

  if (!previous || previous === current || previous.endsWith("/edit")) {
    return false;
  }

  return true;
}

export function navigateBackOrFallback(
  router: { back: () => void; replace: (href: string) => void },
  fallbackUrl: string,
) {
  if (canNavigateBackInApp()) {
    pendingPopPathname = stack[stack.length - 2] ?? null;
    router.back();
    return;
  }

  markReplace(fallbackUrl);
  router.replace(fallbackUrl);
}
