// /api/chat 限流:公网部署的护栏(部署指南「安全边界」点过的洞 —— 无限流 = API key 替全网付费)。
// Nitro 中间件跑在路由之前:这里抛 429,请求根本到不了网关,GLM 一个 token 都不花。
// 只管 /api/chat;/api/status 只读无副作用,放行。
//
// 算法:每 IP 滑动窗口(窗口内时间戳数组,过期即滤掉)。
// 为什么选它:比固定窗口公平(不存在"整点前后各打满一波 = 瞬时×2"),
// 比令牌桶好讲好验 —— 学习项目的取舍。

// ip → 窗口内每次请求的时间戳。进程内存即状态:
// 我们的生产形态是单台 ECS 上的单个 pm2 进程,恰好成立;哪天多实例,计数得搬 Redis(到那天再学)。
// key 生命周期 = 近一个窗口活跃过的 IP,规模有界,不做额外清扫
const hits = new Map<string, number[]>()

export default defineEventHandler((event) => {
  // 路径匹配:剥掉 ?query 后比对。用 endsWith('/api/chat') 而不是 startsWith,
  // 是因为部署形态是 NUXT_APP_BASE_URL=/chat/ 子路径 —— 实测(2026-09-06)Nitro 会把
  // 前缀剥掉,中间件看到的已是 /api/chat;但 endsWith 对「剥/不剥」两种实现都命中,
  // 哪天换 preset 行为变了也不破(证据:/chat/api/chat 22 连打第 21 次起 429,计数没漏)
  const pathname = event.path.split('?')[0]
  if (!pathname.endsWith('/api/chat')) return

  // 真实 IP:直连(dev / 本地生产)取 socket 对端;反代后取 X-Forwarded-For。
  // 前提在 nginx 配置里兑现:覆盖式 X-Forwarded-For $remote_addr(不 append),
  // 客户端伪造的 XFF 头到 nginx 会被整个换掉,取到的必然是真对端 IP
  const ip = getRequestIP(event, { xForwardedFor: true }) ?? 'unknown'

  const cfg = useRuntimeConfig(event).rateLimit
  // env 恒 string 坑第三次登场:被 NUXT_RATE_LIMIT_* 覆盖后就是 "20" 这样的字符串,
  // 类型标注救不了运行时,Number() 防御不能省(maxTokens 同款)
  const max = Number(cfg.max) || 20
  const windowMs = Number(cfg.windowMs) || 60_000

  const now = Date.now()
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < windowMs)

  if (recent.length >= max) {
    hits.set(ip, recent) // 滤完仍满:窗口内的真实计数,写回去防止下次重复滤
    throw createError({
      statusCode: 429,
      message: `请求太频繁(限 ${max} 次/${Math.round(windowMs / 1000)} 秒),请稍后再试`,
    })
  }

  recent.push(now)
  hits.set(ip, recent)
})
