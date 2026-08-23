// SSE 网关:把前端消息转发给 GLM 的 Anthropic 兼容端点,再把流式响应原样推回浏览器。
// 为什么不让前端直连 GLM:密钥进了前端代码等于公开;而且留这层网关,
// 以后换模型供应商只需改 GLM_BASE_URL,前端一行不动。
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

  const apiKey = process.env.GLM_API_KEY
  if (!apiKey) {
    throw createError({
      statusCode: 500,
      message: '服务端缺少 GLM_API_KEY,请在 .env 配置后重启 dev',
    })
  }

  const baseUrl =
    process.env.GLM_BASE_URL || 'https://open.bigmodel.cn/api/anthropic'
  const model = process.env.GLM_MODEL || 'glm-5.3'
  // Anthropic 协议的 max_tokens 是必填项,和 OpenAI 的"可选项"不同
  const maxTokens = Number(process.env.GLM_MAX_TOKENS) || 1024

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
