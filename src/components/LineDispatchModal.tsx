import { useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  MapPin,
  Send,
  Share2,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/apiClient';
import { buildGoogleMapsUrl, buildLineShareUrl } from '../lib/lineUtils';
import type { LineDispatchLog, LocationInfo } from '../types';

export interface LineDispatchPayload {
  caseCode: string;
  title: string;
  message: string;
  location: LocationInfo | null;
}

interface LineDispatchModalProps {
  payload: LineDispatchPayload | null;
  lineConfigured: boolean;
  onClose: () => void;
  onDispatched: (log: LineDispatchLog) => void;
}

export function LineDispatchModal({
  payload,
  lineConfigured,
  onClose,
  onDispatched,
}: LineDispatchModalProps) {
  const [messageText, setMessageText] = useState(payload?.message || '');
  const [copied, setCopied] = useState(false);
  const [sendingApi, setSendingApi] = useState(false);
  const [apiFeedback, setApiFeedback] = useState<{ type: 'ok' | 'err' | 'info'; text: string } | null>(
    null
  );

  // Sync message when payload changes via key on parent or fallback
  if (!payload) return null;

  const activeMessage = messageText || payload.message;
  const shareUrl = buildLineShareUrl(activeMessage);
  const mapsUrl = payload.location
    ? buildGoogleMapsUrl(payload.location.lat, payload.location.lng)
    : null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeMessage);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setApiFeedback({ type: 'err', text: 'ไม่สามารถคัดลอกข้อความอัตโนมัติได้ กรุณาเลือกข้อความและคัดลอกเอง' });
    }
  };

  const handleShareClick = async () => {
    try {
      const res = await apiFetch('/api/line/log-share', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          caseCode: payload.caseCode,
          title: payload.title,
          coordinates: payload.location
            ? { lat: payload.location.lat, lng: payload.location.lng }
            : null,
          messagePreview: activeMessage.slice(0, 160),
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { log: LineDispatchLog };
        onDispatched(data.log);
      }
    } catch {
      // Non-blocking audit log
    }
  };

  const handlePushApi = async () => {
    setSendingApi(true);
    setApiFeedback(null);
    try {
      const res = await apiFetch('/api/line/push', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          caseCode: payload.caseCode,
          title: payload.title,
          message: activeMessage,
          location: payload.location,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setApiFeedback({
          type: data.code === 'LINE_NOT_CONFIGURED' ? 'info' : 'err',
          text: data.error || 'ไม่สามารถส่งผ่าน LINE Messaging API ได้',
        });
        if (data.log) onDispatched(data.log);
      } else {
        setApiFeedback({
          type: 'ok',
          text: payload.location
            ? 'ส่งข้อความสรุปและหมุดพิกัดจริงเข้ากลุ่ม LINE สำเร็จแล้ว'
            : 'ส่งข้อความสรุปเข้า LINE สำเร็จแล้ว',
        });
        if (data.log) onDispatched(data.log);
      }
    } catch {
      setApiFeedback({ type: 'err', text: 'เกิดข้อผิดพลาดในการเชื่อมต่อเซิร์ฟเวอร์' });
    } finally {
      setSendingApi(false);
    }
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-2xl rounded-xl border border-[#E2E8F0] bg-white shadow-xl">
        <div className="flex items-start justify-between border-b border-[#E2E8F0] px-6 py-4">
          <div>
            <h3 className="text-base font-semibold text-[#0F172A]">
              ส่งออกพิกัดและข้อมูลเข้าสู่ระบบ LINE
            </h3>
            <p className="mt-0.5 text-xs text-[#64748B]">
              <span className="font-mono tabular-nums">{payload.caseCode}</span>
              <span className="mx-1.5" aria-hidden="true">
                ·
              </span>
              {payload.title}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#64748B] hover:bg-slate-100 hover:text-[#0F172A]"
            aria-label="ปิดหน้าต่าง"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-5 p-6">
          {payload.location && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3">
              <div className="flex items-start gap-2.5 text-sm">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#1E3A8A]" />
                <div>
                  <p className="font-medium text-[#0F172A]">{payload.location.address}</p>
                  <p className="mt-0.5 font-mono text-xs text-[#475569] tabular-nums">
                    {payload.location.lat.toFixed(6)}, {payload.location.lng.toFixed(6)}
                  </p>
                </div>
              </div>
              {mapsUrl && (
                <a
                  href={mapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1E3A8A] hover:underline whitespace-nowrap shrink-0"
                >
                  เปิด Google Maps
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}
            </div>
          )}

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label className="text-xs font-medium text-[#334155]">
                ข้อความสรุปที่จะส่งเข้าสู่ LINE (สามารถแก้ไขก่อนส่งได้)
              </label>
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#475569] hover:text-[#0F172A]"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-[#15803D]" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? 'คัดลอกแล้ว' : 'คัดลอกข้อความ'}
              </button>
            </div>
            <textarea
              value={activeMessage}
              onChange={(e) => setMessageText(e.target.value)}
              rows={7}
              className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3.5 py-2.5 text-sm leading-relaxed text-[#0F172A] focus:border-[#1E3A8A] focus:outline-none"
            />
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            {/* Channel 1: Direct LINE Share */}
            <div className="flex flex-col justify-between rounded-lg border border-[#E2E8F0] p-4">
              <div>
                <p className="text-sm font-semibold text-[#0F172A]">ช่องทางที่ 1: แชร์เข้าแอป LINE</p>
                <p className="mt-1 text-xs leading-relaxed text-[#64748B]">
                  เปิดหน้าแชร์ของ LINE เพื่อส่งข้อความสรุปและลิงก์พิกัด Google Maps ไปยังแชทหรือกลุ่มได้ทันที
                </p>
              </div>
              <a
                href={shareUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={handleShareClick}
                className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#06C755] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#05A848] whitespace-nowrap"
              >
                <Share2 className="h-4 w-4" />
                เปิดแชร์เข้า LINE
              </a>
            </div>

            {/* Channel 2: Server-side LINE Messaging API */}
            <div className="flex flex-col justify-between rounded-lg border border-[#E2E8F0] p-4">
              <div>
                <p className="text-sm font-semibold text-[#0F172A]">
                  ช่องทางที่ 2: LINE Messaging API
                </p>
                <p className="mt-1 text-xs leading-relaxed text-[#64748B]">
                  ส่งข้อความพร้อม{' '}
                  <span className="font-medium text-[#334155]">หมุดแผนที่จริง (Location Pin)</span>{' '}
                  เข้ากลุ่มปฏิบัติการอัตโนมัติผ่านเซิร์ฟเวอร์{' '}
                  {lineConfigured ? '(พร้อมใช้งาน)' : '(ต้องตั้งค่า Token ใน Secrets)'}
                </p>
              </div>
              <button
                type="button"
                disabled={sendingApi}
                onClick={handlePushApi}
                className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#1E3A8A] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#172554] disabled:opacity-60 whitespace-nowrap"
              >
                <Send className="h-4 w-4" />
                {sendingApi ? 'กำลังส่งข้อมูล...' : 'ส่งเข้ากลุ่ม LINE ทันที'}
              </button>
            </div>
          </div>

          {apiFeedback && (
            <div
              className={`rounded-lg border px-4 py-3 text-xs leading-relaxed ${
                apiFeedback.type === 'ok'
                  ? 'border-emerald-200 bg-emerald-50 text-[#15803D]'
                  : apiFeedback.type === 'info'
                    ? 'border-amber-200 bg-amber-50 text-[#B45309]'
                    : 'border-red-200 bg-red-50 text-[#B91C1C]'
              }`}
              role="status"
            >
              {apiFeedback.text}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
