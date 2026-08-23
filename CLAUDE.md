# chipRunner — AI 流式对话练手项目

## 这个项目是什么

个人学习主项目:用 Nuxt 4 + Vue 3 打通「模型 → SSE 流式 → 前端渲染」完整链路。
衡量标准不是功能数量,而是每个机制都亲手验证过一遍。

学习目标与工作模式(2026-08-23 调整):
- **Nuxt 入门**:用户第一次用 Nuxt。每涉及一个新 Nuxt 概念,先讲机制再动手;概念清单见路线图,掌握一项勾一项
- **TypeScript 强化(讲解式)**:AI 负责类型设计和实现,但关键类型/TS 手法要随做随讲——是什么、为什么这么设计、换个写法差在哪;不用 any 逃逸,确需 any 必须说明理由
- **工作模式**:AI 全权推荐并推进,用户只负责看和验收;不再布置手写作业和复述题。推进时输出要详细、带教学性:做了什么 / 为什么这么做 / 怎么验证的

## 技术栈与目录职责

- Nuxt 4(`app/` 是前端源码根)+ Vue 3 + TypeScript,Nitro 提供 `server/api`
- `app/app.vue` — 页面外壳与全局样式
- `app/components/ChatWindow.vue` — 聊天界面,只管展示和收集输入
- `app/composables/useChat.ts` — 聊天状态机,**全项目唯一允许解析 SSE 协议的地方**
- `server/api/chat.post.ts` — SSE 网关:校验入参、调 GLM 的 **Anthropic 兼容端点**、流式转发;**密钥只在这里读取**
- `.env` — GLM_API_KEY 等,永不进仓库

## 常用命令

- `pnpm dev` — 开发服务器,默认 http://localhost:3000
- `pnpm build` — 生产构建(结构性改动后跑一次,确认能过)

## 硬性边界(每次任务都必须遵守)

- 密钥只从 `process.env` 读取,任何密钥、Bearer token 不得出现在 `app/` 目录或前端请求里
- SSE 解析、fetch 流式读取只写在 `useChat.ts`;组件要数据只用它暴露的接口
- 不改 `.nuxt/`、`node_modules/`、`pnpm-lock.yaml`(除非明确要求升级依赖)
- 引入新依赖前先说明理由,能用手写实现的优先手写(这是学习项目)
- 流式相关改动必须真实跑过 `pnpm dev` 验证,类型检查通过不等于功能正确

## 完成的定义

1. `pnpm dev` 启动无报错
2. 涉及的路径手动验证过(页面交互或 `curl` 验证 `/api/chat`)
3. Diff 没有超出任务范围

## 路线图(顺序即优先级,做新能力前先更新这里)

### 功能路线
- [x] SSE 流式渲染 + 中断(AbortController)+ reasoning 思考段折叠展示
- [x] 会话持久化(2026-08-23):type-first 作业①,契约在 `app/types/session.ts`(原稿与定稿的对照在 git 历史);实现 = `app/utils/sessionStore.ts`(读写 + unknown 类型守卫 + 版本检查)+ useChat 挂 onMounted 恢复、每轮流式结束落盘、reset 清空;localStorage 起步,浏览器实测通过(恢复/无水合警告/清空)。数据库明确不学
- [ ] **runtimeConfig 迁移 ← 当前**:process.env → useRuntimeConfig + NUXT_ 环境变量约定
- [ ] Markdown 渲染(优先手写最小解析,不够再引 markdown-it)
- [ ] Tool Calling 结果的卡片式呈现(差异化核心)
- [ ] 多轮上下文裁剪策略(超出窗口时怎么裁、裁多少)

### Nuxt 概念清单(第一次用,碰到就讲透,掌握打勾)
- [x] app/ 目录结构 + components/composables 自动导入
- [x] server/api 服务端路由 + Nitro(defineEventHandler / createError / 返回原生 Response)
- [x] pages/ 路由与 layouts 布局(2026-08-23:app.vue 拆为双出口 + default 壳 + index 页,行为零变化,已验证)
- [x] SSR 端别判断 + 水合时序(2026-08-23:持久化恢复为何放 onMounted;`import.meta.server` 判断运行端;utils/ 自动导入)
- [ ] useFetch / useAsyncData(Nuxt 数据层,和裸 fetch 的本质区别)
- [ ] runtimeConfig(比 process.env 更 Nuxt 的配置注入方式)
- [ ] middleware / plugins / useHead
