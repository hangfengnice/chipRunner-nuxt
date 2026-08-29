// 多轮上下文裁剪:超预算时保留「预算内的最长后缀」。
// 纯函数、不绑死 WireMessage(用最小结构类型 { role, content }),useChat 传入估算器使用。
//
// 为什么在前端裁(toWire 之后、fetch 之前):上下文组装是 useChat 的职责,
// 网关不该知道"这段历史发多少"——它只管校验转发。

/** 近似 token 估算:CJK ≈ 1 token/字,其他(ASCII 为主)≈ 4 字符 1 token。
 *  刻意不引 tokenizer:裁剪只要「大致够用」,预算留余量即可;
 *  精确计数服务(如 count_tokens)GLM 兼容端点未必支持,依赖它反而脆 */
export function estimateTokens(text: string): number {
  let cjk = 0
  for (const ch of text) {
    // CJK 统一表意文字 + 中文标点 + 全角符号
    if (/[一-鿿　-〿＀-￯]/.test(ch)) cjk++
  }
  return cjk + Math.ceil((text.length - cjk) / 4)
}

/** 结构上的「纯文本 user」:content 是 string。区别于 tool_result 伪装的 user(块数组) */
function isPlainUser(m: { role: string; content: unknown }): boolean {
  return m.role === 'user' && typeof m.content === 'string'
}

/**
 * 裁剪:总开销不超预算时原样返回(常见路径,零成本);
 * 超了就从尾往前保留「预算内的最长后缀」,并保证起点是纯文本 user。
 *
 * 起点约束的由来(本函数的核心不变量):工具轮在上下文里是两条消息 ——
 * assistant(tool_use 块)+ user(tool_result 块),后者伪装成 user。
 * 裁剪边界若落在两者之间 → 孤儿 tool_result(没有配对的 tool_use)→ 协议 400。
 * 「起点必须是纯文本 user」同时满足协议的「首条须为 user」要求,一条规则管两件事。
 */
export function trimContext<T extends { role: string; content: unknown }>(
  msgs: T[],
  estimate: (m: T) => number,
  budget: number,
): { kept: T[]; dropped: number } {
  if (msgs.length === 0) return { kept: msgs, dropped: 0 }

  // 预算非正数 = 配置错误,不裁(让对话保持能用,错误配置不该导致丢上下文)
  if (!(budget > 0)) return { kept: msgs, dropped: 0 }

  const costs = msgs.map(estimate)
  const total = costs.reduce((a, b) => a + b, 0)
  if (total <= budget) return { kept: msgs, dropped: 0 }

  // 从尾往前累计,找不超预算的最早起点
  let acc = 0
  let start = msgs.length
  for (let i = msgs.length - 1; i >= 0; i--) {
    if (acc + costs[i] > budget) break
    acc += costs[i]
    start = i
  }

  // 起点漂移:预算切出来的起点若不是纯文本 user(是 assistant 或工具对的后半),
  // 继续向后挪到最近的合法边界 —— 宁可多裁几条,不可撕裂工具对
  while (start < msgs.length && !isPlainUser(msgs[start])) start++

  // 兜底:没有任何合法起点(极端:全历史都是工具轮且超预算)→ 放弃裁剪,
  // 完整上下文发给模型,让上游报超长 —— 残缺上下文比超长请求更难排查
  if (start >= msgs.length) return { kept: msgs, dropped: 0 }

  return { kept: msgs.slice(start), dropped: start }
}
