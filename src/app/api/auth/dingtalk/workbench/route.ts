// src/app/api/auth/dingtalk/workbench/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { buildAppUrl, getLoginFreeUser } from '@/lib/dingtalk';
import { completeDingtalkLogin } from '@/lib/dingtalk-login';

// 只接受应用自身 /dingtalk 页面发出的请求：
// 1. Content-Type 必须是 application/json——跨站表单只能发出三种表单
//    content type，而跨站 fetch 发 application/json 需要本应用从不批准的
//    CORS 预检；此前 request.json() 不看 Content-Type，text/plain 表单体
//    也会被解析。
// 2. Origin 必须存在且与应用自身主机一致（与 buildAppUrl 同样的解析方式），
//    缺失或字面 null 一律拒绝——登录 CSRF 的服务器侧门槛。
function isSameOriginJsonPost(request: NextRequest): boolean {
  const contentType = request.headers.get('content-type')?.toLowerCase() ?? '';
  if (!contentType.startsWith('application/json')) {
    return false;
  }

  const origin = request.headers.get('origin');
  if (!origin || origin === 'null') {
    return false;
  }

  const appHost = buildAppUrl(request, '').replace(/^https?:\/\//, '');
  try {
    return new URL(origin).host === appHost;
  } catch {
    return false;
  }
}

export async function POST(request: NextRequest) {
  try {
    if (!isSameOriginJsonPost(request)) {
      return NextResponse.json({ error: 'forbidden_origin' }, { status: 403 });
    }

    const body = await request.json();
    const authCode = body.authCode as string | undefined;

    if (!authCode) {
      return NextResponse.json({ error: 'authCode is required' }, { status: 400 });
    }

    // 免登码 → 用户身份（应用 access_token + getuserinfo）
    const userInfo = await getLoginFreeUser(authCode);

    const result = await completeDingtalkLogin({
      openId: undefined,
      unionId: userInfo.unionId,
      nick: userInfo.nick,
      identity: userInfo.userId,
      source: 'dingtalk_workbench',
    });

    if (!result.ok) {
      return NextResponse.json({ error: result.reason }, { status: 403 });
    }

    return NextResponse.json({ success: true, redirect: '/dashboard' });
  } catch (error) {
    console.error('DingTalk workbench auth error:', error);
    return NextResponse.json({ error: 'dingtalk_auth_failed' }, { status: 500 });
  }
}
