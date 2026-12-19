import { ArrowRight, FileText, MapPin, Network, Share2, ShieldAlert } from 'lucide-react';
import { formatThaiDate, formatThaiDateTime } from '../lib/formatUtils';
import type { CaseRecord, LineDispatchLog, NetworkNode } from '../types';
import { CATEGORY_LABELS, RISK_LABELS, STATUS_LABELS } from '../types';
import type { NavTab } from './Sidebar';

interface OverviewViewProps {
  cases: CaseRecord[];
  nodes: NetworkNode[];
  reportCount: number;
  lineLogs: LineDispatchLog[];
  onNavigate: (tab: NavTab) => void;
  onSelectCase: (caseId: string) => void;
  onShareLine: (record: CaseRecord) => void;
}

export function OverviewView({
  cases,
  nodes,
  reportCount,
  lineLogs,
  onNavigate,
  onSelectCase,
  onShareLine,
}: OverviewViewProps) {
  const highRiskCount = cases.filter((c) => c.riskLevel === 'high').length;
  const pinnedCount = cases.filter((c) => c.location !== null).length;
  const priorityCount = cases.filter((c) => c.category === 'narcotics' || c.category === 'theft').length;

  const categoryCounts: Record<string, number> = {
    narcotics: 0,
    theft: 0,
  };
  for (const c of cases) {
    categoryCounts[c.category] = (categoryCounts[c.category] || 0) + 1;
  }
  const sortedCategories = Object.entries(categoryCounts).sort((a, b) => {
    const rank = (k: string) => (k === 'narcotics' ? 0 : k === 'theft' ? 1 : 2);
    if (rank(a[0]) !== rank(b[0])) return rank(a[0]) - rank(b[0]);
    return b[1] - a[1];
  });

  const maxCatCount = Math.max(1, ...sortedCategories.map(([, n]) => n));

  return (
    <div className="space-y-8">
      {/* Editorial header */}
      <div className="flex flex-col justify-between gap-4 border-b border-[#E2E8F0] pb-6 md:flex-row md:items-end">
        <div>
          <p className="text-xs font-medium text-[#64748B]">
            ศูนย์รับแจ้งเบาะแสยาเสพติด โจรกรรมทรัพย์สิน และอาชญากรรมทุกประเภท
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-[#0F172A] md:text-3xl">
            ภาพรวมสถานการณ์และแฟ้มเบาะแส
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onNavigate('tipoff')}
            className="inline-flex items-center gap-2 rounded-lg bg-[#1E3A8A] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#172554] whitespace-nowrap shrink-0"
          >
            <ShieldAlert className="h-4 w-4" />
            แจ้งเบาะแสลับใหม่
          </button>
          <button
            type="button"
            onClick={() => onNavigate('map')}
            className="inline-flex items-center gap-2 rounded-lg border border-[#CBD5E1] bg-white px-4 py-2 text-sm font-medium text-[#0F172A] transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <MapPin className="h-4 w-4 text-[#1E3A8A]" />
            เปิดแผนที่พิกัดจริง
          </button>
        </div>
      </div>

      {/* 4-column unboxed hairline KPI strip */}
      <div className="grid grid-cols-2 divide-y divide-[#E2E8F0] overflow-hidden rounded-xl border border-[#E2E8F0] bg-white md:grid-cols-4 md:divide-x md:divide-y-0">
        <div className="p-5">
          <p className="text-xs font-medium text-[#64748B]">แฟ้มเบาะแสทั้งหมด</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#0F172A] tabular-nums">
            {cases.length}
          </p>
          <p className="mt-1 text-xs text-[#64748B]">
            ยาเสพติด/โจรกรรม <span className="font-mono tabular-nums">{priorityCount}</span> คดี
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-[#64748B]">ความเสี่ยงสูง (เร่งด่วน)</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#B91C1C] tabular-nums">
            {highRiskCount}
          </p>
          <p className="mt-1 text-xs text-[#64748B]">ควรเฝ้าระวังและตรวจสอบ</p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-[#64748B]">จุดพิกัดบน Google Maps</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#1E3A8A] tabular-nums">
            {pinnedCount}
          </p>
          <p className="mt-1 text-xs text-[#64748B]">
            เชื่อมโยง <span className="font-mono tabular-nums">{nodes.length}</span> โหนดเครือข่าย
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-[#64748B]">รายงานและส่งออก LINE</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#0F172A] tabular-nums">
            {reportCount}
          </p>
          <p className="mt-1 text-xs text-[#64748B]">
            ส่งเข้า LINE แล้ว <span className="font-mono tabular-nums">{lineLogs.length}</span> ครั้ง
          </p>
        </div>
      </div>

      {/* Main split: Recent cases table + Category distribution & quick links */}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-white lg:col-span-2">
          <div className="flex items-center justify-between border-b border-[#E2E8F0] px-5 py-4">
            <h2 className="text-sm font-semibold text-[#0F172A]">รายการเบาะแสและคดีล่าสุด</h2>
            <button
              type="button"
              onClick={() => onNavigate('cases')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#1E3A8A] hover:underline whitespace-nowrap shrink-0"
            >
              ดูทั้งหมด
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {cases.length === 0 ? (
            <div className="p-10 text-center text-sm text-[#64748B]">
              ยังไม่มีข้อมูลเบาะแสในระบบ กรุณากด “แจ้งเบาะแสลับใหม่” เพื่อเริ่มต้น
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-xs font-medium text-[#64748B]">
                    <th className="px-5 py-3">รหัสคดี / หัวข้อ</th>
                    <th className="px-4 py-3 whitespace-nowrap">ระดับความเสี่ยง</th>
                    <th className="px-4 py-3 whitespace-nowrap">สถานะ</th>
                    <th className="px-4 py-3 text-right whitespace-nowrap">การดำเนินการ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {cases.slice(0, 6).map((c) => (
                    <tr key={c.id} className="transition-colors hover:bg-[#F8FAFC]">
                      <td className="px-5 py-3.5">
                        <button
                          type="button"
                          onClick={() => {
                            onSelectCase(c.id);
                            onNavigate('cases');
                          }}
                          className="text-left"
                        >
                          <p className="font-medium text-[#0F172A] hover:text-[#1E3A8A]">
                            {c.title}
                          </p>
                          <p className="mt-0.5 text-xs text-[#64748B]">
                            <span className="font-mono tabular-nums">{c.caseCode}</span>
                            <span className="mx-1.5" aria-hidden="true">
                              ·
                            </span>
                            {CATEGORY_LABELS[c.category]}
                            <span className="mx-1.5" aria-hidden="true">
                              ·
                            </span>
                            <span className="tabular-nums">{formatThaiDate(c.submittedAt)}</span>
                          </p>
                        </button>
                      </td>
                      <td
                        className={`px-4 py-3.5 text-xs font-medium whitespace-nowrap ${
                          c.riskLevel === 'high'
                            ? 'text-[#B91C1C]'
                            : c.riskLevel === 'medium'
                              ? 'text-[#B45309]'
                              : 'text-[#15803D]'
                        }`}
                      >
                        {RISK_LABELS[c.riskLevel]}
                      </td>
                      <td className="px-4 py-3.5 text-xs text-[#475569] whitespace-nowrap">
                        {STATUS_LABELS[c.status]}
                      </td>
                      <td className="px-4 py-3.5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onShareLine(c)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#059669] hover:text-[#047857]"
                          title="ส่งออกพิกัดเข้า LINE"
                        >
                          <Share2 className="h-3.5 w-3.5" />
                          LINE
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="space-y-6">
          <div className="rounded-xl border border-[#E2E8F0] bg-white p-5">
            <h2 className="text-sm font-semibold text-[#0F172A]">สัดส่วนตามประเภทความผิด</h2>
            <div className="mt-4 space-y-3">
              {sortedCategories.length === 0 ? (
                <p className="text-xs text-[#64748B]">ยังไม่มีสถิติ</p>
              ) : (
                sortedCategories.map(([cat, count]) => (
                  <div key={cat}>
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[#334155]">
                        {CATEGORY_LABELS[cat as keyof typeof CATEGORY_LABELS] || cat}
                      </span>
                      <span className="font-mono font-medium text-[#0F172A] tabular-nums">
                        {count}
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#F1F5F9]">
                      <div
                        className="h-full rounded-full bg-[#1E3A8A]"
                        style={{ width: `${Math.round((count / maxCatCount) * 100)}%` }}
                      />
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="rounded-xl border border-[#E2E8F0] bg-white p-5">
            <h2 className="text-sm font-semibold text-[#0F172A]">ทางลัดงานสืบสวน</h2>
            <div className="mt-3 divide-y divide-[#F1F5F9]">
              <button
                type="button"
                onClick={() => onNavigate('network')}
                className="flex w-full items-center justify-between py-2.5 text-left text-xs font-medium text-[#334155] hover:text-[#1E3A8A]"
              >
                <span className="inline-flex items-center gap-2">
                  <Network className="h-4 w-4 text-[#64748B]" />
                  วิเคราะห์ผังเครือข่ายความสัมพันธ์
                </span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('reports')}
                className="flex w-full items-center justify-between py-2.5 text-left text-xs font-medium text-[#334155] hover:text-[#1E3A8A]"
              >
                <span className="inline-flex items-center gap-2">
                  <FileText className="h-4 w-4 text-[#64748B]" />
                  ประมวลผลรายงานส่งออก PDF / Word
                </span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {lineLogs.length > 0 && (
            <div className="rounded-xl border border-[#E2E8F0] bg-white p-5">
              <h2 className="text-sm font-semibold text-[#0F172A]">ประวัติการส่งเข้า LINE ล่าสุด</h2>
              <div className="mt-3 space-y-2.5">
                {lineLogs.slice(0, 3).map((log) => (
                  <div key={log.id} className="text-xs">
                    <p className="font-medium text-[#0F172A] truncate">
                      <span className="font-mono">{log.caseCode}</span> · {log.title}
                    </p>
                    <p className="text-[#64748B] tabular-nums">
                      {log.channel === 'messaging_api' ? 'LINE API' : 'ลิงก์แชร์'} ·{' '}
                      {log.status === 'sent'
                        ? 'ส่งสำเร็จ'
                        : log.status === 'opened'
                          ? 'เปิดแชร์แล้ว'
                          : 'ส่งไม่สำเร็จ'}{' '}
                      · {formatThaiDateTime(log.dispatchedAt)}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
