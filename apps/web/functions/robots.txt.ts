import { buildRobotsTxt } from '../src/lib/pages-sitemap';

export const onRequest = async (context: {
  request: Request;
  next: () => Promise<Response>;
}) => {
  const { request, next } = context;
  const method = request.method.toUpperCase();
  if (method !== 'GET' && method !== 'HEAD') {
    return next();
  }

  const url = new URL(request.url);
  const body = buildRobotsTxt(url.origin);
  const headers = new Headers({
    'content-type': 'text/plain; charset=utf-8',
    'cache-control': 'public, max-age=3600',
  });

  if (method === 'HEAD') {
    return new Response(null, { status: 200, headers });
  }
  return new Response(body, { status: 200, headers });
};
