'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useLocale } from 'next-intl';
import { CheckCircle2, LoaderCircle, MailCheck, ShieldAlert } from 'lucide-react';
import { Link } from '@/i18n/routing';
import { getApiUrl } from '@/lib/api/endpoints';

function VerificationContent() {
  const searchParams = useSearchParams();
  const locale = useLocale();
  const isArabic = locale !== 'en';
  const token = searchParams.get('token') || '';
  const startedForToken = useRef<string | null>(null);
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>('loading');

  useEffect(() => {
    if (!token) {
      setStatus('error');
      return;
    }
    if (startedForToken.current === token) return;
    startedForToken.current = token;

    void (async () => {
      try {
        const response = await fetch(getApiUrl('/auth/verify-provisioned-email'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token }),
          cache: 'no-store',
        });
        if (!response.ok) throw new Error('Verification failed');
        setStatus('success');
      } catch {
        setStatus('error');
      }
    })();
  }, [token]);

  const copy = isArabic
    ? {
      title: 'تأكيد البريد الإلكتروني',
      loading: 'جارٍ تأكيد بريدك الإلكتروني...',
      success: 'تم تأكيد بريدك الإلكتروني بنجاح.',
      next: 'يمكنك الآن تسجيل الدخول وإكمال إعداد الحساب وتغيير كلمة المرور المؤقتة.',
      error: 'رابط التأكيد غير صالح أو انتهت صلاحيته. اطلب من إدارة المدرسة إرسال رابط جديد.',
      login: 'الانتقال إلى تسجيل الدخول',
    }
    : {
      title: 'Verify your email',
      loading: 'Confirming your email address...',
      success: 'Your email address has been verified.',
      next: 'You can now sign in, finish setting up your account, and change your temporary password.',
      error: 'This verification link is invalid or expired. Ask the school administrator to send a new link.',
      login: 'Go to sign in',
    };

  return (
    <main dir={isArabic ? 'rtl' : 'ltr'} className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-10 dark:bg-[#0f1015]">
      <section className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-7 shadow-xl dark:border-white/10 dark:bg-[#1e1e2d] md:p-9">
        <div className={`mb-5 grid h-14 w-14 place-items-center rounded-2xl ${status === 'success' ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300' : status === 'error' ? 'bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300' : 'bg-sky-50 text-sky-700 dark:bg-sky-500/10 dark:text-sky-300'}`}>
          {status === 'loading' ? <LoaderCircle className="h-7 w-7 animate-spin" /> : status === 'success' ? <CheckCircle2 className="h-7 w-7" /> : <ShieldAlert className="h-7 w-7" />}
        </div>
        <p className="flex items-center gap-2 text-sm font-bold text-slate-500 dark:text-slate-300"><MailCheck className="h-4 w-4" /> Nexus EDU</p>
        <h1 className="mt-2 text-2xl font-black text-slate-900 dark:text-white">{copy.title}</h1>
        <p className="mt-4 text-sm leading-7 text-slate-600 dark:text-slate-300">
          {status === 'loading' ? copy.loading : status === 'success' ? copy.success : copy.error}
        </p>
        {status === 'success' && <p className="mt-2 text-sm leading-7 text-slate-500 dark:text-slate-400">{copy.next}</p>}
        {status !== 'loading' && (
          <Link href="/login" className="mt-7 inline-flex min-h-11 items-center justify-center rounded-xl bg-[#234c64] px-5 font-bold text-white transition hover:bg-[#1d3e53]">
            {copy.login}
          </Link>
        )}
      </section>
    </main>
  );
}

export default function VerifyProvisionedEmailPage() {
  return <Suspense fallback={<div className="grid min-h-screen place-items-center bg-slate-50 text-slate-600">Nexus EDU</div>}><VerificationContent /></Suspense>;
}
