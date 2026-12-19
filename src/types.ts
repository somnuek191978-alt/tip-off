export type OffenseCategory =
  | 'narcotics'
  | 'theft'
  | 'fraud'
  | 'laundering'
  | 'gambling'
  | 'corruption'
  | 'trafficking'
  | 'contraband'
  | 'other';

export type RiskLevel = 'high' | 'medium' | 'low';

export type CaseStatus = 'new' | 'reviewing' | 'investigating' | 'verified' | 'closed';

export type NodeType = 'person' | 'org' | 'location' | 'account' | 'vehicle' | 'evidence';

export interface CaseAttachment {
  id: string;
  name: string;
  kind: 'evidence_photo' | 'site_diagram' | 'document';
  mimeType: string;
  url: string; // Either /src/assets/images/... or stripped clean data: URL
  caption: string;
  sizeBytes: number;
  uploadedAt: string;
  metadataStripped: boolean;
}

export interface LocationInfo {
  lat: number;
  lng: number;
  address: string;
  landmark?: string;
}

export interface ExtractedEntity {
  name: string;
  type: NodeType;
  detail: string;
}

export interface AiAnalysisResult {
  summary: string;
  riskLevel: RiskLevel;
  credibilityNote: string;
  offenseIndicators: string[];
  keyEntities: ExtractedEntity[];
  recommendedActions: string[];
  suggestedLinks: string[];
  analyzedAt: string;
}

export interface FollowUpMessage {
  id: string;
  sender: 'informant' | 'investigator';
  message: string;
  createdAt: string;
}

export interface SuspectInfo {
  id: string;
  firstName: string;
  lastName: string;
  nickname: string;
  distinguishingMarks: string;
}

export interface VehicleInfo {
  id: string;
  vehicleType: string;
  brandModel: string;
  color: string;
  licensePlate: string;
  distinguishingDetails: string;
}

export interface CaseRecord {
  id: string;
  caseCode: string;
  trackingCode: string;
  title: string;
  category: OffenseCategory;
  description: string;
  incidentDate: string;
  submittedAt: string;
  updatedAt: string;
  status: CaseStatus;
  riskLevel: RiskLevel;
  location: LocationInfo | null;
  suspects?: SuspectInfo[];
  vehicles?: VehicleInfo[];
  attachments: CaseAttachment[];
  aiAnalysis: AiAnalysisResult | null;
  investigatorNotes: string;
  followUps: FollowUpMessage[];
  driveFolder: '01_Anonymous_Tips' | '02_Evidence_Images' | '03_Site_Diagrams';
  isSample?: boolean;
}

export interface NetworkNode {
  id: string;
  label: string;
  type: NodeType;
  detail: string;
  x: number;
  y: number;
  linkedCaseIds: string[];
}

export interface NetworkEdge {
  id: string;
  sourceId: string;
  targetId: string;
  relation: string;
  strength: 'strong' | 'moderate' | 'weak';
  evidenceNote?: string;
}

export interface InvestigationReport {
  id: string;
  reportCode: string;
  title: string;
  caseIds: string[];
  createdAt: string;
  updatedAt: string;
  executiveSummary: string;
  factsAndFindings: string;
  riskAssessment: string;
  networkAnalysis: string;
  locationBrief: string;
  recommendations: string;
  preparedBy: string;
  classification: 'ลับมาก' | 'ลับ' | 'ปกปิด' | 'เพื่อใช้ภายใน';
}

export interface LineDispatchLog {
  id: string;
  caseCode: string;
  title: string;
  channel: 'share_link' | 'messaging_api';
  status: 'sent' | 'opened' | 'failed';
  coordinates: { lat: number; lng: number } | null;
  messagePreview: string;
  errorMessage?: string;
  dispatchedAt: string;
}

export interface DriveSyncState {
  lastSyncedAt: string | null;
  rootFolderId: string | null;
  folderName: string;
  syncedFileCount: number;
}

export interface ConfigStatus {
  geminiConfigured: boolean;
  lineConfigured: boolean;
  mapsConfigured: boolean;
}

export interface VaultData {
  cases: CaseRecord[];
  nodes: NetworkNode[];
  edges: NetworkEdge[];
  reports: InvestigationReport[];
  lineLogs: LineDispatchLog[];
  driveSync: DriveSyncState;
  config?: ConfigStatus;
}

export const CATEGORY_LABELS: Record<OffenseCategory, string> = {
  narcotics: 'ยาเสพติด (ลำดับสำคัญ)',
  theft: 'โจรกรรมทรัพย์สิน / ลักทรัพย์ (ลำดับสำคัญ)',
  fraud: 'ฉ้อโกงและอาชญากรรมไซเบอร์',
  laundering: 'ฟอกเงินและบัญชีม้า',
  gambling: 'การพนันผิดกฎหมาย',
  corruption: 'ทุจริตและประพฤติมิชอบ',
  trafficking: 'ค้ามนุษย์',
  contraband: 'สินค้าหนีภาษีและสารเคมีอันตราย',
  other: 'ความผิดกฎหมายอื่น ๆ',
};

export const PRIORITY_CATEGORIES: OffenseCategory[] = ['narcotics', 'theft'];

export const VEHICLE_TYPE_OPTIONS = [
  'รถจักรยานยนต์',
  'รถกระบะ',
  'รถเก๋ง / รถยนต์นั่งส่วนบุคคล',
  'รถตู้',
  'รถบรรทุก',
  'รถสามล้อ / พ่วงข้าง',
  'อื่น ๆ',
];

export const RISK_LABELS: Record<RiskLevel, string> = {
  high: 'ความเสี่ยงสูง',
  medium: 'ความเสี่ยงปานกลาง',
  low: 'ความเสี่ยงต่ำ',
};

export const STATUS_LABELS: Record<CaseStatus, string> = {
  new: 'รับเรื่องใหม่',
  reviewing: 'กำลังคัดกรอง',
  investigating: 'อยู่ระหว่างสืบสวน',
  verified: 'ยืนยันข้อเท็จจริงแล้ว',
  closed: 'ปิดสำนวน',
};

export const NODE_TYPE_LABELS: Record<NodeType, string> = {
  person: 'บุคคลเป้าหมาย',
  org: 'องค์กร / กลุ่ม',
  location: 'สถานที่',
  account: 'บัญชี / เบอร์ติดต่อ',
  vehicle: 'ยานพาหนะ',
  evidence: 'พยานหลักฐาน',
};
