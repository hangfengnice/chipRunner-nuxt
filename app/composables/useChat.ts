// 聊天状态机:全项目唯一允许接触 SSE 协议细节的地方(CLAUDE.md 硬性边界)。
// 为什么不用 EventSource:它只能 GET、带不了自定义 body,聊天必须 POST,
// 所以用 fetch + ReadableStream 手动解析 —— 这正是本项目要练的核心机制。

/** 一次工具调用的完整生命周期 —— UI 渲染卡片的直接数据源 */
export interface ToolCall {
  /** 协议生成的调用 id:回传 tool_result 时靠它和 tool_use 对号,同一轮可多个 */
  id: string
  name: string
  /** 模型流出的参数(input_json_delta 分片聚合后 JSON.parse 的结果);流入完成为 undefined */
  input?: unknown
  /** 工具执行的结果文本;执行失败时是错误信息 */
  result?: string
  /**
   * 显式状态机:receiving(参数流入中)→ running(本地执行中)→ done / failed。
   * 为什么不用"字段存在性推断"(有 result 就是完成):推断逻辑会散落在每个渲染处,
   * 且"执行中"和"参数没收齐"用字段根本推不出来 —— 状态显式建模,模板里 v-if 一目了然
   */
  status: 'receiving' | 'running' | 'done' | 'failed'
}

export interface ChatMessage {
  role: 'user' | 'assistant'
  content: string
  /** GLM 思考模型的推理段,单独存,渲染时折叠展示 */
  reasoning?: string
  /** 请求失败的错误信息,和正文分开,且不参与后续上下文 */
  error?: string
  /** 本轮 assistant 回复里的工具调用(可多个);用户消息永远没有 */
  toolCalls?: ToolCall[]
}

// 持久化契约在 app/types/session.ts;类型要显式 import,自动导入只覆盖「值」不覆盖「类型」
import type { StoredMessage, StoredSession } from '~/types/session'

// ── Anthropic 协议「线上形状」:只在本文件存在(它是唯一协议点)。
// 和 UI 类型(ChatMessage)分开建模的理由:工具轮回传时要一条变两条
// (assistant 装块数组 + user 装 tool_result),这种形状变换不该泄漏给渲染层;
// 反过来 UI 的 status/reasoning 等瞬态字段也不该混进协议。两个世界靠下面的组装函数显式互转
type WireBlock =
  | { type: 'text'; text: string }
  | { type: 'tool_use'; id: string; name: string; input: unknown }
  | { type: 'tool_result'; tool_use_id: string; content: string; is_error?: boolean }

interface WireMessage {
  role: 'user' | 'assistant'
  /** 纯文本轮是 string;工具轮是块数组 —— 协议本身就这么两种形态 */
  content: string | WireBlock[]
}

/** 一条 wire 消息的近似 token:块数组消息用 JSON 序列化后统一估算(粗但一致) */
function estimateWire(m: WireMessage): number {
  return estimateTokens(
    typeof m.content === 'string' ? m.content : JSON.stringify(m.content),
  )
}

/** 一条消息里"已完成的"工具调用:有 result 才算(被中断的 receiving/running 不进上下文也不落盘) */
function doneToolCalls(m: ChatMessage): ToolCall[] {
  return m.toolCalls?.filter((t) => t.result !== undefined) ?? []
}

/**
 * UI 消息 → 持久化瘦版(原 effectiveMessages 的落盘职责)。
 * 「有效消息」的规则不变:报错的不算;现在多一条 —— 正文为空的工具轮也算(否则恢复后上下文缺工具轮)
 */
function toStored(list: ChatMessage[]): StoredMessage[] {
  return list
    .filter((m) => !m.error && (m.content || doneToolCalls(m).length))
    .map((m) => {
      const done = doneToolCalls(m)
      return {
        role: m.role,
        content: m.content,
        // 瘦版手法:剔除 status(恢复出的必是已完成),只留契约字段
        ...(done.length
          ? { toolCalls: done.map(({ id, name, input, result }) => ({ id, name, input, result })) }
          : {}),
      }
    })
}

/**
 * UI 消息 → 协议线上形状(原 effectiveMessages 的上下文职责)。
 * 关键变换:一个工具轮 = 两条 wire 消息 —— assistant(正文+tool_use 块)紧跟
 * user(tool_result 块)。协议硬性要求 tool_use 和 tool_result 成对出现,
 * 少了 result 再请求会被 400,所以只数"已完成的"工具
 */
function toWire(list: ChatMessage[]): WireMessage[] {
  const out: WireMessage[] = []
  for (const m of list) {
    if (m.error) continue
    const done = doneToolCalls(m)

    if (m.role === 'assistant' && done.length) {
      const blocks: WireBlock[] = []
      if (m.content) blocks.push({ type: 'text', text: m.content })
      for (const t of done) {
        blocks.push({ type: 'tool_use', id: t.id, name: t.name, input: t.input ?? {} })
      }
      out.push({ role: 'assistant', content: blocks })

      // 失败也要回传(is_error 标记):模型得知道工具挂了,才能重试或改用别的方式回答
      out.push({
        role: 'user',
        content: done.map((t): WireBlock => ({
          type: 'tool_result',
          tool_use_id: t.id,
          content: t.result!, // doneToolCalls 已过滤出 result 非空的,断言安全
          ...(t.status === 'failed' ? { is_error: true } : {}),
        })),
      })
    } else if (m.content) {
      // 纯文本轮照旧:content 直接用字符串。无正文的空轮不进上下文
      out.push({ role: m.role, content: m.content })
    }
  }
  return out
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

/** agent loop 的圈数上限。模型可能陷入连环调用,防御性截断是 agent 的标配 */
const MAX_TOOL_ROUNDS = 5

/**
 * 读取「一圈」流式响应,把内容按块路由进 reply;返回 stop_reason
 * ('' = 没等到 message_delta,比如异常中断)。
 *
 * 块路由:消息的 content 是块数组,index 是块的下标。网络层只保证同一 index 的
 * start/delta/stop 属于同一块;什么类型的块落在哪个 index 完全不固定 ——
 * 实测同一句提问,有无 thinking 块时 text 的 index 就不一样,所以必须按 index 查表路由。
 * text/thinking 块无状态(增量直接累加进 reply);tool_use 块有状态(参数分片要聚合),
 * 聚合缓冲(jsonBuf)是解析器内部状态,不进 ToolCall —— UI 数据保持干净
 */
async function readRound(res: Response, reply: ChatMessage): Promise<string> {
  const reader = res.body!.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let stopReason = ''
  // index → { 该块对应的 ToolCall 引用, 参数分片拼接缓冲 }
  const pending = new Map<number, { call: ToolCall; jsonBuf: string }>()

  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })

    const lines = buffer.split('\n')
    buffer = lines.pop() ?? '' // 最后一段可能不完整,留到下一轮

    for (const line of lines) {
      const chunk = parseSseLine(line.trim())
      if (!chunk) continue

      if (chunk.type === 'content_block_start') {
        const b = chunk.content_block
        if (b?.type === 'tool_use') {
          // 块一开张就建卡片:id 和 name 在 start 事件里就有,参数正在流入
          const call: ToolCall = { id: b.id, name: b.name, status: 'receiving' }
          reply.toolCalls = [...(reply.toolCalls ?? []), call]
          pending.set(chunk.index, { call, jsonBuf: '' })
        }
        // text / thinking 块无状态,delta 到了直接按 delta.type 路由,无需登记
      } else if (chunk.type === 'content_block_delta') {
        const d = chunk.delta ?? {}
        if (d.type === 'text_delta' && d.text) {
          reply.content += d.text
        } else if (d.type === 'thinking_delta' && d.thinking) {
          reply.reasoning = (reply.reasoning ?? '') + d.thinking
        } else if (d.type === 'input_json_delta' && d.partial_json) {
          const p = pending.get(chunk.index)
          if (p) p.jsonBuf += d.partial_json
        }
      } else if (chunk.type === 'content_block_stop') {
        // 工具块收尾:参数分片到此攒齐,一次 JSON.parse。
        // 拼串失败或空缓冲都回退 {}:别让一张残缺卡片拖垮整轮回复 ——
        // 无 result 的调用会被 doneToolCalls 过滤,不进上下文也不落盘
        const p = pending.get(chunk.index)
        if (p) {
          try {
            p.call.input = p.jsonBuf ? JSON.parse(p.jsonBuf) : {}
          } catch {
            p.call.input = {}
          }
          pending.delete(chunk.index)
        }
      } else if (chunk.type === 'message_delta') {
        // stop_reason 在这里:end_turn 正常收尾 / tool_use 要调工具 / max_tokens 截断
        if (chunk.delta?.stop_reason) stopReason = chunk.delta.stop_reason
      } else if (chunk.type === 'message_stop') {
        // Anthropic 的收尾信号是 message_stop 事件,没有 OpenAI 的 data: [DONE]
        return stopReason
      }
    }
  }
  return stopReason
}

export function useChat() {
  const messages = ref<ChatMessage[]>([])
  const streaming = ref(false)
  // 最近一次发送被裁掉的消息条数(0 = 没触发裁剪)。给 UI 展示用
  const trimmedCount = ref(0)
  let controller: AbortController | null = null

  // 上下文预算来自 runtimeConfig public 区。老坑重现:env 注入的值永远是字符串
  // (NUXT_PUBLIC_CHAT_MAX_CONTEXT_TOKENS=800 → "800"),Number() 防御不能省
  const contextBudget = Number(useRuntimeConfig().public.chatMaxContextTokens) || 16000

  // 应用的部署前缀:dev/根路径部署时是 '/',挂在 /chat/ 子路径时是 '/chat/'。
  // 裸 fetch('/api/chat') 是「根绝对路径」,不认 baseURL —— 浏览器会打到不带前缀的
  // /api/chat 去(被 nginx 分流到别的站)。useFetch 会自动带前缀,但流式 POST 用不了它,
  // 手动 fetch 就得自己拼。app.baseURL 是 Nuxt 官方给的前缀来源(随 NUXT_APP_BASE_URL 变)
  const appBase = useRuntimeConfig().app.baseURL

  // ── 多会话状态(v3 契约)──
  // sessions:已建档的会话列表(展示层按 updatedAt 倒序);activeId:null = 新会话占位,
  // 首次落盘才真正建档(懒建档 —— 不往存储里塞空会话)
  const sessions = ref<StoredSession[]>([])
  const activeId = ref<string | null>(null)

  /** 持久化会话 → 内存消息列表(恢复/切换共用)。
   *  StoredMessage 是 ChatMessage 的形状子集,直接平铺即可;
   *  reasoning 按契约不持久化,恢复出的历史没有思考段,折叠区自然不渲染 —— 有意为之。
   *  toolCalls 恢复时补上 status:'done'(历史里的必然是已完成的) */
  function hydrate(s: StoredSession) {
    messages.value = s.messages.map(({ role, content, toolCalls }) => ({
      role,
      content,
      ...(toolCalls?.length
        ? { toolCalls: toolCalls.map((t) => ({ ...t, status: 'done' as const })) }
        : {}),
    }))
  }

  // 恢复历史会话。放 onMounted 而不是 setup 顶层,两个原因:
  // 1. onMounted 只在浏览器执行,天然避开 SSR 期没有 localStorage 的问题
  // 2. SSR 首屏已经用空列表渲染过了,水合完成后再填数据,避免服务端/客户端 DOM 对不上(水合不匹配)
  onMounted(() => {
    const loaded = loadSessions()
    sessions.value = loaded.sessions
    activeId.value = loaded.activeId
    const active = loaded.sessions.find((s) => s.id === loaded.activeId)
    if (active) hydrate(active)
  })

  /** 把当前对话瘦身后落盘(读写在 sessionStore,utils/ 自动导入)。
   *  懒建档:活跃会话还不存在时,这里才生成 id 并登记;全是无效消息(比如第一条就失败)
   *  则直接跳过 —— 空会话没有恢复价值 */
  function persist() {
    const stored = toStored(messages.value)
    if (!stored.length) return

    const now = new Date().toISOString()
    const idx = sessions.value.findIndex((s) => s.id === activeId.value)
    if (idx >= 0) {
      sessions.value[idx] = { ...sessions.value[idx]!, updatedAt: now, messages: stored }
    } else {
      const created: StoredSession = {
        id: crypto.randomUUID(),
        createdAt: now,
        updatedAt: now,
        messages: stored,
      }
      sessions.value.push(created)
      activeId.value = created.id
    }
    saveSessions(sessions.value, activeId.value)
  }

  /** 切换会话。流式中禁止:send 的 finally 会 persist 当前对话,若中途切走,
   *  半截内容会写进别人的会话 —— 禁用比「后台快照校验」简单且无竞态。
   *  activeId 也是持久化状态的一部分:切了就落盘,刷新后回到「正在看的」这个会话 */
  function switchSession(id: string) {
    if (streaming.value || id === activeId.value) return
    const target = sessions.value.find((s) => s.id === id)
    if (!target) return
    activeId.value = id
    hydrate(target)
    saveSessions(sessions.value, activeId.value)
  }

  /** 开新会话:回到「未建档」状态,列表不动。同样落盘 activeId=null,
   *  「点了新会话然后刷新」回到空会话,而不是上一个 —— 所见即所存 */
  function newSession() {
    if (streaming.value) return
    activeId.value = null
    messages.value = []
    saveSessions(sessions.value, null)
  }

  /** 删除会话。删的是活跃会话 → 落到列表里最近更新的那个(没有则回到新会话状态) */
  function deleteSession(id: string) {
    if (streaming.value) return
    const idx = sessions.value.findIndex((s) => s.id === id)
    if (idx < 0) return
    sessions.value.splice(idx, 1)

    if (id === activeId.value) {
      const next = [...sessions.value].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0]
      activeId.value = next?.id ?? null
      next ? hydrate(next) : (messages.value = [])
    }
    saveSessions(sessions.value, activeId.value)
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
      // ── agent loop:一圈 = 一次请求 + 一轮流式读取 ──
      // stop_reason 是 'tool_use' 就执行工具、带着结果再来一圈;否则对话到终点
      let truncated = false
      for (let round = 1; round <= MAX_TOOL_ROUNDS; round++) {
        // 每圈重新组装上下文:上一圈完成的工具调用,这圈要展开成
        // assistant(tool_use 块)+ user(tool_result)回传给模型 —— 模型靠这个
        // 「记得」自己调过工具、结果是什么
        let history = toWire(messages.value)

        // 组装完立刻裁剪:超预算保留最长后缀,起点必是纯文本 user(工具对不撕裂)
        const trimmed = trimContext(history, estimateWire, contextBudget)
        if (trimmed.dropped > 0) {
          trimmedCount.value = trimmed.dropped
          console.warn(
            `[useChat] 上下文超出预算(≈${contextBudget} tok),最早 ${trimmed.dropped} 条本轮不发送`,
          )
          history = trimmed.kept
        }

        const res = await fetch(`${appBase}api/chat`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ messages: history, tools: toolDeclarations() }),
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

        const stopReason = await readRound(res, reply)

        if (stopReason !== 'tool_use') break // end_turn / max_tokens:对话到终点
        truncated = round === MAX_TOOL_ROUNDS // 最后一圈还伸手要工具 = 要被截断

        // 执行本轮收齐参数的调用:结果写回卡片,下一圈 toWire 会带给模型
        for (const call of reply.toolCalls ?? []) {
          if (call.status !== 'receiving') continue
          call.status = 'running'
          const tool = TOOLS.find((t) => t.declaration.name === call.name)
          try {
            // 没有实现的工具也让模型「听见」失败原因,而不是无声吞掉
            call.result = tool
              ? await tool.execute(call.input)
              : `未知工具:${call.name}`
            call.status = 'done'
          } catch (e: any) {
            call.result = `工具执行失败:${e?.message || e}`
            call.status = 'failed' // failed 也回传(is_error 标记),模型可重试或改道
          }
        }
      }
      if (truncated) {
        reply.error = `连续工具调用超过 ${MAX_TOOL_ROUNDS} 轮,已截断`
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

  return {
    messages,
    streaming,
    send,
    stop,
    trimmedCount,
    // 多会话(v3):列表数据 + 三个动作。UI 只消费这些,不碰持久化
    sessions,
    activeId,
    switchSession,
    newSession,
    deleteSession,
  }
}
