// 两端共享的工具「声明」(Nuxt 4 shared/ 目录:app 和 server 都能 import,走 #shared 别名)。
//
// 为什么拆出来:server 的 /api/status 要展示工具清单,但 server/ 是独立构建,
// 够不着 app/ 的自动导入 —— 跨端共享是 shared/ 的本职。
// 拆分线 = 可序列化(声明,两端都要)vs 函数(execute,只有浏览器执行,留在 app/utils/tools.ts)。
// 和 Tool Calling 时「wire 类型不含 execute」是同一条原则:能序列化的走协议,函数不出端。

/** 工具声明:发给模型的三件套。刻意只有数据、零函数 —— 可以直接 JSON 序列化过任何边界 */
export interface ToolDeclaration {
  name: string
  description: string
  input_schema: Record<string, unknown>
}

export const TOOL_DECLARATIONS: ToolDeclaration[] = [
  {
    name: 'get_weather',
    description: '查询指定城市的当前真实天气(open-meteo 数据源,全球城市可查)',
    input_schema: {
      type: 'object',
      properties: {
        city: { type: 'string', description: '城市名,中文或拼音均可,如:北京' },
      },
      required: ['city'],
    },
  },
]
