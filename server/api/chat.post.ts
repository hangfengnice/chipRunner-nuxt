// SSE 网关:把前端消息转发给 GLM 的 Anthropic 兼容端点,再把流式响应原样推回浏览器。
// 为什么不让前端直连 GLM:密钥进了前端代码等于公开;而且留这层网关,
// 以后换模型供应商只需改 NUXT_GLM_BASE_URL,前端一行不动。
// 这里只做「校验 + 协议转换 + 转发」,不解析 SSE 内容 —— 协议解析统一在前端 useChat 里。
// (defineEventHandler / createError / readBody 是 Nitro 自动导入的,无需 import)

// Anthropic 协议里 user/assistant 交替出现在 messages,system 是顶层字段;
// 前端沿用 OpenAI 习惯把 system 放在消息列表里,这里做一次协议转换
const VALID_ROLES = new Set(['user', 'assistant'])

export default defineEventHandler(async (event) => {
  const body = await readBody<{ messages?: unknown }>(event)
  const raw = body?.messages

  if (!Array.isArray(raw) || raw.length === 0) {
    throw createError({ statusCode: 400, message: 'messages 必须是非空数组' })
  }

  const system: string[] = []
  const messages: { role: string; content: string }[] = []
  for (const m of raw) {
    const roleOk =
      m &&
      typeof m.content === 'string' &&
      (VALID_ROLES.has(m.role) || m.role === 'system')
    if (!roleOk) {
      throw createError({
        statusCode: 400,
        message: 'message 结构不合法,需要 { role, content }',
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
