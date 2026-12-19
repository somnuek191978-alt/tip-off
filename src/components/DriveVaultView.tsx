import { useState } from 'react';
import {
  CloudUpload,
  Download,
  FileJson,
  Folder,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { saveAs } from 'file-saver';
import { apiFetch } from '../lib/apiClient';
import { formatBytes, formatThaiDateTime } from '../lib/formatUtils';
import type { VaultData } from '../types';

interface DriveVaultViewProps {
  vault: VaultData;
  onVaultImported: (next: VaultData) => void;
}

export function DriveVaultView({ vault, onVaultImported }: DriveVaultViewProps) {
  const [selectedFolder, setSelectedFolder] = useState<string>('01_Anonymous_Tips');
  const [oauthToken, setOauthToken] = useState('');
  const [syncing, setSyncing] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err' | 'info'; text: string } | null>(null);

  const folders = [
    {
      id: '01_Anonymous_Tips',
      label: '01_Anonymous_Tips',
      desc: 'แฟ้มข้อมูลเบาะแสลับและบันทึกการติดตามนิรนาม',
      count: vault.cases.length,
    },
    {
      id: '02_Evidence_Images',
      label: '02_Evidence_Images',
      desc: 'ภาพประกอบหลักฐานที่ล้างข้อมูล EXIF/GPS แล้ว',
      count: vault.cases.reduce(
        (acc, c) => acc + c.attachments.filter((a) => a.kind !== 'site_diagram').length,
        0
      ),
    },
    {
      id: '03_Site_Diagrams',
      label: '03_Site_Diagrams',
      desc: 'แผนผังสถานที่เกิดเหตุและพิกัด GPS จริง',
      count: vault.cases.reduce(
        (acc, c) => acc + c.attachments.filter((a) => a.kind === 'site_diagram').length,
        0
      ),
    },
    {
      id: '04_Network_Graphs',
      label: '04_Network_Graphs',
      desc: 'ข้อมูลโหนดและความสัมพันธ์เครือข่ายสืบสวน',
      count: vault.nodes.length,
    },
    {
      id: '05_Reports_PDF_DOCX',
      label: '05_Reports_PDF_DOCX',
      desc: 'รายงานสรุปผลการสืบสวนสำหรับส่งออก PDF / Word',
      count: vault.reports.length,
    },
  ];

  const handleExportBackup = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      structure: 'IntelVault_TH_Database',
      cases: vault.cases,
      nodes: vault.nodes,
      edges: vault.edges,
      reports: vault.reports,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    saveAs(blob, `IntelVault_Drive_Backup_${new Date().toISOString().slice(0, 10)}.json`);
    setNotice({
      type: 'ok',
      text: 'ดาวน์โหลดชุดสำรองฐานข้อมูล (.json) เรียบร้อยแล้ว สามารถนำไปเก็บในโฟลเดอร์ Google Drive ของคุณได้ทันที',
    });
  };

  const handleImportBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const res = await apiFetch('/api/vault/import?mode=merge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice({ type: 'err', text: data.error || 'นำเข้าไฟล์สำรองไม่สำเร็จ' });
        return;
      }
      onVaultImported(data.vault);
      setNotice({ type: 'ok', text: 'นำเข้าและผสานข้อมูลจากชุดสำรองสำเร็จแล้ว' });
    } catch {
      setNotice({ type: 'err', text: 'รูปแบบไฟล์ JSON ไม่ถูกต้อง' });
    }
  };

  const handleDirectDriveSync = async () => {
    if (!oauthToken.trim()) {
      setNotice({
        type: 'info',
        text: 'กรุณาระบุ Google Drive OAuth Access Token (สิทธิ์ drive.file) หรือใช้ปุ่มดาวน์โหลดชุดสำรองเพื่ออัปโหลดเข้า Google Drive ด้วยตนเอง',
      });
      return;
    }
    setSyncing(true);
    setNotice(null);
    try {
      const res = await apiFetch('/api/drive/sync', {
        method: 'POST',
        headers: { 'X-Drive-Access-Token': `Bearer ${oauthToken.trim()}` },
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice({ type: 'err', text: data.error || 'ซิงก์เข้า Google Drive ไม่สำเร็จ' });
        return;
      }
      onVaultImported({ ...vault, driveSync: data.driveSync });
      setOauthToken('');
      setNotice({
        type: 'ok',
        text: `สร้างโฟลเดอร์และอัปโหลดไฟล์สำรอง ${data.snapshotName} เข้า Google Drive สำเร็จแล้ว`,
      });
    } catch {
      setNotice({ type: 'err', text: 'เกิดข้อผิดพลาดในการเชื่อมต่อ Google Drive API' });
    } finally {
      setSyncing(false);
    }
  };

  const folderFiles = (() => {
    if (selectedFolder === '01_Anonymous_Tips') {
      return vault.cases.map((c) => ({
        id: c.id,
        name: `${c.caseCode}_anonymous_record.json`,
        meta: `${c.title} · อัปเดต ${formatThaiDateTime(c.updatedAt)}`,
      }));
    }
    if (selectedFolder === '02_Evidence_Images') {
      return vault.cases.flatMap((c) =>
        c.attachments
          .filter((a) => a.kind !== 'site_diagram')
          .map((a) => ({
            id: a.id,
            name: `${c.caseCode}_${a.name}`,
            meta: `${a.caption} · ${formatBytes(a.sizeBytes)}`,
          }))
      );
    }
    if (selectedFolder === '03_Site_Diagrams') {
      return vault.cases.flatMap((c) =>
        c.attachments
          .filter((a) => a.kind === 'site_diagram')
          .map((a) => ({
            id: a.id,
            name: `${c.caseCode}_${a.name}`,
            meta: `${a.caption} · ${formatBytes(a.sizeBytes)}`,
          }))
      );
    }
    if (selectedFolder === '04_Network_Graphs') {
      return vault.nodes.map((n) => ({
        id: n.id,
        name: `node_${n.type}_${n.id}.json`,
        meta: `${n.label} · ${n.detail || '-'}`,
      }));
    }
    return vault.reports.map((r) => ({
      id: r.id,
      name: `${r.reportCode}_dossier.docx`,
      meta: `${r.title} · ชั้นความลับ: ${r.classification}`,
    }));
  })();

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 border-b border-[#E2E8F0] pb-5 md:flex-row md:items-end">
        <div>
          <p className="text-xs font-medium text-[#64748B]">
            โครงสร้างคลังเอกสารความปลอดภัยสูง · /IntelVault_TH_Database
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-[#0F172A]">
            ฐานข้อมูลรูปแบบ Google Drive
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportBackup}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#1E3A8A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#172554] whitespace-nowrap"
          >
            <Download className="h-4 w-4" />
            ส่งออกชุดสำรอง (.json)
          </button>
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-4 py-2 text-xs font-medium text-[#0F172A] hover:bg-slate-50 whitespace-nowrap">
            <Upload className="h-4 w-4" />
            นำเข้าชุดสำรอง
            <input
              type="file"
              accept="application/json"
              onChange={(e) => void handleImportBackup(e)}
              className="sr-only"
            />
          </label>
        </div>
      </div>

      {notice && (
        <div
          className={`rounded-lg border px-4 py-3 text-xs ${
            notice.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-[#15803D]'
              : notice.type === 'info'
                ? 'border-amber-200 bg-amber-50 text-[#B45309]'
                : 'border-red-200 bg-red-50 text-[#B91C1C]'
          }`}
        >
          {notice.text}
        </div>
      )}

      {/* Folder grid */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {folders.map((folder) => {
          const active = selectedFolder === folder.id;
          return (
            <button
              key={folder.id}
              type="button"
              onClick={() => setSelectedFolder(folder.id)}
              className={`rounded-xl border p-4 text-left transition-colors ${
                active
                  ? 'border-[#1E3A8A] bg-[#EFF6FF]'
                  : 'border-[#E2E8F0] bg-white hover:bg-[#F8FAFC]'
              }`}
            >
              <div className="flex items-center justify-between">
                <Folder className={`h-5 w-5 ${active ? 'text-[#1E3A8A]' : 'text-[#64748B]'}`} />
                <span className="font-mono text-xs font-semibold text-[#0F172A] tabular-nums">
                  {folder.count}
                </span>
              </div>
              <p className="mt-3 truncate font-mono text-xs font-semibold text-[#0F172A]">
                {folder.label}
              </p>
              <p className="mt-1 line-clamp-2 text-[11px] text-[#64748B]">{folder.desc}</p>
            </button>
          );
        })}
      </div>

      <div className="grid gap-6 xl:grid-cols-12">
        {/* File browser */}
        <div className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-white xl:col-span-7">
          <div className="border-b border-[#E2E8F0] bg-[#F8FAFC] px-5 py-3 text-xs font-medium text-[#334155]">
            IntelVault_TH_Database / <span className="font-mono font-semibold">{selectedFolder}</span>
          </div>
          {folderFiles.length === 0 ? (
            <div className="p-10 text-center text-xs text-[#64748B]">ยังไม่มีไฟล์ในโฟลเดอร์นี้</div>
          ) : (
            <div className="divide-y divide-[#F1F5F9]">
              {folderFiles.map((f) => (
                <div key={f.id} className="flex items-start gap-3 px-5 py-3.5 text-xs">
                  <FileJson className="mt-0.5 h-4 w-4 shrink-0 text-[#64748B]" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-mono font-medium text-[#0F172A]">{f.name}</p>
                    <p className="mt-0.5 truncate text-[#64748B]">{f.meta}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Direct Google Drive API sync card */}
        <div className="space-y-4 rounded-xl border border-[#E2E8F0] bg-white p-6 xl:col-span-5">
          <div className="flex items-start gap-3">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#1E3A8A]" />
            <div>
              <h2 className="text-sm font-semibold text-[#0F172A]">ซิงก์ตรงเข้า Google Drive API</h2>
              <p className="mt-1 text-xs leading-relaxed text-[#64748B]">
                ระบบจะสร้างโครงสร้างโฟลเดอร์ทั้ง 5 โฟลเดอร์ใน Google Drive ของคุณโดยอัตโนมัติและอัปโหลดไฟล์สำรองฉบับล่าสุด โดยใช้โทเค็นในหน่วยความจำเท่านั้น (ไม่บันทึกโทเค็นลงเซิร์ฟเวอร์)
              </p>
            </div>
          </div>

          <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 text-xs text-[#475569]">
            <p className="font-medium text-[#0F172A]">สถานะการซิงก์ล่าสุด</p>
            <p className="mt-1 tabular-nums">
              {vault.driveSync.lastSyncedAt
                ? `ซิงก์สำเร็จเมื่อ ${formatThaiDateTime(vault.driveSync.lastSyncedAt)} (${vault.driveSync.syncedFileCount} รายการ)`
                : 'ยังไม่ได้ซิงก์ขึ้น Google Drive — ข้อมูลปัจจุบันถูกจัดเก็บอย่างปลอดภัยในฐานข้อมูลเซิร์ฟเวอร์'}
            </p>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#334155]">
              Google OAuth Access Token (สิทธิ์ drive.file)
            </label>
            <input
              type="password"
              value={oauthToken}
              onChange={(e) => setOauthToken(e.target.value)}
              placeholder="วาง Access Token ชั่วคราวเพื่อซิงก์ทันที..."
              className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs focus:border-[#1E3A8A] focus:outline-none"
            />
          </div>

          <button
            type="button"
            disabled={syncing}
            onClick={() => void handleDirectDriveSync()}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#0F172A] px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
          >
            <CloudUpload className="h-4 w-4" />
            {syncing ? 'กำลังอัปโหลดขึ้น Google Drive...' : 'สร้างโฟลเดอร์และซิงก์เข้า Google Drive'}
          </button>

          <p className="text-[11px] leading-relaxed text-[#64748B]">
            * หมายเหตุ: หากยังไม่มี Token สำหรับซิงก์อัตโนมัติ สามารถกดปุ่ม “ส่งออกชุดสำรอง (.json)”
            ด้านบนแล้วอัปโหลดเข้าสู่ Google Drive ของคุณได้โดยตรง
          </p>
        </div>
      </div>
    </div>
  );
}
