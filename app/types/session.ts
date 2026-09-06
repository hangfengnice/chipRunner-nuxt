/**
 * 会话持久化的类型契约(type-first 作业①)
 *
 * 这个文件只描述「存进 localStorage 的数据长什么样」,不含任何读写逻辑。
 * 实现方必须原样 import 这里的类型,不得绕过或私改 —— 想改形状,先改这里。
 */

/** 持久化的一次工具调用:契约 v2 新增。只存"恢复上下文必需"的字段 */
export interface StoredToolCall {
  /** 协议生成的调用 id,tool_result 回传时靠它对号;和 name 一起是重建上下文的钥匙 */
  id: string
  name: string
  /** 模型聚合出的参数。任意 JSON 形状,读回来不深验、原样回传 —— 验它没有收益 */
  input: unknown
  /** 工具执行的结果文本;执行失败时存的是错误信息(和成功结果同字段,失败事实由 UI 状态表达) */
  result?: string
}

/** 持久化的消息:内存版 ChatMessage(useChat.ts)的"瘦版",只留发送给模型需要的东西 */
export interface StoredMessage {
  /** 字面量联合:写成 'usr' 这类手滑,编译期就报错,不用等运行时被 GLM 400 */
  role: 'user' | 'assistant'
  content: string
  /**
   * v2 新增:assistant 消息附带的工具调用(只含已完成的)。
   * 为什么必须持久化:协议要求 tool_use 必须跟着 tool_result 成对回传,
   * 恢复历史后要把工具轮重建回上下文,否则模型会"忘了自己调过工具"
   */
  toolCalls?: StoredToolCall[]
  // 刻意不存两个字段:
  // - reasoning:思考段是"过程",重开页面不需要回放,存了只占空间
  // - error:报错只属于当时那次失败,是瞬态信息,没有持久化价值
  // - toolCalls 里的 status:同为瞬态 —— 恢复出的历史一定是已完成的,存了永远是一个值
}

/** 存进 localStorage 的单个会话(v3:多会话容器的一个条目,不再是根对象) */
export interface StoredSession {
  /** newSessionId() 生成(sessionStore):randomUUID 优先,非安全上下文(HTTP 公网)
   *  下手搓 RFC 4122 v4 兜底 —— secure-context 坑见该函数注释 */
  id: string
  /** ISO 8601(new Date().toISOString()):devtools 里直接能读懂;且字典序 = 时间序,排序不用转格式 */
  createdAt: string
  /** 同 createdAt;每次落盘时刷新。会话列表按它倒序展示 */
  updatedAt: string
  /** 对话正文;落盘前由实现方剔除空占位消息 */
  messages: StoredMessage[]
}

/**
 * localStorage 的根对象(v3 起引入):多会话容器 + 活跃指针。
 *
 * 版本演进史(每一步的迁移成本差异是本契约最有教学价值的部分):
 * - v1 → v2:StoredMessage 纯加【可选】toolCalls,老数据天然满足新形状,
 *   迁移 = 改个版本号放行(零成本)
 * - v2 → v3:结构重排 —— 根从「单个会话」变成「会话数组 + activeId」,且
 *   StoredSession 的 version 字段上移到容器顶层。旧形状不能直接放行,
 *   必须写真迁移函数:读取时把旧单会话【包装】成 { sessions: [旧], activeId: 旧.id },
 *   再剥掉会话内已废弃的 version 字段(读时迁移、下次落盘写新形状定型)
 *
 * 用 number 不用 "1.0.0":结构版本只需要"比大小",整数直接比;
 * semver 是给人看的版本用的
 */
export interface StoredSessions {
  /** 容器结构版本,当前 3 */
  version: number
  /** 全部会话;展示层按 updatedAt 倒序 */
  sessions: StoredSession[]
  /** 活跃会话 id。null = 「新会话」占位(还没发过消息,首次落盘才真正建档 —— 懒建档)。
   *  守卫保证它指向的会话必然存在于 sessions(悬空指针在读取时修正为 null) */
  activeId: string | null
}
