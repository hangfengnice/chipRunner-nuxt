// Nitro 全局中间件:server/middleware/ 下的文件在每个请求进入具体路由(server/api、页面 SSR)之前执行。
// 和 server/api 的区别:中间件不返回响应 = 放行;返回值/抛错 = 拦截(鉴权场景靠这个)。
// 本文件:API 访问日志 —— 方法/路径/状态/耗时,dev 排障时看请求流的真实工具。
// 页面 SSR 和静态资源不记,只记 /api/*。

export default defineEventHandler((event) => {
  if (!event.path.startsWith('/api/')) return

  const start = Date.now()
  // 'finish' 在响应发完时触发 —— 耗时只能在这里算,中间件本身跑在响应之前
  event.node.res.on('finish', () => {
    console.log(
      `[api] ${event.method} ${event.path} → ${event.node.res.statusCode} ${Date.now() - start}ms`,
    )
  })
})
