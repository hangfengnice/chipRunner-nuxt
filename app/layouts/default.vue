<!-- 默认布局:页面没在 definePageMeta 里声明 layout 时,自动套这个壳。
     职责 = 所有页面共享的外框;页面内容通过 <slot /> 落进来。
     以后要"整页换壳"(比如给全屏页做 bare 布局),再加 layouts/bare.vue + 页面声明,这里不动 -->
<template>
  <div class="shell">
    <slot />
  </div>
</template>

<style scoped>
/* 每个页面共用的容器。高度链条三段:
   html/body/#__nuxt(app.vue 全局样式)→ .shell(这里)→ .chat(ChatWindow)
   断了任何一段,内部 height: 100% 都会塌 */
.shell {
  height: 100%;
}
</style>
