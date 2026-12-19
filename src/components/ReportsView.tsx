import { useMemo, useState } from 'react';
import {
  BrainCircuit,
  Download,
  FileText,
  Printer,
  Save,
  Share2,
} from 'lucide-react';
import { apiFetch } from '../lib/apiClient';
import { exportReportToDocx } from '../lib/exportDocx';
import { formatThaiDateTime } from '../lib/formatUtils';
import { buildGoogleMapsUrl } from '../lib/lineUtils';
import { renderNetworkGraphToDataUrl } from '../lib/networkExport';
import { SecureEvidenceImage } from './SecureEvidenceImage';
import type {
  CaseRecord,
  InvestigationReport,
  NetworkEdge,
  NetworkNode,
} from '../types';
import { CATEGORY_LABELS, RISK_LABELS, STATUS_LABELS } from '../types';

interface ReportsViewProps {
  cases: CaseRecord[];
  nodes: NetworkNode[];
  edges: NetworkEdge[];
  reports: InvestigationReport[];
  initialCaseId: string | null;
  onReportSaved: (report: InvestigationReport) => void;
  onShareLineText: (title: string, message: string, caseCode: string) => void;
}

export function ReportsView({
  cases,
  nodes,
  edges,
  reports,
  initialCaseId,
  onReportSaved,
  onShareLineText,
}: ReportsViewProps) {
  const initialSelected =
    initialCaseId && cases.some((c) => c.id === initialCaseId)
      ? [initialCaseId]
      : cases.slice(0, 2).map((c) => c.id);

  const [selectedCaseIds, setSelectedCaseIds] = useState<string[]>(initialSelected);
  const [draft, setDraft] = useState<InvestigationReport>(() =>
    reports[0]
      ? { ...reports[0] }
      : {
          id: '',
          reportCode: `RPT-${new Date().getFullYear()}-001`,
          title: 'รายงานสรุปผลการสืบสวนเบื้องต้น',
          caseIds: initialSelected,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          executiveSummary: '',
          factsAndFindings: '',
          riskAssessment: '',
          networkAnalysis: '',
          locationBrief: '',
          recommendations: '',
          preparedBy: 'ฝ่ายวิเคราะห์ข่าวกรอง (IntelVault TH)',
          classification: 'ลับ',
        }
  );
  const [aiBusy, setAiBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [exportingDocx, setExportingDocx] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [mode, setMode] = useState<'edit' | 'preview'>('preview');

  const selectedCases = cases.filter((c) => selectedCaseIds.includes(c.id));
  const suspectRows = selectedCases.flatMap((c) =>
    (c.suspects || []).map((s) => ({ ...s, caseCode: c.caseCode }))
  );
  const vehicleRows = selectedCases.flatMap((c) =>
    (c.vehicles || []).map((v) => ({ ...v, caseCode: c.caseCode }))
  );
  const networkSnapshot = useMemo(
    () => renderNetworkGraphToDataUrl(nodes, edges),
    [nodes, edges]
  );

  const toggleCase = (id: string) => {
    setSelectedCaseIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleGenerateAi = async () => {
    if (selectedCaseIds.length === 0) {
      setNotice({ type: 'err', text: 'กรุณาเลือกอย่างน้อย 1 แฟ้มคดีเพื่อร่างรายงาน' });
      return;
    }
    setAiBusy(true);
    setNotice(null);
    try {
      const res = await apiFetch('/api/ai/generate-report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ caseIds: selectedCaseIds }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice({ type: 'err', text: data.error || 'ไม่สามารถร่างรายงานด้วย AI ได้' });
        return;
      }
      setDraft((prev) => ({
        ...prev,
        id: '',
        reportCode: `RPT-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 899)}`,
        caseIds: selectedCaseIds,
        title: data.title || prev.title,
        executiveSummary: data.executiveSummary || '',
        factsAndFindings: data.factsAndFindings || '',
        riskAssessment: data.riskAssessment || '',
        networkAnalysis: data.networkAnalysis || '',
        locationBrief: data.locationBrief || '',
        recommendations: data.recommendations || '',
        updatedAt: new Date().toISOString(),
      }));
      setMode('preview');
      setNotice({ type: 'ok', text: 'ประมวลผลร่างรายงานการสืบสวนด้วย AI สำเร็จแล้ว พร้อมส่งออก PDF / Word' });
    } catch {
      setNotice({ type: 'err', text: 'เชื่อมต่อระบบ AI ไม่สำเร็จ' });
    } finally {
      setAiBusy(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    setNotice(null);
    try {
      const res = await apiFetch('/api/reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...draft, caseIds: selectedCaseIds }),
      });
      const data = await res.json();
      if (res.ok) {
        setDraft(data.report);
        onReportSaved(data.report);
        setNotice({ type: 'ok', text: `บันทึกรายงาน ${data.report.reportCode} เข้าคลังเรียบร้อยแล้ว` });
      } else {
        setNotice({ type: 'err', text: data.error || 'บันทึกรายงานไม่สำเร็จ' });
      }
    } catch {
      setNotice({ type: 'err', text: 'เกิดข้อผิดพลาดในการบันทึก' });
    } finally {
      setSaving(false);
    }
  };

  const handleExportWord = async () => {
    setExportingDocx(true);
    setNotice(null);
    try {
      await exportReportToDocx({
        report: { ...draft, caseIds: selectedCaseIds },
        cases: selectedCases,
        nodes,
        edges,
      });
      setNotice({ type: 'ok', text: `ดาวน์โหลดไฟล์ Word (.docx) สำหรับ ${draft.reportCode} สำเร็จแล้ว` });
    } catch {
      setNotice({ type: 'err', text: 'ไม่สามารถสร้างไฟล์ Word (.docx) ได้' });
    } finally {
      setExportingDocx(false);
    }
  };

  const handleExportPdf = () => {
    setMode('preview');
    window.setTimeout(() => {
      window.print();
    }, 150);
  };

  const handleLoadReport = (rpt: InvestigationReport) => {
    setDraft({ ...rpt });
    setSelectedCaseIds(rpt.caseIds);
    setMode('preview');
  };

  return (
    <div className="space-y-6">
      {/* Header toolbar (hidden in print/PDF) */}
      <div className="no-print flex flex-col justify-between gap-4 border-b border-[#E2E8F0] pb-5 lg:flex-row lg:items-end">
        <div>
          <p className="text-xs font-medium text-[#64748B]">
            ประมวลผลเอกสารสรุปผลอัตโนมัติ พร้อมภาพประกอบ แผนผัง และกราฟเครือข่าย
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-[#0F172A]">
            รายงานการสืบสวนและส่งออก PDF / Word
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={aiBusy}
            onClick={() => void handleGenerateAi()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#1E3A8A] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#172554] disabled:opacity-60 whitespace-nowrap"
          >
            <BrainCircuit className="h-4 w-4" />
            {aiBusy ? 'กำลังร่างรายงาน...' : 'ประมวลผลด้วย AI'}
          </button>
          <button
            type="button"
            disabled={exportingDocx}
            onClick={() => void handleExportWord()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#1E3A8A] bg-white px-3.5 py-2 text-xs font-semibold text-[#1E3A8A] hover:bg-[#EFF6FF] disabled:opacity-60 whitespace-nowrap"
          >
            <Download className="h-4 w-4" />
            {exportingDocx ? 'กำลังสร้าง...' : 'ส่งออก Word (.docx)'}
          </button>
          <button
            type="button"
            onClick={handleExportPdf}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F172A] px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap"
          >
            <Printer className="h-4 w-4" />
            ส่งออก PDF / พิมพ์
          </button>
          <button
            type="button"
            onClick={() =>
              onShareLineText(
                draft.title,
                `[${draft.classification}] ${draft.reportCode}\n${draft.title}\n\nบทสรุป: ${draft.executiveSummary.slice(0, 450)}`,
                draft.reportCode
              )
            }
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#06C755] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#05A848] whitespace-nowrap"
          >
            <Share2 className="h-4 w-4" />
            ส่งเข้า LINE
          </button>
        </div>
      </div>

      {notice && (
        <div
          className={`no-print rounded-lg border px-4 py-3 text-xs ${
            notice.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-[#15803D]'
              : 'border-red-200 bg-red-50 text-[#B91C1C]'
          }`}
        >
          {notice.text}
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-12">
        {/* Left selection panel (hidden in print) */}
        <div className="no-print space-y-5 xl:col-span-4">
          <div className="rounded-xl border border-[#E2E8F0] bg-white p-5">
            <h2 className="text-xs font-semibold text-[#0F172A]">
              เลือกแฟ้มคดีที่นำมารวมในรายงาน ({selectedCaseIds.length})
            </h2>
            <div className="mt-3 max-h-64 space-y-2 overflow-y-auto">
              {cases.map((c) => (
                <label
                  key={c.id}
                  className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-[#E2E8F0] p-2.5 text-xs hover:bg-[#F8FAFC]"
                >
                  <input
                    type="checkbox"
                    checked={selectedCaseIds.includes(c.id)}
                    onChange={() => toggleCase(c.id)}
                    className="mt-0.5 rounded border-[#CBD5E1] text-[#1E3A8A]"
                  />
                  <div>
                    <p className="font-mono font-semibold text-[#1E3A8A]">{c.caseCode}</p>
                    <p className="text-[#0F172A]">{c.title}</p>
                  </div>
                </label>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-[#E2E8F0] bg-white p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold text-[#0F172A]">มุมมองเอกสาร</h2>
              <div className="inline-flex rounded-lg bg-[#F1F5F9] p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setMode('preview')}
                  className={`rounded-md px-2.5 py-1 font-medium ${
                    mode === 'preview' ? 'bg-white text-[#0F172A] shadow-sm' : 'text-[#475569]'
                  }`}
                >
                  ตัวอย่าง A4
                </button>
                <button
                  type="button"
                  onClick={() => setMode('edit')}
                  className={`rounded-md px-2.5 py-1 font-medium ${
                    mode === 'edit' ? 'bg-white text-[#0F172A] shadow-sm' : 'text-[#475569]'
                  }`}
                >
                  แก้ไขข้อความ
                </button>
              </div>
            </div>

            <div className="mt-3 flex items-center justify-between gap-2">
              <select
                value={draft.classification}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    classification: e.target.value as InvestigationReport['classification'],
                  }))
                }
                className="flex-1 rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs"
              >
                <option value="ลับมาก">ชั้นความลับ: ลับมาก</option>
                <option value="ลับ">ชั้นความลับ: ลับ</option>
                <option value="ปกปิด">ชั้นความลับ: ปกปิด</option>
                <option value="เพื่อใช้ภายใน">เพื่อใช้ภายใน</option>
              </select>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSave()}
                className="inline-flex items-center gap-1 rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-medium text-[#0F172A] hover:bg-slate-50"
              >
                <Save className="h-3.5 w-3.5" />
                บันทึก
              </button>
            </div>
          </div>

          {reports.length > 0 && (
            <div className="rounded-xl border border-[#E2E8F0] bg-white p-5">
              <h2 className="text-xs font-semibold text-[#0F172A]">รายงานที่บันทึกไว้ ({reports.length})</h2>
              <div className="mt-3 space-y-2">
                {reports.map((rpt) => (
                  <button
                    key={rpt.id}
                    type="button"
                    onClick={() => handleLoadReport(rpt)}
                    className="flex w-full items-start gap-2 rounded-lg border border-[#E2E8F0] p-2.5 text-left text-xs hover:bg-[#F8FAFC]"
                  >
                    <FileText className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#64748B]" />
                    <div className="min-w-0 flex-1">
                      <p className="font-mono font-semibold text-[#1E3A8A]">{rpt.reportCode}</p>
                      <p className="truncate text-[#0F172A]">{rpt.title}</p>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right: Editable form OR Live A4 Print Sheet */}
        <div className="xl:col-span-8">
          {mode === 'edit' ? (
            <div className="no-print space-y-4 rounded-xl border border-[#E2E8F0] bg-white p-6">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#334155]">ชื่อรายงาน</label>
                <input
                  type="text"
                  value={draft.title}
                  onChange={(e) => setDraft((p) => ({ ...p, title: e.target.value }))}
                  className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm font-medium"
                />
              </div>
              {(
                [
                  { key: 'executiveSummary', label: '1. บทสรุปผู้บริหาร', rows: 4 },
                  { key: 'factsAndFindings', label: '2. ข้อเท็จจริงและผลการสืบสวนเบื้องต้น', rows: 5 },
                  { key: 'riskAssessment', label: '3. การประเมินความเสี่ยง', rows: 3 },
                  { key: 'networkAnalysis', label: '4. การวิเคราะห์เครือข่าย', rows: 3 },
                  { key: 'locationBrief', label: '5. สรุปพิกัดสถานที่จริง', rows: 3 },
                  { key: 'recommendations', label: '6. ข้อเสนอแนะเชิงปฏิบัติ', rows: 4 },
                ] as const
              ).map((field) => (
                <div key={field.key}>
                  <label className="mb-1 block text-xs font-medium text-[#334155]">
                    {field.label}
                  </label>
                  <textarea
                    rows={field.rows}
                    value={draft[field.key]}
                    onChange={(e) => setDraft((p) => ({ ...p, [field.key]: e.target.value }))}
                    className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm leading-relaxed"
                  />
                </div>
              ))}
            </div>
          ) : (
            /* Printable A4 Official Dossier Preview */
            <article className="print-sheet mx-auto max-w-[210mm] rounded-xl border border-[#E2E8F0] bg-white p-8 shadow-sm md:p-10">
              <div className="flex items-start justify-between border-b-2 border-[#0F172A] pb-4">
                <div>
                  <p className="text-xs font-semibold text-[#1E3A8A]">
                    IntelVault TH · ระบบข่าวกรองและการสืบสวน
                  </p>
                  <h2 className="mt-1 text-xl font-bold text-[#0F172A]">
                    รายงานการสืบสวนและวิเคราะห์ข่าวกรอง
                  </h2>
                  <p className="mt-1 text-sm font-medium text-[#334155]">{draft.title}</p>
                </div>
                <div className="text-right">
                  <p className="text-xs font-bold text-[#B91C1C]">ชั้นความลับ: {draft.classification}</p>
                  <p className="mt-1 font-mono text-xs text-[#475569] tabular-nums">
                    {draft.reportCode}
                  </p>
                  <p className="text-[11px] text-[#64748B] tabular-nums">
                    {formatThaiDateTime(draft.updatedAt)}
                  </p>
                </div>
              </div>

              <div className="mt-6 space-y-6 text-sm leading-relaxed text-[#0F172A]">
                <section>
                  <h3 className="border-b border-[#E2E8F0] pb-1 text-sm font-bold text-[#1E3A8A]">
                    1. บทสรุปผู้บริหาร
                  </h3>
                  <p className="mt-2 whitespace-pre-line">{draft.executiveSummary || '-'}</p>
                </section>

                <section>
                  <h3 className="border-b border-[#E2E8F0] pb-1 text-sm font-bold text-[#1E3A8A]">
                    2. ข้อเท็จจริงและผลการสืบสวนเบื้องต้น
                  </h3>
                  <p className="mt-2 whitespace-pre-line">{draft.factsAndFindings || '-'}</p>
                </section>

                {selectedCases.length > 0 && (
                  <section className="print-break-inside-avoid">
                    <h3 className="border-b border-[#E2E8F0] pb-1 text-sm font-bold text-[#1E3A8A]">
                      3. ตารางสรุปแฟ้มคดีและพิกัดสถานที่จริง
                    </h3>
                    <table className="mt-3 w-full border-collapse text-xs">
                      <thead>
                        <tr className="bg-[#F1F5F9] text-left">
                          <th className="border border-[#CBD5E1] px-2.5 py-2">รหัสคดี</th>
                          <th className="border border-[#CBD5E1] px-2.5 py-2">หัวข้อ / ประเภท</th>
                          <th className="border border-[#CBD5E1] px-2.5 py-2">สถานะ / ความเสี่ยง</th>
                          <th className="border border-[#CBD5E1] px-2.5 py-2">พิกัดสถานที่จริง</th>
                        </tr>
                      </thead>
                      <tbody>
                        {selectedCases.map((c) => (
                          <tr key={c.id}>
                            <td className="border border-[#CBD5E1] px-2.5 py-2 font-mono font-semibold whitespace-nowrap">
                              {c.caseCode}
                            </td>
                            <td className="border border-[#CBD5E1] px-2.5 py-2">
                              {c.title}
                              <div className="text-[11px] text-[#64748B]">
                                {CATEGORY_LABELS[c.category]}
                              </div>
                            </td>
                            <td className="border border-[#CBD5E1] px-2.5 py-2 whitespace-nowrap">
                              {STATUS_LABELS[c.status]}
                              <div className="text-[11px] font-medium">
                                {RISK_LABELS[c.riskLevel]}
                              </div>
                            </td>
                            <td className="border border-[#CBD5E1] px-2.5 py-2">
                              {c.location ? (
                                <>
                                  <div>{c.location.address}</div>
                                  <a
                                    href={buildGoogleMapsUrl(c.location.lat, c.location.lng)}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="font-mono text-[10px] text-[#1E3A8A] underline"
                                  >
                                    {c.location.lat.toFixed(5)}, {c.location.lng.toFixed(5)}
                                  </a>
                                </>
                              ) : (
                                '-'
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>

                    {suspectRows.length > 0 && (
                      <div className="mt-4">
                        <h4 className="text-xs font-bold text-[#0F172A]">
                          3.1 ข้อมูลผู้กระทำความผิด / ผู้ต้องสงสัย
                        </h4>
                        <table className="mt-2 w-full border-collapse text-xs">
                          <thead>
                            <tr className="bg-[#F1F5F9] text-left">
                              <th className="border border-[#CBD5E1] px-2.5 py-2">รหัสคดี</th>
                              <th className="border border-[#CBD5E1] px-2.5 py-2">ชื่อ–นามสกุล</th>
                              <th className="border border-[#CBD5E1] px-2.5 py-2">ชื่อเล่น</th>
                              <th className="border border-[#CBD5E1] px-2.5 py-2">ตำหนิรูปพรรณ</th>
                            </tr>
                          </thead>
                          <tbody>
                            {suspectRows.map((s) => (
                              <tr key={`${s.caseCode}-${s.id}`}>
                                <td className="border border-[#CBD5E1] px-2.5 py-2 font-mono font-semibold whitespace-nowrap">
                                  {s.caseCode}
                                </td>
                                <td className="border border-[#CBD5E1] px-2.5 py-2">
                                  {[s.firstName, s.lastName].filter(Boolean).join(' ') || '-'}
                                </td>
                                <td className="border border-[#CBD5E1] px-2.5 py-2">
                                  {s.nickname || '-'}
                                </td>
                                <td className="border border-[#CBD5E1] px-2.5 py-2">
                                  {s.distinguishingMarks || '-'}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}

                    {vehicleRows.length > 0 && (
                      <div className="mt-4">
                        <h4 className="text-xs font-bold text-[#0F172A]">
                          3.2 ลักษณะยานพาหนะที่เกี่ยวข้อง
                        </h4>
                        <table className="mt-2 w-full border-collapse text-xs">
                          <thead>
                            <tr className="bg-[#F1F5F9] text-left">
                              <th className="border border-[#CBD5E1] px-2.5 py-2">รหัสคดี</th>
                              <th className="border border-[#CBD5E1] px-2.5 py-2">ประเภท / ยี่ห้อ–รุ่น</th>
                              <th className="border border-[#CBD5E1] px-2.5 py-2">สี</th>
                              <th className="border border-[#CBD5E1] px-2.5 py-2">ทะเบียน</th>
                              <th className="border border-[#CBD5E1] px-2.5 py-2">ลักษณะเด่น</th>
                            </tr>
                          </thead>
                          <tbody>
                            {vehicleRows.map((v) => (
                              <tr key={`${v.caseCode}-${v.id}`}>
                                <td className="border border-[#CBD5E1] px-2.5 py-2 font-mono font-semibold whitespace-nowrap">
                                  {v.caseCode}
                                </td>
                                <td className="border border-[#CBD5E1] px-2.5 py-2">
                                  {[v.vehicleType, v.brandModel].filter(Boolean).join(' ') || '-'}
                                </td>
                                <td className="border border-[#CBD5E1] px-2.5 py-2">
                                  {v.color || '-'}
                                </td>
                                <td className="border border-[#CBD5E1] px-2.5 py-2 font-mono">
                                  {v.licensePlate || '-'}
                                </td>
                                <td className="border border-[#CBD5E1] px-2.5 py-2">
                                  {v.distinguishingDetails || '-'}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </section>
                )}

                <section>
                  <h3 className="border-b border-[#E2E8F0] pb-1 text-sm font-bold text-[#1E3A8A]">
                    4. การประเมินความเสี่ยง
                  </h3>
                  <p className="mt-2 whitespace-pre-line">{draft.riskAssessment || '-'}</p>
                </section>

                <section className="print-break-inside-avoid">
                  <h3 className="border-b border-[#E2E8F0] pb-1 text-sm font-bold text-[#1E3A8A]">
                    5. การวิเคราะห์และผังเชื่อมโยงเครือข่าย
                  </h3>
                  <p className="mt-2 whitespace-pre-line">{draft.networkAnalysis || '-'}</p>
                  {networkSnapshot && (
                    <figure className="mt-3 overflow-hidden rounded-lg border border-[#CBD5E1]">
                      <img
                        src={networkSnapshot.dataUrl}
                        alt="ผังเชื่อมโยงเครือข่ายการสืบสวน"
                        className="w-full"
                      />
                      <figcaption className="border-t border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1.5 text-[11px] text-[#475569]">
                        ภาพผังเชื่อมโยงเครือข่าย ({nodes.length} โหนด · {edges.length} เส้นเชื่อม)
                      </figcaption>
                    </figure>
                  )}
                </section>

                <section className="print-break-inside-avoid">
                  <h3 className="border-b border-[#E2E8F0] pb-1 text-sm font-bold text-[#1E3A8A]">
                    6. สรุปพิกัดสถานที่ แผนผัง และภาพประกอบหลักฐาน
                  </h3>
                  <p className="mt-2 whitespace-pre-line">{draft.locationBrief || '-'}</p>
                  {selectedCases.flatMap((c) =>
                    c.attachments.map((att) => ({ ...att, caseCode: c.caseCode }))
                  ).length > 0 && (
                    <div className="mt-3 grid grid-cols-2 gap-3">
                      {selectedCases
                        .flatMap((c) =>
                          c.attachments.map((att) => ({ ...att, caseCode: c.caseCode }))
                        )
                        .slice(0, 4)
                        .map((att) => (
                          <figure
                            key={att.id}
                            className="overflow-hidden rounded border border-[#CBD5E1]"
                          >
                            <SecureEvidenceImage
                              src={att.url}
                              alt={att.caption}
                              className="aspect-[4/3] w-full object-cover"
                            />
                            <figcaption className="bg-[#F8FAFC] px-2.5 py-1.5 text-[10px] text-[#475569]">
                              {att.caseCode} · {att.caption || att.name}
                            </figcaption>
                          </figure>
                        ))}
                    </div>
                  )}
                </section>

                <section>
                  <h3 className="border-b border-[#E2E8F0] pb-1 text-sm font-bold text-[#1E3A8A]">
                    7. ข้อเสนอแนะเชิงปฏิบัติขั้นถัดไป
                  </h3>
                  <p className="mt-2 whitespace-pre-line">{draft.recommendations || '-'}</p>
                </section>

                <footer className="border-t border-[#CBD5E1] pt-3 text-[10px] text-[#64748B]">
                  จัดทำโดย: {draft.preparedBy} · รายงานฉบับนี้ไม่ระบุข้อมูลตัวตนของผู้แจ้งเบาะแส
                  เพื่อความปลอดภัยสูงสุดตามมาตรฐาน IntelVault TH
                </footer>
              </div>
            </article>
          )}
        </div>
      </div>
    </div>
  );
}
