import { useState } from 'react';
import { ArrowLeft, KeyRound, Lock, ShieldCheck } from 'lucide-react';
import { setAdminToken } from '../lib/apiClient';

interface AdminAuthGateProps {
  needsSetup: boolean;
  adminEmailHint?: string;
  cfAccessConfigured?: boolean;
  onAuthenticated: (email: string) => void;
  onBackToPublic: () => void;
}

export function AdminAuthGate({
  needsSetup,
  adminEmailHint,
  cfAccessConfigured,
  onAuthenticated,
  onBackToPublic,
}: AdminAuthGateProps) {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (needsSetup) {
      if (password.length < 8) {
        setError('กรุณาตั้งรหัสผ่านผู้ดูแลระบบอย่างน้อย 8 ตัวอักษร');
        return;
      }
      if (password !== confirmPassword) {
        setError('รหัสผ่านยืนยันไม่ตรงกัน');
        return;
      }
    } else if (!password) {
      setError('กรุณากรอกรหัสผ่านผู้ดูแลระบบ');
      return;
    }

    setBusy(true);
    try {
      const endpoint = needsSetup ? '/api/auth/setup' : '/api/auth/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      const data = (await res.json()) as { token?: string; email?: string; error?: string };
      if (!res.ok || !data.token) {
        setError(data.error || 'ไม่สามารถยืนยันตัวตนได้');
        return;
      }
      setAdminToken(data.token);
      setPassword('');
      setConfirmPassword('');
      onAuthenticated(data.email || adminEmailHint || 'admin');
    } catch {
      setError('ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ยืนยันตัวตนได้');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#F8FAFC] px-4 py-12 text-[#0F172A]">
      <div className="w-full max-w-md rounded-xl border border-[#E2E8F0] bg-white p-8 shadow-sm">
        <div className="flex items-center gap-3 border-b border-[#E2E8F0] pb-5">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#EFF6FF] text-[#1E3A8A]">
            {needsSetup ? <KeyRound className="h-5 w-5" /> : <Lock className="h-5 w-5" />}
          </div>
          <div>
            <p className="text-xs font-medium text-[#64748B]">IntelVault TH · พื้นที่ผู้ดูแลระบบ</p>
            <h1 className="font-display text-lg font-bold text-[#0F172A]">
              {needsSetup ? 'ตั้งรหัสผ่าน Admin ครั้งแรก' : 'เข้าสู่ระบบผู้ดูแลระบบ (Admin)'}
            </h1>
          </div>
        </div>

        <p className="mt-4 text-xs leading-relaxed text-[#475569]">
          {needsSetup
            ? 'ยังไม่มีการตั้งรหัสผ่านผู้ดูแลระบบในฐานข้อมูล กรุณาตั้งรหัสผ่านสำหรับบัญชีผู้ดูแลระบบเพียง 1 คนเพื่อเปิดใช้งานคลังคดี รายงาน และการเชื่อมต่อ API (หลังตั้งค่าแล้วระบบจะล็อกการตั้งค่าซ้ำโดยอัตโนมัติ)'
            : 'พื้นที่นี้จำกัดสิทธิ์เฉพาะผู้ดูแลระบบ 1 คนเท่านั้น เพื่อปกป้องข้อมูลคดี หลักฐานภาพถ่าย และข้อมูลผู้ต้องสงสัย'}
        </p>

        {adminEmailHint ? (
          <div className="mt-3 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-xs text-[#334155]">
            บัญชีผู้ดูแลที่อนุญาต:{' '}
            <span className="font-mono font-semibold text-[#1E3A8A]">{adminEmailHint}</span>
            {cfAccessConfigured ? (
              <span className="mt-1 block text-[11px] text-[#15803D]">
                เปิดรองรับ Cloudflare Zero Trust Access JWT แล้ว
              </span>
            ) : null}
          </div>
        ) : null}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#334155]">
              {needsSetup ? 'รหัสผ่าน Admin ใหม่ (อย่างน้อย 8 ตัวอักษร)' : 'รหัสผ่านผู้ดูแลระบบ'}
            </label>
            <input
              type="password"
              required
              autoComplete={needsSetup ? 'new-password' : 'current-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full rounded-lg border border-[#CBD5E1] px-3.5 py-2.5 text-sm text-[#0F172A] focus:border-[#1E3A8A] focus:outline-none"
            />
          </div>

          {needsSetup && (
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#334155]">
                ยืนยันรหัสผ่าน Admin อีกครั้ง
              </label>
              <input
                type="password"
                required
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-lg border border-[#CBD5E1] px-3.5 py-2.5 text-sm text-[#0F172A] focus:border-[#1E3A8A] focus:outline-none"
              />
            </div>
          )}

          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-[#B91C1C]">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#1E3A8A] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#172554] disabled:opacity-60"
          >
            <ShieldCheck className="h-4 w-4" />
            {busy
              ? 'กำลังตรวจสอบ...'
              : needsSetup
                ? 'บันทึกรหัสผ่านและเข้าสู่ระบบ Admin'
                : 'เข้าสู่ระบบ Admin'}
          </button>
        </form>

        <div className="mt-6 border-t border-[#E2E8F0] pt-4 text-center">
          <button
            type="button"
            onClick={onBackToPublic}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#475569] hover:text-[#0F172A]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            กลับไปหน้าแจ้งเบาะแสลับสำหรับประชาชน
          </button>
        </div>
      </div>
    </div>
  );
}
