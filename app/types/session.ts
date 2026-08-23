/**
 * 会话持久化的类型契约(type-first 作业①)
 *
 * 这个文件只描述「存进 localStorage 的数据长什么样」,不含任何读写逻辑。
 * 实现方必须原样 import 这里的类型,不得绕过或私改 —— 想改形状,先改这里。
 */

/** 持久化的消息:内存版 ChatMessage(useChat.ts)的"瘦版",只留发送给模型需要的东西 */
export interface StoredMessage {
  /** 字面量联合:写成 'usr' 这类手滑,编译期就报错,不用等运行时被 GLM 400 */
  role: 'user' | 'assistant'
  content: string
  // 刻意不存两个字段:
  // - reasoning:思考段是"过程",重开页面不需要回放,存了只占空间
  // - error:报错只属于当时那次失败,是瞬态信息,没有持久化价值
}

/** 存进 localStorage 的整个会话 */
export interface StoredSession {
  /** crypto.randomUUID() 生成,浏览器原生,零依赖 */
  id: string
  /** ISO 8601(new Date().toISOString()):devtools 里直接能读懂;且字典序 = 时间序,排序不用转格式 */
  createdAt: string
  /** 同 createdAt;每次落盘时刷新 */
  updatedAt: string
  /**
   * 数据结构版本号,从 1 起。将来 StoredSession 加/删字段时 +1,
   * 读取时发现旧版本 → 迁移或丢弃,而不是默默解析出一堆 undefined
   * 用 number 不用 "1.0.0":结构版本只需要"比大小",整数直接比;semver 是给人看的版本用的
   */
  version: number
  /** 对话正文;落盘前由实现方剔除空占位消息 */
  messages: StoredMessage[]
}
