<template>
  <div class="shell">
    <NuxtRouteAnnouncer />
    <ChatWindow />
  </div>
</template>

<style>
/* 全局样式:页面外壳只管重置和底色,组件样式都在各自 scoped 里 */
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
.shell {
  height: 100%;
}
</style>
