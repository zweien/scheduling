#!/usr/bin/env bash
# scheduling-api 助手：用 .env 里的 Bearer token 调用值班系统 REST API。
# 用法: api.sh METHOD path [json-body]   body 传 "-" 时从 stdin 读取（便于管道推送大 JSON）
# 示例: api.sh GET "/api/schedules/stats?year=2026"
#       api.sh PATCH "/api/schedules/2026-07-15" '{"userId":3}'
#       curl -s https://.../2027.json | api.sh PUT "/api/holidays/2027" -
set -euo pipefail

# 从本脚本位置向上查找最近的 .env（仓库根目录）；已显式传入的环境变量优先于 .env
d="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
while [ "$d" != "/" ] && [ ! -f "$d/.env" ]; do d="$(dirname "$d")"; done
if [ -f "$d/.env" ]; then
  while IFS= read -r line || [ -n "$line" ]; do
    case "$line" in ''|\#*) continue ;; esac
    key="${line%%=*}"
    value="${line#*=}"
    value="${value%\"}"; value="${value#\"}"
    value="${value%\'}"; value="${value#\'}"
    if [ -z "${!key+x}" ]; then export "$key=$value"; fi
  done < "$d/.env"
fi

: "${SCHEDULING_BASE_URL:=http://localhost:3000}"

if [ -z "${SCHEDULING_API_TOKEN:-}" ]; then
  echo "ERROR: SCHEDULING_API_TOKEN 未设置。请在仓库根目录的 .env 中配置（见 skill 的 assets/env.example）。" >&2
  exit 2
fi

METHOD="${1:?用法: api.sh METHOD path [json-body]}"
PATH_="${2:?用法: api.sh METHOD path [json-body]}"
BODY="${3:-}"
if [ "$BODY" = "-" ]; then
  BODY="$(cat)"
fi

extra=()
if [ -n "$BODY" ]; then
  extra=(-H "Content-Type: application/json" -d "$BODY")
fi

# -sS 静默但报错；末尾追加 HTTP_STATUS 行便于解析
exec curl -sS -X "$METHOD" "$SCHEDULING_BASE_URL$PATH_" \
  -H "Authorization: Bearer $SCHEDULING_API_TOKEN" \
  "${extra[@]}" \
  -w '\nHTTP_STATUS:%{http_code}\n'
