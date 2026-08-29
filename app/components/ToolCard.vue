<script setup lang="ts">
// 单张工具调用卡片:参数流入 → 执行 → 结果 的全生命周期可视化。
// 数据与状态机定义在 useChat.ts 的 ToolCall;本组件只管展示,不执行任何逻辑
import type { ToolCall } from '~/composables/useChat'

const props = defineProps<{
  call: ToolCall
  /** 所属消息是否流式进行中:进行中的卡片自动展开,结束后自动收起 */
  live: boolean
}>()

// 索引取型 ToolCall['status']:状态机将来加状态时这里漏写一项,编译期就报错 ——
// 和 sessionStore 里 StoredMessage['toolCalls'] 同一个手法
const STATUS_TEXT: Record<ToolCall['status'], string> = {
  receiving: '接收参数中…',
  running: '执行中…',
  done: '已完成',
  failed: '执行失败',
}

// 进行中自动展开(能看到"正在发生什么"),结束收起(正文已含结论,卡片留作可展开的存档)。
// 交互心智模型和 reasoning 折叠一致:过程性的东西展开看,定稿的东西收起来
const open = computed(
  () =>
    props.live &&
    (props.call.status === 'receiving' || props.call.status === 'running'),
)
</script>

<template>
  <details class="tool-card" :open="open">
    <summary>
      <span class="dot" :class="call.status"></span>
      <span class="tname">{{ call.name }}</span>
      <span class="tstatus" :class="call.status">{{ STATUS_TEXT[call.status] }}</span>
    </summary>

    <div class="tbody">
      <div class="row">
        <span class="label">参数</span>
        <!-- input 在工具块收尾才存在(分片攒齐后一次 JSON.parse);流入中给占位说明 -->
        <pre v-if="call.input !== undefined" class="code">{{
          JSON.stringify(call.input, null, 2)
        }}</pre>
        <span v-else class="waiting">模型正在流式输出参数分片…</span>
      </div>

      <div v-if="call.result !== undefined" class="row">
        <span class="label">{{ call.status === 'failed' ? '错误' : '结果' }}</span>
        <pre class="code" :class="{ 'code-err': call.status === 'failed' }">{{
          call.result
        }}</pre>
      </div>
    </div>
  </details>
</template>

<style scoped>
/* 和白底正文气泡区分:卡片自带边框底色,像"系统事件"不像"说话" */
.tool-card {
  border: 1px solid #d4e2fc;
  border-radius: 8px;
  background: #f7faff;
  font-size: 12px;
  margin-bottom: 4px;
  max-width: 100%;
}
.tool-card summary {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 10px;
  cursor: pointer;
  user-select: none;
  list-style: none;
}
.tool-card summary::-webkit-details-marker {
  display: none;
}
/* 自绘展开箭头:details 原生三角各浏览器不一致,藏掉自己画 */
.tool-card summary::before {
  content: '▸';
  color: #86909c;
  transition: transform 0.15s;
}
.tool-card[open] summary::before {
  transform: rotate(90deg);
}

/* 状态点:蓝=进行中(脉动)绿=完成 红=失败 —— 颜色即状态,文字只是注释 */
.dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex: none;
}
.dot.receiving,
.dot.running {
  background: #3370ff;
  animation: pulse 1s ease-in-out infinite;
}
.dot.done {
  background: #00b42a;
}
.dot.failed {
  background: #f53f3f;
}
@keyframes pulse {
  50% {
    opacity: 0.3;
  }
}

.tname {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  color: #1f2329;
}
.tstatus {
  color: #86909c;
  margin-left: auto;
}
.tstatus.failed {
  color: #f53f3f;
}

.tbody {
  padding: 0 10px 8px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.row {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.label {
  color: #86909c;
}
.code {
  margin: 0;
  padding: 6px 8px;
  background: #eef3fe;
  border-radius: 6px;
  white-space: pre-wrap;
  word-break: break-word;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  line-height: 1.5;
}
.code-err {
  background: #feece8;
  color: #cb272d;
}
.waiting {
  color: #86909c;
}
</style>
