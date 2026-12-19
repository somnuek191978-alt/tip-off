import { useEffect, useRef, useState } from 'react';
import {
  Car,
  Check,
  Copy,
  ImagePlus,
  Lock,
  MapPin,
  Plus,
  Search,
  Send,
  Share2,
  ShieldCheck,
  Trash2,
  User,
} from 'lucide-react';
import { formatBytes, formatThaiDateTime } from '../lib/formatUtils';
import { stripMetadataAndCompress } from '../lib/imageUtils';
import { buildCaseLineMessage } from '../lib/lineUtils';
import type {
  CaseAttachment,
  CaseRecord,
  LocationInfo,
  OffenseCategory,
  RiskLevel,
  SuspectInfo,
  VehicleInfo,
} from '../types';
import {
  CATEGORY_LABELS,
  PRIORITY_CATEGORIES,
  RISK_LABELS,
  STATUS_LABELS,
  VEHICLE_TYPE_OPTIONS,
} from '../types';
import { GoogleMapCanvas } from './GoogleMapCanvas';

interface TipOffViewProps {
  turnstileSiteKey?: string;
  onTipCreated: (record: CaseRecord) => void;
  onShareLine: (record: CaseRecord) => void;
}

declare global {
  interface Window {
    turnstile?: {
      render: (
        el: HTMLElement,
        opts: { sitekey: string; callback: (token: string) => void; 'expired-callback': () => void }
      ) => string;
      reset: (widgetId?: string) => void;
      remove: (widgetId: string) => void;
    };
  }
}

interface TrackedSummary {
  id: string;
  caseCode: string;
  trackingCode: string;
  title: string;
  category: OffenseCategory;
  status: CaseRecord['status'];
  riskLevel: RiskLevel;
  incidentDate: string;
  submittedAt: string;
  updatedAt: string;
  location: LocationInfo | null;
  attachmentCount: number;
  followUps: Array<{ id: string; sender: 'informant' | 'investigator'; message: string; createdAt: string }>;
}

export function TipOffView({ turnstileSiteKey, onTipCreated, onShareLine }: TipOffViewProps) {
  const [subTab, setSubTab] = useState<'submit' | 'track'>('submit');
  const [turnstileToken, setTurnstileToken] = useState('');
  const turnstileRef = useRef<HTMLDivElement | null>(null);
  const turnstileWidgetId = useRef<string | null>(null);

  useEffect(() => {
    if (!turnstileSiteKey || subTab !== 'submit' || !turnstileRef.current) return;
    let cancelled = false;
    const renderWidget = () => {
      if (cancelled || !turnstileRef.current || !window.turnstile) return;
      if (turnstileWidgetId.current) return;
      turnstileWidgetId.current = window.turnstile.render(turnstileRef.current, {
        sitekey: turnstileSiteKey,
        callback: (token: string) => setTurnstileToken(token),
        'expired-callback': () => setTurnstileToken(''),
      });
    };

    if (window.turnstile) {
      renderWidget();
    } else {
      const existing = document.querySelector('script[src*="challenges.cloudflare.com/turnstile"]');
      if (existing) {
        existing.addEventListener('load', renderWidget, { once: true });
      } else {
        const s = document.createElement('script');
        s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
        s.async = true;
        s.defer = true;
        s.onload = renderWidget;
        document.head.appendChild(s);
      }
    }

    return () => {
      cancelled = true;
      if (turnstileWidgetId.current && window.turnstile) {
        try {
          window.turnstile.remove(turnstileWidgetId.current);
        } catch {
          // Ignore cleanup errors
        }
        turnstileWidgetId.current = null;
      }
    };
  }, [turnstileSiteKey, subTab]);

  // Form states
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<OffenseCategory>('narcotics');
  const [urgency, setUrgency] = useState<RiskLevel>('medium');
  const [incidentDate, setIncidentDate] = useState(new Date().toISOString().slice(0, 10));
  const [description, setDescription] = useState('');
  const [suspects, setSuspects] = useState<SuspectInfo[]>([]);
  const [vehicles, setVehicles] = useState<VehicleInfo[]>([]);
  const [location, setLocation] = useState<LocationInfo | null>({
    lat: 13.7367,
    lng: 100.5232,
    address: '',
    landmark: '',
  });
  const [attachments, setAttachments] = useState<CaseAttachment[]>([]);
  const [uploadKind, setUploadKind] = useState<'evidence_photo' | 'site_diagram'>('evidence_photo');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [createdCase, setCreatedCase] = useState<CaseRecord | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  // Tracking states
  const [trackingInput, setTrackingInput] = useState('');
  const [followUpMsg, setFollowUpMsg] = useState('');
  const [tracked, setTracked] = useState<TrackedSummary | null>(null);
  const [trackError, setTrackError] = useState<string | null>(null);
  const [trackingBusy, setTrackingBusy] = useState(false);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;
    setErrorMsg(null);

    try {
      for (const file of files.slice(0, 4)) {
        const cleaned = await stripMetadataAndCompress(file);
        const item: CaseAttachment = {
          id: `tmp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          name: file.name,
          kind: uploadKind,
          mimeType: cleaned.mimeType,
          url: cleaned.dataUrl,
          caption:
            uploadKind === 'site_diagram'
              ? `แผนผังสถานที่เกิดเหตุ (${file.name})`
              : `ภาพประกอบหลักฐาน (${file.name})`,
          sizeBytes: cleaned.sizeBytes,
          uploadedAt: new Date().toISOString(),
          metadataStripped: true,
        };
        setAttachments((prev) => [...prev.slice(0, 5), item]);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ไม่สามารถประมวลผลไฟล์ภาพได้');
    }
  };

  const addSuspect = () => {
    setSuspects((prev) => [
      ...prev,
      {
        id: `sus_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        firstName: '',
        lastName: '',
        nickname: '',
        distinguishingMarks: '',
      },
    ]);
  };

  const updateSuspect = (id: string, field: keyof Omit<SuspectInfo, 'id'>, value: string) => {
    setSuspects((prev) => prev.map((s) => (s.id === id ? { ...s, [field]: value } : s)));
  };

  const removeSuspect = (id: string) => {
    setSuspects((prev) => prev.filter((s) => s.id !== id));
  };

  const addVehicle = () => {
    setVehicles((prev) => [
      ...prev,
      {
        id: `veh_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        vehicleType: VEHICLE_TYPE_OPTIONS[0],
        brandModel: '',
        color: '',
        licensePlate: '',
        distinguishingDetails: '',
      },
    ]);
  };

  const updateVehicle = (id: string, field: keyof Omit<VehicleInfo, 'id'>, value: string) => {
    setVehicles((prev) => prev.map((v) => (v.id === id ? { ...v, [field]: value } : v)));
  };

  const removeVehicle = (id: string) => {
    setVehicles((prev) => prev.filter((v) => v.id !== id));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!title.trim() || !description.trim()) {
      setErrorMsg('กรุณากรอกหัวข้อเหตุการณ์และรายละเอียดเบาะแสให้ครบถ้วน');
      return;
    }

    const cleanSuspects = suspects
      .map((s) => ({
        ...s,
        firstName: s.firstName.trim(),
        lastName: s.lastName.trim(),
        nickname: s.nickname.trim(),
        distinguishingMarks: s.distinguishingMarks.trim(),
      }))
      .filter((s) => s.firstName || s.lastName || s.nickname || s.distinguishingMarks);

    const cleanVehicles = vehicles
      .map((v) => ({
        ...v,
        vehicleType: v.vehicleType.trim(),
        brandModel: v.brandModel.trim(),
        color: v.color.trim(),
        licensePlate: v.licensePlate.trim(),
        distinguishingDetails: v.distinguishingDetails.trim(),
      }))
      .filter((v) => v.brandModel || v.color || v.licensePlate || v.distinguishingDetails);

    setSubmitting(true);
    try {
      const hasLocation =
        location && Number.isFinite(location.lat) && Number.isFinite(location.lng);
      const res = await fetch('/api/tips', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: title.trim(),
          category,
          urgency,
          incidentDate,
          description: description.trim(),
          suspects: cleanSuspects,
          vehicles: cleanVehicles,
          location: hasLocation
            ? {
                lat: location.lat,
                lng: location.lng,
                address: location.address.trim() || `${location.lat.toFixed(5)}, ${location.lng.toFixed(5)}`,
                landmark: location.landmark?.trim() || '',
              }
            : null,
          attachments,
          turnstileToken: turnstileToken || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'ส่งข้อมูลเบาะแสไม่สำเร็จ');
        return;
      }
      setCreatedCase(data.caseRecord);
      onTipCreated(data.caseRecord);
      setTitle('');
      setDescription('');
      setSuspects([]);
      setVehicles([]);
      setAttachments([]);
      setTurnstileToken('');
      if (turnstileWidgetId.current && window.turnstile) {
        window.turnstile.reset(turnstileWidgetId.current);
      }
    } catch {
      setErrorMsg('เกิดข้อผิดพลาดในการเชื่อมต่อเซิร์ฟเวอร์');
    } finally {
      setSubmitting(false);
    }
  };

  const handleTrackLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    setTrackError(null);
    if (!trackingInput.trim()) return;
    setTrackingBusy(true);
    try {
      const res = await fetch('/api/tips/track', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          trackingCode: trackingInput.trim(),
          message: followUpMsg.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setTrackError(data.error || 'ไม่พบรหัสติดตามคดี');
        setTracked(null);
        return;
      }
      setTracked(data.caseSummary);
      setFollowUpMsg('');
    } catch {
      setTrackError('ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้');
    } finally {
      setTrackingBusy(false);
    }
  };

  const copyTrackingCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 border-b border-[#E2E8F0] pb-5 md:flex-row md:items-end">
        <div>
          <p className="text-xs font-medium text-[#64748B]">ช่องทางรับข่าวกรองแบบไม่เปิดเผยตัวตน</p>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-[#0F172A]">
            แจ้งเบาะแสลับและติดตามความคืบหน้า
          </h1>
        </div>

        {/* Segmented control (interactive button tabs) */}
        <div className="inline-flex rounded-lg bg-[#F1F5F9] p-1">
          <button
            type="button"
            onClick={() => setSubTab('submit')}
            className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              subTab === 'submit'
                ? 'bg-white text-[#0F172A] shadow-sm'
                : 'text-[#475569] hover:text-[#0F172A]'
            }`}
          >
            ส่งเบาะแสลับใหม่
          </button>
          <button
            type="button"
            onClick={() => setSubTab('track')}
            className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              subTab === 'track'
                ? 'bg-white text-[#0F172A] shadow-sm'
                : 'text-[#475569] hover:text-[#0F172A]'
            }`}
          >
            ติดตามผลด้วยรหัสลับ
          </button>
        </div>
      </div>

      {/* Anonymous protection notice */}
      <div className="flex items-start gap-3 rounded-xl border border-[#CBD5E1] bg-white px-5 py-4 text-xs leading-relaxed text-[#334155]">
        <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[#1E3A8A]" />
        <div>
          <p className="font-semibold text-[#0F172A]">มาตรการรักษาความปลอดภัยของผู้แจ้งข้อมูล</p>
          <p className="mt-0.5 text-[#475569]">
            ระบบไม่ต้องสมัครสมาชิก ไม่บันทึก IP Address, User-Agent หรือข้อมูลส่วนตัวใด ๆ
            และทำการล้างข้อมูลเมทาดาทา (EXIF/GPS ของกล้อง) ออกจากภาพถ่ายที่แนบมาโดยอัตโนมัติก่อนจัดเก็บเข้าสู่คลังคดี
          </p>
        </div>
      </div>

      {subTab === 'submit' ? (
        createdCase ? (
          <div className="rounded-xl border border-emerald-200 bg-white p-8 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 text-[#15803D]">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <h2 className="mt-4 text-lg font-bold text-[#0F172A]">
              รับข้อมูลเบาะแสลับเรียบร้อยแล้ว
            </h2>
            <p className="mt-1 text-sm text-[#475569]">
              กรุณาจดจำหรือคัดลอก <span className="font-semibold text-[#0F172A]">รหัสติดตามลับ</span>{' '}
              ด้านล่างนี้เพื่อกลับมาตรวจสอบสถานะหรือส่งข้อมูลเพิ่มเติมโดยไม่ต้องเปิดเผยตัวตน
            </p>

            <div className="mx-auto mt-6 max-w-md rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] px-5 py-4">
              <p className="text-xs text-[#64748B]">
                รหัสคดีอ้างอิง: <span className="font-mono tabular-nums">{createdCase.caseCode}</span>
              </p>
              <p className="mt-2 font-mono text-2xl font-bold tracking-wider text-[#1E3A8A] tabular-nums">
                {createdCase.trackingCode}
              </p>
              <button
                type="button"
                onClick={() => void copyTrackingCode(createdCase.trackingCode)}
                className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3.5 py-1.5 text-xs font-medium text-[#0F172A] hover:bg-slate-50"
              >
                {copiedCode ? (
                  <Check className="h-3.5 w-3.5 text-[#15803D]" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                {copiedCode ? 'คัดลอกรหัสติดตามแล้ว' : 'คัดลอกรหัสติดตาม'}
              </button>
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => onShareLine(createdCase)}
                className="inline-flex items-center gap-2 rounded-lg bg-[#06C755] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#05A848]"
              >
                <Share2 className="h-4 w-4" />
                ส่งพิกัดและสรุปเข้า LINE
              </button>
              <button
                type="button"
                onClick={() => setCreatedCase(null)}
                className="rounded-lg border border-[#CBD5E1] bg-white px-4 py-2.5 text-sm font-medium text-[#0F172A] hover:bg-slate-50"
              >
                ส่งเบาะแสเรื่องอื่นเพิ่มเติม
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="grid gap-6 xl:grid-cols-5">
            {/* Left column: Tip details */}
            <div className="space-y-5 rounded-xl border border-[#E2E8F0] bg-white p-6 xl:col-span-3">
              <h2 className="text-sm font-semibold text-[#0F172A]">รายละเอียดเหตุการณ์และเบาะแส</h2>

              {/* Priority categories quick-select */}
              <div>
                <p className="mb-1.5 text-xs font-medium text-[#334155]">
                  ประเภทคดีลำดับสำคัญ (เลือกด่วน)
                </p>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {PRIORITY_CATEGORIES.map((catKey, idx) => {
                    const active = category === catKey;
                    const label =
                      catKey === 'narcotics' ? 'ยาเสพติด' : 'โจรกรรมทรัพย์สิน / ลักทรัพย์';
                    const sub =
                      catKey === 'narcotics'
                        ? 'จำหน่าย ครอบครอง แหล่งพักยา'
                        : 'ลักทรัพย์ ชิงทรัพย์ ปล้น รับซื้อของโจร';
                    return (
                      <button
                        key={catKey}
                        type="button"
                        onClick={() => setCategory(catKey)}
                        className={`rounded-lg border px-3.5 py-2.5 text-left transition-colors ${
                          active
                            ? 'border-[#1E3A8A] bg-[#EFF6FF] text-[#0F172A]'
                            : 'border-[#CBD5E1] bg-white text-[#334155] hover:bg-[#F8FAFC]'
                        }`}
                      >
                        <p className="text-xs font-semibold">
                          <span className="font-mono text-[#1E3A8A] tabular-nums">{idx + 1}.</span>{' '}
                          {label}
                        </p>
                        <p className="mt-0.5 text-[11px] text-[#64748B]">{sub}</p>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#334155]">
                  หัวข้อเบาะแส <span className="text-[#B91C1C]">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={
                    category === 'narcotics'
                      ? 'เช่น พบจุดนัดรับส่งยาเสพติดในซอยเปลี่ยวช่วงกลางคืน'
                      : category === 'theft'
                        ? 'เช่น พบกลุ่มบุคคลลักลอบงัดแงะขโมยรถจักรยานยนต์'
                        : 'เช่น พบพฤติการณ์ต้องสงสัยในพื้นที่'
                  }
                  className="w-full rounded-lg border border-[#CBD5E1] px-3.5 py-2.5 text-sm text-[#0F172A] focus:border-[#1E3A8A] focus:outline-none"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#334155]">
                    ประเภทความผิดทั้งหมด
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as OffenseCategory)}
                    className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2.5 text-sm text-[#0F172A] focus:border-[#1E3A8A] focus:outline-none"
                  >
                    {(Object.keys(CATEGORY_LABELS) as OffenseCategory[]).map((key) => (
                      <option key={key} value={key}>
                        {CATEGORY_LABELS[key]}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#334155]">
                    ความเร่งด่วน
                  </label>
                  <select
                    value={urgency}
                    onChange={(e) => setUrgency(e.target.value as RiskLevel)}
                    className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2.5 text-sm text-[#0F172A] focus:border-[#1E3A8A] focus:outline-none"
                  >
                    <option value="high">เร่งด่วนมาก / เสี่ยงสูง</option>
                    <option value="medium">ปานกลาง</option>
                    <option value="low">เฝ้าระวัง / ข้อมูลทั่วไป</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#334155]">
                    วันที่พบเหตุการณ์
                  </label>
                  <input
                    type="date"
                    value={incidentDate}
                    onChange={(e) => setIncidentDate(e.target.value)}
                    className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2.5 text-sm text-[#0F172A] tabular-nums focus:border-[#1E3A8A] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#334155]">
                  รายละเอียดเหตุการณ์และพฤติการณ์ที่พบ <span className="text-[#B91C1C]">*</span>
                </label>
                <textarea
                  required
                  rows={5}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="ระบุเวลาที่เกิดเหตุ พฤติการณ์ จุดสังเกต เลขบัญชี เบอร์โทรศัพท์ หรือข้อมูลสำคัญ (ไม่จำเป็นต้องใส่ชื่อของคุณ)"
                  className="w-full rounded-lg border border-[#CBD5E1] px-3.5 py-2.5 text-sm leading-relaxed text-[#0F172A] focus:border-[#1E3A8A] focus:outline-none"
                />
              </div>

              {/* Suspect Information Section */}
              <div className="space-y-3 border-t border-[#E2E8F0] pt-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <User className="h-4 w-4 text-[#1E3A8A]" />
                    <label className="text-xs font-semibold text-[#0F172A]">
                      ข้อมูลผู้กระทำความผิด / ผู้ต้องสงสัย (ระบุเท่าที่ทราบ)
                    </label>
                  </div>
                  <button
                    type="button"
                    onClick={addSuspect}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs font-medium text-[#1E3A8A] hover:bg-[#EFF6FF] whitespace-nowrap"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    เพิ่มผู้กระทำความผิด
                  </button>
                </div>

                {suspects.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-[#CBD5E1] bg-[#F8FAFC] px-4 py-3 text-xs text-[#64748B]">
                    ยังไม่ได้ระบุข้อมูลผู้ต้องสงสัย กด “เพิ่มผู้กระทำความผิด” เพื่อกรอกชื่อ นามสกุล ชื่อเล่น และตำหนิรูปพรรณ
                  </p>
                ) : (
                  <div className="space-y-3">
                    {suspects.map((s, idx) => (
                      <div
                        key={s.id}
                        className="space-y-3 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-4"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold text-[#334155]">
                            ผู้กระทำความผิดรายที่ {idx + 1}
                          </span>
                          <button
                            type="button"
                            onClick={() => removeSuspect(s.id)}
                            className="inline-flex items-center gap-1 rounded p-1 text-[11px] text-[#64748B] hover:bg-red-50 hover:text-[#B91C1C]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            ลบ
                          </button>
                        </div>
                        <div className="grid gap-3 sm:grid-cols-3">
                          <div>
                            <label className="mb-1 block text-[11px] text-[#475569]">ชื่อ</label>
                            <input
                              type="text"
                              value={s.firstName}
                              onChange={(e) => updateSuspect(s.id, 'firstName', e.target.value)}
                              placeholder="เช่น สมชาย"
                              className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs text-[#0F172A] focus:border-[#1E3A8A] focus:outline-none"
                            />
                          </div>
                          <div>
                            <label className="mb-1 block text-[11px] text-[#475569]">นามสกุล</label>
                            <input
                              type="text"
                              value={s.lastName}
                              onChange={(e) => updateSuspect(s.id, 'lastName', e.target.value)}
                              placeholder="เช่น ใจดี (ไม่ทราบเว้นได้)"
                              className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs text-[#0F172A] focus:border-[#1E3A8A] focus:outline-none"
                            />
                          </div>
                          <div>
                            <label className="mb-1 block text-[11px] text-[#475569]">ชื่อเล่น</label>
                            <input
                              type="text"
                              value={s.nickname}
                              onChange={(e) => updateSuspect(s.id, 'nickname', e.target.value)}
                              placeholder="เช่น บอย / เอก"
                              className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs text-[#0F172A] focus:border-[#1E3A8A] focus:outline-none"
                            />
                          </div>
                        </div>
                        <div>
                          <label className="mb-1 block text-[11px] text-[#475569]">
                            ตำหนิรูปพรรณ (รูปร่าง ส่วนสูง รอยสัก แผลเป็น การแต่งกาย)
                          </label>
                          <input
                            type="text"
                            value={s.distinguishingMarks}
                            onChange={(e) =>
                              updateSuspect(s.id, 'distinguishingMarks', e.target.value)
                            }
                            placeholder="เช่น ผิวดำแดง สูงประมาณ 170 ซม. มีรอยสักที่แขนซ้าย สวมเสื้อแจ็คเก็ตสีดำ"
                            className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs text-[#0F172A] focus:border-[#1E3A8A] focus:outline-none"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Vehicle Information Section */}
              <div className="space-y-3 border-t border-[#E2E8F0] pt-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Car className="h-4 w-4 text-[#1E3A8A]" />
                    <label className="text-xs font-semibold text-[#0F172A]">
                      ลักษณะยานพาหนะที่เกี่ยวข้อง (ระบุเท่าที่ทราบ)
                    </label>
                  </div>
                  <button
                    type="button"
                    onClick={addVehicle}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs font-medium text-[#1E3A8A] hover:bg-[#EFF6FF] whitespace-nowrap"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    เพิ่มยานพาหนะ
                  </button>
                </div>

                {vehicles.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-[#CBD5E1] bg-[#F8FAFC] px-4 py-3 text-xs text-[#64748B]">
                    ยังไม่ได้ระบุข้อมูลยานพาหนะ กด “เพิ่มยานพาหนะ” เพื่อกรอกประเภท ยี่ห้อ/รุ่น สี ทะเบียน และลักษณะเด่น
                  </p>
                ) : (
                  <div className="space-y-3">
                    {vehicles.map((v, idx) => (
                      <div
                        key={v.id}
                        className="space-y-3 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-4"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold text-[#334155]">
                            ยานพาหนะคันที่ {idx + 1}
                          </span>
                          <button
                            type="button"
                            onClick={() => removeVehicle(v.id)}
                            className="inline-flex items-center gap-1 rounded p-1 text-[11px] text-[#64748B] hover:bg-red-50 hover:text-[#B91C1C]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            ลบ
                          </button>
                        </div>
                        <div className="grid gap-3 sm:grid-cols-2">
                          <div>
                            <label className="mb-1 block text-[11px] text-[#475569]">ประเภทรถ</label>
                            <select
                              value={v.vehicleType}
                              onChange={(e) => updateVehicle(v.id, 'vehicleType', e.target.value)}
                              className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs text-[#0F172A] focus:border-[#1E3A8A] focus:outline-none"
                            >
                              {VEHICLE_TYPE_OPTIONS.map((opt) => (
                                <option key={opt} value={opt}>
                                  {opt}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="mb-1 block text-[11px] text-[#475569]">ยี่ห้อ / รุ่น</label>
                            <input
                              type="text"
                              value={v.brandModel}
                              onChange={(e) => updateVehicle(v.id, 'brandModel', e.target.value)}
                              placeholder="เช่น Honda Wave 125 / Isuzu D-Max"
                              className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs text-[#0F172A] focus:border-[#1E3A8A] focus:outline-none"
                            />
                          </div>
                        </div>
                        <div className="grid gap-3 sm:grid-cols-2">
                          <div>
                            <label className="mb-1 block text-[11px] text-[#475569]">สีรถ</label>
                            <input
                              type="text"
                              value={v.color}
                              onChange={(e) => updateVehicle(v.id, 'color', e.target.value)}
                              placeholder="เช่น สีดำ / สีบรอนซ์เงิน"
                              className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs text-[#0F172A] focus:border-[#1E3A8A] focus:outline-none"
                            />
                          </div>
                          <div>
                            <label className="mb-1 block text-[11px] text-[#475569]">
                              หมายเลขทะเบียนและจังหวัด
                            </label>
                            <input
                              type="text"
                              value={v.licensePlate}
                              onChange={(e) => updateVehicle(v.id, 'licensePlate', e.target.value)}
                              placeholder="เช่น 1กข 1234 กรุงเทพฯ (ไม่ติดป้ายให้ระบุ)"
                              className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs text-[#0F172A] focus:border-[#1E3A8A] focus:outline-none"
                            />
                          </div>
                        </div>
                        <div>
                          <label className="mb-1 block text-[11px] text-[#475569]">
                            ลักษณะเด่น / สิ่งผิดสังเกตของรถ
                          </label>
                          <input
                            type="text"
                            value={v.distinguishingDetails}
                            onChange={(e) =>
                              updateVehicle(v.id, 'distinguishingDetails', e.target.value)
                            }
                            placeholder="เช่น กระจกมองข้างหาย ติดสติกเกอร์สีแดงที่บังโคลน ท่อเสียงดัง ฟิล์มทึบ"
                            className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs text-[#0F172A] focus:border-[#1E3A8A] focus:outline-none"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Clean photo & site diagram upload */}
              <div className="border-t border-[#E2E8F0] pt-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-[#0F172A]">
                    แนบภาพประกอบหลักฐาน / แผนผังสถานที่ (ล้างข้อมูล EXIF อัตโนมัติ)
                  </label>
                  <div className="inline-flex rounded-lg bg-[#F1F5F9] p-0.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setUploadKind('evidence_photo')}
                      className={`rounded-md px-2.5 py-1 font-medium ${
                        uploadKind === 'evidence_photo'
                          ? 'bg-white text-[#0F172A] shadow-sm'
                          : 'text-[#475569]'
                      }`}
                    >
                      ภาพหลักฐาน
                    </button>
                    <button
                      type="button"
                      onClick={() => setUploadKind('site_diagram')}
                      className={`rounded-md px-2.5 py-1 font-medium ${
                        uploadKind === 'site_diagram'
                          ? 'bg-white text-[#0F172A] shadow-sm'
                          : 'text-[#475569]'
                      }`}
                    >
                      แผนผังสถานที่
                    </button>
                  </div>
                </div>

                <label className="mt-3 flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-[#CBD5E1] bg-[#F8FAFC] px-4 py-6 text-center transition-colors hover:border-[#1E3A8A]">
                  <ImagePlus className="h-6 w-6 text-[#64748B]" />
                  <span className="mt-2 text-xs font-medium text-[#0F172A]">
                    คลิกเพื่อเลือกภาพ JPEG, PNG หรือ WEBP (ไม่เกิน 4 MB ต่อไฟล์)
                  </span>
                  <span className="mt-0.5 text-[11px] text-[#64748B]">
                    ระบบจะบันทึกเป็นประเภท:{' '}
                    {uploadKind === 'site_diagram' ? 'แผนผังสถานที่' : 'ภาพประกอบหลักฐาน'}
                  </span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    multiple
                    onChange={handleFileUpload}
                    className="sr-only"
                  />
                </label>

                {attachments.length > 0 && (
                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    {attachments.map((att) => (
                      <div
                        key={att.id}
                        className="flex items-center gap-3 rounded-lg border border-[#E2E8F0] p-2.5"
                      >
                        <img
                          src={att.url}
                          alt={att.caption}
                          referrerPolicy="no-referrer"
                          className="h-14 w-14 shrink-0 rounded object-cover"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-medium text-[#0F172A]">{att.name}</p>
                          <p className="text-[11px] text-[#64748B] tabular-nums">
                            {att.kind === 'site_diagram' ? 'แผนผัง' : 'ภาพหลักฐาน'} ·{' '}
                            {formatBytes(att.sizeBytes)} · ล้างเมทาดาทาแล้ว
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setAttachments((prev) => prev.filter((item) => item.id !== att.id))
                          }
                          className="rounded p-1.5 text-[#64748B] hover:bg-red-50 hover:text-[#B91C1C]"
                          aria-label="ลบไฟล์"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {turnstileSiteKey ? (
                <div className="border-t border-[#E2E8F0] pt-4">
                  <div ref={turnstileRef} />
                </div>
              ) : null}

              {errorMsg && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-[#B91C1C]">
                  {errorMsg}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-3 border-t border-[#E2E8F0] pt-5">
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#1E3A8A] px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#172554] disabled:opacity-60"
                >
                  <Send className="h-4 w-4" />
                  {submitting ? 'กำลังบันทึกข้อมูลลับ...' : 'ส่งเบาะแสลับเข้าระบบ'}
                </button>
              </div>
            </div>

            {/* Right column: Google Maps real coordinate picker */}
            <div className="space-y-4 rounded-xl border border-[#E2E8F0] bg-white p-6 xl:col-span-2">
              <div className="flex items-center gap-2">
                <MapPin className="h-4 w-4 text-[#1E3A8A]" />
                <h2 className="text-sm font-semibold text-[#0F172A]">ปักหมุดพิกัดสถานที่จริง</h2>
              </div>

              <GoogleMapCanvas
                mode="picker"
                heightClass="h-[320px]"
                pickedLocation={location}
                onPickLocation={(loc) => setLocation(loc)}
              />

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[#475569]">
                    ละติจูด (Latitude)
                  </label>
                  <input
                    type="number"
                    step="any"
                    value={location?.lat ?? ''}
                    onChange={(e) =>
                      setLocation((prev) => ({
                        lat: Number(e.target.value),
                        lng: prev?.lng ?? 100.5232,
                        address: prev?.address ?? '',
                        landmark: prev?.landmark ?? '',
                      }))
                    }
                    className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 font-mono text-xs tabular-nums focus:border-[#1E3A8A] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[#475569]">
                    ลองจิจูด (Longitude)
                  </label>
                  <input
                    type="number"
                    step="any"
                    value={location?.lng ?? ''}
                    onChange={(e) =>
                      setLocation((prev) => ({
                        lat: prev?.lat ?? 13.7367,
                        lng: Number(e.target.value),
                        address: prev?.address ?? '',
                        landmark: prev?.landmark ?? '',
                      }))
                    }
                    className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 font-mono text-xs tabular-nums focus:border-[#1E3A8A] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#475569]">
                  ที่อยู่ / ชื่อสถานที่
                </label>
                <input
                  type="text"
                  value={location?.address ?? ''}
                  onChange={(e) =>
                    setLocation((prev) => ({
                      lat: prev?.lat ?? 13.7367,
                      lng: prev?.lng ?? 100.5232,
                      address: e.target.value,
                      landmark: prev?.landmark ?? '',
                    }))
                  }
                  placeholder="เช่น ถนนสุขุมวิท ซอย ... เขต/อำเภอ จังหวัด"
                  className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs focus:border-[#1E3A8A] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#475569]">
                  จุดสังเกตเพิ่มเติม
                </label>
                <input
                  type="text"
                  value={location?.landmark ?? ''}
                  onChange={(e) =>
                    setLocation((prev) => ({
                      lat: prev?.lat ?? 13.7367,
                      lng: prev?.lng ?? 100.5232,
                      address: prev?.address ?? '',
                      landmark: e.target.value,
                    }))
                  }
                  placeholder="เช่น ประตูเหล็กสีเทาตรงข้ามลานจอดรถ"
                  className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs focus:border-[#1E3A8A] focus:outline-none"
                />
              </div>
            </div>
          </form>
        )
      ) : (
        /* Tracking tab */
        <div className="mx-auto max-w-2xl space-y-6 rounded-xl border border-[#E2E8F0] bg-white p-6">
          <div>
            <h2 className="text-sm font-semibold text-[#0F172A]">
              ตรวจสอบความคืบหน้าและส่งข้อมูลเพิ่มเติมด้วยรหัสลับ
            </h2>
            <p className="mt-1 text-xs text-[#64748B]">
              ตัวอย่างรหัสสำหรับทดสอบ: <span className="font-mono">ANON-K8M2-P4R9-X7T3</span>
            </p>
          </div>

          <form onSubmit={handleTrackLookup} className="space-y-3">
            <div className="flex gap-2">
              <input
                type="text"
                value={trackingInput}
                onChange={(e) => setTrackingInput(e.target.value)}
                placeholder="ANON-XXXX-XXXX-XXXX"
                className="flex-1 rounded-lg border border-[#CBD5E1] px-3.5 py-2.5 font-mono text-sm uppercase focus:border-[#1E3A8A] focus:outline-none"
              />
              <button
                type="submit"
                disabled={trackingBusy}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#1E3A8A] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#172554] disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                <Search className="h-4 w-4" />
                ค้นหา
              </button>
            </div>

            {tracked && (
              <div className="space-y-4 border-t border-[#E2E8F0] pt-5">
                <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#64748B]">
                    <span className="font-mono tabular-nums">{tracked.caseCode}</span>
                    <span>
                      {STATUS_LABELS[tracked.status]} · {RISK_LABELS[tracked.riskLevel]}
                    </span>
                  </div>
                  <h3 className="mt-1.5 text-base font-semibold text-[#0F172A]">{tracked.title}</h3>
                  <p className="mt-1 text-xs text-[#475569]">
                    {CATEGORY_LABELS[tracked.category]} · ไฟล์แนบ {tracked.attachmentCount} ไฟล์ ·
                    อัปเดตล่าสุด {formatThaiDateTime(tracked.updatedAt)}
                  </p>
                </div>

                <div className="space-y-2.5">
                  <p className="text-xs font-semibold text-[#0F172A]">กล่องข้อความสื่อสารนิรนาม</p>
                  {tracked.followUps.length === 0 ? (
                    <p className="text-xs text-[#64748B]">ยังไม่มีข้อความตอบกลับ</p>
                  ) : (
                    tracked.followUps.map((msg) => (
                      <div
                        key={msg.id}
                        className={`rounded-lg border p-3 text-xs ${
                          msg.sender === 'informant'
                            ? 'border-blue-200 bg-blue-50 text-[#0F172A]'
                            : 'border-[#E2E8F0] bg-white text-[#0F172A]'
                        }`}
                      >
                        <p className="font-semibold">
                          {msg.sender === 'informant' ? 'ผู้แจ้งเบาะแส (นิรนาม)' : 'เจ้าหน้าที่สืบสวน'}{' '}
                          <span className="font-normal text-[#64748B]">
                            · {formatThaiDateTime(msg.createdAt)}
                          </span>
                        </p>
                        <p className="mt-1 leading-relaxed">{msg.message}</p>
                      </div>
                    ))
                  )}
                </div>

                <div className="flex gap-2">
                  <input
                    type="text"
                    value={followUpMsg}
                    onChange={(e) => setFollowUpMsg(e.target.value)}
                    placeholder="พิมพ์ข้อมูลเพิ่มเติมที่ต้องการส่งถึงเจ้าหน้าที่..."
                    className="flex-1 rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs focus:border-[#1E3A8A] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={trackingBusy || !followUpMsg.trim()}
                    className="rounded-lg bg-[#0F172A] px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
                  >
                    ส่งข้อความ
                  </button>
                </div>
              </div>
            )}
          </form>

          {trackError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-[#B91C1C]">
              {trackError}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// Re-export helper use note
export { buildCaseLineMessage };
