// 会话持久化的读写层:只管「怎么和 localStorage 打交道」,不关心聊天业务。
// 数据形状一律以 app/types/session.ts 的契约为准,这里只做搬运和校验。
// 放在 utils/ 下会像 composables/ 一样被 Nuxt 自动导入,使用处不需要 import。

import type { StoredMessage, StoredSession, StoredSessions } from '~/types/session'
// StoredToolCall 不直接 import:守卫里用 StoredMessage['toolCalls'] 索引取型,
// 契约改 toolCalls 类型时这里自动跟上,少一处要同步的地方

const STORAGE_KEY = 'chiprunner:session'

/** 当前代码认识的容器结构版本。v3 = 多会话容器 { sessions, activeId }(演进史见契约注释) */
export const SESSION_VERSION = 3

/** 读取结果:守卫/迁移后的干净数据。坏数据一律折叠成「空」,不连累聊天本体 */
export interface LoadedSessions {
  sessions: StoredSession[]
  activeId: string | null
}

/** 类型守卫:v 是不是一条合法的持久化消息。「v is X」写法让 TS 在 if 之后把 v 当 X 用 */
function isStoredMessage(v: unknown): v is StoredMessage {
  if (typeof v !== 'object' || v === null) return false
  const m = v as Record<string, unknown>
  if (!(m.role === 'user' || m.role === 'assistant') || typeof m.content !== 'string') {
    return false
  }
  // toolCalls 是可选字段:没有 → 合法;有 → 必须是数组且每项形状对
  if (m.toolCalls !== undefined && !isStoredToolCallArray(m.toolCalls)) return false
  return true
}

/** 验工具调用数组。input 刻意不深验(契约注释里写了理由),只验协议钥匙 id/name */
function isStoredToolCallArray(v: unknown): v is StoredMessage['toolCalls'] {
  if (!Array.isArray(v)) return false
  return v.every((t) => {
    if (typeof t !== 'object' || t === null) return false
    const c = t as Record<string, unknown>
    return (
      typeof c.id === 'string' &&
      typeof c.name === 'string' &&
      (c.result === undefined || typeof c.result === 'string')
    )
  })
}

/** 单个会话条目的形状(v3:没有 version 字段 —— 它上移到容器顶层了) */
function isStoredSession(v: unknown): v is StoredSession {
  if (typeof v !== 'object' || v === null) return false
  const s = v as Record<string, unknown>
  return (
    typeof s.id === 'string' &&
    typeof s.createdAt === 'string' &&
    typeof s.updatedAt === 'string' &&
    Array.isArray(s.messages) &&
    s.messages.every(isStoredMessage)
  )
}

/** v3 容器形状:根对象是 { version: 3, sessions, activeId } */
function isStoredSessions(v: unknown): v is StoredSessions {
  if (typeof v !== 'object' || v === null) return false
  const s = v as Record<string, unknown>
  return (
    s.version === SESSION_VERSION &&
    Array.isArray(s.sessions) &&
    s.sessions.every(isStoredSession) &&
    (s.activeId === null || typeof s.activeId === 'string')
  )
}

/**
 * 旧版根对象(v1/v2 共用此形状):根就是「单个会话」,带 version 字段(1 或 2)。
 * v1 和 v2 的消息结构互相兼容(v2 只是加了可选 toolCalls),这里一并放行
 */
function isLegacySession(v: unknown): v is Omit<StoredSession, 'messages'> & {
  version: number
  messages: StoredMessage[]
} {
  return isStoredSession(v) && typeof (v as { version: unknown }).version === 'number'
}

/** 生成会话 id。坑(公网实测):crypto.randomUUID 是 **secure-context-only** API,
 *  只在 HTTPS 或 localhost 下存在 —— dev/本地生产永远炸不出来,HTTP 公网 IP 上一到
 *  persist 就 TypeError,会话根本建不起来。getRandomValues 不受安全上下文限制,
 *  用它手搓一段 RFC 4122 v4 兜底(版本位和变体位按规范钉死,形状与 randomUUID 一致) */
export function newSessionId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  const b = crypto.getRandomValues(new Uint8Array(16))
  b[6] = (b[6] & 0x0f) | 0x40 // version 4
  b[8] = (b[8] & 0x3f) | 0x80 // variant 10xx
  const hex = [...b].map((x) => x.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

/** localStorage 是用户可随意改的外部输入,和 API 响应一样不可信,进系统前必须验形 */
export function loadSessions(): LoadedSessions {
  // SSR 期没有 localStorage(那是在用户浏览器里),Nuxt 里用 import.meta.server 判断运行端
  if (import.meta.server) return { sessions: [], activeId: null }
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return { sessions: [], activeId: null }
    // JSON.parse 只承诺给你个 any,立刻收进 unknown,不让污染流出去
    const parsed: unknown = JSON.parse(raw)

    if (isStoredSessions(parsed)) {
      // 悬空指针防御:activeId 指向的会话不存在(比如手改过 localStorage)→ 修正为 null。
      // 单 key 整包写入本来保证了一致性,这里是给「外部篡改」留的最后一道闸
      const activeId = parsed.sessions.some((s) => s.id === parsed.activeId)
        ? parsed.activeId
        : null
      return { sessions: parsed.sessions, activeId }
    }

    // ── v1/v2 → v3 迁移:结构重排,不能像 v1→v2 那样改个号放行 ──
    // 旧根对象是单个会话 → 包一层:{ sessions: [旧], activeId: 旧.id },
    // 同时剥掉会话内已废弃的 version 字段(版本号从此由容器顶层统一表达)。
    // 迁移只发生在读取时,下次落盘写出的就是 v3 形状 —— 老用户零感知
    if (isLegacySession(parsed)) {
      const { version: _version, ...session } = parsed
      console.warn(
        `[sessionStore] 检测到 v${parsed.version} 单会话数据,已迁移为 v3 多会话容器`,
      )
      return { sessions: [session], activeId: session.id }
    }

    console.warn('[sessionStore] 本地会话结构不合法,已忽略')
    return { sessions: [], activeId: null }
  } catch (e) {
    console.warn('[sessionStore] 读取本地会话失败', e)
    return { sessions: [], activeId: null }
  }
}

/** 整包写入。单 key 的意义:activeId 和 sessions 一次 setItem 原子落盘,永不一致性分裂 */
export function saveSessions(sessions: StoredSession[], activeId: string | null): void {
  if (import.meta.server) return
  try {
    const root: StoredSessions = { version: SESSION_VERSION, sessions, activeId }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(root))
  } catch (e) {
    // 隐身模式 / 存储配额满:存不上就算了,不影响这次聊天
    console.warn('[sessionStore] 写入本地会话失败', e)
  }
}
