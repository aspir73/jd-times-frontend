/** @type {import('next').NextConfig} */
const nextConfig = {
  // 짧은 기사 링크(news.lifedeck.dev/s/<id>)는 서버(Worker)가 원문으로 보내 준다 — 주소창은 앱 도메인 그대로 (2026-12-15)
  async rewrites() {
    const api = process.env.NEXT_PUBLIC_API_BASE_URL || 'https://news-api.lifedeck.dev';
    return [{ source: '/s/:id', destination: `${api}/s/:id` }];
  },
  // 서비스 워커 파일은 브라우저가 캐시하지 않게 해서, 수정하면 바로 새 버전이 적용되도록 한다
  async headers() {
    return [
      {
        source: '/sw.js',
        headers: [
          { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
          { key: 'Content-Type', value: 'application/javascript; charset=utf-8' },
        ],
      },
    ];
  },
};

export default nextConfig;
