// 聊天状态机:全项目唯一允许接触 SSE 协议细节的地方(CLAUDE.md 硬性边界)。
// 为什么不用 EventSource:它只能 GET、带不了自定义 body,聊天必须 POST,
// 所以用 fetch + ReadableStream 手动解析 —— 这正是本项目要练的核心机制。

export interface ChatMessage {
  role: 'user' | 'assistant'
  content: string
  /** GLM 思考模型的推理段,单独存,渲染时折叠展示 */
  reasoning?: string
  /** 请求失败的错误信息,和正文分开,且不参与后续上下文 */
  error?: string
}

// 持久化契约在 app/types/session.ts;类型要显式 import,自动导入只覆盖「值」不覆盖「类型」
import type { StoredMessage, StoredSession } from '~/types/session'

/**
 * 「有效消息」的唯一定义:报错的不算、空占位不算,只留 role/content 瘦身版。
 * 发给模型的上下文和落盘的内容共用这一条规则 —— 一处定义,两处使用,改就一起变。
 */
function effectiveMessages(list: ChatMessage[]): StoredMessage[] {
  return list
    .filter((m) => !m.error && m.content)
    .map(({ role, content }) => ({ role, content }))
}

/** 解析一行 SSE:`data: {...}` → 对象;[DONE]、空行、半截 JSON 一律返回 null */
function parseSseLine(line: string): any | null {
  if (!line.startsWith('data:')) return null
  const payload = line.slice(5).trim()
  if (!payload || payload === '[DONE]') return null
  try {
    return JSON.parse(payload)
  } catch {
    // 网络分包会把一行 JSON 劈成两半,这里直接丢弃,等攒到完整再处理
    return null
  }
}

export function useChat() {
  const messages = ref<ChatMessage[]>([])
  const streaming = ref(false)
  let controller: AbortController | null = null

  // 当前持久化会话。null = 没有历史可恢复;id/createdAt 在首次落盘时定下,之后一直复用
  let session: StoredSession | null = null

  // 恢复历史会话。放 onMounted 而不是 setup 顶层,两个原因:
  // 1. onMounted 只在浏览器执行,天然避开 SSR 期没有 localStorage 的问题
  // 2. SSR 首屏已经用空列表渲染过了,水合完成后再填数据,避免服务端/客户端 DOM 对不上(水合不匹配)
  onMounted(() => {
    session = loadSession()
    if (!session) return
    // StoredMessage 是 ChatMessage 的形状子集,直接平铺即可;
    // reasoning 按契约不持久化,恢复出的历史没有思考段,折叠区自然不渲染 —— 有意为之
    messages.value = session.messages.map(({ role, content }) => ({ role, content }))
  })

  /** 把当前对话瘦身后落盘;读写在 sessionStore(utils/,自动导入,无需 import) */
  function persist() {
    session = {
      id: session?.id ?? crypto.randomUUID(),
      createdAt: session?.createdAt ?? new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      version: SESSION_VERSION,
      messages: effectiveMessages(messages.value),
    }
    saveSession(session)
  }

  /** 发送一条用户消息,并流式接收回复 */
  async function send(text: string) {
    const input = text.trim()
    if (!input || streaming.value) return

    messages.value.push({ role: 'user', content: input })
    messages.value.push({ role: 'assistant', content: '' }) // 先占位,流式时往里追加才有"打字机"效果

    // 关键:必须从数组里"取回"响应式代理再改。直接持有 push 进去的原始对象去改,
    // 数据会变,但代理的 set 拦截不会触发,页面不更新 —— Vue 3 响应式经典坑
    const reply = messages.value[messages.value.length - 1]!

    streaming.value = true
    controller = new AbortController()

    try {
      // 组装多轮上下文:规则和落盘共用 effectiveMessages —— 有效消息的定义只有一份
      const history = effectiveMessages(messages.value)

      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: history }),
        signal: controller.signal,
      })

      if (!res.ok) {
        // 网关的错误详情在响应体 JSON 的 message 里,statusText 在生产构建下不可靠
        const detail = await res.text().catch(() => '')
        let msg = res.statusText || '请求失败'
        try {
          // 优先读 message:中文详情在那里,statusMessage 以后会被 h3 清洗
          const parsed = JSON.parse(detail)
          msg = parsed?.message || parsed?.statusMessage || msg
        } catch {
          // 响应体不是 JSON,就退回 statusText
        }
        reply.error = `${res.status}: ${msg}`
        return
      }
      if (!res.body) {
        reply.error = '响应没有流式 body'
        return
      }

      const reader = res.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''

      // SSE 事件以空行分隔,事件体是若干 `data:` 行;
      // 网络分包不会按行边界到货,所以:攒进 buffer → 只取完整行 → 残段留到下一轮
      // Anthropic 流式格式:type 字段区分事件阶段,正文在 content_block_delta 里,
      // 和 OpenAI 的 choices[0].delta 结构完全不同 —— 两种格式对照着看最有收获
      let finished = false
      for (;;) {
        const { done, value } = await reader.read()
        if (done || finished) break
        buffer += decoder.decode(value, { stream: true })

        const lines = buffer.split('\n')
        buffer = lines.pop() ?? '' // 最后一段可能不完整,留到下一轮

        for (const line of lines) {
          const chunk = parseSseLine(line.trim())
          if (!chunk) continue

          if (chunk.type === 'content_block_delta') {
            const d = chunk.delta ?? {}
            if (d.type === 'text_delta' && d.text) {
              reply.content += d.text
            } else if (d.type === 'thinking_delta' && d.thinking) {
              reply.reasoning = (reply.reasoning ?? '') + d.thinking
            }
          } else if (chunk.type === 'message_stop') {
            // Anthropic 的收尾信号是 message_stop 事件,没有 OpenAI 的 data: [DONE]
            finished = true
          }
        }
      }
    } catch (err: any) {
      // 点「停止」会抛 AbortError:保留已生成的半截内容,不算失败
      if (err?.name !== 'AbortError') {
        reply.error = err?.message || '网络异常'
      }
    } finally {
      streaming.value = false
      controller = null
      // 一轮流式结束(成功/中断/失败)后落盘:失败消息会被过滤掉,失败前的轮次照存
      persist()
    }
  }

  /** 中断当前生成 */
  function stop() {
    controller?.abort()
  }

  /** 清空会话:内存和 localStorage 一起清,下次落盘会是全新 id */
  function reset() {
    if (streaming.value) stop()
    messages.value = []
    clearSession()
    session = null
  }

  return { messages, streaming, send, stop, reset }
}
