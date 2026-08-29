// 工具的「实现」侧:execute 在浏览器本地跑(agent loop 通过自动导入使用 TOOLS)。
// 「声明」(name/description/input_schema)在 shared/toolDefs.ts —— 两端共享的唯一事实源。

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

// ── open-meteo 类型与数据 ──────────────────────────────────────────────
// 为什么浏览器直连不过自家 server:open-meteo 免费无 key 且 CORS 全开 ——
// 「密钥决定请求从哪端发」:无 key 公开 API 直连,有 key 的必须过 server(密钥出不了服务端)。
// 测 CORS 的坑:必须带 Origin 头发 GET,HEAD 请求测不出。

/** 地理编码响应(只声明用到的字段;T 是「我期望的形状」承诺,真验证在取字段处) */
interface GeoResponse {
  results?: { name: string; latitude: number; longitude: number; country?: string }[]
}

/** 天气响应(同上,挑字段声明) */
interface WeatherResponse {
  current?: {
    temperature_2m?: number
    relative_humidity_2m?: number
    wind_speed_10m?: number
    weather_code?: number
  }
}

/** WMO 天气代码 → 中文(open-meteo 返回的是国际标准代码,语义映射自己兜) */
const WMO: Record<number, string> = {
  0: '晴', 1: '大致晴朗', 2: '多云', 3: '阴',
  45: '雾', 48: '雾凇',
  51: '毛毛雨', 53: '毛毛雨', 55: '浓毛毛雨',
  61: '小雨', 63: '中雨', 65: '大雨', 66: '冻雨', 67: '强冻雨',
  71: '小雪', 73: '中雪', 75: '大雪', 77: '雪粒',
  80: '阵雨', 81: '强阵雨', 82: '暴雨', 85: '阵雪', 86: '强阵雪',
  95: '雷暴', 96: '雷暴伴冰雹', 99: '强雷暴伴冰雹',
}

/** 带超时的 GET JSON。AbortSignal.timeout(ms) 是 AbortController 的静态糖 ——
 *  免去手动 new + setTimeout + abort 三件套;超时抛 TimeoutError,进 execute 的 catch 变 failed 卡片 */
async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { signal: AbortSignal.timeout(5000) })
  if (!res.ok) throw new Error(`open-meteo 请求失败 ${res.status}`)
  return (await res.json()) as T // as 是承诺不是验证,验证在取字段处
}

export const TOOLS: ToolDef[] = [
  {
    declaration: TOOL_DECLARATIONS[0]!, // get_weather 的声明
    async execute(input) {
      const city = str(input, 'city')
      if (!city) throw new Error('缺少城市参数')

      // 两跳:城市名 → 坐标 → 天气。真实网络延迟让卡片的 running 态真实可见
      const geo = await fetchJson<GeoResponse>(
        `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=zh&format=json`,
      )
      const hit = geo.results?.[0]
      // 查不到城市:抛错 → 卡片 failed + is_error 回传,模型会据此道歉或换问法
      if (!hit || typeof hit.latitude !== 'number' || typeof hit.longitude !== 'number') {
        throw new Error(`未找到城市:${city}`)
      }

      const wx = await fetchJson<WeatherResponse>(
        `https://api.open-meteo.com/v1/forecast?latitude=${hit.latitude}&longitude=${hit.longitude}` +
          `&current=temperature_2m,relative_humidity_2m,wind_speed_10m,weather_code&timezone=auto`,
      )
      const c = wx.current
      // 外部响应和 localStorage 同级不可信:关键字段验型,坏了给可读错误而不是渲染出 undefined°C
      if (typeof c?.temperature_2m !== 'number' || typeof c?.weather_code !== 'number') {
        throw new Error('天气数据格式异常')
      }

      const humidity = typeof c.relative_humidity_2m === 'number' ? `${c.relative_humidity_2m}%` : '未知'
      const wind = typeof c.wind_speed_10m === 'number' ? `${c.wind_speed_10m} km/h` : '未知'
      return `${hit.name}:天气「${WMO[c.weather_code] ?? '未知'}」,气温 ${c.temperature_2m}°C,湿度 ${humidity},风速 ${wind}`
    },
  },
]

/** 发给网关/模型的工具声明:直接给 shared 的声明数组 —— 唯一事实源,不存在第二份 */
export function toolDeclarations(): ToolDeclaration[] {
  return TOOL_DECLARATIONS
}
