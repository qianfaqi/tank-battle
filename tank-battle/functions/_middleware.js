// 根中间件：阻止把服务器源码/数据库迁移/部署配置当作静态资源暴露
export async function onRequest(context) {
  const { request, next } = context;
  const url = new URL(request.url);
  const p = url.pathname.toLowerCase();
  if (p === '/wrangler.toml' || p === '/functions' || p.indexOf('/functions/') === 0 || p.indexOf('/migrations/') === 0) {
    return new Response('Not Found', { status: 404 });
  }
  return next();
}
