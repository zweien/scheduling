# VPS 部署说明

本文档说明如何通过 GitHub Actions 将项目部署到自有 VPS，运行方式为 `Node.js + PM2 + Nginx`。

## 部署架构

- GitHub 作为代码源
- GitHub Actions 负责触发部署
- VPS 上使用 `pm2` 托管 `next start`
- `nginx` 反向代理到 `127.0.0.1:3018`
- SQLite 数据库存放在 VPS 本地磁盘

## 前置条件

- Ubuntu 或 Debian 系统
- 可登录的部署用户
- 已安装 `git` 与 `curl`
- GitHub 仓库已配置好 `origin`

## 第一次初始化 VPS

在服务器上执行：

```bash
git clone git@github.com:zweien/scheduling.git /opt/scheduling
cd /opt/scheduling
bash "scripts/deploy/init-vps.sh"
```

脚本会完成以下工作：

- 安装 Node.js 20
- 安装 `pm2`
- 创建 `/opt/scheduling/logs`
- 生成 `.env.production` 模板
- 注册 `pm2 startup`

### 生产环境变量

编辑 `/opt/scheduling/.env.production`：

```env
NODE_ENV=production
S_PORT=3018
SESSION_SECRET=replace-with-a-random-string-at-least-32-characters
```

说明：

- `S_PORT` 是应用监听端口，默认 `3018`
- `SESSION_SECRET` 在生产环境必填，缺失时应用会直接启动失败

## 配置 GitHub Actions Secrets

在 GitHub 仓库的 `Settings -> Secrets and variables -> Actions` 中添加：

- `VPS_HOST`
- `VPS_USER`
- `VPS_SSH_KEY`
- `VPS_APP_DIR`
- `VPS_PORT`

建议值：

- `VPS_APP_DIR=/opt/scheduling`
- `VPS_PORT=22`

## 配置部署 SSH Key

本地生成专用部署密钥：

```bash
ssh-keygen -t ed25519 -C "github-actions-deploy" -f ~/.ssh/github-actions-scheduling
```

将公钥追加到 VPS 部署用户的 `~/.ssh/authorized_keys`：

```bash
cat ~/.ssh/github-actions-scheduling.pub
```

将私钥内容写入 GitHub Secret `VPS_SSH_KEY`。

## 配置 VPS 拉取代码的 Deploy Key

上面的钥匙只解决 GitHub Actions → VPS 的登录。VPS 上的仓库是 SSH 方式克隆的
（`git@github.com:zweien/scheduling.git`），部署脚本里的 `git fetch --all --tags`
还需要 GitHub 认可的凭证——为 VPS 单独配一把**只读 Deploy Key**（与部署登录
钥匙互不相干，不要复用 `VPS_SSH_KEY`）：

```bash
# VPS 上生成专用密钥
ssh-keygen -t ed25519 -C "scheduling-deploy-key" -f ~/.ssh/github_deploy_key -N ""

# 指定 github.com 使用这把钥匙
cat >> ~/.ssh/config <<'SSHEOF'
Host github.com
  IdentityFile ~/.ssh/github_deploy_key
  IdentitiesOnly yes
SSHEOF
chmod 600 ~/.ssh/config

# 公钥内容添加到 GitHub 仓库 → Settings → Deploy keys → Add deploy key
# 只读即可（部署只 fetch，不从 VPS push），不要勾选 write access
cat ~/.ssh/github_deploy_key.pub

# 验证
ssh -T git@github.com
git -C /opt/scheduling fetch --dry-run
```

## 首次启动应用

在 VPS 上执行：

```bash
cd /opt/scheduling
npm ci --include=dev
set -a
source ./.env.production
set +a
npm run build
pm2 kill || true
pm2 start ecosystem.config.js --env production --update-env
pm2 save
```

查看状态：

```bash
pm2 status
pm2 logs scheduling
```

## GitHub Actions 自动部署流程

当前 workflow 不是由 `master` push 触发，而是由以下两种方式触发：

1. 发布 GitHub Release
2. 在 Actions 页面手动运行 `Deploy to VPS`，并指定 `tag`

自动部署时，workflow 会：

1. 通过 SSH 登录 VPS
2. 进入部署目录
3. 执行 `git fetch --all --tags`
4. 执行 `git checkout "tags/<release-tag>" -B release-deploy`
5. 执行 `npm ci --include=dev`
6. 加载 `.env.production`
7. 执行 `npm run build`
8. 执行 `pm2 kill || true`
9. 执行 `pm2 start ecosystem.config.js --env production --update-env`
10. 执行 `pm2 save`

也就是说，线上部署版本严格对应指定 tag，而不是自动跟随 `master` 最新提交。

### 手动按 Tag 部署

在 GitHub Actions 页面手动运行 `Deploy to VPS` 时，填写：

```text
tag=v1.0.1
```

workflow 会部署这个 tag 对应的代码版本。

## Nginx 配置示例

必须启用 HTTPS：登录口令、会话 Cookie 与 Bearer token 都通过该入口传输，
且应用的会话 Cookie 带 `Secure` 属性——纯 HTTP 部署下浏览器根本不会回传。
80 端口只做跳转；证书可用 certbot 签发。

```nginx
server {
    listen 80;
    server_name your-domain.example.com;

    # 全部跳转到 HTTPS
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl;
    http2 on;
    server_name your-domain.example.com;

    ssl_certificate     /etc/letsencrypt/live/your-domain.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/your-domain.example.com/privkey.pem;

    add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header X-Frame-Options "DENY" always;

    location / {
        proxy_pass http://127.0.0.1:3018;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        # 覆盖而不是透传客户端的 Host/X-Forwarded-Host：应用据此构造
        # OAuth redirect_uri 等绝对 URL，透传可被客户端指定任意外部主机
        proxy_set_header X-Forwarded-Host "your-domain.example.com";
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto https;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
    }
}
```

证书签发（certbot，nginx 插件）：

```bash
sudo apt-get install -y certbot python3-certbot-nginx
sudo certbot --nginx -d your-domain.example.com
```

完成后执行：

```bash
sudo nginx -t
sudo systemctl reload nginx
```

## 回滚

如果最新部署有问题，优先回滚到上一个稳定 tag：

```bash
cd /opt/scheduling
git fetch --all --tags
git checkout "tags/v1.0.0" -B release-deploy
npm ci --include=dev
set -a
source ./.env.production
set +a
npm run build
pm2 kill || true
pm2 start ecosystem.config.js --env production --update-env
pm2 save
```

也可以在 GitHub Actions 页面手动运行 `Deploy to VPS`，直接填旧 tag 完成回滚。

## 从旧版本升级（数据库解除跟踪迁移）

在仓库提交 `chore(deploy): 解除数据库跟踪` 之前的实例上，`data/scheduling.db`
是 Git 跟踪且被运行时修改的文件。该版本之后仓库不再跟踪它；直接拉取新 tag
时 checkout 会因本地修改而拒绝执行。请按以下步骤一次性迁移（先备份）：

```bash
cd /opt/scheduling
# 0. 确认 VPS 能拉取新 tag（Deploy Key 未配置时先看上文专节）
git fetch --dry-run
# 1. 停止应用，做文件级备份
pm2 stop scheduling
cp data/scheduling.db data/scheduling.db.bak.$(date +%Y%m%d)
# 2. 把现网数据库移出 Git 索引（保留文件本身）
git rm --cached data/scheduling.db
# 3. 之后正常部署（tag checkout 不再触碰该文件）
git fetch --all --tags --prune --force
git checkout "tags/vX.Y.Z" -B release-deploy
set -a && source ./.env.production && set +a
npm_config_build_from_source=true npm ci --include=dev
npm run build
pm2 restart scheduling --update-env && pm2 save
```

注意：

- **不要**使用 `git checkout -f`、`git reset --hard` 或 `git stash`——它们会用
  仓库快照覆盖现网数据库（历史 tags 都内嵌了含旧口令的快照）。
- 迁移后还应轮换管理员口令与 `SESSION_SECRET`：旧值已随 Git 历史分发到
  每个 clone 与发布 tag（彻底清除需改写历史，见安全审计报告必修项 3）。
- 升级到本版本前还需确认 Node.js 主版本 >= 24（`node --version`），否则
  部署工作流会在停止服务前失败；升级方式见下文 `ERR_DLOPEN_FAILED` 一节
  或重新运行 `bash scripts/deploy/init-vps.sh`（脚本现在默认安装 Node 24）。

## 常见问题

### 应用无法启动

优先检查：

- `.env.production` 是否存在
- `SESSION_SECRET` 是否配置（生产环境要求 >=32 字符，启动期校验；
  `ADMIN_INITIAL_PASSWORD` 在全新数据库上必填）
- `pm2 logs scheduling` 是否有端口占用或构建错误

### better-sqlite3 报 `ERR_DLOPEN_FAILED`

这通常表示原生模块与当前 Node.js ABI 不匹配，最常见原因是：

- VPS 上升级过 Node.js
- `pm2` 守护进程仍由旧 Node.js 启动

修复方式：

```bash
cd /opt/scheduling
rm -rf node_modules
npm ci --include=dev
set -a
source ./.env.production
set +a
npm run build
pm2 kill || true
pm2 start ecosystem.config.js --env production --update-env
pm2 save
```

### GitHub Actions 无法 SSH

优先检查：

- `VPS_SSH_KEY` 是否为完整私钥
- 公钥是否已写入 `authorized_keys`
- `VPS_USER`、`VPS_HOST`、`VPS_PORT` 是否正确

### 数据未持久化

SQLite 使用本地文件存储，请确保：

- `data/` 目录在 VPS 上可写
- 部署用户对项目目录有写权限
- 备份策略覆盖 `data/scheduling.db`
