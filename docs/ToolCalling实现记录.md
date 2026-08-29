# Tool Calling 实现记录

> 2026-08-29,一次功能从 0 到 1 的完整开发记录:每步的设计决策、关键代码讲解、验证过程。
> 三份文档分工:`learning-map.md` 是知识点索引,`项目全景梳理.md` 讲整个项目怎么跑,
> 本文讲**「Tool Calling 这件事是怎么做的、为什么这么做」**—— 回看时不用翻对话记录。

---

## 背景:这个功能是什么

模型从「只会说话」到「会做事」。聊天里模型输出结构化的"我要调用工具 X,参数 Y"
→ 前端执行、拿到结果 → 结果回传模型 → 模型基于结果继续回答。这是 ChatGPT 联网搜索、
Cursor 改代码共同的地基机制,也是"聊天机器人"和"Agent"的分界线。

对项目已有代码的压力:SSE 流多了一种事件、消息从"一段文本"变"块数组"、
对话从"一问一答"变"多圈循环"、前端第一次要渲染"有生命周期的状态"。

## 总策略:六步,风险递进

| 步 | 做什么 | 为什么这个顺序 |
|---|---|---|
| 0 | curl 探测 GLM 端点 | 最大不确定性先消除,零代码成本 |
| 1 | 类型契约演进 | 项目传统:先定形状,编译器逼实现跟上 |
| 2 | 网关支持 tools | 改动小,先把协议链路打通 |
| 3 | useChat agent loop | 核心难点 |
| 4 | ToolCard 卡片 | 链路通了再做面子 |
| 5 | build + 文档同步 | 收尾 |

---

## 第 0 步:先探测,再动工

**为什么第一条 curl 值千金**:整条路最大的不确定性是"GLM 的 Anthropic 兼容端点到底
支不支持 tools"。一条 curl、零代码,十分钟确认;不支持的话整个方案要重想。

向端点发带 `tools` 定义 + "必须用工具"的提问,流里看到:

```
content_block_start  index:2  type:"tool_use"
                     id:"call_6033…" name:"get_weather"   ← id 和名字在开场就给了
input_json_delta     partial_json:'{"'   ┐
input_json_delta     partial_json:'city' │
input_json_delta     partial_json:'":"'  │ 参数不是一次到位 —— 6 个分片,
input_json_delta     partial_json:'北京' │ 拼起来才是 {"city":"北京"}
input_json_delta     partial_json:'"'    │
input_json_delta     partial_json:'}'    ┘
content_block_stop   index:2
message_delta        stop_reason:"tool_use"   ← 循环的拐点信号
```

**三个直接决定写法的结论**:

1. **消息是块数组,按 index 对齐**。这轮 thinking/text/tool_use 混排,index 不固定
   (有无思考块时正文的 index 都不一样)→ 前端必须按 index 查表路由。
2. **参数就是字符串拼接**。攒齐分片后一次 `JSON.parse`,不需要增量 JSON 解析器。
3. **`stop_reason: "tool_use"` 是循环触发器**。收到它不收工,执行工具、回传、再请求。

**提前踩掉的坑**:模型先吐 thinking 块再发工具调用 —— reasoning 和 tool call 同轮共存,
持久化/渲染不能按"二选一"设计。

---

## 第 1 步:类型先行 —— 一条数据,三个视角

核心认知:Tool Calling 之后,"一条消息"在三个地方有不同的正确形状:

```
UI 渲染(ChatMessage)      协议线上(wire)           持久化(StoredMessage)
"这轮回复有什么可画的"     "Anthropic 协议要什么"      "恢复上下文要什么"
├─ 正文                    ├─ assistant 的 content     ├─ 正文 + 工具调用(含结果)
├─ 思考                    │  是块数组(text+tool_use) └─ 不存:status/reasoning(瞬态)
└─ 工具卡片(带状态机)      └─ user 装着 tool_result
```

**为什么不用一个万能类型**:协议要求工具轮回传时"一条变两条"(assistant 块数组 +
user tool_result),这个变换塞进 UI 类型会让渲染代码到处收窄;反过来 UI 的
`status: 'running'` 进协议是脏数据。三个视角各自建模,靠 `toStored` / `toWire`
两个显式组装函数互转。

### 这步的几个 TS 设计决定

- **`effectiveMessages` 一分为二**:它原来"一条规则两处用"(发上下文+落盘)很优雅,
  但两处形状分叉了。当"一个函数两处用"开始需要 if 区分用途,就是拆的信号
  —— 优雅让位于诚实。
- **wire 类型用可辨识联合**(`type: 'text' | 'tool_use' | 'tool_result'`):
  TS 在分支后自动收窄,写错字段名编译期就报。联合收得越窄,编译器挡得越多。
- **`status` 显式建模**('receiving' | 'running' | 'done' | 'failed')而不用
  "有 result 就是完成"的字段推断:"执行中"和"参数没收齐"用字段根本推不出来。
- **契约 v2 + 零成本迁移**:v2 相对 v1 只是加了**可选** toolCalls,老数据天然满足
  新形状 → 迁移就是把版本号改 2 放行。对比:如果改了语义(换名/换类型),就必须
  写真迁移或丢弃。行为:**读时迁移、写时定型**(读的时候只改内存,下次落盘才写回 2)。
- **中断规则一处定义**:`doneToolCalls()` —— "有 result 才算完成",被中断的调用
  既不进上下文也不落盘。

**验证**:浏览器手工注入 version:1 旧会话 → 刷新 → 历史正确恢复、无丢弃警告;
发一条新消息后落盘 version 变 2(写时定型闭环)。

---

## 第 2 步:网关 —— 三个设计决策

改动全在 `server/api/chat.post.ts`:content 白名单从"必须是字符串"扩展为
"字符串或三种内容块",加可选 `tools` 参数校验,透传给 GLM。

1. **工具声明放前端,网关只安检**。工具在前端执行,声明(发给模型的 schema)如果
   放服务端,和实现分居两处迟早不同步 —— 模型调了前端没有的工具。
2. **网关本地定义校验类型,不 import 前端 wire 类型**(刻意):这层是信任边界,
   按"我放行什么"独立演进。Nuxt 4 的 shared/ 目录是另一条路,真到频繁同步再上。
3. **白名单原则**:tool_result 的 content 协议上还允许块数组,但前端只发字符串
   —— **不发就不放**,校验面越小越安全。

**三个 curl 验证**:① 纯文本回归正常;② 带 tools 首轮,tool_use 事件原样透传;
③ **第二轮块数组上下文**(assistant tool_use + user tool_result)—— 模型引用假
工具数据("晴,32°C")流式生成回答 = 多轮工具上下文的协议链路全通。

---

## 第 3 步:agent loop —— 心脏手术

新增 `app/utils/tools.ts`(声明+实现同居一个文件,`toolDeclarations()` 剔掉
execute 再发网关 —— 函数不出浏览器);`useChat.ts` 两处大改:

### readRound:按 index 的块路由

```
text/thinking 块 → 无状态,增量直接累加进 reply.content / reasoning
tool_use 块     → 有状态:start 登记 → 分片攒进 jsonBuf → stop 时 JSON.parse
```

**jsonBuf 刻意不进 ToolCall**:它是解析器的内脏,不是 UI 要的数据。
原则:每个数据结构只装它那个视角需要的东西(和 reasoning 不落盘同理)。
块一开张(content_block_start)就建卡片 —— id/name 此刻就有,参数"流入中"
是可展示的真实状态。

### send 的循环结构

```
for (round = 1..5):                       ← MAX_TOOL_ROUNDS 防连环调用
    fetch(/api/chat, { messages: toWire(...), tools })
    stopReason = readRound(res, reply)
    if stopReason != 'tool_use': break    ← end_turn 才是真终点
    执行本轮调用 → result 写回卡片        ← failed 也回传(is_error),模型可重试
```

**模型"记得"自己调过工具的机制**:不是模型有记忆,是每圈重新 `toWire`,
把上一轮展开成 assistant(tool_use)+ user(tool_result)塞回上下文
—— 它记得的每件事都在请求体里。

**两处防御**:上限 5 圈(agent 标配);`JSON.parse` 失败回退 `{}`,
别让一张残缺卡片拖垮整轮回复。

**验证的黄金证据**:同一条消息的思考段里出现两段思考 —— 先
"Let me call the get_weather function",后"I called the tool and got results"
—— 两圈思考拼接 = loop 真的转了两圈。正文数据来自工具返回的模拟数据。

---

## 第 4 步:ToolCard —— 差异化的面子

`app/components/ToolCard.vue`,只消费 ToolCall 数据、不执行任何逻辑。
ChatWindow 里插在思考折叠与正文之间(时序:模型先想、再调工具、最后总结)。

| 状态 | UI 表现 |
|---|---|
| receiving | 蓝点脉动,"接收参数中",参数区显示分片流入说明 |
| running | 蓝点脉动,"执行中" |
| done | 绿点,"已完成",自动收起(可手动展开看参数+结果) |
| failed | 红点,"执行失败",错误区红底 |

**交互设计**:进行中自动展开(看到"正在发生什么"),结束自动收起(正文已含结论,
卡片留作可展开的存档)—— 和 reasoning 折叠同一心智模型:过程性的东西展开看,
定稿的东西收起来。颜色即状态,文字只是注释。

**怎么验证一闪而过的中间态**:本地工具执行是瞬时的,receiving/running 人眼抓不到。
方法:临时给 execute 加 3 秒延迟 → 发消息 → wait_for 抓到"执行中"+ 自动展开 +
参数完整渲染 → **撤销延迟**。验证方法论:制造可控的慢,看完了删掉。

---

## 验证清单(全部真机实测,非"编译通过")

| 验证项 | 方式 | 结果 |
|---|---|---|
| GLM 端点支持 tools | curl 直打 | ✅ 完整 tool_use 流式事件 |
| 纯文本回归 | curl + 页面 | ✅ 行为零变化 |
| 多轮工具上下文 | curl 模拟第二轮 | ✅ 模型引用工具数据回答 |
| v1 数据迁移 | 浏览器注入旧数据 | ✅ 平滑迁移,写时定型 |
| agent loop 两圈 | 页面实测 | ✅ 两段思考拼接为证 |
| 参数分片聚合 | localStorage 落盘检查 | ✅ input:{"city":"北京"} |
| running 中间态 | 临时延迟 + 抓拍 | ✅ 执行中+自动展开 |
| 刷新恢复 | 页面 reload | ✅ 卡片随历史恢复,零水合警告 |
| 生产构建 | pnpm build | ✅ 通过 |

## 文件地图

| 文件 | 改动 |
|---|---|
| `app/types/session.ts` | 契约 v2:StoredToolCall + StoredMessage.toolCalls |
| `app/utils/sessionStore.ts` | 版本 2、工具调用验形、v1 零成本迁移 |
| `app/composables/useChat.ts` | ToolCall/wire 类型、toStored/toWire、readRound、agent loop |
| `app/utils/tools.ts`(新) | 声明+实现同居;get_weather 模拟工具 |
| `server/api/chat.post.ts` | 块数组白名单校验、tools 可选透传 |
| `app/components/ToolCard.vue`(新) | 四态卡片,只展示不执行 |
| `app/components/ChatWindow.vue` | 挂 ToolCard(约 8 行) |

## 下一步

路线图最后一项前的当前指针:**多轮上下文裁剪策略** —— 现在每轮把全部历史发给模型,
聊长了会超窗口;`toWire` 是裁剪的天然切入点(工具轮的成对约束让裁剪比看起来复杂)。
