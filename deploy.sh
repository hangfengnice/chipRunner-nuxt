#!/bin/bash
# chipRunner 一键部署:本地构建 → rsync 产物上服务器 → pm2 托管 → nginx 挂 /chat/ 路径。
# 脚本骨架改造自之前一个纯静态站的部署脚本:那个是「rsync dist + nginx 托管静态文件」,
# 本项目是 SSR + Node 后端(SSE 网关、密钥都在服务端),必须常驻 Node 进程 + nginx 反代。
#
# 幂等:重复执行安全(有标记的不重复插、pm2 startOrReload、rsync --delete 同步)。
# 边界:不碰 /var/www/html(tracking-ui 前端静态站)、不碰 /var/www/node-api(tracking-ui 的 state API 后端,3000 端口,pm2 里误名 chiprunner-state-api)、
#       不改 default 站点已有内容(只在 server 块末尾增量插一行 include,插前备份)。
set -e

# ── 服务器配置(阿里云 ECS;机器主人是 tracking-ui 股票项目,本项目共住)──
SERVER_IP="112.124.38.17"
SERVER_USER="root"
REMOTE_APP_DIR="/var/www/chiprunner"
NGINX_DEFAULT="/etc/nginx/sites-available/default"
INCLUDE_LINE="include $REMOTE_APP_DIR/deploy/nginx-chat.conf;" # 指向随应用 rsync 的 location 块

ROOT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$ROOT_DIR"

# ==== 1. 本地构建(.output = 免安装独立 Node 服务器,无需 node_modules)====
echo "🚀 本地构建..."
pnpm build

# ==== 2. 上传产物与部署配置(增量,--delete 清掉旧 chunks)====
echo "📤 上传 .output 与 deploy/ ..."
ssh "$SERVER_USER@$SERVER_IP" "mkdir -p $REMOTE_APP_DIR"
rsync -avz --delete .output/ "$SERVER_USER@$SERVER_IP:$REMOTE_APP_DIR/.output/"
rsync -avz deploy/ "$SERVER_USER@$SERVER_IP:$REMOTE_APP_DIR/deploy/"

# ==== 3. 密钥:只在服务器上不存在时上传一次(.env → production.env,600 权限)====
# 之后改 key 请直接改服务器上的文件(有意识地改,而不是每次部署静默覆盖)。
# production.env 永不进 git;pm2 起进程前 source 它,走「进程环境变量」这条 12-factor 正道
if ! ssh "$SERVER_USER@$SERVER_IP" "test -f $REMOTE_APP_DIR/production.env"; then
  echo "🔑 首次部署:上传 .env 为服务器端 production.env..."
  scp .env "$SERVER_USER@$SERVER_IP:$REMOTE_APP_DIR/production.env"
  ssh "$SERVER_USER@$SERVER_IP" "chmod 600 $REMOTE_APP_DIR/production.env"
fi

# ==== 4. pm2 托管(服务器已有 pm2-root.service 开机自启,node-api 同款惯例)====
# --update-env 是 pm2 的经典坑:不带它,改了 production.env 再 reload 也不生效 ——
# pm2 起进程时缓存了第一次的环境,必须显式要求用当前 shell 环境刷新
echo "🔁 pm2 startOrReload..."
ssh "$SERVER_USER@$SERVER_IP" bash -s << EOF
set -e
cd $REMOTE_APP_DIR
set -a; source production.env; set +a
pm2 startOrReload deploy/ecosystem.config.cjs --update-env
pm2 save  # 进程表落盘,配合 pm2-root.service 重启后自动拉起
EOF

# ==== 5. nginx:server 块末尾幂等插一行 include(先备份,nginx -t 过了才 reload)====
echo "🛠 配置 nginx(增量 include)..."
ssh "$SERVER_USER@$SERVER_IP" bash -s << EOF
set -e
if grep -qF "$INCLUDE_LINE" $NGINX_DEFAULT; then
  echo "include 已存在,跳过插入"
else
  cp $NGINX_DEFAULT $NGINX_DEFAULT.bak.\$(date +%Y%m%d%H%M%S)
  # 插在顶格 '}'(= server 块的闭合)之前。地址必须是单地址 /^}/,不能写 0,/^}/ ——
  # 加了 0, 就变成范围,i 命令会对范围内每一行都插一次(实测插出 11 个 include,
  # nginx -t 报 "location directive is not allowed here",靠备份还原)
  sed -i "/^}/i $INCLUDE_LINE" $NGINX_DEFAULT
fi
nginx -t && systemctl reload nginx
EOF

# ==== 6. 健康检查(服务器本机 + 公网各一次)====
echo "🩺 健康检查..."
ssh "$SERVER_USER@$SERVER_IP" "curl -fsS http://127.0.0.1:4321/chat/api/status" && echo " ← 服务器本机 OK"
curl -fsS "http://$SERVER_IP/chat/api/status" && echo " ← 公网 OK"

echo "🎉 部署完成!访问: http://$SERVER_IP/chat/"
