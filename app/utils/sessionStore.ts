// 会话持久化的读写层:只管「怎么和 localStorage 打交道」,不关心聊天业务。
// 数据形状一律以 app/types/session.ts 的契约为准,这里只做搬运和校验。
// 放在 utils/ 下会像 composables/ 一样被 Nuxt 自动导入,使用处不需要 import。

import type { StoredMessage, StoredSession } from '~/types/session'
// StoredToolCall 不直接 import:守卫里用 StoredMessage['toolCalls'] 索引取型,
// 契约改 toolCalls 类型时这里自动跟上,少一处要同步的地方

const STORAGE_KEY = 'chiprunner:session'

/** 当前代码认识的会话结构版本。契约加/删字段时 +1,loadSession 靠它决定迁移还是丢弃
 *  v2 = StoredMessage 新增可选 toolCalls(v1 数据天然兼容,见 loadSession 的迁移分支) */
export const SESSION_VERSION = 2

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

/** localStorage 是用户可随意改的外部输入,和 API 响应一样不可信,进系统前必须验形 */
function isStoredSession(v: unknown): v is StoredSession {
  if (typeof v !== 'object' || v === null) return false
  const s = v as Record<string, unknown>
  return (
    typeof s.id === 'string' &&
    typeof s.createdAt === 'string' &&
    typeof s.updatedAt === 'string' &&
    typeof s.version === 'number' &&
    Array.isArray(s.messages) &&
    s.messages.every(isStoredMessage)
  )
}

/** 读取并校验;坏数据一律当「没有会话」处理 —— 持久化坏了不能连累聊天本体 */
export function loadSession(): StoredSession | null {
  // SSR 期没有 localStorage(那是在用户浏览器里),Nuxt 里用 import.meta.server 判断运行端
  if (import.meta.server) return null
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    // JSON.parse 只承诺给你个 any,立刻收进 unknown,不让污染流出去
    const parsed: unknown = JSON.parse(raw)
    if (!isStoredSession(parsed)) {
      console.warn('[sessionStore] 本地会话结构不合法,已忽略')
      return null
    }
    if (parsed.version !== SESSION_VERSION) {
      // v1 → v2:v2 只是在消息上加了【可选】toolCalls,老数据天然满足新形状,
      // 迁移 = 把版本号改成 2 放行(不是所有升级都这么便宜:一旦有字段换名/换类型,
      // 这里就得逐条改写数据,或者像下面一样丢弃)
      if (parsed.version === 1) {
        parsed.version = SESSION_VERSION
      } else {
        console.warn(
          `[sessionStore] 会话版本不匹配(数据 v${parsed.version},代码 v${SESSION_VERSION}),已丢弃`,
        )
        return null
      }
    }
    return parsed
  } catch (e) {
    console.warn('[sessionStore] 读取本地会话失败', e)
    return null
  }
}

export function saveSession(session: StoredSession): void {
  if (import.meta.server) return
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(session))
  } catch (e) {
    // 隐身模式 / 存储配额满:存不上就算了,不影响这次聊天
    console.warn('[sessionStore] 写入本地会话失败', e)
  }
}

export function clearSession(): void {
  if (import.meta.server) return
  try {
    localStorage.removeItem(STORAGE_KEY)
  } catch {
    // 清不掉不致命,下次 save 会整体覆盖
  }
}
