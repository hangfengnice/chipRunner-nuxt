<script setup lang="ts">
// 只负责展示和收集输入,所有协议/网络逻辑都在 useChat 里(CLAUDE.md 硬性边界)
const {
  messages,
  streaming,
  send,
  stop,
  trimmedCount,
  sessions,
  activeId,
  switchSession,
  newSession,
  deleteSession,
} = useChat()

// 会话列表展示序:最近更新的在最前。ISO 8601 字典序 = 时间序,直接 localeCompare,
// 不用转 Date —— 当初契约选 ISO 字符串就是为这一刻
const sortedSessions = computed(() =>
  [...sessions.value].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
)

// 会话标题:派生数据不落盘(和 reasoning 不持久化同一哲学)——
// 首条 user 消息截断而来,存了反而要维护「标题和内容一致」这条没人遵守的约束
function titleOf(s: { messages: { role: string; content: string }[] }): string {
  const first = s.messages.find((m) => m.role === 'user')
  const text = first?.content.replace(/\s+/g, ' ').trim() ?? ''
  return text ? (text.length > 16 ? text.slice(0, 16) + '…' : text) : '新对话'
}

// 'MM-DD HH:mm',手写两个 pad 就够,不为此引日期库
function timeLabel(iso: string): string {
  const d = new Date(iso)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

// 删除确认:原生 confirm,学习项目不引 UI 库;删除不可恢复,值得一次显式确认
function askDelete(id: string) {
  if (confirm('删除这个会话?本地记录将一并清除,不可恢复。')) deleteSession(id)
}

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
  <div class="chat-window">
    <!-- 会话侧栏:列表 + 新建/删除。只消费 useChat 暴露的数据和动作,不碰持久化 -->
    <aside class="sidebar">
      <button class="new-btn" :disabled="streaming" @click="newSession">＋ 新会话</button>
      <div class="session-list">
        <p v-if="!sortedSessions.length" class="session-empty">还没有历史会话</p>
        <div
          v-for="s in sortedSessions"
          :key="s.id"
          class="session-item"
          :class="{ active: s.id === activeId }"
          role="button"
          @click="switchSession(s.id)"
        >
          <span class="session-title">{{ titleOf(s) }}</span>
          <span class="session-time">{{ timeLabel(s.updatedAt) }}</span>
          <!-- .stop:删除是条目上的独立动作,不能冒泡成「切换到这个会话」 -->
          <button class="session-del" :disabled="streaming" @click.stop="askDelete(s.id)">
            ×
          </button>
        </div>
      </div>
    </aside>

    <div class="chat">
    <header class="chat-header">
      <div>
        <h1>chipRunner</h1>
        <span class="hint">GLM 流式对话 · Enter 发送,Shift + Enter 换行</span>
        <p v-if="statusText" class="status-line">{{ statusText }}</p>
      </div>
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
  </div>
</template>

<style scoped>
/* 双栏外壳:左侧会话栏 + 右侧聊天主区。居中和限宽从 .chat 上移到这里 */
.chat-window {
  display: flex;
  height: 100%;
  max-width: 980px;
  margin: 0 auto;
}

/* ── 会话侧栏 ── */
.sidebar {
  width: 216px;
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px 10px;
  border-right: 1px solid #e4e7ec;
  overflow-y: auto;
}
.new-btn {
  border: 1px dashed #c9cdd4;
  background: none;
  border-radius: 8px;
  padding: 8px;
  font-size: 13px;
  color: #4e5969;
  cursor: pointer;
}
.new-btn:hover:not(:disabled) {
  border-color: #3370ff;
  color: #3370ff;
}
.new-btn:disabled,
.session-del:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}
.session-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.session-empty {
  font-size: 12px;
  color: #86909c;
  text-align: center;
  padding: 12px 0;
}
.session-item {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 8px 28px 8px 10px;
  border-radius: 8px;
  cursor: pointer;
}
.session-item:hover {
  background: #f2f3f5;
}
.session-item.active {
  background: #eef3ff;
}
.session-title {
  font-size: 13px;
  color: #1f2329;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.session-time {
  font-size: 11px;
  color: #86909c;
}
/* 删除按钮平时藏起来,悬停条目才出现 —— 列表保持视觉安静 */
.session-del {
  position: absolute;
  top: 50%;
  right: 6px;
  transform: translateY(-50%);
  width: 18px;
  height: 18px;
  border: none;
  border-radius: 4px;
  background: none;
  color: #86909c;
  font-size: 14px;
  line-height: 1;
  cursor: pointer;
  visibility: hidden;
}
.session-item:hover .session-del {
  visibility: visible;
}
.session-del:hover {
  background: #f53f3f;
  color: #fff;
}

/* ── 聊天主区(原 .chat,限宽职责交给外壳)── */
.chat {
  flex: 1;
  min-width: 0; /* flex 子项默认 min-width:auto,长内容会把布局撑破,这里必须显式放开 */
  display: flex;
  flex-direction: column;
  padding: 16px;
  gap: 12px;
}

/* 窄屏:侧栏从左列变成顶部横条,条目横向滚动 —— 手机上不占半屏 */
@media (max-width: 700px) {
  .chat-window {
    flex-direction: column;
  }
  .sidebar {
    width: auto;
    flex-direction: row;
    align-items: center;
    gap: 8px;
    padding: 10px 12px;
    border-right: none;
    border-bottom: 1px solid #e4e7ec;
    overflow-y: hidden;
    overflow-x: auto;
  }
  .new-btn {
    flex-shrink: 0;
    padding: 6px 10px;
  }
  .session-list {
    flex-direction: row;
    gap: 6px;
  }
  .session-item {
    flex-shrink: 0;
    padding: 6px 24px 6px 10px;
  }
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
