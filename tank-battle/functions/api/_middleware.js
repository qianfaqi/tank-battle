// 通用中间件：CORS + 错误处理
export async function onRequest(context) {
  const { request, next } = context;
  const url = new URL(request.url);
  const isAdmin = url.pathname.indexOf('/api/admin') === 0;
  const origin = request.headers.get('Origin');

  // 管理接口只允许同源访问，避免任意网页跨域尝试/读取
  if (isAdmin && origin && origin !== url.origin) {
    return new Response(JSON.stringify({ error: '禁止跨域访问管理接口' }), {
      status: 403,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const allowOrigin = isAdmin ? (origin || url.origin) : '*';
  const allowHeaders = isAdmin ? 'Content-Type, X-Admin-Key' : 'Content-Type, Authorization';

  if (request.method === 'OPTIONS') {
    return new Response(null, {
      headers: {
        'Access-Control-Allow-Origin': allowOrigin,
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': allowHeaders,
        'Access-Control-Max-Age': '86400',
        'Vary': 'Origin',
      },
    });
  }

  try {
    const response = await next();
    const newHeaders = new Headers(response.headers);
    newHeaders.set('Access-Control-Allow-Origin', allowOrigin);
    newHeaders.set('Access-Control-Allow-Headers', allowHeaders);
    newHeaders.append('Vary', 'Origin');
    // 所有接口都与当前登录用户/实时对局状态相关，禁止浏览器或 CDN 缓存旧响应
    newHeaders.set('Cache-Control', 'no-store');
    newHeaders.set('Pragma', 'no-cache');
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers: newHeaders,
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: '服务器内部错误' }), {
      status: 500,
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': allowOrigin,
        'Cache-Control': 'no-store',
        'Pragma': 'no-cache'
      },
    });
  }
}
