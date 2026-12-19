import {
  FileText,
  FolderOpen,
  LayoutDashboard,
  MapPin,
  Network,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';

export type NavTab =
  | 'overview'
  | 'tipoff'
  | 'cases'
  | 'map'
  | 'network'
  | 'reports'
  | 'drive';

interface SidebarProps {
  activeTab: NavTab;
  onSelect: (tab: NavTab) => void;
  caseCount: number;
  reportCount: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: Array<{
  id: NavTab;
  label: string;
  sub: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: 'overview', label: 'ภาพรวมข่าวกรอง', sub: 'สรุปคดีและความเคลื่อนไหว', icon: LayoutDashboard },
  { id: 'tipoff', label: 'แจ้งเบาะแสลับ', sub: 'ไม่เปิดเผยตัวตน / ติดตามรหัส', icon: ShieldAlert },
  { id: 'cases', label: 'คลังคดีและวิเคราะห์ AI', sub: 'สกัดบุคคลและประเมินความเสี่ยง', icon: FolderOpen },
  { id: 'map', label: 'แผนที่และแผนผังจริง', sub: 'Google Maps และแชร์ LINE', icon: MapPin },
  { id: 'network', label: 'ผังเครือข่ายสืบสวน', sub: 'เชื่อมโยงความสัมพันธ์', icon: Network },
  { id: 'reports', label: 'รายงานสืบสวน', sub: 'ส่งออก PDF และ Word', icon: FileText },
  { id: 'drive', label: 'ฐานข้อมูล Google Drive', sub: 'โครงสร้างโฟลเดอร์และสำรองข้อมูล', icon: ShieldCheck },
];

export function Sidebar({
  activeTab,
  onSelect,
  caseCount,
  reportCount,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const navContent = (
    <div className="flex h-full flex-col border-r border-[#E2E8F0] bg-white">
      <div className="flex h-16 items-center justify-between border-b border-[#E2E8F0] px-5">
        <span className="font-display text-lg font-bold tracking-tight text-[#0F172A] whitespace-nowrap">
          IntelVault TH
        </span>
        <button
          type="button"
          onClick={onCloseMobile}
          className="rounded-lg p-1.5 text-[#64748B] hover:bg-slate-100 lg:hidden"
          aria-label="ปิดเมนู"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelect(item.id);
                onCloseMobile();
              }}
              className={`group flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-colors ${
                active
                  ? 'bg-[#EFF6FF] text-[#1E3A8A]'
                  : 'text-[#334155] hover:bg-[#F8FAFC] hover:text-[#0F172A]'
              }`}
            >
              <Icon
                className={`h-4 w-4 shrink-0 ${
                  active ? 'text-[#1E3A8A]' : 'text-[#64748B] group-hover:text-[#334155]'
                }`}
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{item.label}</p>
                <p className="truncate text-[11px] text-[#64748B]">{item.sub}</p>
              </div>
              {item.id === 'cases' && (
                <span className="font-mono text-xs text-[#64748B] tabular-nums">{caseCount}</span>
              )}
              {item.id === 'reports' && (
                <span className="font-mono text-xs text-[#64748B] tabular-nums">{reportCount}</span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="border-t border-[#E2E8F0] px-5 py-4 text-xs text-[#64748B]">
        <p className="font-medium text-[#334155]">การคุ้มครองผู้แจ้งข่าว</p>
        <p className="mt-1 leading-relaxed">
          ไม่บันทึก IP Address หรือข้อมูลระบุตัวตน พร้อมล้างค่าเมทาดาทาภาพอัตโนมัติก่อนจัดเก็บ
        </p>
      </div>
    </div>
  );

  return (
    <>
      <aside className="no-print hidden w-[256px] shrink-0 lg:sticky lg:top-0 lg:block lg:h-screen">
        {navContent}
      </aside>

      {mobileOpen && (
        <div className="no-print fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-slate-900/35" onClick={onCloseMobile} />
          <aside className="relative z-10 h-full w-[264px] max-w-[85vw]">{navContent}</aside>
        </div>
      )}
    </>
  );
}
