// pm2 进程清单:服务器上这个应用「叫什么、跑什么、什么环境」。
// 后缀必须是 .cjs:pm2 内部用 CJS require 读配置,而本项目 package.json 是
// "type": "module"(.js 会被当 ESM)—— 实测 .mjs 导出 pm2 读不出 apps,
// 报 "No script path - aborting" 且应用名为空。
// 刻意不含任何密钥 —— NUXT_GLM_API_KEY 只存在于服务器上的 production.env
// (deploy.sh 里 source 后由 pm2 继承,--update-env 刷新),本文件可以进 git。
// 服务器上已有 pm2-root.service 开机自启,且 /var/www/node-api 就是这么管的 —— 跟惯例走。

module.exports = {
  apps: [
    {
      name: 'chiprunner',
      // .output 是免安装产物:不需要 node_modules,有 node 就能跑
      script: '.output/server/index.mjs',
      cwd: '/var/www/chiprunner',
      env: {
        // HOST 绑回环:Node 端口不直接暴露,唯一公网入口是 nginx(安全边界小一圈)
        HOST: '127.0.0.1',
        PORT: 4321,
        // 挂在 80 端口 default 站点的 /chat/ 路径下(实测:运行时生效,
        // 页面资源链接自动变 /chat/_nuxt/*,API 变 /chat/api/*)
        NUXT_APP_BASE_URL: '/chat/',
      },
    },
  ],
}
