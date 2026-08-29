<script setup lang="ts">
// /about:文件路由二实战 —— pages/about.vue 自动成为 /about,零路由表配置。
// 关于页承载的三个新概念都在这验证:壳共享导航(default.vue)指过来、nav.global 记录导航、useHead 换标题
useHead({ title: '关于 · chipRunner' })
</script>

<template>
  <div class="about">
    <h1>chipRunner</h1>
    <p class="lead">
      个人学习项目:亲手打通「模型 → SSE 流式 → 前端渲染」完整链路。
      衡量标准不是功能数量,而是每个机制都验证过一遍。
    </p>

    <h2>技术栈</h2>
    <ul>
      <li>Nuxt 4(app/ 前端根 + Nitro server/)+ Vue 3 + TypeScript</li>
      <li>GLM 的 Anthropic 兼容端点,SSE 流式全链路手写(未用 SDK)</li>
      <li>手写 Markdown 解析器(白名单防 XSS)、localStorage 会话持久化</li>
    </ul>

    <h2>已完成的机制(7 项)</h2>
    <ol>
      <li>SSE 流式渲染 + 中断 + reasoning 折叠</li>
      <li>会话持久化(类型契约 + 版本迁移)</li>
      <li>runtimeConfig 配置注入(密钥锁服务端)</li>
      <li>pages 路由 + layouts 布局</li>
      <li>Markdown 渲染 + XSS 防御</li>
      <li>Tool Calling(agent loop + 四态工具卡片)</li>
      <li>多轮上下文裁剪(工具对不撕裂)</li>
    </ol>

    <h2>学习档案</h2>
    <p>
      完整文档在仓库 docs/ 目录:学习地图(索引)、项目全景梳理(整个项目怎么跑)、
      各功能实现记录(设计决策 + 验证过程)。
    </p>
  </div>
</template>

<style scoped>
.about {
  max-width: 640px;
  margin: 0 auto;
  padding: 24px 16px;
  background: #fff;
  border: 1px solid #e4e7ec;
  border-radius: 12px;
  overflow-y: auto;
}
.about h1 {
  font-size: 20px;
  margin-bottom: 8px;
}
.lead {
  color: #4e5969;
  line-height: 1.7;
  margin-bottom: 16px;
}
.about h2 {
  font-size: 15px;
  margin: 18px 0 8px;
}
.about ul,
.about ol {
  padding-left: 1.3em;
  color: #4e5969;
  line-height: 1.9;
  font-size: 14px;
}
</style>
