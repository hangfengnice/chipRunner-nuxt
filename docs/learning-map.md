# chipRunner 学习地图

> 全项目的「学到哪了 / 还要学什么」总览。每完成一个功能或知识点就更新这里。
> 规则文件见根目录 `CLAUDE.md`,本文档只做学习内容的索引与复盘锚点。
> 代码全景与数据流详解见 [项目全景梳理](./项目全景梳理.md)(2026-08-28,基于 `73c4d44` 的代码)。
> Tool Calling 功能从 0 到 1 的完整开发记录(设计决策/代码讲解/验证过程)见 [ToolCalling实现记录](./ToolCalling实现记录.md)(2026-08-29)。
> 上下文裁剪的实现记录(含暗号遗忘实验等验证故事)见 [上下文裁剪实现记录](./上下文裁剪实现记录.md)(2026-08-29)。
> 状态面板的实现记录(含 onMounted vs useFetch 对照实验)见 [状态面板实现记录](./状态面板实现记录.md)(2026-08-29)。
> middleware/plugins 的实现记录(含 Nuxt 4 目录坑)见 [middleware-plugins实现记录](./middleware-plugins实现记录.md)(2026-08-29)。
> 真实天气工具的实现记录(含失败路径与阿斯加德彩蛋)见 [真实天气工具实现记录](./真实天气工具实现记录.md)(2026-08-29)。
> 部署的踩坑实录与平台发布步骤见 [部署指南](./部署指南.md)(2026-09-06 上线阿里云 ECS 实录增补)。
> 限流中间件的实现记录(含「不花额度的验证技巧」和公网 IP 桶数学闭合)见 [限流实现记录](./限流实现记录.md)(2026-09-06)。
> 多会话管理的实现记录(契约 v3 结构迁移 + activeId 落盘 bug 实录)见 [多会话管理实现记录](./多会话管理实现记录.md)(2026-09-06)。
> 工作模式(2026-08-23 起):AI 全权推进 + 教学式讲解,用户看讲解和 diff 验收。

---

## 一、项目现状

Nuxt 4 + Vue 3 + Nitro 的 AI 流式对话应用,接智谱 GLM 的 **Anthropic 兼容端点**(套餐只覆盖 `/api/anthropic`,OpenAI 端点 `/api/paas/v4` 走按量余额会报 1113——所以全链路走 Anthropic 协议,零成本)。

全链路已通并实测:**SSE 流式渲染 → 中断 → reasoning 折叠 → 会话持久化 → runtimeConfig 配置注入 → Markdown 渲染(XSS 防御)→ Tool Calling 卡片式呈现(agent loop + 四态卡片)→ 多轮上下文裁剪 → 多会话管理(侧栏切换/新建/删除,契约 v3)**。功能路线全部完成,**2026-09-06 已上线公网**(`http://112.124.38.17/chat/`,阿里云 ECS + pm2 + nginx 路径分流,限流护栏同日上线)。

---

## 二、已完成的功能(带 commit 锚点)

| 功能 | commit | 学到什么 |
|------|--------|----------|
| SSE 流式对话全链路 | `67a58ad` | SSE 协议、流式读取、中断 |
| layouts + pages 拆分 | `fe2d064` | Nuxt 路由与布局体系 |
| StoredSession 契约(作业①原稿→定稿) | `a915428` → `2e07d8d` | 类型契约设计,两版对照是现成的 TS 教材 |
| 会话持久化(localStorage) | `328f241` | SSR 水合、类型守卫、外部输入验形 |
| runtimeConfig 迁移 | `0d6b0ac` | 配置注入、私有/公共边界、编译期防线 |
| Markdown 渲染 + XSS 防御 | `bf36086` | 两遍解析、白名单 by construction、:deep 穿透 |
| Tool Calling 卡片式呈现 | `6f46f7f` | agent loop、块路由、参数分片聚合、三视角类型 |
| 多轮上下文裁剪 | `e9c0a85` | 近似 token 估算、最长后缀、工具对原子性、public 配置 |
| 状态面板 + useFetch | `dbc5479` | SSR 预取、payload 复用、shared/ 目录、端到端类型 |
| middleware / plugins | `184186e` | 三种中间件的时序、双端 plugin、Nuxt 4 目录坑 |
| 真实天气 API | `6644206` | 浏览器直连决策、两跳调用、WMO 映射、失败路径 |
| 部署上线·本地生产模式 | `3acd58e 前` | 产物结构、生产不读 .env、preset |
| 限流中间件 + 公网上线(ECS) | `8eda03d` | 滑动窗口、XFF 真实 IP、pm2/nginx/SSE 反代全家桶,详见部署指南实录 |
| 多会话管理 | 本次 | 契约 v3 结构迁移(对照 v1→v2)、懒建档、流式竞态防御、activeId 持久化 |

---

## 三、已覆盖的知识点

### Nuxt 篇

- **app/ 目录结构 + 自动导入**:components/ composables/ utils/ 里的东西免 import;自动导入只覆盖「值」,类型仍要 `import type`
- **server/api + Nitro**:Nitro = Nuxt 的服务端引擎(HTTP 服务器 + server/ 文件路由 + SSR 执行 + 打包部署产物),内含 h3 HTTP 工具库;`defineEventHandler` / `createError` / `readBody` / 返回原生 `Response`(流式转发的关键);`chat.post.ts` 的 `.post` 后缀 = 只认 POST 的路由约定;`.output/server/index.mjs` 就是它打出的独立服务器
- **pages/ 路由 + layouts 布局**:app.vue 双出口、default 壳、index 页
- **nuxt.config 三层配置**(讲课已覆盖):顶层常量 / runtimeConfig / 环境变量,谁在构建期生效、谁在运行时生效
- **runtimeConfig**:配置 schema 集中在 nuxt.config;`NUXT_GLM_API_KEY → glm.apiKey` 驼峰映射;不进 `public:` = 永不出服务端(框架级保证);**坑:env 注入值永远是字符串**,类型标注不会替你转换
- **SSR 端别判断 + 水合时序**:`import.meta.server / client`(构建期静态替换,优于 `typeof window`);为什么持久化恢复放 `onMounted`——避免服务端空列表渲染与客户端初始 DOM 对不上(水合不匹配)
- **嵌套路由 / 命名布局 / 内置组件家族**(讲课已覆盖,待实战巩固)

### SSE 与流式篇(`app/composables/useChat.ts`)

- **SSE 协议本质**:事件用空行分隔、事件体是若干 `data:` 行;为什么聊天必须 `fetch + ReadableStream` 手动解析而不用 EventSource(它只能 GET、带不了 body)
- **网络分包处理**:数据不按行边界到货 → 攒 buffer → 只取完整行 → 残段留下轮(`buffer.split('\n')` 后 `pop()`)
- **两套格式对照**(现成学习素材):Anthropic `content_block_delta` + `message_stop` vs OpenAI `choices[0].delta` + `data: [DONE]`
- **必须用原生 fetch**:ofetch/$fetch 默认读成完整字符串,流式会被「攒齐了一次吐出」
- **AbortController 中断**:AbortError 不算失败,保留半截内容
- **Anthropic 协议细节**:`max_tokens` 必填;system 是顶层字段,前端沿用 OpenAI 习惯放消息列表,网关做一次协议转换(`server/api/chat.post.ts`)

### Tool Calling 篇(useChat.ts + tools.ts + ToolCard.vue)

- **流式块结构**:消息 content 是块数组,thinking/text/tool_use 按 index 混排;index 不固定(有无思考块时正文 index 都不同),必须按 index 查表路由,不能假设顺序
- **参数分片聚合**:工具参数不是一次到位,`input_json_delta.partial_json` 逐片流出,字符串拼接攒齐后一次 `JSON.parse`(不需要增量 JSON 解析器)
- **agent loop**:`stop_reason: "tool_use"` 是循环的拐点 —— 执行工具 → tool_use/tool_result 成对回传 → 再请求,直到 `end_turn`;上限轮数防御是 agent 标配
- **模型「记得」调过工具的机制**:不是模型有记忆,是每圈重新 toWire 把工具轮展开回上下文
- **三视角类型**:UI 类型(ChatMessage/ToolCard 状态机)/ wire 类型(WireBlock 可辨识联合,一对二变换)/ 持久化类型(StoredToolCall 瘦版),显式组装函数互转
- **契约版本迁移实战**:v1→v2 纯加可选字段 → 迁移是零成本放行(读时迁移、写时定型);对比:改语义就必须真迁移或丢弃
- **声明+实现同居**:工具的 schema 和 execute 放一个文件,分居两处迟早不同步;execute 参数用 unknown 不用泛型(数组混装会让泛型退化)
- **失败也要回传**:`is_error: true` 的 tool_result 让模型知道工具挂了,能重试或改道;未知工具返回错误文本而不是无声吞掉

### 上下文裁剪篇(utils/contextTrim.ts)

- **近似 token 估算**:CJK ≈ 1 token/字、ASCII ≈ 4 字符 1 token;不引 tokenizer —— 裁剪只要"大致够用",精确计数服务(count_tokens)兼容端点未必支持,依赖它反而脆
- **最长后缀策略**:从尾往前累计到预算为止;预算内零成本通过(total ≤ budget 直接原样返回)
- **工具对原子性(本任务核心考点)**:tool_result 在上下文里伪装成 user 消息,裁剪边界落在它和 tool_use 之间 = 孤儿 tool_result = 协议 400;解法是「起点必须是纯文本 user」,一条规则同时满足「首条须为 user」的协议要求
- **public runtimeConfig 复用**:前端要用的非密钥配置放 public 区(打进客户端包无所谓),和 glm.apiKey 私有区形成对照;env 注入恒 string 的坑在 public 区同样存在
- **可观测性**:裁剪发生时 console.warn + UI 顶部提示("记录仍在,仅省略"—— 措辞区分"没发送"和"被删除")
- **验证方法论**:①暗号测试 —— 埋暗号→超预算→模型答不出 = 请求层真裁了,不是只挂 UI;②node 直跑真代码验证不变量(无孤儿 tool_result),不是复刻逻辑

### Nuxt 数据层篇(useFetch / shared/)

- **useFetch 和裸 fetch 的本质区别**:setup 顶层 await → SSR 期服务端就把数据取好(且不走 HTTP,Nitro 直接调 handler)→ 数据随 payload 序列化进 HTML → 客户端水合复用,**零二次请求**(Network 面板实测);裸 fetch + onMounted = SSR 空壳 + 客户端补请求(对照实验 curl 实测 0 处数据)
- **useFetch = useAsyncData + $fetch 的糖**:useAsyncData(key, fn) 是通用数据层,useFetch 是针对 URL 的快捷封装
- **什么时候不该用**:POST + 流式 + 手动 ReadableStream(聊天正是)—— 抽象匹配比抽象高级更重要
- **端到端类型**:server handler 的返回类型经 Nitro 路由类型自动推到前端 `data` —— 改端点字段,用它的组件编译期就红(对比:网关/前端各自手写 wire 类型的老办法)
- **shared/ 目录(Nuxt 4)**:app 和 server 共享代码的官方方案(`#shared` 别名);拆分线 = 可序列化的数据(声明)两端共享 vs 函数(execute)留在实现端 —— 和「wire 类型不含 execute」同一原则
- **useHead**:页面级 meta(title 等);放页面不放 app.vue —— 标题是页面的属性

### Nuxt 生命周期篇(middleware / plugins)

- **三种「横切」机制,时序定身份**:server/middleware(每个请求先于路由执行,不返回=放行,适合鉴权/日志)→ plugins(SSR 和客户端各跑一次,早于组件)→ route middleware(每次导航执行,return navigateTo 拦截改道)
- **Nuxt 4 目录坑(实测)**:route middleware 和 plugins 在 **app/** 下(srcDir),建在项目根框架不认 —— 那是 Nuxt 2/3 的位置;server/middleware 才在 server/ 下
- **函数名坑**:是 `defineNuxtRouteMiddleware`(带 Nuxt),写漏运行时 ReferenceError
- **.global vs 命名中间件**:`nav.global.ts` 自动应用所有路由;不带 .global 的要页面 `definePageMeta({ middleware: 'x' })` 点名
- **水合时中间件再执行一次**:SSR 首航 + 客户端水合各跑一遍(双端一致性);SSR console 会转发到浏览器加 `ssr:` 前缀 —— 双端日志一屏看
- **res 'finish' 事件**:中间件里算耗时要在 `event.node.res.on('finish')` —— 它在响应发完触发,流式请求记到的是整个流周期(实测 POST /api/chat 4.8s)
- **plugins 何时才真的需要**:接 SDK(地图/监控/i18n)、全局指令、nuxtApp.provide;本项目无真实需求,boot.ts 是诚实的最小样本

### 外部 API 接入篇(utils/tools.ts)

- **「密钥决定请求从哪端发」**:无 key 且 CORS 全开的公开 API(open-meteo)→ 浏览器直连;有 key 的必须过自家 server(密钥出不了服务端)—— 同一原则在架构层的应用
- **测 CORS 的正确姿势**:带 `Origin` 头发 GET 看响应的 `access-control-allow-origin`;HEAD 请求测不出(那是经验教训)
- **两跳调用**:城市名 → 坐标(geocoding)→ 天气(forecast),真实网络延迟让 ToolCard 的 running 态真实可见
- **WMO 天气代码**:国际标准代码,服务端只给数字,语义映射(晴/雨/雷暴)自己兜 —— 外部协议的语义本地化
- **AbortSignal.timeout(ms)**:AbortController 的静态糖,免手动三件套;超时抛错进 catch 变 failed 卡片
- **泛型承诺 vs 实际验证**:`fetchJson<T>` 的 T 是「我期望的形状」(as 不是验证);真验证在取字段处(typeof 逐个查)
- **失败路径闭环**:城市查不到 → throw → failed 卡片 + `is_error: true` 回传 → 模型优雅降级(实测:Floobnark → "虚构城市 🤷")
- **Network 是 agent loop 的显微镜**:每轮工具调用 = POST /api/chat → geocoding → forecast → POST /api/chat 清晰可见;失败时只有一跳

### 构建与部署篇(.output / Nitro preset / nginx / pm2)

- **产物结构**:整个应用打成免安装独立 Node 服务器 —— index.mjs 只是 353B 入口壳,re-export chunks/ 里的真身(524K,含我们的 server/api 与中间件);public/_nuxt 前端静态资源带 content hash 可永久缓存
- **生产模式不读 .env(实测大坑)**:dev 自动加载 .env 是 Nuxt CLI 的开发便利;生产的 node 进程只认进程环境变量(12-factor「配置来自环境」)。无 env 后果:服务照常启动 → hasApiKey:false → chat 500(防御性检查给出可读错误)
- **preset 概念**:nitro.json 的部署目标(node-server / vercel / cloudflare…),不同平台产物不同;Vercel 自动换 preset 重构建,不用手动管
- **子路径部署与 baseURL**:`NUXT_APP_BASE_URL=/chat/` 运行时生效(资源链接自动变 /chat/_nuxt/*,NuxtLink 自动带前缀,useFetch 自动带);**裸 `fetch('/api/chat')` 是根绝对路径不认 baseURL**,要拿 `useRuntimeConfig().app.baseURL` 自己拼 —— curl 测不出,只有真浏览器暴露
- **SSE 过 nginx 必须关缓冲**:`proxy_buffering off`,否则流式退化成「卡半天一次全出」;计时验证法:首字节时间远小于总耗时 = 真流式
- **`proxy_pass` 尾斜杠**:`http://host:4321;` 原样转发 URI,`http://host:4321/;` 会剥掉 location 前缀 —— 一字符之差,应用全 404
- **两个 server 块不能共用 `server_name _`**:后者被静默忽略;路径分流必须在同一 server 块内 include
- **pm2 的坑 ×2**:ecosystem 配置在 `"type":"module"` 包里必须 `.cjs`(pm2 内部 CJS require 读不出 .mjs 的 ESM 导出);改了环境变量 reload 要带 `--update-env`(pm2 缓存第一次的环境)
- **sed 范围地址坑**:`0,/^}/i` 的 `0,` 把地址变范围,`i` 对范围内每行都插(一次插出 11 个 include);单地址 `/^}/i` 才是插一次。改配置先备份 + `nginx -t` 过了才 reload = 坏配置伤不到线上
- **改多应用共住的服务器**:动手前留基线(tracking-ui 站 200/460B),改完对比回归;只做增量(include 一行),不重写别人的配置

### 限流篇(server/middleware/rateLimit.ts,2026-09-06)

- **拦在路由之前**:Nitro 中间件抛 429,请求到不了网关,GLM 零花费 —— 限流的意义就是位置
- **滑动窗口 vs 固定窗口/令牌桶**:固定窗口整点边界突发 ×2;令牌桶反向(允许突发);存时间戳数组而非计数器,「往回看 60s 内的次数」天然滑动
- **getRequestIP 的 xForwardedFor 开关**:直连取 socket 对端、有 XFF 优先取 —— 一个参数覆盖 dev 和反代;配套 nginx 覆盖式 `$remote_addr`(追加式 `$proxy_add_x_forwarded_for` 会留伪造值在头部,防不住刷)
- **进程内存计数的边界**:单 pm2 实例精确;多实例各自计数 = 限流变松而非失效,标准答案是 Redis(到那天再学)
- **不花额度的验证技巧**:非法 body 在网关 400,但中间件先于网关 —— 400 照常计数,用 400 打窗口零成本
- **公网 IP 桶的数学闭合**:浏览器对话占 2 次 + curl 18 次 = 第 19 次 429 —— 提前 2 次不是 bug,是 XFF 链路真实生效的证据

### 多会话管理篇(2026-09-06,契约 v3)

- **两种迁移形态的完整对照**:v1→v2 纯加可选字段 = 改版本号零成本放行;v2→v3 结构重排(单会话→容器+数组+指针,version 上移)= 必须写真迁移函数(包装+剥字段)。**读时迁移、写时定型**:旧字节躺在 localStorage 直到首次落盘才被新形状覆盖,老用户零感知
- **单 key 整包 vs 多 key**:索引+数据两步写非原子(断电留悬空指针)vs 一次 setItem 结构性一致 —— 我们的量级下一致性白拿,写放大是几百个会话之后才值得付出的复杂度
- **懒建档**:「新会话」只是 activeId=null 的占位,首次落盘才生成 id —— 不往存储里塞空会话;persist 发现消息全无效直接跳过
- **流式竞态分析**:send 的 finally 会 persist,流式中切走 = 半截回复写进别人的会话;「快照校验」方案被懒建档的 null 撞车否掉,直接禁用切换最稳
- **activeId 是持久化状态不是内存临时态**:初版切换不落盘,刷新回到上个会话 ——「用户看到哪」是要记住的事实(实测抓出的 bug,修完闭环)
- **悬空指针防御**:守卫读完还要验 activeId 指向的会话存在 —— 单 key 原子写保证不了外部篡改,最后一道闸留给自己
- **派生数据不落盘**:侧栏标题 = 首条 user 消息截断;存了就要维护一致性约束,派生永远新鲜(和 reasoning 不持久化同一哲学)
- **ISO 8601 的红利兑现**:字典序 = 时间序,列表排序直接 localeCompare,当初选字符串格式就是为这一天
- **同 tick 读 DOM 的时序陷阱**:click 后立刻查 .active 读到旧状态 —— Vue 渲染是批处理,验证响应式 UI 要等下一拍(实测两次踩中)
- **secure-context API 的层级陷阱**:`crypto.randomUUID` 只在 HTTPS/localhost 暴露,HTTP 公网 IP 下 undefined —— dev 全绿、公网 persist 就炸;`getRandomValues` 不受限,手搓 UUID v4 兜底。验证要多深取决于坑藏在哪层:curl 层(fetch baseURL)、本地浏览器层(本坑)、公网层

### Vue / 浏览器篇

- **Vue 3 响应式代理坑**:push 进响应式数组后,必须从数组**取回代理**再改,直接持有原始对象改不触发更新(useChat.ts 有现场注释)
- **deep watch + nextTick**:消息追加时滚动贴底的最简实现
- **localStorage 的边界**:用户可随意改的外部输入,和 API 响应一样不可信,进门必须验形

### TypeScript 篇(讲解式,随做随讲)

- **字面量联合类型**:`role: 'user' | 'assistant'` vs `role: string` —— 类型收得越窄,编译器挡得越多,错误从运行时提前到编译期
- **契约 + 瘦版类型**:`StoredMessage` 是 `ChatMessage` 的形状子集;为什么持久化类型要独立设计而不是复用(瞬态字段 error/过程字段 reasoning 不落盘)
- **optional(`?`)vs 空串哨兵**:`reasoning?: string` 表达「可能没有」,比必填+存 `''` 语义干净
- **`unknown` + 类型守卫**:`JSON.parse` 返回 any 会污染调用链 → 立刻装进 unknown → `v is StoredSession` 逐字段验形(sessionStore.ts 是完整范本)
- **类型与注释必须一致**:「string // 毫秒」这种类型注释打架的案例(作业①原稿批注)
- **命名规范**:类型 PascalCase、字段 camelCase、同名不同形的类型撞车问题
- **runtimeConfig 的 string 坑**:类型说 number、运行时是 "2048" —— 类型标注不等于运行时保证,防御性转换不能省

### Markdown 与 XSS 安全篇(2026-08-24,`app/utils/markdown.ts`)

- **两遍解析结构**:先块级(围栏代码块/标题/列表/段落)后行内(加粗/行内代码/链接)——所有 Markdown 引擎的骨架;代码块必须第一遍整体摘出,否则里面的 `#`、`**` 会被当语法吃掉
- **白名单 by construction**:所有原文先整体 HTML 转义,再只往输出塞自己构造的标签 → 输出里不可能出现没写过的标签;反面是黑名单「删掉危险的」,永远列不全
- **链接协议白名单**:URL 只放行 http/https,`javascript:alert(1)` 在这里被挡
- **占位符防规则污染**:行内代码先摘出、用 `\u0000` 边界占位,其余规则跑完再放回;顺带一课——源码里不埋不可见字符,要写显式 `\u0000` 转义
- **localStorage 注入实测**:假会话塞 `<script>`/`onerror` → 恢复渲染 **0 个元素被执行**、以纯文本展示,同条消息 Markdown 照常工作。三层各司其职:类型守卫验「形状」,内容当「数据」,渲染层转义
- **v-html 与 scoped CSS**:v-html 塞入的节点不带 scoped 属性,样式必须 `:deep()` 穿透才选得中
- **存原文、渲染时解析**:持久化只存 Markdown 原文(数据与呈现分离);流式期间每个 chunk 重渲,残缺 markdown 宽容(未闭合围栏当代码、未闭合 `**` 显字面量)
- **分界判断**:需要表格/嵌套列表/引用块时换 markdown-it;之前手写覆盖 GLM 日常输出的 95%

### 架构 / 工程篇(CLAUDE.md 硬性边界的设计思想)

- **密钥网关模式**:前端永不直连模型,密钥只出现在 server/,换供应商只改配置
- **职责单一入口**:SSE 协议解析只在 useChat 一处;持久化读写只在 sessionStore 一处 —— 想改协议/换存储介质,只动一个文件
- **一条规则一处定义**:「有效消息」(滤掉报错+空占位)同时用于上下文组装和落盘,`effectiveMessages()` 单一来源
- **配置分层判断**:持久化「介质三问」(给谁看/活多久/谁读写)→ localStorage 起步,**数据库明确不学**(2026-08-23 定)
- **commit 卫生**:功能 / style 格式化 / 文档分开提交,diff 不超出任务范围

---

## 四、后续路线(顺序即优先级)

### 1. Tool Calling 结果的卡片化呈现 ← 当前(差异化核心)

- Anthropic 的 `tool_use` / `tool_result` 事件流长什么样,流式中和文本 delta 怎么交织
- 工具卡片组件设计:入参、执行状态、结果的分层展示
- 前端如何声明工具、网关如何转发工具定义

### 2. 多轮上下文裁剪

- token 窗口是什么、为什么必须裁
- 裁剪策略:保头(system)/ 保尾(近期)/ 中间摘要;预算怎么算
- 和持久化的联动:恢复的历史会话参与裁剪

### 3. Nuxt 概念清单剩余

- **useFetch / useAsyncData**:Nuxt 数据层,和裸 fetch 的本质区别(SSR 期数据获取 + payload 序列化带给客户端 + 去重)
- **middleware / plugins / useHead**:路由守卫、应用级初始化、SEO 头注入

### 4. 远期候选(做不做到时候再定)

- ~~多会话列表~~ ✅ 2026-09-06 完成(契约 v3 迁移 + 侧栏 UI,见多会话管理实现记录)
- ~~部署实战~~ ✅ 2026-09-06 上线阿里云 ECS(preset、生产环境变量、nginx、pm2 全踩过,见部署指南实录)
- 域名 + HTTPS(Caddy 或 certbot)、鉴权、多实例(Redis 限流)、图片输入 vision、vitest 给纯函数补单测、会话重命名/导出

---

## 五、怎么用这份地图复习

1. 每个知识点都锚着 commit 或文件,`git show <hash>` 看当时完整 diff
2. 作业①的复习材料:`git diff a915428 2e07d8d -- app/types/session.ts` —— 一份契约从「有什么问题」到「能用」的完整演进
3. 看到名词想不起细节 → 去对应文件的注释里找,关键 why 都写在代码旁边(这是本项目注释的写法约定)
