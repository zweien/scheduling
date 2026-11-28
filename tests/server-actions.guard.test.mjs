// 回归测试：'use server' 模块的每个导出都是可按 id 直接 POST 的端点，
// 因此除公开入口外，每个导出函数体必须先调用 requireAuth()/requireAdmin()。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ACTIONS_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'app', 'actions');

// 无需登录即可调用的公开入口：登录、注册、登出（登出只在有会话时写审计行）、
// 注册开关读取（登录/注册页在未登录时渲染时需要）。
const PUBLIC_EXPORTS = new Set(['login', 'register', 'logout', 'getRegistrationEnabledAction']);

function extractExportNames(source) {
  const names = [];
  const re = /export\s+(?:async\s+)?function\s+([A-Za-z0-9_]+)/g;
  let match;
  while ((match = re.exec(source)) !== null) {
    names.push(match[1]);
  }
  return names;
}

function functionBody(source, name) {
  const start = source.search(new RegExp(`export\\s+(?:async\\s+)?function\\s+${name}\\b`));
  assert.notEqual(start, -1, `export ${name} not found`);
  const next = source.slice(start + 1).search(/export\s+(?:async\s+)?function\s+|export\s+const\s+|export\s+interface\s+|export\s+type\s+/);
  return next === -1 ? source.slice(start) : source.slice(start, start + 1 + next);
}

test("every export of every 'use server' module is guarded or a declared public entry", () => {
  const files = readdirSync(ACTIONS_DIR).filter(f => f.endsWith('.ts'));
  assert.ok(files.length > 0, 'no action modules found');
  const problems = [];
  for (const file of files) {
    const source = readFileSync(join(ACTIONS_DIR, file), 'utf8');
    if (!source.includes("'use server'")) continue;
    for (const name of extractExportNames(source)) {
      if (PUBLIC_EXPORTS.has(name)) continue;
      const body = functionBody(source, name);
      const guarded = /\b(?:await\s+)?(?:requireAuth|requireAdmin)\s*\(/.test(body);
      if (!guarded) {
        problems.push(`${file}: ${name}() does not call requireAuth/requireAdmin`);
      }
    }
  }
  assert.deepEqual(problems, [], `unguarded Server Action exports (every export is a POST endpoint):\n${problems.join('\n')}`);
});
