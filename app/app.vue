<template>
  <div>
    <NuxtRouteAnnouncer />
    <NuxtLayout>
      <NuxtPage />
    </NuxtLayout>
  </div>
</template>

<style>
/* 拆分后 app.vue 只剩"总入口"职责,两个出口缺一不可:
   NuxtLayout = 布局出口(装 layouts/default.vue 的壳)
   NuxtPage   = 页面出口(装 pages/ 里匹配到的页面)
   项目里一旦存在 pages/ 目录,这里没有 NuxtPage 页面就渲染不出来 —— 这是文件路由的开关
   全局样式留在入口:重置和底色是"应用级"的,不属于某个布局 */
* {
  box-sizing: border-box;
  margin: 0;
  padding: 0;
}
html,
body,
#__nuxt {
  height: 100%;
}
body {
  font-family:
    -apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', 'Hiragino Sans GB',
    'Microsoft YaHei', sans-serif;
  background: #f5f6f8;
  color: #1f2329;
}
</style>
