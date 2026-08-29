# middleware / plugins 实现记录

> 2026-08-29,Nuxt 概念清单收官(9/9)。三个「横切」机制各找一个真实载体,不为打勾写废代码。
> 姊妹篇:[ToolCalling实现记录](./ToolCalling实现记录.md)、[上下文裁剪实现记录](./上下文裁剪实现记录.md)、[状态面板实现记录](./状态面板实现记录.md)。

---

## 背景:三个概念到底是什么

一次页面请求的完整时序,谁先谁后一目了然:

```
浏览器 GET /about
  └→ Nitro
      ├─ ① server/middleware/ —— 每个请求先于路由执行(日志/鉴权),不返回 = 放行
      ├─ ② plugins(SSR 端)—— 应用启动,早于任何组件
      ├─ ③ route middleware —— 导航守卫(SSR 首航)
      ├─ ④ 页面渲染
  ←─ HTML
  └→ 浏览器水合:plugins 再跑一次(客户端)③ 也再执行一次
      └─ 后续点击导航:只有 ③ 触发
```

## 实装(每个都找真实用途)

| 文件 | 机制 | 真实用途 |
|---|---|---|
| `server/middleware/log.ts` | server middleware | API 访问日志(方法/路径/状态/耗时),dev 排障工具 |
| `app/middleware/nav.global.ts` | route middleware | 导航日志;`.global` 自动应用所有路由 |
| `app/plugins/boot.ts` | plugin | 双端启动时机演示;诚实注释:何时才真需要 plugin |
| `app/pages/about.vue` | (载体) | 关于页:文件路由二实战 |
| `app/layouts/default.vue` | (载体) | 壳加共享导航(NuxtLink)—— 共享 UI 是布局的本职 |

**plugins 的诚实结论**:本项目没有第三方库要初始化、没有全局指令、没有 provide 需求
—— boot.ts 的价值就是那两行日志。真需要 plugin 的时机:接地图/监控/i18n SDK、
注册 v-focus 类全局指令、nuxtApp.provide 注入工具。记下「何时需要」比硬造用途更算掌握。

## 踩坑实录(本轮的两个真坑)

### 坑①:Nuxt 4 的目录位置

route middleware 和 plugins 建在了**项目根**(`/middleware/`、`/plugins/`)——
框架完全不认(静默,没有报错),日志一条不出。

根因:**Nuxt 4 的 srcDir 是 `app/`**,route middleware 在 `app/middleware/`、
plugins 在 `app/plugins/`;项目根的那两个位置是 Nuxt 2/3 的遗产。
对比:server/middleware 在 server/ 下(服务端构建),shared/ 在根 ——
**每个目录属于哪端构建,位置就跟着哪端**。

### 坑②:函数名

`defineRouteMiddleware` ✗ → `defineNuxtRouteMiddleware` ✓(带 Nuxt)。
写漏的下场不是编译错(自动导入名不存在),而是**运行时 ReferenceError** ——
目录修对后立刻在终端看到,这正是「实测验证」的价值。

## 两个顺带的发现(比坑更值钱)

**① SSR console 转发**:服务端的 console.log 会出现在浏览器 console,且带 `ssr:`
前缀 —— 双端日志一屏对照。验证时看到:

```
[ssr] [plugin] SSR 端 启动     ← 服务端打的
[ssr] [nav] → /about
[plugin] 客户端 启动           ← 浏览器自己打的
[nav] → /about
```

**② 水合时中间件再执行一次**:③ 在 SSR 首航和客户端水合各跑一遍(双端一致性)。
这解释了为什么 route middleware 里别放有副作用的操作(如打点)—— 默认会双跑,
要防重入。

**③ res 'finish' 与流式耗时**:API 日志的耗时挂在 `event.node.res.on('finish')`
上,它在响应发完才触发 —— 所以 POST /api/chat 记到的 4842ms 是**整个流式周期**,
不是模型首字延迟。看日志时别误读。

## 验证清单

| 验证项 | 方式 | 结果 |
|---|---|---|
| API 日志中间件 | curl /api/status,看终端 | ✅ `[api] GET /api/status → 200 2ms` |
| 页面请求不记日志 | curl /about | ✅ 无 [api] 行(只记 /api/*) |
| about 页 SSR | curl 标题 | ✅ 关于 · chipRunner |
| SSR 端 plugin/nav | dev 终端 | ✅ 两行,时序符合预期图 |
| 客户端 plugin/nav | 浏览器 console(preserved) | ✅ 含 ssr: 前缀转发 + 本地各一行 |
| SPA 导航 | 点 NuxtLink | ✅ 无整页刷新,标题/历史保留 |
| 聊天回归 | 发消息 | ✅ `[api] POST /api/chat → 200 4842ms`(流式全程) |

## 状态

**Nuxt 概念清单 9/9 全清**。功能路线 7/7。下一站(用户已定):真实天气 API
(get_weather 换真源,running 态真实可见)。
