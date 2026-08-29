<!-- 默认布局:页面没在 definePageMeta 里声明 layout 时,自动套这个壳。
     职责 = 所有页面共享的外框:共享导航 + 内容出口(<slot />)。
     导航放这里而不是 ChatWindow:它是「所有页面的东西」,放组件里 About 页就用不上 ——
     这正是布局和组件的分界。
     以后要"整页换壳"(比如全屏页),再加 layouts/bare.vue + 页面声明,这里不动 -->

<script setup lang="ts">
// NuxtLink:文件路由的导航组件(自动导入),渲染成 <a> 但走 SPA 导航,不整页刷新;
// 自动携带 router-link-active 类,当前页高亮靠它
</script>

<template>
  <div class="shell">
    <nav class="topnav">
      <NuxtLink to="/">对话</NuxtLink>
      <NuxtLink to="/about">关于</NuxtLink>
    </nav>
    <!-- 高度链更新:shell 从单容器变 flex 列,内容区 min-height:0 保证
         内部 height:100% / flex:1 的滚动结构继续成立 -->
    <div class="shell-body">
      <slot />
    </div>
  </div>
</template>

<style scoped>
.shell {
  height: 100%;
  display: flex;
  flex-direction: column;
}
.topnav {
  flex: none;
  display: flex;
  gap: 16px;
  padding: 8px 16px;
  background: #fff;
  border-bottom: 1px solid #e4e7ec;
  font-size: 13px;
}
.topnav a {
  color: #86909c;
  text-decoration: none;
}
.topnav a:hover {
  color: #1f2329;
}
/* 当前页高亮:NuxtLink 自动加的 router-link-active 类,零 JS */
.topnav a.router-link-active {
  color: #3370ff;
  font-weight: 600;
}
.shell-body {
  flex: 1;
  min-height: 0; /* flex 子项默认 min-height:auto 会撑破容器,清零才能让内部滚动生效 */
}
</style>
