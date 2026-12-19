import { useState } from 'react';
import {
  BrainCircuit,
  Car,
  ExternalLink,
  FileText,
  ImagePlus,
  MapPin,
  Network,
  Plus,
  Search,
  Share2,
  Trash2,
  User,
} from 'lucide-react';
import { apiFetch } from '../lib/apiClient';
import { formatBytes, formatThaiDateTime } from '../lib/formatUtils';
import { stripMetadataAndCompress } from '../lib/imageUtils';
import { buildGoogleMapsUrl } from '../lib/lineUtils';
import { SecureEvidenceImage } from './SecureEvidenceImage';
import type {
  CaseRecord,
  CaseStatus,
  ExtractedEntity,
  OffenseCategory,
  RiskLevel,
  SuspectInfo,
  VehicleInfo,
} from '../types';
import {
  CATEGORY_LABELS,
  NODE_TYPE_LABELS,
  RISK_LABELS,
  STATUS_LABELS,
  VEHICLE_TYPE_OPTIONS,
} from '../types';
import { ConfirmModal } from './ConfirmModal';

interface CasesViewProps {
  cases: CaseRecord[];
  selectedCaseId: string | null;
  onSelectCase: (id: string | null) => void;
  onCaseUpdated: (updated: CaseRecord) => void;
  onCaseDeleted: (id: string) => void;
  onShareLine: (record: CaseRecord) => void;
  onAddEntityToNetwork: (entity: ExtractedEntity, caseId: string) => Promise<void>;
  onOpenReportForCase: (caseId: string) => void;
}

export function CasesView({
  cases,
  selectedCaseId,
  onSelectCase,
  onCaseUpdated,
  onCaseDeleted,
  onShareLine,
  onAddEntityToNetwork,
  onOpenReportForCase,
}: CasesViewProps) {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [riskFilter, setRiskFilter] = useState<string>('all');
  const [analyzingId, setAnalyzingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [replyDraft, setReplyDraft] = useState('');
  const [confirmDelete, setConfirmDelete] = useState<CaseRecord | null>(null);
  const [uploadingKind, setUploadingKind] = useState<'evidence_photo' | 'site_diagram'>('site_diagram');
  const [showAddSuspect, setShowAddSuspect] = useState(false);
  const [suspectDraft, setSuspectDraft] = useState<Omit<SuspectInfo, 'id'>>({
    firstName: '',
    lastName: '',
    nickname: '',
    distinguishingMarks: '',
  });
  const [showAddVehicle, setShowAddVehicle] = useState(false);
  const [vehicleDraft, setVehicleDraft] = useState<Omit<VehicleInfo, 'id'>>({
    vehicleType: VEHICLE_TYPE_OPTIONS[0],
    brandModel: '',
    color: '',
    licensePlate: '',
    distinguishingDetails: '',
  });

  const filtered = cases.filter((c) => {
    if (categoryFilter !== 'all' && c.category !== categoryFilter) return false;
    if (riskFilter !== 'all' && c.riskLevel !== riskFilter) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      const suspectHit = (c.suspects || []).some(
        (s) =>
          s.firstName.toLowerCase().includes(q) ||
          s.lastName.toLowerCase().includes(q) ||
          s.nickname.toLowerCase().includes(q) ||
          s.distinguishingMarks.toLowerCase().includes(q)
      );
      const vehicleHit = (c.vehicles || []).some(
        (v) =>
          v.vehicleType.toLowerCase().includes(q) ||
          v.brandModel.toLowerCase().includes(q) ||
          v.color.toLowerCase().includes(q) ||
          v.licensePlate.toLowerCase().includes(q) ||
          v.distinguishingDetails.toLowerCase().includes(q)
      );
      return (
        c.title.toLowerCase().includes(q) ||
        c.caseCode.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q) ||
        (c.location?.address || '').toLowerCase().includes(q) ||
        suspectHit ||
        vehicleHit
      );
    }
    return true;
  });

  const activeCase =
    cases.find((c) => c.id === selectedCaseId) || filtered[0] || null;

  const handleAnalyzeAi = async (record: CaseRecord) => {
    setAnalyzingId(record.id);
    setNotice(null);
    try {
      const res = await apiFetch('/api/ai/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ caseId: record.id }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice({ type: 'err', text: data.error || 'ไม่สามารถวิเคราะห์ด้วย AI ได้' });
        return;
      }
      onCaseUpdated(data.caseRecord);
      setNotice({ type: 'ok', text: `วิเคราะห์ข่าวกรอง ${record.caseCode} ด้วย AI สำเร็จแล้ว` });
    } catch {
      setNotice({ type: 'err', text: 'เกิดข้อผิดพลาดในการเชื่อมต่อระบบ AI' });
    } finally {
      setAnalyzingId(null);
    }
  };

  const handleUpdateField = async (
    record: CaseRecord,
    patch: {
      status?: CaseStatus;
      riskLevel?: RiskLevel;
      investigatorReply?: string;
      suspects?: SuspectInfo[];
      vehicles?: VehicleInfo[];
    },
    successText?: string
  ) => {
    try {
      const res = await apiFetch(`/api/cases/${record.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      const data = await res.json();
      if (res.ok) {
        onCaseUpdated(data.caseRecord);
        if (patch.investigatorReply) {
          setReplyDraft('');
          setNotice({ type: 'ok', text: 'ส่งข้อความตอบกลับผู้แจ้งนิรนามเรียบร้อยแล้ว' });
        } else if (successText) {
          setNotice({ type: 'ok', text: successText });
        }
        return true;
      }
      setNotice({ type: 'err', text: data.error || 'บันทึกการแก้ไขไม่สำเร็จ' });
      return false;
    } catch {
      setNotice({ type: 'err', text: 'บันทึกการแก้ไขไม่สำเร็จ' });
      return false;
    }
  };

  const handleSaveSuspect = async (record: CaseRecord) => {
    const clean: SuspectInfo = {
      id: `sus_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      firstName: suspectDraft.firstName.trim(),
      lastName: suspectDraft.lastName.trim(),
      nickname: suspectDraft.nickname.trim(),
      distinguishingMarks: suspectDraft.distinguishingMarks.trim(),
    };
    if (!clean.firstName && !clean.lastName && !clean.nickname && !clean.distinguishingMarks) {
      setNotice({ type: 'err', text: 'กรุณากรอกข้อมูลผู้กระทำความผิดอย่างน้อย 1 ช่อง' });
      return;
    }
    const ok = await handleUpdateField(
      record,
      { suspects: [...(record.suspects || []), clean] },
      'เพิ่มข้อมูลผู้กระทำความผิดลงแฟ้มคดีแล้ว'
    );
    if (ok) {
      setSuspectDraft({ firstName: '', lastName: '', nickname: '', distinguishingMarks: '' });
      setShowAddSuspect(false);
    }
  };

  const handleRemoveSuspect = async (record: CaseRecord, suspectId: string) => {
    await handleUpdateField(
      record,
      { suspects: (record.suspects || []).filter((s) => s.id !== suspectId) },
      'ลบข้อมูลผู้กระทำความผิดออกจากแฟ้มคดีแล้ว'
    );
  };

  const handleSaveVehicle = async (record: CaseRecord) => {
    const clean: VehicleInfo = {
      id: `veh_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      vehicleType: vehicleDraft.vehicleType.trim() || VEHICLE_TYPE_OPTIONS[0],
      brandModel: vehicleDraft.brandModel.trim(),
      color: vehicleDraft.color.trim(),
      licensePlate: vehicleDraft.licensePlate.trim(),
      distinguishingDetails: vehicleDraft.distinguishingDetails.trim(),
    };
    if (!clean.brandModel && !clean.color && !clean.licensePlate && !clean.distinguishingDetails) {
      setNotice({ type: 'err', text: 'กรุณากรอกลักษณะยานพาหนะอย่างน้อย 1 ช่อง' });
      return;
    }
    const ok = await handleUpdateField(
      record,
      { vehicles: [...(record.vehicles || []), clean] },
      'เพิ่มข้อมูลยานพาหนะลงแฟ้มคดีแล้ว'
    );
    if (ok) {
      setVehicleDraft({
        vehicleType: VEHICLE_TYPE_OPTIONS[0],
        brandModel: '',
        color: '',
        licensePlate: '',
        distinguishingDetails: '',
      });
      setShowAddVehicle(false);
    }
  };

  const handleRemoveVehicle = async (record: CaseRecord, vehicleId: string) => {
    await handleUpdateField(
      record,
      { vehicles: (record.vehicles || []).filter((v) => v.id !== vehicleId) },
      'ลบข้อมูลยานพาหนะออกจากแฟ้มคดีแล้ว'
    );
  };

  const handleAddAttachment = async (record: CaseRecord, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const cleaned = await stripMetadataAndCompress(file);
      const res = await apiFetch(`/api/cases/${record.id}/attachments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: file.name,
          kind: uploadingKind,
          mimeType: cleaned.mimeType,
          url: cleaned.dataUrl,
          caption:
            uploadingKind === 'site_diagram'
              ? `แผนผังสถานที่ (${file.name})`
              : `ภาพประกอบหลักฐาน (${file.name})`,
          sizeBytes: cleaned.sizeBytes,
          metadataStripped: true,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        onCaseUpdated(data.caseRecord);
        setNotice({ type: 'ok', text: 'เพิ่มภาพประกอบ/แผนผังลงแฟ้มคดีสำเร็จแล้ว' });
      } else {
        setNotice({ type: 'err', text: data.error || 'อัปโหลดไฟล์ไม่สำเร็จ' });
      }
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'อัปโหลดไม่สำเร็จ' });
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDelete) return;
    try {
      const res = await apiFetch(`/api/cases/${confirmDelete.id}`, { method: 'DELETE' });
      if (res.ok) {
        onCaseDeleted(confirmDelete.id);
        setNotice({ type: 'ok', text: `ลบแฟ้มคดี ${confirmDelete.caseCode} เรียบร้อยแล้ว` });
      }
    } catch {
      setNotice({ type: 'err', text: 'ลบแฟ้มคดีไม่สำเร็จ' });
    } finally {
      setConfirmDelete(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 border-b border-[#E2E8F0] pb-5 md:flex-row md:items-end">
        <div>
          <p className="text-xs font-medium text-[#64748B]">จัดการสำนวนและประมวลผลข่าวกรอง</p>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-[#0F172A]">
            คลังคดีและการวิเคราะห์ด้วย AI
          </h1>
        </div>

        {/* Search & Filters */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ค้นหาคดี ชื่อ/ชื่อเล่นผู้ต้องสงสัย ทะเบียนรถ..."
              className="w-64 rounded-lg border border-[#CBD5E1] bg-white py-2 pl-9 pr-3 text-xs focus:border-[#1E3A8A] focus:outline-none"
            />
          </div>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs focus:border-[#1E3A8A] focus:outline-none"
          >
            <option value="all">ทุกประเภทความผิด</option>
            {(Object.keys(CATEGORY_LABELS) as OffenseCategory[]).map((k) => (
              <option key={k} value={k}>
                {CATEGORY_LABELS[k]}
              </option>
            ))}
          </select>
          <select
            value={riskFilter}
            onChange={(e) => setRiskFilter(e.target.value)}
            className="rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs focus:border-[#1E3A8A] focus:outline-none"
          >
            <option value="all">ทุกระดับความเสี่ยง</option>
            <option value="high">ความเสี่ยงสูง</option>
            <option value="medium">ความเสี่ยงปานกลาง</option>
            <option value="low">ความเสี่ยงต่ำ</option>
          </select>
        </div>
      </div>

      {notice && (
        <div
          className={`rounded-lg border px-4 py-3 text-xs ${
            notice.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-[#15803D]'
              : 'border-red-200 bg-red-50 text-[#B91C1C]'
          }`}
        >
          {notice.text}
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-12">
        {/* Left: Case list */}
        <div className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-white xl:col-span-5">
          <div className="border-b border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3 text-xs font-medium text-[#64748B]">
            พบ {filtered.length} แฟ้มคดี
          </div>
          {filtered.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#64748B]">ไม่พบคดีที่ตรงกับตัวกรอง</div>
          ) : (
            <div className="divide-y divide-[#F1F5F9]">
              {filtered.map((c) => {
                const selected = activeCase?.id === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => onSelectCase(c.id)}
                    className={`w-full px-4 py-3.5 text-left transition-colors ${
                      selected ? 'bg-[#EFF6FF]' : 'hover:bg-[#F8FAFC]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-mono font-semibold text-[#1E3A8A] tabular-nums">
                        {c.caseCode}
                      </span>
                      <span
                        className={`font-medium ${
                          c.riskLevel === 'high'
                            ? 'text-[#B91C1C]'
                            : c.riskLevel === 'medium'
                              ? 'text-[#B45309]'
                              : 'text-[#15803D]'
                        }`}
                      >
                        {RISK_LABELS[c.riskLevel]}
                      </span>
                    </div>
                    <p className="mt-1 line-clamp-2 text-sm font-medium text-[#0F172A]">
                      {c.title}
                    </p>
                    <p className="mt-1 text-[11px] text-[#64748B]">
                      {CATEGORY_LABELS[c.category]} · {STATUS_LABELS[c.status]}
                      {(c.suspects?.length || 0) > 0 ? ` · ผู้ต้องสงสัย ${c.suspects?.length}` : ''}
                      {(c.vehicles?.length || 0) > 0 ? ` · รถ ${c.vehicles?.length}` : ''}
                      {c.aiAnalysis ? ' · วิเคราะห์ AI แล้ว' : ''}
                    </p>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Active Case Dossier Pane */}
        <div className="rounded-xl border border-[#E2E8F0] bg-white xl:col-span-7">
          {!activeCase ? (
            <div className="p-12 text-center text-sm text-[#64748B]">
              เลือกแฟ้มคดีจากรายการด้านซ้ายเพื่อดูรายละเอียดและวิเคราะห์ด้วย AI
            </div>
          ) : (
            <div className="divide-y divide-[#E2E8F0]">
              {/* Header & actions */}
              <div className="space-y-4 p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-mono text-xs text-[#64748B] tabular-nums">
                      {activeCase.caseCode} · ติดตามลับ: {activeCase.trackingCode} ·{' '}
                      {formatThaiDateTime(activeCase.submittedAt)}
                    </p>
                    <h2 className="mt-1 text-lg font-bold text-[#0F172A]">{activeCase.title}</h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(activeCase)}
                    className="rounded-lg border border-[#E2E8F0] p-2 text-[#64748B] hover:border-red-200 hover:bg-red-50 hover:text-[#B91C1C]"
                    title="ลบแฟ้มคดี"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>

                {/* Action bar */}
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={analyzingId === activeCase.id}
                    onClick={() => void handleAnalyzeAi(activeCase)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#1E3A8A] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#172554] disabled:opacity-60 whitespace-nowrap"
                  >
                    <BrainCircuit className="h-4 w-4" />
                    {analyzingId === activeCase.id ? 'กำลังวิเคราะห์...' : 'วิเคราะห์ด้วย AI'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onShareLine(activeCase)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#06C755] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#05A848] whitespace-nowrap"
                  >
                    <Share2 className="h-4 w-4" />
                    ส่งพิกัดเข้า LINE
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenReportForCase(activeCase.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3.5 py-2 text-xs font-medium text-[#0F172A] hover:bg-slate-50 whitespace-nowrap"
                  >
                    <FileText className="h-4 w-4 text-[#475569]" />
                    สร้างรายงาน PDF/Word
                  </button>
                </div>

                {/* Inline status & risk selectors */}
                <div className="grid grid-cols-2 gap-3 pt-1">
                  <div>
                    <label className="mb-1 block text-[11px] text-[#64748B]">สถานะสำนวน</label>
                    <select
                      value={activeCase.status}
                      onChange={(e) =>
                        void handleUpdateField(activeCase, { status: e.target.value as CaseStatus })
                      }
                      className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs focus:border-[#1E3A8A] focus:outline-none"
                    >
                      {(Object.keys(STATUS_LABELS) as CaseStatus[]).map((s) => (
                        <option key={s} value={s}>
                          {STATUS_LABELS[s]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] text-[#64748B]">ระดับความเสี่ยง</label>
                    <select
                      value={activeCase.riskLevel}
                      onChange={(e) =>
                        void handleUpdateField(activeCase, {
                          riskLevel: e.target.value as RiskLevel,
                        })
                      }
                      className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs focus:border-[#1E3A8A] focus:outline-none"
                    >
                      {(Object.keys(RISK_LABELS) as RiskLevel[]).map((r) => (
                        <option key={r} value={r}>
                          {RISK_LABELS[r]}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* Description & location */}
              <div className="space-y-4 p-6">
                <div>
                  <h3 className="text-xs font-semibold text-[#334155]">รายละเอียดเบาะแส</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-[#0F172A]">
                    {activeCase.description}
                  </p>
                </div>

                {activeCase.location && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3 text-xs">
                    <div className="flex items-start gap-2">
                      <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#1E3A8A]" />
                      <div>
                        <p className="font-medium text-[#0F172A]">{activeCase.location.address}</p>
                        <p className="font-mono text-[#64748B] tabular-nums">
                          {activeCase.location.lat.toFixed(6)}, {activeCase.location.lng.toFixed(6)}
                          {activeCase.location.landmark ? ` · ${activeCase.location.landmark}` : ''}
                        </p>
                      </div>
                    </div>
                    <a
                      href={buildGoogleMapsUrl(activeCase.location.lat, activeCase.location.lng)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-[#1E3A8A] hover:underline whitespace-nowrap"
                    >
                      Google Maps
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </div>
                )}
              </div>

              {/* Suspects & Vehicles Structured Section */}
              <div className="space-y-5 p-6">
                {/* Suspects */}
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F172A]">
                      <User className="h-4 w-4 text-[#1E3A8A]" />
                      ข้อมูลผู้กระทำความผิด / ผู้ต้องสงสัย ({activeCase.suspects?.length || 0})
                    </h3>
                    <button
                      type="button"
                      onClick={() => setShowAddSuspect((v) => !v)}
                      className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] bg-white px-2.5 py-1 text-[11px] font-medium text-[#1E3A8A] hover:bg-slate-50 whitespace-nowrap"
                    >
                      <Plus className="h-3 w-3" />
                      {showAddSuspect ? 'ปิดฟอร์ม' : 'เพิ่มผู้กระทำความผิด'}
                    </button>
                  </div>

                  {showAddSuspect && (
                    <div className="space-y-2.5 rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] p-3.5">
                      <div className="grid gap-2.5 sm:grid-cols-3">
                        <input
                          type="text"
                          value={suspectDraft.firstName}
                          onChange={(e) =>
                            setSuspectDraft((p) => ({ ...p, firstName: e.target.value }))
                          }
                          placeholder="ชื่อ"
                          className="rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs focus:border-[#1E3A8A] focus:outline-none"
                        />
                        <input
                          type="text"
                          value={suspectDraft.lastName}
                          onChange={(e) =>
                            setSuspectDraft((p) => ({ ...p, lastName: e.target.value }))
                          }
                          placeholder="นามสกุล"
                          className="rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs focus:border-[#1E3A8A] focus:outline-none"
                        />
                        <input
                          type="text"
                          value={suspectDraft.nickname}
                          onChange={(e) =>
                            setSuspectDraft((p) => ({ ...p, nickname: e.target.value }))
                          }
                          placeholder="ชื่อเล่น"
                          className="rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs focus:border-[#1E3A8A] focus:outline-none"
                        />
                      </div>
                      <input
                        type="text"
                        value={suspectDraft.distinguishingMarks}
                        onChange={(e) =>
                          setSuspectDraft((p) => ({ ...p, distinguishingMarks: e.target.value }))
                        }
                        placeholder="ตำหนิรูปพรรณ (ส่วนสูง รอยสัก แผลเป็น การแต่งกาย)"
                        className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs focus:border-[#1E3A8A] focus:outline-none"
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setShowAddSuspect(false)}
                          className="rounded border border-[#CBD5E1] bg-white px-3 py-1 text-[11px] font-medium text-[#475569]"
                        >
                          ยกเลิก
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleSaveSuspect(activeCase)}
                          className="rounded bg-[#1E3A8A] px-3 py-1 text-[11px] font-semibold text-white hover:bg-[#172554]"
                        >
                          บันทึกข้อมูล
                        </button>
                      </div>
                    </div>
                  )}

                  {(activeCase.suspects?.length || 0) === 0 ? (
                    <p className="text-xs text-[#64748B]">ยังไม่มีข้อมูลผู้กระทำความผิดที่ระบุในแฟ้มนี้</p>
                  ) : (
                    <div className="divide-y divide-[#F1F5F9] rounded-lg border border-[#E2E8F0]">
                      {(activeCase.suspects || []).map((s) => {
                        const fullName = [s.firstName, s.lastName].filter(Boolean).join(' ') || 'ไม่ระบุชื่อจริง';
                        const nodeLabel = s.nickname ? `${fullName} (${s.nickname})` : fullName;
                        return (
                          <div
                            key={s.id}
                            className="flex flex-wrap items-start justify-between gap-3 px-3.5 py-2.5 text-xs"
                          >
                            <div className="min-w-0 flex-1">
                              <p className="font-semibold text-[#0F172A]">
                                {fullName}
                                {s.nickname ? (
                                  <span className="font-normal text-[#475569]">
                                    {' '}
                                    · ชื่อเล่น “{s.nickname}”
                                  </span>
                                ) : null}
                              </p>
                              <p className="mt-0.5 text-[#64748B]">
                                ตำหนิรูปพรรณ: {s.distinguishingMarks || 'ไม่ระบุ'}
                              </p>
                            </div>
                            <div className="flex shrink-0 items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  void onAddEntityToNetwork(
                                    {
                                      name: nodeLabel,
                                      type: 'person',
                                      detail: s.distinguishingMarks || `ผู้ต้องสงสัยคดี ${activeCase.caseCode}`,
                                    },
                                    activeCase.id
                                  )
                                }
                                className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] bg-white px-2 py-1 text-[11px] font-medium text-[#1E3A8A] hover:bg-slate-50 whitespace-nowrap"
                              >
                                <Network className="h-3 w-3" />
                                + ผังเครือข่าย
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleRemoveSuspect(activeCase, s.id)}
                                className="rounded p-1 text-[#64748B] hover:bg-red-50 hover:text-[#B91C1C]"
                                title="ลบข้อมูลผู้กระทำความผิด"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Vehicles */}
                <div className="space-y-3 border-t border-[#F1F5F9] pt-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F172A]">
                      <Car className="h-4 w-4 text-[#1E3A8A]" />
                      ลักษณะยานพาหนะที่เกี่ยวข้อง ({activeCase.vehicles?.length || 0})
                    </h3>
                    <button
                      type="button"
                      onClick={() => setShowAddVehicle((v) => !v)}
                      className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] bg-white px-2.5 py-1 text-[11px] font-medium text-[#1E3A8A] hover:bg-slate-50 whitespace-nowrap"
                    >
                      <Plus className="h-3 w-3" />
                      {showAddVehicle ? 'ปิดฟอร์ม' : 'เพิ่มยานพาหนะ'}
                    </button>
                  </div>

                  {showAddVehicle && (
                    <div className="space-y-2.5 rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] p-3.5">
                      <div className="grid gap-2.5 sm:grid-cols-2">
                        <select
                          value={vehicleDraft.vehicleType}
                          onChange={(e) =>
                            setVehicleDraft((p) => ({ ...p, vehicleType: e.target.value }))
                          }
                          className="rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs focus:border-[#1E3A8A] focus:outline-none"
                        >
                          {VEHICLE_TYPE_OPTIONS.map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                        <input
                          type="text"
                          value={vehicleDraft.brandModel}
                          onChange={(e) =>
                            setVehicleDraft((p) => ({ ...p, brandModel: e.target.value }))
                          }
                          placeholder="ยี่ห้อ / รุ่น"
                          className="rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs focus:border-[#1E3A8A] focus:outline-none"
                        />
                        <input
                          type="text"
                          value={vehicleDraft.color}
                          onChange={(e) =>
                            setVehicleDraft((p) => ({ ...p, color: e.target.value }))
                          }
                          placeholder="สีรถ"
                          className="rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs focus:border-[#1E3A8A] focus:outline-none"
                        />
                        <input
                          type="text"
                          value={vehicleDraft.licensePlate}
                          onChange={(e) =>
                            setVehicleDraft((p) => ({ ...p, licensePlate: e.target.value }))
                          }
                          placeholder="หมายเลขทะเบียน / จังหวัด"
                          className="rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs focus:border-[#1E3A8A] focus:outline-none"
                        />
                      </div>
                      <input
                        type="text"
                        value={vehicleDraft.distinguishingDetails}
                        onChange={(e) =>
                          setVehicleDraft((p) => ({ ...p, distinguishingDetails: e.target.value }))
                        }
                        placeholder="ลักษณะเด่น / จุดสังเกต (เช่น สติกเกอร์ รอยชน ไม่ติดป้าย)"
                        className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs focus:border-[#1E3A8A] focus:outline-none"
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setShowAddVehicle(false)}
                          className="rounded border border-[#CBD5E1] bg-white px-3 py-1 text-[11px] font-medium text-[#475569]"
                        >
                          ยกเลิก
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleSaveVehicle(activeCase)}
                          className="rounded bg-[#1E3A8A] px-3 py-1 text-[11px] font-semibold text-white hover:bg-[#172554]"
                        >
                          บันทึกข้อมูล
                        </button>
                      </div>
                    </div>
                  )}

                  {(activeCase.vehicles?.length || 0) === 0 ? (
                    <p className="text-xs text-[#64748B]">ยังไม่มีข้อมูลยานพาหนะที่ระบุในแฟ้มนี้</p>
                  ) : (
                    <div className="divide-y divide-[#F1F5F9] rounded-lg border border-[#E2E8F0]">
                      {(activeCase.vehicles || []).map((v) => {
                        const titleText = [v.vehicleType, v.brandModel, v.color ? `สี${v.color}` : '']
                          .filter(Boolean)
                          .join(' ');
                        const nodeLabel = v.licensePlate ? `${titleText} (${v.licensePlate})` : titleText;
                        return (
                          <div
                            key={v.id}
                            className="flex flex-wrap items-start justify-between gap-3 px-3.5 py-2.5 text-xs"
                          >
                            <div className="min-w-0 flex-1">
                              <p className="font-semibold text-[#0F172A]">
                                {titleText || 'ยานพาหนะ'}
                                {v.licensePlate ? (
                                  <span className="font-mono font-normal text-[#1E3A8A]">
                                    {' '}
                                    · ทะเบียน {v.licensePlate}
                                  </span>
                                ) : null}
                              </p>
                              <p className="mt-0.5 text-[#64748B]">
                                ลักษณะเด่น: {v.distinguishingDetails || 'ไม่ระบุ'}
                              </p>
                            </div>
                            <div className="flex shrink-0 items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  void onAddEntityToNetwork(
                                    {
                                      name: nodeLabel || 'ยานพาหนะต้องสงสัย',
                                      type: 'vehicle',
                                      detail:
                                        v.distinguishingDetails ||
                                        `ยานพาหนะเกี่ยวข้องคดี ${activeCase.caseCode}`,
                                    },
                                    activeCase.id
                                  )
                                }
                                className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] bg-white px-2 py-1 text-[11px] font-medium text-[#1E3A8A] hover:bg-slate-50 whitespace-nowrap"
                              >
                                <Network className="h-3 w-3" />
                                + ผังเครือข่าย
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleRemoveVehicle(activeCase, v.id)}
                                className="rounded p-1 text-[#64748B] hover:bg-red-50 hover:text-[#B91C1C]"
                                title="ลบข้อมูลยานพาหนะ"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              {/* AI Analysis Result */}
              <div className="space-y-4 p-6">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-[#0F172A]">
                    ผลการวิเคราะห์ข่าวกรองโดย AI
                  </h3>
                  {activeCase.aiAnalysis && (
                    <span className="text-[11px] text-[#64748B] tabular-nums">
                      อัปเดต {formatThaiDateTime(activeCase.aiAnalysis.analyzedAt)}
                    </span>
                  )}
                </div>

                {!activeCase.aiAnalysis ? (
                  <div className="rounded-lg border border-dashed border-[#CBD5E1] bg-[#F8FAFC] px-4 py-6 text-center text-xs text-[#64748B]">
                    ยังไม่มีผลวิเคราะห์ กรุณากดปุ่ม “วิเคราะห์ด้วย AI” ด้านบนเพื่อสกัดบุคคล ความเสี่ยง และข้อเสนอแนะ
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-4 text-sm leading-relaxed text-[#0F172A]">
                      {activeCase.aiAnalysis.summary}
                      <p className="mt-2 text-xs text-[#475569]">
                        ความน่าเชื่อถือ: {activeCase.aiAnalysis.credibilityNote}
                      </p>
                    </div>

                    {activeCase.aiAnalysis.keyEntities.length > 0 && (
                      <div>
                        <p className="mb-2 text-xs font-semibold text-[#334155]">
                          บุคคล / สถานที่ / ทรัพย์สินที่ AI สกัดได้
                        </p>
                        <div className="divide-y divide-[#F1F5F9] rounded-lg border border-[#E2E8F0]">
                          {activeCase.aiAnalysis.keyEntities.map((ent, idx) => (
                            <div
                              key={`${ent.name}-${idx}`}
                              className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                            >
                              <div>
                                <p className="font-semibold text-[#0F172A]">{ent.name}</p>
                                <p className="text-[#64748B]">
                                  {NODE_TYPE_LABELS[ent.type]} · {ent.detail}
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() => void onAddEntityToNetwork(ent, activeCase.id)}
                                className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] bg-white px-2.5 py-1 font-medium text-[#1E3A8A] hover:bg-slate-50 whitespace-nowrap shrink-0"
                              >
                                <Network className="h-3 w-3" />
                                <Plus className="h-3 w-3" />
                                ผังเครือข่าย
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="grid gap-4 sm:grid-cols-2">
                      <div>
                        <p className="mb-1.5 text-xs font-semibold text-[#334155]">
                          ตัวบ่งชี้ความผิด
                        </p>
                        <ul className="list-disc space-y-1 pl-4 text-xs leading-relaxed text-[#475569]">
                          {activeCase.aiAnalysis.offenseIndicators.map((ind, i) => (
                            <li key={i}>{ind}</li>
                          ))}
                        </ul>
                      </div>
                      <div>
                        <p className="mb-1.5 text-xs font-semibold text-[#334155]">
                          ข้อเสนอแนะเชิงสืบสวน
                        </p>
                        <ul className="list-disc space-y-1 pl-4 text-xs leading-relaxed text-[#475569]">
                          {activeCase.aiAnalysis.recommendedActions.map((act, i) => (
                            <li key={i}>{act}</li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Evidence Photos & Site Diagrams */}
              <div className="space-y-4 p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold text-[#0F172A]">
                    ภาพประกอบหลักฐานและแผนผังสถานที่ ({activeCase.attachments.length})
                  </h3>
                  <div className="flex items-center gap-2">
                    <select
                      value={uploadingKind}
                      onChange={(e) =>
                        setUploadingKind(e.target.value as 'evidence_photo' | 'site_diagram')
                      }
                      className="rounded border border-[#CBD5E1] bg-white px-2 py-1 text-[11px]"
                    >
                      <option value="site_diagram">แผนผังสถานที่</option>
                      <option value="evidence_photo">ภาพประกอบ</option>
                    </select>
                    <label className="inline-flex cursor-pointer items-center gap-1 rounded border border-[#CBD5E1] bg-white px-2.5 py-1 text-[11px] font-medium text-[#1E3A8A] hover:bg-slate-50">
                      <ImagePlus className="h-3.5 w-3.5" />
                      แนบภาพเพิ่ม
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={(e) => void handleAddAttachment(activeCase, e)}
                        className="sr-only"
                      />
                    </label>
                  </div>
                </div>

                {activeCase.attachments.length === 0 ? (
                  <p className="text-xs text-[#64748B]">ยังไม่มีภาพประกอบหรือแผนผังในแฟ้มคดีนี้</p>
                ) : (
                  <div className="grid gap-4 sm:grid-cols-2">
                    {activeCase.attachments.map((att) => (
                      <figure
                        key={att.id}
                        className="overflow-hidden rounded-lg border border-[#E2E8F0] bg-[#F8FAFC]"
                      >
                        <SecureEvidenceImage
                          src={att.url}
                          alt={att.caption}
                          className="aspect-[4/3] w-full object-cover"
                        />
                        <figcaption className="p-3 text-xs">
                          <p className="font-medium text-[#0F172A]">{att.caption || att.name}</p>
                          <p className="mt-0.5 text-[11px] text-[#64748B] tabular-nums">
                            {att.kind === 'site_diagram' ? 'แผนผังสถานที่' : 'ภาพประกอบหลักฐาน'} ·{' '}
                            {formatBytes(att.sizeBytes)}
                          </p>
                        </figcaption>
                      </figure>
                    ))}
                  </div>
                )}
              </div>

              {/* Investigator reply to anonymous informant */}
              <div className="space-y-3 p-6">
                <h3 className="text-xs font-semibold text-[#0F172A]">
                  ตอบกลับผู้แจ้งข่าว (แสดงเมื่อผู้แจ้งกรอกรหัสติดตามลับ)
                </h3>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={replyDraft}
                    onChange={(e) => setReplyDraft(e.target.value)}
                    placeholder="แจ้งสถานะหรือขอรายละเอียดเพิ่มโดยไม่เปิดเผยตัวตน..."
                    className="flex-1 rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs focus:border-[#1E3A8A] focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={!replyDraft.trim()}
                    onClick={() =>
                      void handleUpdateField(activeCase, { investigatorReply: replyDraft.trim() })
                    }
                    className="rounded-lg bg-[#0F172A] px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
                  >
                    ส่งข้อความ
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      <ConfirmModal
        open={confirmDelete !== null}
        title="ยืนยันการลบแฟ้มคดี"
        description={`คุณต้องการลบแฟ้มคดี ${confirmDelete?.caseCode || ''} (${confirmDelete?.title || ''}) ออกจากฐานข้อมูลอย่างถาวรหรือไม่?`}
        confirmLabel="ลบแฟ้มคดี"
        destructive
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
}
