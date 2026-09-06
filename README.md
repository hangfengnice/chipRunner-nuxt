# chipRunner — AI 流式对话学习项目

个人学习主项目:用 Nuxt 4 + Vue 3 + TypeScript 亲手打通「模型 → SSE 流式 → 前端渲染」完整链路。
衡量标准不是功能数量,而是**每个机制都验证过一遍** —— 全部功能见下方清单,每项都有实测记录(见 `docs/`)。

## 快速开始

```bash
pnpm install
cp .env.example .env   # 然后编辑 .env,填入 NUXT_GLM_API_KEY(其余有默认值)
pnpm dev               # http://localhost:3000
```

密钥在 [open.bigmodel.cn](https://open.bigmodel.cn) 申请;只放 `.env`(已被 git 忽略),
经 Nuxt runtimeConfig 注入,只在 `server/` 读取 —— 前端代码和浏览器里永远搜不到它。

## 它能做什么

- **SSE 流式对话**:回复逐字打出,可中断(AbortController),思考段(reasoning)折叠展示
- **Markdown 渲染**:手写两遍解析器(块级/行内),白名单防 XSS
- **Tool Calling**:模型会调用工具(agent loop,上限 5 圈),工具卡片四态展示
  (接收参数中 → 执行中 → 完成/失败)
- **真实天气工具**:`get_weather` 走 open-meteo(免费无 key),浏览器直连,全球城市可查,
  查不到的城市会走失败路径(is_error 回传,模型优雅降级)
- **多会话管理**:侧栏切换/新建/删除,标题从首条消息自动派生;持久化契约 v3
  (多会话容器 + 活跃指针),旧版单会话数据读取时自动迁移
- **多轮上下文裁剪**:近似 token 估算,超预算保留最长后缀,工具调用对永不撕裂
- **状态面板**:useFetch SSR 直出(模型/预算/工具清单),客户端零二次请求
- **限流护栏**:每 IP 滑动窗口(默认 20 次/分钟),超限 429 带中文提示

## 目录结构

```
app/                    前端源码根(Nuxt 4 srcDir)
├── components/         ChatWindow(聊天 UI)、ToolCard(工具卡片)
├── composables/useChat.ts   聊天状态机 + agent loop(SSE 解析全项目唯一处)
├── utils/              markdown.ts / sessionStore.ts / tools.ts / contextTrim.ts
├── types/session.ts    持久化类型契约
├── pages/  layouts/    路由与布局(/ 对话、/about 关于)
├── middleware/ plugins/  路由中间件、启动插件
server/
├── api/                chat.post.ts(SSE 网关,密钥唯一读取点)、status.get.ts
└── middleware/         log.ts(访问日志)、rateLimit.ts(/api/chat 限流,超限 429)
shared/toolDefs.ts      工具声明(前后端共享)
deploy.sh + deploy/     一键部署到 ECS:pm2 清单 + nginx 反代配置
docs/                   学习地图 + 全景梳理 + 6 份实现记录 + 部署指南
```

## 文档(建议阅读顺序)

| 顺序 | 文档 | 给谁看 |
|---|---|---|
| ① | [docs/项目全景梳理.md](docs/项目全景梳理.md) | 想理解"整个项目怎么跑起来"的人 —— 从一条消息的完整旅程讲起 |
| ② | [docs/learning-map.md](docs/learning-map.md) | 想知道"学到哪了/每个知识点的复习锚点"的人(索引) |
| ③ | `docs/*实现记录.md`(6 份) | 要改某个功能的人 —— **改前先读它的实现记录**(设计决策/代码讲解/验证过程) |
| ④ | [docs/部署指南.md](docs/部署指南.md) | 要把项目发到公网的人 |

## 常用命令

```bash
pnpm dev       # 开发服务器
pnpm build     # 生产构建(产物 .output/,免安装独立 Node 服务器)
pnpm preview   # 预览生产构建
./deploy.sh    # 一键部署到阿里云 ECS(幂等):build → rsync → pm2 → nginx → 健康检查
```

生产模式注意:**不读 `.env`**(那是 dev 的便利),环境变量要显式注入:
`PORT=4000 NUXT_GLM_API_KEY=xxx node .output/server/index.mjs`,详见部署指南。

## 部署

**已上线(2026-09-06)**:<http://112.124.38.17/chat/> —— 阿里云 ECS + pm2 常驻 +
nginx 路径分流(与 tracking-ui 共用 80 端口),SSE 反代关缓冲、限流按真实 IP 计数。
完整实录(含 8 个坑)与环境变量清单见 [docs/部署指南.md](docs/部署指南.md);
Vercel / Zeabur 备选路线也在里面。公网开放 = API key 替访问者付费,已有限流护栏
(每 IP 20 次/分钟),建议配 GLM 额度告警。
