<script setup lang="ts">
// 只负责展示和收集输入,所有协议/网络逻辑都在 useChat 里(CLAUDE.md 硬性边界)
const { messages, streaming, send, stop, reset, trimmedCount } = useChat()

// ──【正式版 B】useFetch:Nuxt 数据层(和被替换的对照版 A 的差异见实现记录文档)──
// ① setup 顶层调用(不是 onMounted)→ SSR 期服务端就把数据取好,HTML 直出
// ② 服务端取数不走 HTTP:Nitro 直接调 status.get.ts 的 handler
// ③ 数据随 payload 序列化进 HTML → 客户端水合直接复用,不再发 /api/status 请求
// ④ data 类型从 server handler 的返回自动推断 —— 端点改字段,这里编译期就红
const { data: status } = await useFetch('/api/status')
const statusText = computed(() => {
  const s = status.value
  if (!s) return ''
  return `${s.model} · ${s.provider} · 上下文 ${s.contextBudget} tok · 工具 ${s.tools.join(', ')}`
})

const draft = ref('')
const listRef = ref<HTMLElement | null>(null)

async function handleSend() {
  const text = draft.value
  if (!text.trim() || streaming.value) return
  draft.value = ''
  await send(text)
}

// 新消息或流式追加时滚动条贴底。用 deep watch 最简单;
// 数据量大时可优化成只 watch 最后一条的长度,这里规模小不值得
watch(
  messages,
  async () => {
    await nextTick()
    listRef.value?.scrollTo({ top: listRef.value.scrollHeight })
  },
  { deep: true },
)
</script>

<template>
  <div class="chat">
    <header class="chat-header">
      <div>
        <h1>chipRunner</h1>
        <span class="hint">GLM 流式对话 · Enter 发送,Shift + Enter 换行</span>
        <p v-if="statusText" class="status-line">{{ statusText }}</p>
      </div>
      <button v-if="messages.length" class="ghost-btn" @click="reset">清空</button>
    </header>

    <div ref="listRef" class="chat-list">
      <p v-if="!messages.length" class="empty">
        发一条消息试试。重点观察:回复是一小段一小段「流」出来的,不是一次性出现 —— 这就是 SSE。
        如果模型先输出灰色思考段,那就是 reasoning_content,和正文走的是两个字段。
      </p>

      <!-- 裁剪可视化:上下文超预算时,告诉用户"更早的历史没随请求发送"。
           注意措辞:本地记录还在(刷新仍能恢复),只是本轮请求不带它们 -->
      <p v-if="trimmedCount > 0" class="trimmed-hint">
        ⋯ 上下文超出预算,最早的 {{ trimmedCount }} 条消息本轮未随请求发送(记录仍在,仅省略)
      </p>

      <div v-for="(m, i) in messages" :key="i" class="msg" :class="m.role">
        <details
          v-if="m.reasoning"
          class="reasoning"
          :open="streaming && i === messages.length - 1"
        >
          <summary>思考过程</summary>
          <pre>{{ m.reasoning }}</pre>
        </details>
        <!-- 工具卡片:时序上夹在思考与正文之间(模型先想、再调工具、最后写总结)。
             ToolCard 自动导入(components/ 约定),只消费 ToolCall 数据不执行任何逻辑 -->
        <ToolCard
          v-for="call in m.toolCalls ?? []"
          :key="call.id"
          :call="call"
          :live="streaming && i === messages.length - 1"
        />
        <div class="bubble">
          <!-- 用户消息保持纯文本插值:{{ }} 自动做 HTML 转义,天然免疫 XSS -->
          <pre v-if="m.role === 'user'" class="content">{{ m.content }}</pre>
          <!-- 助手消息渲染 Markdown:renderMarkdown 的输出只含白名单标签,可安全进 v-html -->
          <div
            v-else
            class="md"
            v-html="m.content
              ? renderMarkdown(m.content)
              : streaming && i === messages.length - 1
                ? '…'
                : ''"
          ></div>
          <p v-if="m.error" class="error">{{ m.error }}</p>
        </div>
      </div>
    </div>

    <footer class="chat-input">
      <textarea
        v-model="draft"
        rows="2"
        placeholder="输入消息…"
        :disabled="streaming"
        @keydown.enter.exact.prevent="handleSend"
      />
      <button v-if="streaming" class="stop-btn" @click="stop">停止</button>
      <button v-else class="send-btn" :disabled="!draft.trim()" @click="handleSend">发送</button>
    </footer>
  </div>
</template>

<style scoped>
.chat {
  display: flex;
  flex-direction: column;
  height: 100%;
  max-width: 760px;
  margin: 0 auto;
  padding: 16px;
  gap: 12px;
}

.chat-header {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  padding-bottom: 8px;
  border-bottom: 1px solid #e4e7ec;
}
.chat-header h1 {
  font-size: 18px;
}
.hint {
  font-size: 12px;
  color: #86909c;
}
.status-line {
  margin-top: 4px;
  font-size: 11px;
  color: #86909c;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}
.ghost-btn {
  border: none;
  background: none;
  color: #86909c;
  cursor: pointer;
  font-size: 13px;
}
.ghost-btn:hover {
  color: #1f2329;
}

.chat-list {
  flex: 1;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.empty {
  margin: auto;
  max-width: 420px;
  color: #86909c;
  font-size: 13px;
  line-height: 1.8;
  text-align: center;
}
.trimmed-hint {
  font-size: 12px;
  color: #86909c;
  text-align: center;
  padding: 4px 8px;
  border: 1px dashed #e4e7ec;
  border-radius: 6px;
}

.msg {
  display: flex;
  flex-direction: column;
  max-width: 85%;
}
.msg.user {
  align-self: flex-end;
}
.msg.assistant {
  align-self: flex-start;
}

.bubble {
  border-radius: 10px;
  padding: 10px 14px;
  font-size: 14px;
  line-height: 1.7;
}
.msg.user .bubble {
  background: #3370ff;
  color: #fff;
}
.msg.assistant .bubble {
  background: #fff;
  border: 1px solid #e4e7ec;
}
.content {
  white-space: pre-wrap;
  word-break: break-word;
  font-family: inherit;
  margin: 0;
}

/* ---- Markdown 内容(助手消息) ----
   坑:v-html 塞进来的节点没经过模板编译,不带 scoped 属性,
   直接写 .md code 选不中,必须 :deep() 穿透 —— scoped CSS 与 v-html 的经典冲突 */
.md {
  word-break: break-word;
}
.md :deep(p) {
  margin: 0 0 8px;
}
.md :deep(:last-child) {
  margin-bottom: 0;
}
.md :deep(h1),
.md :deep(h2),
.md :deep(h3),
.md :deep(h4),
.md :deep(h5),
.md :deep(h6) {
  margin: 10px 0 6px;
  line-height: 1.4;
}
.md :deep(h1) {
  font-size: 18px;
}
.md :deep(h2) {
  font-size: 17px;
}
.md :deep(h3) {
  font-size: 16px;
}
.md :deep(h4),
.md :deep(h5),
.md :deep(h6) {
  font-size: 15px;
}
.md :deep(ul),
.md :deep(ol) {
  margin: 0 0 8px;
  padding-left: 1.3em;
}
.md :deep(li) {
  margin: 2px 0;
}
/* 行内代码:气泡里的浅灰小药丸 */
.md :deep(code) {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 13px;
  background: #f2f3f5;
  border-radius: 4px;
  padding: 1px 5px;
}
/* 代码块:整块浅灰,横向滚动,不换行(代码换行会把缩进结构毁掉) */
.md :deep(.md-code) {
  background: #f2f3f5;
  border-radius: 8px;
  padding: 10px 12px;
  margin: 0 0 8px;
  overflow-x: auto;
}
.md :deep(.md-code code) {
  background: none;
  padding: 0;
  font-size: 13px;
  line-height: 1.6;
}
.md :deep(a) {
  color: #3370ff;
}
.error {
  margin-top: 6px;
  font-size: 12px;
  color: #f53f3f;
}

.reasoning {
  font-size: 12px;
  color: #86909c;
  margin-bottom: 4px;
}
.reasoning summary {
  cursor: pointer;
  user-select: none;
}
.reasoning pre {
  margin: 6px 0;
  padding: 8px 10px;
  background: #f2f3f5;
  border-radius: 6px;
  white-space: pre-wrap;
  word-break: break-word;
  font-family: inherit;
  line-height: 1.6;
}

.chat-input {
  display: flex;
  gap: 8px;
  align-items: flex-end;
}
.chat-input textarea {
  flex: 1;
  resize: none;
  border: 1px solid #e4e7ec;
  border-radius: 8px;
  padding: 10px 12px;
  font-size: 14px;
  font-family: inherit;
  line-height: 1.5;
  outline: none;
}
.chat-input textarea:focus {
  border-color: #3370ff;
}
.send-btn,
.stop-btn {
  border: none;
  border-radius: 8px;
  padding: 10px 18px;
  font-size: 14px;
  cursor: pointer;
}
.send-btn {
  background: #3370ff;
  color: #fff;
}
.send-btn:disabled {
  background: #94bfff;
  cursor: not-allowed;
}
.stop-btn {
  background: #f2f3f5;
  color: #1f2329;
  border: 1px solid #e4e7ec;
}
</style>
