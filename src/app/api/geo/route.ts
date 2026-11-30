import { NextResponse, type NextRequest } from "next/server";

function header(request: NextRequest, name: string): string | null {
  const value = request.headers.get(name)?.trim();
  if (!value) {
    return null;
  }
  try {
    return decodeURIComponent(value).slice(0, 100);
  } catch {
    return value.slice(0, 100);
  }
}

/** Vercel이 알려 주는 들어온 지역(나라, 지역, 도시)만 돌려준다. IP는 돌려주지도 남기지도 않는다. */
export function GET(request: NextRequest) {
  return NextResponse.json(
    {
      country: header(request, "x-vercel-ip-country"),
      region: header(request, "x-vercel-ip-country-region"),
      city: header(request, "x-vercel-ip-city"),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
