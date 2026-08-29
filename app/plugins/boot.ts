// Nuxt 插件:应用启动时执行一次 —— 注意是两次,SSR 端和客户端各一次,早于任何组件。
// console 会证明这一点:dev 终端一行(SSR)、浏览器 console 一行(客户端)。
//
// 诚实记录:本项目的真实需求其实没有(没有第三方库要初始化、没有全局指令要注册、
// 没有 provide 要注入)—— 这个文件是概念的最小样本,它的价值就是那两行日志。
// 什么时候才真的需要 plugin:接地图/监控/i18n 等 SDK、注册全局指令(v-focus 之类)、
// 往所有组件注入工具(nuxtApp.provide)的时候。

export default defineNuxtPlugin(() => {
  console.log(`[plugin] ${import.meta.server ? 'SSR 端' : '客户端'} 启动`)
})
