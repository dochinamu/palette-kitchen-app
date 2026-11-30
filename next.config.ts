import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "i.ytimg.com",
      },
      {
        protocol: "https",
        hostname: "**.supabase.co",
      },
    ],
  },
  // 홍보글에 붙이는 짧은 주소. 들어오면 UTM이 붙은 홈으로 넘긴다(방문 기록이 UTM을 읽는다).
  async redirects() {
    return [
      {
        source: "/th1",
        destination:
          "/?utm_source=threads&utm_medium=social&utm_campaign=launch&utm_content=1130",
        permanent: false,
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
