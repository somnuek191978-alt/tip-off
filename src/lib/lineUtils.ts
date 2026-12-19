import { CATEGORY_LABELS, RISK_LABELS } from '../types';
import type { CaseRecord, LocationInfo } from '../types';

export function buildGoogleMapsUrl(lat: number, lng: number): string {
  return `https://maps.google.com/?q=${lat.toFixed(6)},${lng.toFixed(6)}`;
}

export function buildLineShareUrl(message: string): string {
  return `https://line.me/R/share?text=${encodeURIComponent(message)}`;
}

export function buildCaseLineMessage(record: CaseRecord): string {
  const lines = [
    `[แจ้งเบาะแส/พิกัดสืบสวน] ${record.caseCode}`,
    `หัวข้อ: ${record.title}`,
    `หมวดหมู่: ${CATEGORY_LABELS[record.category]}`,
    `ระดับ: ${RISK_LABELS[record.riskLevel]}`,
    `วันที่เกิดเหตุ: ${record.incidentDate}`,
  ];
  if (record.location) {
    lines.push(`สถานที่: ${record.location.address}`);
    if (record.location.landmark) {
      lines.push(`จุดสังเกต: ${record.location.landmark}`);
    }
    lines.push(`พิกัด GPS: ${record.location.lat.toFixed(6)}, ${record.location.lng.toFixed(6)}`);
    lines.push(`Google Maps: ${buildGoogleMapsUrl(record.location.lat, record.location.lng)}`);
  }
  if (record.suspects && record.suspects.length > 0) {
    lines.push('');
    lines.push('ผู้กระทำความผิด:');
    record.suspects.slice(0, 4).forEach((s, i) => {
      const fullName = [s.firstName, s.lastName].filter(Boolean).join(' ') || 'ไม่ทราบชื่อจริง';
      const nick = s.nickname ? ` (ชื่อเล่น: ${s.nickname})` : '';
      const marks = s.distinguishingMarks ? ` | ตำหนิ: ${s.distinguishingMarks}` : '';
      lines.push(`${i + 1}. ${fullName}${nick}${marks}`);
    });
  }
  if (record.vehicles && record.vehicles.length > 0) {
    lines.push('');
    lines.push('ยานพาหนะ:');
    record.vehicles.slice(0, 4).forEach((v, i) => {
      const parts = [
        v.vehicleType,
        v.brandModel,
        v.color ? `สี${v.color}` : '',
        v.licensePlate ? `ทะเบียน ${v.licensePlate}` : '',
        v.distinguishingDetails ? `(${v.distinguishingDetails})` : '',
      ].filter(Boolean);
      lines.push(`${i + 1}. ${parts.join(' ')}`);
    });
  }
  const summaryText = record.aiAnalysis?.summary || record.description;
  lines.push('');
  lines.push(`สรุป: ${summaryText.slice(0, 380)}`);
  lines.push('');
  lines.push('(ส่งจากระบบ IntelVault TH — ไม่เปิดเผยข้อมูลผู้แจ้ง)');
  return lines.join('\n');
}

export function buildLocationLineMessage(title: string, location: LocationInfo, refCode = 'PIN'): string {
  return [
    `[แชร์พิกัดสถานที่จริง] ${refCode}`,
    `หัวข้อ: ${title}`,
    `สถานที่: ${location.address}`,
    location.landmark ? `จุดสังเกต: ${location.landmark}` : '',
    `พิกัด GPS: ${location.lat.toFixed(6)}, ${location.lng.toFixed(6)}`,
    `นำทาง Google Maps: ${buildGoogleMapsUrl(location.lat, location.lng)}`,
  ]
    .filter(Boolean)
    .join('\n');
}
