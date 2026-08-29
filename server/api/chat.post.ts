// SSE 网关:把前端消息转发给 GLM 的 Anthropic 兼容端点,再把流式响应原样推回浏览器。
// 为什么不让前端直连 GLM:密钥进了前端代码等于公开;而且留这层网关,
// 以后换模型供应商只需改 NUXT_GLM_BASE_URL,前端一行不动。
// 这里只做「校验 + 协议转换 + 转发」,不解析 SSE 内容 —— 协议解析统一在前端 useChat 里。
// (defineEventHandler / createError / readBody 是 Nitro 自动导入的,无需 import)

// Anthropic 协议里 user/assistant 交替出现在 messages,system 是顶层字段;
// 前端沿用 OpenAI 习惯把 system 放在消息列表里,这里做一次协议转换
const VALID_ROLES = new Set(['user', 'assistant'])

// ── 工具调用时代的内容形状 ──
// 网关本地定义、不 import 前端 useChat 的 wire 类型(刻意):这层是信任边界,
// 校验类型按「我放行什么」独立演进;两边形状的一致性靠集成实测兜底。
// (Nuxt 4 另有 shared/ 目录可两端共享,真到两边频繁同步时再考虑搬过去)
type ContentBlock =
  | { type: 'text'; text: string }
  | { type: 'tool_use'; id: string; name: string; input?: unknown }
  | { type: 'tool_result'; tool_use_id: string; content: string }

/** 工具声明的最小形状:name 必填;input_schema 只要存在即可(内容是给模型看的,不深验) */
type ToolDef = { name: string; description?: string; input_schema: unknown }

/** content 白名单校验:纯文本,或块数组(三种块,必填字段类型对就放行)。
 *  只放行「前端自己会产生的形状」—— tool_result 的 content 只收 string,
 *  协议虽还允许块数组,但我们不发就不放:校验面越小越安全 */
function isContent(v: unknown): v is string | ContentBlock[] {
  if (typeof v === 'string') return true
  if (!Array.isArray(v)) return false
  return v.every((b) => {
    if (typeof b !== 'object' || b === null) return false
    const c = b as Record<string, unknown>
    if (c.type === 'text') return typeof c.text === 'string'
    if (c.type === 'tool_use')
      return (
        typeof c.id === 'string' &&
        typeof c.name === 'string' &&
        (c.input === undefined || typeof c.input === 'object')
      )
    if (c.type === 'tool_result')
      return typeof c.tool_use_id === 'string' && typeof c.content === 'string'
    return false
  })
}

function isToolDefs(v: unknown): v is ToolDef[] {
  return (
    Array.isArray(v) &&
    v.every((t) => {
      if (typeof t !== 'object' || t === null) return false
      const d = t as Record<string, unknown>
      return (
        typeof d.name === 'string' &&
        (d.description === undefined || typeof d.description === 'string') &&
        d.input_schema !== undefined
      )
    })
  )
}

export default defineEventHandler(async (event) => {
  const body = await readBody<{ messages?: unknown; tools?: unknown }>(event)
  const raw = body?.messages

  if (!Array.isArray(raw) || raw.length === 0) {
    throw createError({ statusCode: 400, message: 'messages 必须是非空数组' })
  }

  // 工具声明(可选):不传 = 无工具模式,行为与从前完全一致;
  // 传了但不合法 = 400。声明+实现都在前端(执行也在前端),网关只安检
  if (body?.tools !== undefined && !isToolDefs(body.tools)) {
    throw createError({ statusCode: 400, message: 'tools 结构不合法' })
  }
  const tools = isToolDefs(body?.tools) ? body.tools : undefined

  const system: string[] = []
  const messages: { role: string; content: string | ContentBlock[] }[] = []
  for (const m of raw) {
    // system 只收纯文本(块数组对 system 无意义);user/assistant 放行白名单 content
    const ok =
      m &&
      (m.role === 'system'
        ? typeof m.content === 'string'
        : VALID_ROLES.has(m.role) && isContent(m.content))
    if (!ok) {
      throw createError({
        statusCode: 400,
        message: 'message 结构不合法,需要 { role, content: 文本或内容块数组 }',
      })
    }
    if (m.role === 'system') {
      if (m.content) system.push(m.content)
    } else {
      messages.push({ role: m.role, content: m.content })
    }
  }
  if (messages.length === 0) {
    throw createError({
      statusCode: 400,
      message: '除 system 外至少要有一条消息',
    })
  }

  // 运行时配置:结构来自 nuxt.config 的 runtimeConfig,环境变量按 NUXT_ 前缀约定覆盖。
  // 和直读 process.env 相比:①结构+默认值集中在 nuxt.config 一眼可见;
  // ②类型自动生成(cfg.glm.apiKey 有类型提示);③私有/公共边界由框架保证
  // (useRuntimeConfig 传入 event,按请求取配置,Nitro 自动导入)
  const cfg = useRuntimeConfig(event).glm

  if (!cfg.apiKey) {
    throw createError({
      statusCode: 500,
      message: '服务端缺少 apiKey,请在 .env 配置 NUXT_GLM_API_KEY 后重启 dev',
    })
  }

  const { apiKey, baseUrl, model } = cfg
  // 经典坑:环境变量注入的值永远是字符串!类型标注说 maxTokens 是 number,
  // 但被 NUXT_GLM_MAX_TOKENS 覆盖后实际是 "2048" 这样的 string —— runtimeConfig
  // 不做类型转换,Number() 这层防御不能省
  const maxTokens = Number(cfg.maxTokens) || 1024

  // 必须用原生 fetch:只有它能拿到 ReadableStream 逐块读取。
  // ofetch($fetch)默认会把响应读成完整字符串,流式会被"攒齐了一次吐出"
  const upstream = await fetch(`${baseUrl}/v1/messages`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model,
      max_tokens: maxTokens,
      stream: true,
      ...(system.length ? { system: system.join('\n') } : {}),
      ...(tools ? { tools } : {}),
      messages,
    }),
  })

  if (!upstream.ok || !upstream.body) {
    const detail = await upstream.text().catch(() => '')
    throw createError({
      statusCode: upstream.status || 502,
      statusMessage: 'GLM upstream error', // 状态行用 ASCII 短语
      message: `GLM 请求失败:${detail.slice(0, 300)}`, // 中文详情给 message
    })
  }

  // 直接返回原生 Response:Nitro 会原样转发,body 是 ReadableStream,
  // 边收边发给浏览器,不会等上游整个响应结束
  return new Response(upstream.body, {
    status: 200,
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    },
  })
})
