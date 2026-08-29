// 工具的「实现」侧:execute 在浏览器本地跑(agent loop 通过自动导入使用 TOOLS)。
// 「声明」(name/description/input_schema)已搬到 shared/toolDefs.ts —— 两端共享,
// server 的 /api/status 也要展示工具清单。改工具时:声明去 shared,实现留这里,
// 仍然同居一个提交里,不会失同步。

// shared/ 的自动导入两端各自约定不同,显式 import 最稳(Nuxt 4 官方推荐用法)
import { TOOL_DECLARATIONS, type ToolDeclaration } from '#shared/toolDefs'

export interface ToolDef {
  /** 来自 shared 声明:声明即数据,execute 才是本文件存在的意义 */
  declaration: ToolDeclaration
  /**
   * 参数刻意用 unknown 而不是泛型 <T>:TOOLS 数组要混装不同参数形状的工具,
   * 泛型在数组里会退化成 unknown 的交集,白绕一圈 —— 不如每个工具内部自己窄化。
   * 另一层含义:参数是模型产出的 JSON,和 localStorage 一样属于不可信外部输入
   */
  execute: (input: unknown) => Promise<string>
}

/** 从 unknown 参数里安全取 string 字段:模型按 schema「应该」给对,但坏参数不该让工具崩 */
function str(v: unknown, key: string): string | undefined {
  if (typeof v !== 'object' || v === null) return undefined
  const s = (v as Record<string, unknown>)[key]
  return typeof s === 'string' ? s : undefined
}

export const TOOLS: ToolDef[] = [
  {
    declaration: TOOL_DECLARATIONS[0]!, // get_weather 的声明
    async execute(input) {
      const city = str(input, 'city') ?? '未知城市'
      // 真实工具这里会 fetch 天气 API;模拟数据足够验证整条 agent loop
      return `${city}:晴,气温 25~33°C,湿度 45%,东南风 2 级(模拟数据)`
    },
  },
]

/** 发给网关/模型的工具声明:直接给 shared 的声明数组 —— 唯一事实源,不存在第二份 */
export function toolDeclarations(): ToolDeclaration[] {
  return TOOL_DECLARATIONS
}
