#!/usr/bin/env bash

set -euo pipefail

APP_DIR="${APP_DIR:-/opt/scheduling}"
APP_USER="${APP_USER:-$USER}"
REPO_URL="${REPO_URL:-git@github.com:zweien/scheduling.git}"
# 生产运行时默认安装受支持的 LTS 主版本；已有主版本 >= NODE_MAJOR 时跳过。
NODE_MAJOR="${NODE_MAJOR:-24}"
# pm2 钉住已评审的版本：`npm install -g pm2` 会取 registry 当时的 latest，
# 无版本约束的根权限安装是供应链弱点。
PM2_VERSION="${PM2_VERSION:-5}"
APP_HOME="$(getent passwd "${APP_USER}" | cut -d: -f6)"

require_command() {
  if ! command -v "$1" >/dev/null 2>&1; then
    echo "缺少命令: $1" >&2
    exit 1
  fi
}

ensure_node() {
  if command -v node >/dev/null 2>&1; then
    local installed_major
    installed_major="$(node -p 'process.versions.node.split(".")[0]')"

    if [ "${installed_major}" -ge "${NODE_MAJOR}" ]; then
      return
    fi
  fi

  # 先下载后校验再提权：管道直通 `sudo bash -` 意味着任何能改变该 URL 内容的
  # 一方（厂商、CDN 或其发布管道）都获得 root。校验值由运维在首次使用前
  # 评审并填入（sha256sum <下载的文件>），变更时需要显式更新。
  local setup_file
  setup_file="$(mktemp)"
  curl -fsSL "https://deb.nodesource.com/setup_${NODE_MAJOR}.x" -o "${setup_file}"

  local expected_digest="${NODESOURCE_SETUP_SHA256:-}"
  if [ -z "${expected_digest}" ]; then
    echo "NODESOURCE_SETUP_SHA256 未设置：请先评审下载的脚本并记录其 SHA-256" >&2
    echo "  sha256sum ${setup_file}" >&2
    echo "  之后以 NODESOURCE_SETUP_SHA256=<摘要> 重新运行本脚本" >&2
    exit 1
  fi

  if ! echo "${expected_digest}  ${setup_file}" | sha256sum --check --strict -; then
    echo "NodeSource setup 脚本摘要不匹配，拒绝以 root 执行" >&2
    rm -f "${setup_file}"
    exit 1
  fi

  sudo -E bash "${setup_file}"
  rm -f "${setup_file}"
  sudo apt-get update
  sudo apt-get install -y nodejs
}

ensure_pm2() {
  if command -v pm2 >/dev/null 2>&1; then
    return
  fi

  sudo npm install -g "pm2@${PM2_VERSION}"
}

# better-sqlite3 的原生驱动以 build_from_source 安装（prebuild 下载不经
# lockfile 校验），需要编译工具链；npm ci 遇缺会直接失败。
ensure_build_tools() {
  if command -v g++ >/dev/null 2>&1 && command -v make >/dev/null 2>&1 && command -v python3 >/dev/null 2>&1; then
    return
  fi

  sudo apt-get update
  sudo apt-get install -y build-essential python3
}

ensure_repo() {
  if [ -d "${APP_DIR}/.git" ]; then
    return
  fi

  git clone "${REPO_URL}" "${APP_DIR}"
}

# 仓库内曾跟踪的数据库绝不能成为生产数据库：只有当文件仍与被跟踪快照
# 逐字节一致且从未被应用打开过（无 WAL 边车）时才移除，已初始化实例的
# 现网数据库不受影响。脚本在 set -e 下运行，提前返回必须带状态 0。
ensure_fresh_database() {
  local db_file="${APP_DIR}/data/scheduling.db"
  local shipped current

  if [ ! -f "${db_file}" ]; then
    return 0
  fi

  if [ -e "${db_file}-wal" ] || [ -e "${db_file}-shm" ]; then
    return 0
  fi

  # 未被 HEAD 跟踪（已解除跟踪或运维自建的数据库）：保持原样。
  shipped="$(git -C "${APP_DIR}" rev-parse --verify -q HEAD:data/scheduling.db)" || return 0
  current="$(git -C "${APP_DIR}" hash-object "${db_file}")"

  if [ -n "${shipped}" ] && [ "${current}" = "${shipped}" ]; then
    rm -f "${db_file}"
    echo "已移除仓库快照数据库 ${db_file}（全新初始化）"
  fi
}

write_env_template() {
  local env_file="${APP_DIR}/.env.production"

  if [ -f "${env_file}" ]; then
    return 0
  fi

  # 密钥由本脚本生成，不再使用仓库内的占位字符串；文件限属主可读写。
  local session_secret admin_password
  session_secret="$(node -e 'process.stdout.write(require("node:crypto").randomBytes(32).toString("hex"))')"
  admin_password="$(node -e 'process.stdout.write(require("node:crypto").randomBytes(16).toString("base64url"))')"

  (
    umask 077
    cat >"${env_file}" <<EOF
NODE_ENV=production
S_PORT=3018
SESSION_SECRET=${session_secret}
ADMIN_INITIAL_PASSWORD=${admin_password}
EOF
  )
  chmod 600 "${env_file}"

  echo "已生成 ${env_file}"
  echo "  SESSION_SECRET：已随机生成（不再打印）"
  echo "  ADMIN_INITIAL_PASSWORD（初始管理员密码，请立即保存并尽快修改）：${admin_password}"
}

main() {
  require_command curl
  require_command git

  ensure_node
  require_command npm
  require_command node

  ensure_pm2
  ensure_build_tools

  sudo mkdir -p "${APP_DIR}" "${APP_DIR}/logs"
  sudo chown -R "${APP_USER}:${APP_USER}" "${APP_DIR}"

  ensure_repo
  ensure_fresh_database
  write_env_template

  cd "${APP_DIR}"
  npm_config_build_from_source=true npm ci --include=dev

  sudo env "PATH=${PATH}" pm2 startup systemd -u "${APP_USER}" --hp "${APP_HOME}"
  pm2 save

  cat <<EOF
初始化完成。

下一步：
1. 检查 ${APP_DIR}/.env.production（密钥已自动生成；ADMIN_INITIAL_PASSWORD
   只在本次输出中显示一次，请立即保存并在首次登录后修改）
2. 将部署公钥加入服务器用户的 ~/.ssh/authorized_keys
3. 手动配置 Nginx 反代到 127.0.0.1:3018（HTTPS；见 docs/deployment/vps.md）
4. 首次部署时执行：
   cd "${APP_DIR}" && npm_config_build_from_source=true npm ci --include=dev && set -a && source ./.env.production && set +a && npm run build && pm2 kill || true && pm2 start ecosystem.config.js --env production --update-env && pm2 save
EOF
}

main "$@"
