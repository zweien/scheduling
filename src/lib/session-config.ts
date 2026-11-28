const DEFAULT_SESSION_PASSWORD =
  'complex_password_at_least_32_characters_long_for_security';

interface SessionEnvironment {
  NODE_ENV?: string;
  SESSION_SECRET?: string;
}

export function resolveSessionPassword(env: SessionEnvironment): string {
  if (env.SESSION_SECRET) {
    // 生产环境对占位/过短值快速失败：出现过短密钥时 iron-session 会在每个
    // 会话请求处抛错（fail-closed），启动期拒绝能让问题在部署时暴露。
    if (env.NODE_ENV === 'production') {
      if (env.SESSION_SECRET === DEFAULT_SESSION_PASSWORD) {
        throw new Error('SESSION_SECRET 不能使用开发环境默认值');
      }
      if (env.SESSION_SECRET.length < 32) {
        throw new Error('SESSION_SECRET 在生产环境至少需要 32 个字符');
      }
    }
    return env.SESSION_SECRET;
  }

  if (env.NODE_ENV === 'production') {
    throw new Error('SESSION_SECRET is required in production');
  }

  return DEFAULT_SESSION_PASSWORD;
}

