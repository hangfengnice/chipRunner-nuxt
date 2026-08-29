<script setup lang="ts">
// 首页 = 根路由 "/"。文件即路由:pages/index.vue → /,
// 以后加 pages/history.vue 自动变成 /history,全程不碰路由表

// useHead:页面级 meta 管理(Nuxt 概念清单)。放页面而不是 app.vue:
// 以后每个页面该有自己的标题,标题是页面的属性不是应用的
useHead({ title: 'chipRunner · GLM 流式对话' })
</script>

<template>
  <ChatWindow />
</template>
