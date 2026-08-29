// 工具的「声明 + 实现」同居一文件,是刻意的内聚:
// 声明(name/description/input_schema)发给模型看,实现(execute)在浏览器本地跑 ——
// 分居两处(比如声明在服务端、实现在前端)迟早不同步:模型调了前端没有的工具。
// useChat 的 agent loop 通过自动导入直接使用 TOOLS / toolDeclarations(utils/ 免 import)

export interface ToolDef {
  name: string
  description: string
  /** JSON Schema 形状,给模型看的;网关只验存在、不深验内容 */
  input_schema: Record<string, unknown>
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
    name: 'get_weather',
    description: '查询指定城市的当前天气(演示工具,返回模拟数据)',
    input_schema: {
      type: 'object',
      properties: {
        city: { type: 'string', description: '城市名,如:北京' },
      },
      required: ['city'],
    },
    async execute(input) {
      const city = str(input, 'city') ?? '未知城市'
      // 真实工具这里会 fetch 天气 API;模拟数据足够验证整条 agent loop
      return `${city}:晴,气温 25~33°C,湿度 45%,东南风 2 级(模拟数据)`
    },
  },
]

/** 发给网关/模型的工具声明:剔除 execute,只留模型需要的三件套 —— 函数不出浏览器 */
export function toolDeclarations() {
  return TOOLS.map(({ name, description, input_schema }) => ({
    name,
    description,
    input_schema,
  }))
}
