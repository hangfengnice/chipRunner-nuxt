// 路由中间件:页面导航的守卫/钩子,每次导航(含 SSR 首次进入)都会执行。
// 文件名带 .global = 自动应用到所有路由;命名中间件(不带 .global)则要页面
// 在 definePageMeta({ middleware: 'xxx' }) 里点名才生效 —— 两种注册方式对应
// 「所有页面都要」和「个别页面要」。
// 不 return = 放行;return navigateTo('/x') = 拦截改道(鉴权跳登录页就是它)。
//
// 坑(实测踩的):① 目录 —— Nuxt 4 的 srcDir 是 app/,中间件要在 app/middleware/,
// 建在项目根框架不认(那是 Nuxt 2/3 的位置);② 辅助函数名是 defineNuxtRouteMiddleware
// (带 Nuxt),少写就是运行时 ReferenceError。
//
// 本项目没有鉴权需求,导航日志是它诚实的最小用法:dev 里直观看到「每次导航都过这里」

export default defineNuxtRouteMiddleware((to) => {
  console.log(`[nav] → ${to.fullPath}`)
})
