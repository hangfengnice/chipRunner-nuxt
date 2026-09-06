# chipRunner — AI 流式对话练手项目

## 这个项目是什么

个人学习主项目:用 Nuxt 4 + Vue 3 打通「模型 → SSE 流式 → 前端渲染」完整链路。
衡量标准不是功能数量,而是每个机制都亲手验证过一遍。

学习目标与工作模式(2026-08-23 调整):
- **Nuxt 入门**:用户第一次用 Nuxt。每涉及一个新 Nuxt 概念,先讲机制再动手;概念清单见路线图,掌握一项勾一项
- **TypeScript 强化(讲解式)**:AI 负责类型设计和实现,但关键类型/TS 手法要随做随讲——是什么、为什么这么设计、换个写法差在哪;不用 any 逃逸,确需 any 必须说明理由
- **工作模式**:AI 全权推荐并推进,用户只负责看和验收;不再布置手写作业和复述题。推进时输出要详细、带教学性:做了什么 / 为什么这么做 / 怎么验证的

## 技术栈与目录职责

- Nuxt 4(`app/` 是前端源码根)+ Vue 3 + TypeScript,Nitro 提供 `server/api`,`shared/` 目录两端共享
- `app/app.vue` — 总入口:NuxtLayout + NuxtPage 双出口 + 全局样式(壳在 layouts/,拆分记录见路线图)
- `app/layouts/default.vue` + `app/pages/`(index 对话 / about)— 导航壳与文件路由
- `app/components/ChatWindow.vue` — 聊天界面,只管展示和收集输入
- `app/components/ToolCard.vue` — 工具调用卡片:四态状态机可视化,只展示不执行
- `app/composables/useChat.ts` — 聊天状态机 + agent loop,**全项目唯一允许解析 SSE 协议的地方**
- 工具的声明/实现分居:`shared/toolDefs.ts` 持**声明**(两端共享的唯一事实源 —— server 是独立构建够不着 app/ 的自动导入,跨端共享必须走 shared/);`app/utils/tools.ts` 持**实现**(execute 只在浏览器执行)
- `app/types/session.ts` — 持久化类型契约;`app/utils/` 其余(markdown 渲染 / sessionStore 落盘 / contextTrim 裁剪)均为纯函数
- `server/api/chat.post.ts` — SSE 网关:校验入参、调 GLM 的 **Anthropic 兼容端点**、流式转发;**密钥只在这里读取**。旁边:`status.get.ts`(状态面板数据)、`server/middleware/`(`log.ts` 访问日志 + `rateLimit.ts` 对 /api/chat 限流,每 IP 滑动窗口 20 次/分钟,先于网关拦截)
- `deploy.sh` + `deploy/` — 一键部署到阿里云 ECS(幂等):build → rsync .output → pm2(`ecosystem.config.cjs`,**必须 .cjs**,pm2 读不出 type:module 包里的 ESM 配置)→ nginx 增量 include(`/chat/` 反代,SSE 要 `proxy_buffering off`);密钥只在服务器端 `production.env`,永不进仓库
- `.env` — NUXT_GLM_API_KEY 等(NUXT_ 前缀 = 注入 runtimeConfig,全量清单与注释见 `.env.example`),永不进仓库

## 常用命令

- `pnpm dev` — 开发服务器,默认 http://localhost:3000
- `pnpm build` — 生产构建(结构性改动后跑一次,确认能过);`pnpm preview` — 本地预览生产构建
- 生产模式运行:`PORT=4000 NUXT_GLM_API_KEY=xxx node .output/server/index.mjs` —— **坑:生产不读 `.env`**(dev 读它是 Nuxt CLI 的便利,生产只认进程环境变量),细节见 `docs/部署指南.md`
- `./deploy.sh` — 一键部署到阿里云 ECS(线上 `http://112.124.38.17/chat/`,幂等可重复跑);改部署相关的东西后重新执行即生效
- **没有 lint / 测试脚本**(package.json 只有 dev/build/generate/preview)—— 验证方式就是 `pnpm dev` 手动交互或 `curl` 打 `/api/chat`,不要去找测试命令

## 硬性边界(每次任务都必须遵守)

- 密钥只经 `runtimeConfig`(私有区,不进 `public/`)在 `server/` 读取,任何密钥、Bearer token 不得出现在 `app/` 目录或前端请求里
- SSE 解析、fetch 流式读取只写在 `useChat.ts`;组件要数据只用它暴露的接口
- 不改 `.nuxt/`、`node_modules/`、`pnpm-lock.yaml`(除非明确要求升级依赖)
- 引入新依赖前先说明理由,能用手写实现的优先手写(这是学习项目)
- 流式相关改动必须真实跑过 `pnpm dev` 验证,类型检查通过不等于功能正确

## 完成的定义

1. `pnpm dev` 启动无报错
2. 涉及的路径手动验证过(页面交互或 `curl` 验证 `/api/chat`)
3. Diff 没有超出任务范围
4. 文档已按「功能文档规范」落档(见下)

## 功能文档规范(2026-08-29 起,每个功能完成时同步执行)

每个功能三层记录,缺一不可 —— 对话会关,文档是唯一留痕:

1. **索引**:`docs/learning-map.md` — 功能表加一行 + 对应知识篇加条目
2. **全景**:`docs/项目全景梳理.md` — 受影响的章节和总图同步更新
3. **实现记录**:`docs/<功能名>实现记录.md` — 三段式:
   - 设计决策(为什么这么做,被否掉的方案差在哪)
   - 关键代码讲解(是什么,类型/手法随做随讲)
   - 验证过程(怎么证明的,含插曲和踩坑 —— 推理过程比结论值钱)

写作标准:写给「三个月后的自己」,易懂优先;**后续修改某功能前,先读它的实现记录**。
提交拆分惯例:代码 `feat:` + 文档 `docs:` 两个 commit。

## 路线图(顺序即优先级,做新能力前先更新这里)

> 学习内容的完整索引(已覆盖知识点 / 后续路线 / 复习锚点)见 **`docs/learning-map.md`**,每完成一项同步更新。

### 功能路线
- [x] SSE 流式渲染 + 中断(AbortController)+ reasoning 思考段折叠展示
- [x] 会话持久化(2026-08-23):type-first 作业①,契约在 `app/types/session.ts`(原稿与定稿的对照在 git 历史);实现 = `app/utils/sessionStore.ts`(读写 + unknown 类型守卫 + 版本检查)+ useChat 挂 onMounted 恢复、每轮流式结束落盘、reset 清空;localStorage 起步,浏览器实测通过(恢复/无水合警告/清空)。数据库明确不学
- [x] runtimeConfig 迁移(2026-08-23):process.env 直读 → nuxt.config `runtimeConfig` + `NUXT_GLM_*` 环境变量约定;curl 实测 key 注入链通、build 过。坑已注释在代码里:env 注入值永远是字符串
- [x] Markdown 渲染(2026-08-24):手写最小解析器 `app/utils/markdown.ts`(块级/行内两遍;escape-then-construct 白名单,输出只含自己构造的标签;流式残缺宽容);localStorage 注入 `<script>`/`onerror` 实测 0 元素执行;分界:需要表格/嵌套列表/引用块时再引 markdown-it
- [x] Tool Calling 卡片式呈现(2026-08-29):agent loop(useChat 内按 stop_reason=tool_use 循环,上限 5 轮)、input_json_delta 分片聚合、ToolCard 四态卡片(receiving/running/done/failed,进行中自动展开/完成收起);契约 v2(StoredToolCall 持久化,v1 数据平滑迁移);工具声明+实现同居 `app/utils/tools.ts`,网关只校验透传;get_weather 模拟工具实测两圈循环、落盘恢复、running 中间态全通
- [x] 多轮上下文裁剪策略(2026-08-29):`app/utils/contextTrim.ts` 纯函数(近似 token 估算 CJK≈1/ASCII≈4;超预算保留最长后缀;**起点必须是纯文本 user,tool_use/tool_result 整对不撕裂**,孤儿 tool_result 会被协议 400);预算走 runtimeConfig **public 区**(NUXT_PUBLIC_CHAT_MAX_CONTEXT_TOKENS,env 恒 string 坑再现);UI 顶部"已省略 N 条"提示;小预算实测:暗号遗忘证明裁剪真实生效 + 单条超长边缘案例 + 工具对用例(node 直跑真代码)通过
- [x] 状态面板 + useFetch 数据层(2026-08-29):`GET /api/status` + header 状态行;工具声明搬 `shared/toolDefs.ts`(两端共享,execute 留 app —— 可序列化 vs 函数的拆分线);**对照实验**:onMounted+fetch 版 SSR 空壳(curl 0 处数据)vs useFetch 版直出(HTML 含数据 + payload 复用 + 浏览器零二次请求实测);useHead 页面标题
- [x] middleware / plugins 实装(2026-08-29,概念清单收官):server/middleware/log.ts(API 访问日志,连流式请求完整耗时都记)、app/middleware/nav.global.ts(导航日志)、app/plugins/boot.ts(双端启动时机);pages/about.vue + default.vue 壳共享导航(NuxtLink/文件路由二实战);**坑**:Nuxt 4 的 middleware/plugins 在 app/ 下不是项目根;函数名 defineNuxtRouteMiddleware(带 Nuxt);SSR 端 console 会转发到浏览器加 ssr: 前缀;水合时中间件再执行一次
- [x] 真实天气 API(2026-08-29):get_weather 换 **open-meteo**(免费无 key、CORS 全开 → 浏览器直连,「密钥决定请求从哪端发」);两跳调用(地理编码→坐标→天气)让 running 态真实可见;WMO 代码→中文映射手写;AbortSignal.timeout 超时;失败路径实测:Floobnark → failed 卡片 + is_error 回传 → 模型优雅降级("虚构城市🤷");彩蛋:南极洲真有阿斯加德山脉(-32°C 多云);测 CORS 坑:必须带 Origin 头 GET,HEAD 测不出
- [x] 部署上线·本地生产模式(2026-08-29):`pnpm build` 产物结构讲透(index.mjs 353B 入口壳 + chunks 524K 真身 = 免安装独立 Node 服务器);**坑:生产模式不读 .env**(dev 是 Nuxt CLI 的便利,生产只认进程环境变量,12-factor;实测无 env → hasApiKey:false → chat 500,有 env 全通);生产模式全链路实测通过(端口 4000 与 dev 3000 并存对照):SSR 直出/流式/真实天气工具/API 日志中间件全存活
- [x] 限流 + 公网上线(2026-09-06,阿里云 ECS):`server/middleware/rateLimit.ts` 每 IP 滑动窗口(默认 20 次/分钟,私有 runtimeConfig 可调;`getRequestIP` xForwardedFor 开关 + nginx 覆盖式 XFF = 真实 IP);部署形态:与 tracking-ui(同机的股票数据处理项目,这台 ECS 的主人)共住一台 ECS,nginx 80 端口**路径分流**(`/chat/` 反代 127.0.0.1:4321,`NUXT_APP_BASE_URL=/chat/` 子路径,安全组只开 80 所以不开新端口);pm2 常驻(`.cjs` 配置坑 + `--update-env` 坑);**8 个坑实录(含 sed 范围地址、proxy_pass 尾斜杠、SSE 必须关缓冲、裸 fetch 不认 baseURL、randomUUID 需安全上下文)见 `docs/部署指南.md`**;公网全链路验证:SSR/流式计时(首字节≪总耗时)/真实天气/429 数学闭合/tracking-ui 站回归全过;一键部署 `./deploy.sh`
- [x] 多会话管理(2026-09-06):契约 v3(`StoredSessions` 容器 = 会话数组 + activeId,version 从会话上移到顶层;**v2→v3 是结构迁移**(包装+剥字段),对照 v1→v2 的纯加字段零成本 —— 读时迁移、写时定型);sessionStore 双守卫 + 悬空 activeId 修正;useChat 多会话状态机(**懒建档**:新会话首条落盘才生成 id;**流式中禁切换**:send 的 finally persist 会把半截内容写错会话);ChatWindow 会话侧栏(标题派生不落盘、updatedAt 倒序、删除带确认、窄屏横排);**坑×2:switchSession 初版没落盘 activeId(刷新回错会话,实测抓出);`crypto.randomUUID` 是 secure-context-only API,HTTP 公网下不存在 → newSessionId() 用 getRandomValues 手搓 v4 兜底(dev 全绿、公网才炸)**;详见 `docs/多会话管理实现记录.md`

### Nuxt 概念清单(第一次用,碰到就讲透,掌握打勾)
- [x] app/ 目录结构 + components/composables 自动导入
- [x] server/api 服务端路由 + Nitro(defineEventHandler / createError / 返回原生 Response)
- [x] pages/ 路由与 layouts 布局(2026-08-23:app.vue 拆为双出口 + default 壳 + index 页,行为零变化,已验证)
- [x] SSR 端别判断 + 水合时序(2026-08-23:持久化恢复为何放 onMounted;`import.meta.server` 判断运行端;utils/ 自动导入)
- [x] useFetch / useAsyncData(2026-08-29:状态面板实装 —— SSR 预取、payload 复用零二次请求、端到端类型;useFetch = useAsyncData + $fetch 的糖;聊天不适用:POST 流式和抽象不匹配)
- [x] runtimeConfig(2026-08-23:私有/公共分区、NUXT_ 驼峰映射、env 注入值恒为 string 的坑)
- [x] middleware / plugins(2026-08-29:server/middleware 每请求先于路由执行;app/middleware 导航守卫,.global 全局 vs 命名按需;plugin 双端各跑一次 —— 目录都在 app/ 下,Nuxt 4 坑)
- [x] app.baseURL / NUXT_APP_BASE_URL(2026-09-06:子路径部署实测 —— 资源链接/NuxtLink/useFetch 自动带前缀,**裸 fetch 根绝对路径不认 baseURL** 要拿 `useRuntimeConfig().app.baseURL` 拼;Nitro 会把前缀剥掉,中间件 event.path 无前缀)
