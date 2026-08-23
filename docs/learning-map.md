# chipRunner 学习地图

> 全项目的「学到哪了 / 还要学什么」总览。每完成一个功能或知识点就更新这里。
> 规则文件见根目录 `CLAUDE.md`,本文档只做学习内容的索引与复盘锚点。
> 工作模式(2026-08-23 起):AI 全权推进 + 教学式讲解,用户看讲解和 diff 验收。

---

## 一、项目现状

Nuxt 4 + Vue 3 + Nitro 的 AI 流式对话应用,接智谱 GLM 的 **Anthropic 兼容端点**(套餐只覆盖 `/api/anthropic`,OpenAI 端点 `/api/paas/v4` 走按量余额会报 1113——所以全链路走 Anthropic 协议,零成本)。

全链路已通并实测:**SSE 流式渲染 → 中断 → reasoning 折叠 → 会话持久化 → runtimeConfig 配置注入**。进度 commit:`0d6b0ac`。

---

## 二、已完成的功能(带 commit 锚点)

| 功能 | commit | 学到什么 |
|------|--------|----------|
| SSE 流式对话全链路 | `67a58ad` | SSE 协议、流式读取、中断 |
| layouts + pages 拆分 | `fe2d064` | Nuxt 路由与布局体系 |
| StoredSession 契约(作业①原稿→定稿) | `a915428` → `2e07d8d` | 类型契约设计,两版对照是现成的 TS 教材 |
| 会话持久化(localStorage) | `328f241` | SSR 水合、类型守卫、外部输入验形 |
| runtimeConfig 迁移 | `0d6b0ac` | 配置注入、私有/公共边界、编译期防线 |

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

### 架构 / 工程篇(CLAUDE.md 硬性边界的设计思想)

- **密钥网关模式**:前端永不直连模型,密钥只出现在 server/,换供应商只改配置
- **职责单一入口**:SSE 协议解析只在 useChat 一处;持久化读写只在 sessionStore 一处 —— 想改协议/换存储介质,只动一个文件
- **一条规则一处定义**:「有效消息」(滤掉报错+空占位)同时用于上下文组装和落盘,`effectiveMessages()` 单一来源
- **配置分层判断**:持久化「介质三问」(给谁看/活多久/谁读写)→ localStorage 起步,**数据库明确不学**(2026-08-23 定)
- **commit 卫生**:功能 / style 格式化 / 文档分开提交,diff 不超出任务范围

---

## 四、后续路线(顺序即优先级)

### 1. Markdown 渲染 ← 当前

- **块级 vs 行级两遍解析**:先按空行切块(标题/列表/代码块/段落),再在行内处理(`\`\`代码\`\``、加粗)——所有 Markdown 引擎的骨架结构
- **v-html 与 XSS(安全大课)**:为什么要白名单消毒、直接渲染用户/模型输出会发生什么
- **手写 vs 引库的分界**:最小解析器写到什么程度就该换 markdown-it(和「数据库不学」同一套分层判断)

### 2. Tool Calling 结果的卡片化呈现(差异化核心)

- Anthropic 的 `tool_use` / `tool_result` 事件流长什么样,流式中和文本 delta 怎么交织
- 工具卡片组件设计:入参、执行状态、结果的分层展示
- 前端如何声明工具、网关如何转发工具定义

### 3. 多轮上下文裁剪

- token 窗口是什么、为什么必须裁
- 裁剪策略:保头(system)/ 保尾(近期)/ 中间摘要;预算怎么算
- 和持久化的联动:恢复的历史会话参与裁剪

### 4. Nuxt 概念清单剩余

- **useFetch / useAsyncData**:Nuxt 数据层,和裸 fetch 的本质区别(SSR 期数据获取 + payload 序列化带给客户端 + 去重)
- **middleware / plugins / useHead**:路由守卫、应用级初始化、SEO 头注入

### 5. 远期候选(做不做到时候再定)

- 多会话列表(StoredSession 的 id/version 字段就是为这天铺的路)
- 部署实战:preset、生产环境变量注入 runtimeConfig(验证「运行时配置」的真正价值)

---

## 五、怎么用这份地图复习

1. 每个知识点都锚着 commit 或文件,`git show <hash>` 看当时完整 diff
2. 作业①的复习材料:`git diff a915428 2e07d8d -- app/types/session.ts` —— 一份契约从「有什么问题」到「能用」的完整演进
3. 看到名词想不起细节 → 去对应文件的注释里找,关键 why 都写在代码旁边(这是本项目注释的写法约定)
