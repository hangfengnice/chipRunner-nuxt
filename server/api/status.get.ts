// GET /api/status — 页面初始化需要的状态数据:当前模型、上下文预算、工具清单。
// 用途:① 前端 header 状态行(useFetch 实装的载体);② 一眼确认 env 配置生效没有。
// 安全边界:不返回任何密钥 —— apiKey 只给「有没有」的 boolean,值永远不出服务端。
// (.get 后缀 = 只认 GET,和 chat.post.ts 的 .post 对照;GET 也能被 useFetch 在
//  SSR 期直接调用 handler,不走真实 HTTP —— 这是 useFetch 教学的关键一环)

import { TOOL_DECLARATIONS } from '#shared/toolDefs'

export default defineEventHandler(() => {
  const cfg = useRuntimeConfig()
  return {
    model: String(cfg.glm.model),
    provider: new URL(cfg.glm.baseUrl).host,
    maxTokens: Number(cfg.glm.maxTokens) || 1024, // env 恒 string 的坑,三现了
    contextBudget: Number(cfg.public.chatMaxContextTokens) || 16000,
    hasApiKey: Boolean(cfg.glm.apiKey),
    tools: TOOL_DECLARATIONS.map((t) => t.name),
  }
})
