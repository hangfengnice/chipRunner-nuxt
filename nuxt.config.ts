// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  devtools: { enabled: true },

  // 运行时配置:结构 + 默认值集中在这里,环境变量按 NUXT_ 约定注入
  // (NUXT_GLM_API_KEY → glm.apiKey,下划线按驼峰拆)。故意不放在 public 下:
  // public 里的键会被打进客户端包,密钥留在私有区 = 框架级保证它永远出不了服务端
  runtimeConfig: {
    glm: {
      apiKey: '', // 必填,无默认值;dev 由 .env 的 NUXT_GLM_API_KEY 注入
      baseUrl: 'https://open.bigmodel.cn/api/anthropic',
      model: 'glm-5.3',
      maxTokens: 1024,
    },
    public: {
      // 上下文预算(近似 token 数)。非密钥的「前端要用的」配置放 public:会打进
      // 客户端包,但它本来就是给浏览器用的 —— 和 glm.apiKey 的私有区形成对照。
      // 演示/调试裁剪:env 设 NUXT_PUBLIC_CHAT_MAX_CONTEXT_TOKENS=小值 即可触发
      chatMaxContextTokens: 16000,
    },
    // /api/chat 限流参数(私有区:只有 server/middleware/rateLimit.ts 用,前端不需要知道)。
    // 公网部署的护栏 —— 每次 chat 调用都在花 GLM 的钱。env 覆盖:NUXT_RATE_LIMIT_MAX /
    // NUXT_RATE_LIMIT_WINDOW_MS(注入后恒 string,中间件里 Number() 防御)
    rateLimit: {
      max: 20,
      windowMs: 60_000,
    },
  },
})
