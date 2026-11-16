import { checkAuth } from '@/lib/auth';
import { isRegistrationEnabled, isPasswordLoginEnabled } from '@/lib/config';
import { redirect } from 'next/navigation';
import { RegisterForm } from '@/components/RegisterForm';

export default async function RegisterPage() {
  if (await checkAuth()) {
    redirect('/dashboard');
  }

  // 账号密码登录已关闭时，注册密码账号无法登录，直接回登录页
  if (!isPasswordLoginEnabled()) {
    redirect('/');
  }

  return <RegisterForm registrationEnabled={isRegistrationEnabled()} />;
}
