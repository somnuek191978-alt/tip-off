import { useState } from 'react';
import { ExternalLink, MapPin, Share2 } from 'lucide-react';
import { buildGoogleMapsUrl } from '../lib/lineUtils';
import type { CaseRecord } from '../types';
import { CATEGORY_LABELS, RISK_LABELS, STATUS_LABELS } from '../types';
import { GoogleMapCanvas } from './GoogleMapCanvas';

interface MapAndDiagramsViewProps {
  cases: CaseRecord[];
  onShareLine: (record: CaseRecord) => void;
  onSelectCaseForDetail: (caseId: string) => void;
}

export function MapAndDiagramsView({
  cases,
  onShareLine,
  onSelectCaseForDetail,
}: MapAndDiagramsViewProps) {
  const [riskFilter, setRiskFilter] = useState<'all' | 'high' | 'medium' | 'low'>('all');
  const [selectedCaseId, setSelectedCaseId] = useState<string | null>(
    cases.find((c) => c.location)?.id || null
  );
  const [previewDiagram, setPreviewDiagram] = useState<{
    url: string;
    caption: string;
    caseCode: string;
  } | null>(null);

  const pinnedCases = cases.filter((c) => {
    if (!c.location) return false;
    if (riskFilter !== 'all' && c.riskLevel !== riskFilter) return false;
    return true;
  });

  const allDiagrams = cases.flatMap((c) =>
    c.attachments
      .filter((a) => a.kind === 'site_diagram' || a.kind === 'evidence_photo' || a.kind === 'document')
      .map((a) => ({
        ...a,
        caseCode: c.caseCode,
        caseTitle: c.title,
        caseId: c.id,
      }))
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 border-b border-[#E2E8F0] pb-5 md:flex-row md:items-end">
        <div>
          <p className="text-xs font-medium text-[#64748B]">
            พิกัดภูมิศาสตร์จริง (Google Maps) และแผนผังสถานที่เกิดเหตุ
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-[#0F172A]">
            แผนที่พิกัดจริงและแผนผังประกอบการสืบสวน
          </h1>
        </div>

        <div className="inline-flex rounded-lg bg-[#F1F5F9] p-1 text-xs">
          {(
            [
              { id: 'all', label: 'ทั้งหมด' },
              { id: 'high', label: 'เสี่ยงสูง' },
              { id: 'medium', label: 'ปานกลาง' },
              { id: 'low', label: 'เสี่ยงต่ำ' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setRiskFilter(item.id)}
              className={`rounded-md px-3 py-1.5 font-medium transition-colors whitespace-nowrap shrink-0 ${
                riskFilter === item.id
                  ? 'bg-white text-[#0F172A] shadow-sm'
                  : 'text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Map + pinned sidebar list */}
      <div className="grid gap-6 xl:grid-cols-12">
        <div className="xl:col-span-8">
          <GoogleMapCanvas
            mode="explorer"
            heightClass="h-[520px]"
            cases={pinnedCases}
            selectedCaseId={selectedCaseId}
            onSelectCase={(rec) => setSelectedCaseId(rec ? rec.id : null)}
            onShareLine={onShareLine}
          />
          <p className="mt-2 text-[11px] text-[#64748B]">
            สีหมุด: แดง = ความเสี่ยงสูง · อำพัน = ความเสี่ยงปานกลาง · เขียว = ความเสี่ยงต่ำ ·
            คลิกที่หมุดเพื่อเปิดรายละเอียด นำทาง หรือส่งพิกัดเข้า LINE
          </p>
        </div>

        <div className="flex max-h-[548px] flex-col overflow-hidden rounded-xl border border-[#E2E8F0] bg-white xl:col-span-4">
          <div className="border-b border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3 text-xs font-medium text-[#64748B]">
            จุดพิกัดที่ปักหมุดแล้ว ({pinnedCases.length})
          </div>
          {pinnedCases.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#64748B]">ไม่มีจุดพิกัดตรงกับตัวกรอง</div>
          ) : (
            <div className="divide-y divide-[#F1F5F9] overflow-y-auto">
              {pinnedCases.map((c) => {
                const selected = c.id === selectedCaseId;
                return (
                  <div
                    key={c.id}
                    className={`p-4 transition-colors ${selected ? 'bg-[#EFF6FF]' : 'hover:bg-[#F8FAFC]'}`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedCaseId(c.id)}
                      className="w-full text-left"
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
                      <p className="mt-1 text-sm font-semibold text-[#0F172A]">{c.title}</p>
                      <p className="mt-1 flex items-start gap-1 text-xs text-[#475569]">
                        <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#64748B]" />
                        <span>{c.location?.address}</span>
                      </p>
                      <p className="mt-1 font-mono text-[11px] text-[#64748B] tabular-nums">
                        {c.location?.lat.toFixed(6)}, {c.location?.lng.toFixed(6)} ·{' '}
                        {CATEGORY_LABELS[c.category]} · {STATUS_LABELS[c.status]}
                      </p>
                    </button>

                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onShareLine(c)}
                        className="inline-flex items-center gap-1 rounded-md bg-[#06C755] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#05A848]"
                      >
                        <Share2 className="h-3 w-3" />
                        ส่งพิกัดเข้า LINE
                      </button>
                      {c.location && (
                        <a
                          href={buildGoogleMapsUrl(c.location.lat, c.location.lng)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-md border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-[11px] font-medium text-[#1E3A8A] hover:bg-slate-50"
                        >
                          นำทาง
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => onSelectCaseForDetail(c.id)}
                        className="ml-auto text-[11px] font-medium text-[#475569] hover:text-[#0F172A] hover:underline"
                      >
                        ดูแฟ้มคดี
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Site Diagrams & Evidence Photos Section */}
      <div className="rounded-xl border border-[#E2E8F0] bg-white p-6">
        <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-4">
          <div>
            <h2 className="text-sm font-semibold text-[#0F172A]">
              คลังภาพประกอบและแผนผังสถานที่เกิดเหตุ ({allDiagrams.length})
            </h2>
            <p className="mt-0.5 text-xs text-[#64748B]">
              คลิกที่ภาพเพื่อขยายดูรายละเอียดสำหรับประกอบการวางแผนและแนบรายงานสืบสวน
            </p>
          </div>
        </div>

        {allDiagrams.length === 0 ? (
          <p className="py-8 text-center text-xs text-[#64748B]">
            ยังไม่มีภาพประกอบหรือแผนผังสถานที่ในระบบ สามารถอัปโหลดได้ในหน้าแจ้งเบาะแสหรือคลังคดี
          </p>
        ) : (
          <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {allDiagrams.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() =>
                  setPreviewDiagram({
                    url: item.url,
                    caption: item.caption || item.name,
                    caseCode: item.caseCode,
                  })
                }
                className="overflow-hidden rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-left transition-colors hover:border-[#1E3A8A]"
              >
                <img
                  src={item.url}
                  alt={item.caption}
                  referrerPolicy="no-referrer"
                  className="aspect-[4/3] w-full object-cover"
                />
                <div className="p-3">
                  <p className="font-mono text-[11px] font-medium text-[#1E3A8A]">
                    {item.caseCode} ·{' '}
                    {item.kind === 'site_diagram' ? 'แผนผังสถานที่' : 'ภาพประกอบหลักฐาน'}
                  </p>
                  <p className="mt-0.5 line-clamp-2 text-xs font-medium text-[#0F172A]">
                    {item.caption || item.name}
                  </p>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Lightbox preview */}
      {previewDiagram && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/75 p-4"
          onClick={() => setPreviewDiagram(null)}
        >
          <div
            className="max-h-[90vh] max-w-4xl overflow-hidden rounded-xl bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#E2E8F0] px-5 py-3">
              <p className="text-sm font-semibold text-[#0F172A]">
                <span className="font-mono text-[#1E3A8A]">{previewDiagram.caseCode}</span> ·{' '}
                {previewDiagram.caption}
              </p>
              <button
                type="button"
                onClick={() => setPreviewDiagram(null)}
                className="rounded-lg border border-[#CBD5E1] px-3 py-1 text-xs font-medium text-[#334155] hover:bg-slate-50"
              >
                ปิด
              </button>
            </div>
            <img
              src={previewDiagram.url}
              alt={previewDiagram.caption}
              className="max-h-[78vh] w-full object-contain bg-[#F8FAFC] p-2"
            />
          </div>
        </div>
      )}
    </div>
  );
}
