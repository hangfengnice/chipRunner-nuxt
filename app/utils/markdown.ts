// 手写最小 Markdown → HTML 渲染器。刻意不引 markdown-it(学习项目 + 分界判断见文件尾)。
//
// 结构 = 所有 Markdown 引擎的骨架,两遍解析:
//   第一遍【块级】按行扫:识别 围栏代码块 / 标题 / 列表 / 段落,产出块级标签
//   第二遍【行内】块内的文本再做 加粗 / 行内代码 / 链接 替换
// 为什么代码块必须在第一遍整体摘出:里面的 #、-、** 都是「数据」不是「语法」,
// 一旦流进行内那遍就会被当成 Markdown 吃掉。
//
// 安全模型(白名单,by construction):
//   所有原文先整体 HTML 转义(& < > " ' 全变实体),之后只往输出里塞
//   本文件自己构造的标签。用户/模型输出的任何 <script>、<img onerror=…>
//   在转义那一步就成了纯文本 —— 输出里不可能出现我们没亲手写的标签,
//   所以 v-html 直接用是安全的,不需要再挂一层消毒器。
//   (反面是黑名单过滤:「把危险的标签删掉」——你永远列不全,漏一个就翻车)

const ESCAPE_MAP: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (ch) => ESCAPE_MAP[ch]!)
}

/**
 * 行内解析:先转义,再做三种替换。
 * 顺序有讲究:行内代码最先「摘出去」用占位符顶替(防止代码里的 ** [ ] 被后续
 * 规则误伤),加粗和链接跑完后再放回来 —— 占位符防规则污染,解析器常用手法。
 */
function renderInline(text: string): string {
  let out = escapeHtml(text)

  // \u0000(空字符)正常文本里不会出现,当占位符边界最安全;
  // 源码里写显式转义而不是埋真实空字符 —— 看不见的代码是不可控的代码
  const codes: string[] = []
  out = out.replace(/`([^`\n]+)`/g, (_, code: string) => {
    codes.push(code)
    return `\u0000${codes.length - 1}\u0000`
  })

  out = out.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')

  // 链接:URL 只放行 http/https 白名单 —— javascript:alert(1) 这种协议在这里被挡掉。
  // 文本已整体转义过,URL 里的 " 已是 &quot;,属性值逃不出去
  out = out.replace(
    /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,
    '<a href="$2" target="_blank" rel="noopener">$1</a>',
  )

  // 行内代码放回:内容在最开头就转义过了,不再二次处理
  out = out.replace(/\u0000(\d+)\u0000/g, (_, i: string) => `<code>${codes[Number(i)]}</code>`)
  return out
}

/** 这行是否是「新块」的开始(围栏/标题/列表)—— 段落收集撞到它就停 */
function isBlockBoundary(line: string): boolean {
  return (
    line.startsWith('```') ||
    /^#{1,6}\s/.test(line) ||
    /^([-*]|\d+\.)\s+/.test(line)
  )
}

/**
 * 入口:Markdown 源文本 → HTML 字符串。
 * 流式宽容:任意时刻收到的都是「半截 Markdown」——
 * 围栏没闭合 → 剩余全部当代码块;** 没闭合 → 原样显示字面量。都不崩。
 */
export function renderMarkdown(src: string): string {
  const lines = src.split('\n')
  const html: string[] = []
  let i = 0

  while (i < lines.length) {
    const line = lines[i].trim()

    if (!line) {
      i++ // 空行 = 块分隔符
      continue
    }

    // ── 围栏代码块:``` 开,下一个 ``` 闭;没等到闭合就到结尾 → 剩下的全当代码
    if (line.startsWith('```')) {
      const buf: string[] = []
      i++
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        buf.push(lines[i])
        i++
      }
      i++ // 跳过闭合围栏(或直接越界,循环条件兜底)
      // 内容只转义、绝不行内解析 —— 代码就是代码
      html.push(`<pre class="md-code"><code>${escapeHtml(buf.join('\n'))}</code></pre>`)
      continue
    }

    // ── 标题:# ~ ######(CommonMark 要求 # 后有空格)
    const h = line.match(/^(#{1,6})\s+(.*)$/)
    if (h) {
      const level = h[1].length
      html.push(`<h${level}>${renderInline(h[2]!)}</h${level}>`)
      i++
      continue
    }

    // ── 无序列表:连续的 - / * 行归一个 <ul>(* 后必须有空格,所以 **加粗** 不会被误判)
    if (/^[-*]\s+/.test(line)) {
      const items: string[] = []
      while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*]\s+/, ''))
        i++
      }
      html.push(`<ul>${items.map((t) => `<li>${renderInline(t)}</li>`).join('')}</ul>`)
      continue
    }

    // ── 有序列表:连续的 1. 2. 行归一个 <ol>
    if (/^\d+\.\s+/.test(line)) {
      const items: string[] = []
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ''))
        i++
      }
      html.push(`<ol>${items.map((t) => `<li>${renderInline(t)}</li>`).join('')}</ol>`)
      continue
    }

    // ── 段落:连续的普通行归一段,行内换行转 <br>
    const para: string[] = []
    while (i < lines.length && lines[i].trim() && !isBlockBoundary(lines[i].trim())) {
      para.push(lines[i].trim())
      i++
    }
    html.push(`<p>${renderInline(para.join('\n')).replace(/\n/g, '<br>')}</p>`)
  }

  return html.join('')
}

// 分界判断(什么时候换 markdown-it):需要 表格 / 嵌套列表 / 引用块 / 图片
// 中的任何一个时,手写的分支复杂度就会超过收益,换库。
// 在那之前,这一屏代码覆盖 GLM 日常输出的绝大部分。
