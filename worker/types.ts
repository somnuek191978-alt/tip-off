export interface Env {
  DB: D1Database;
  EVIDENCE_BUCKET: R2Bucket;
  ASSETS: Fetcher;

  // Secrets (configure via Wrangler Secret or Cloudflare Dashboard)
  GEMINI_API_KEY?: string;
  LINE_CHANNEL_ACCESS_TOKEN?: string;
  LINE_TARGET_ID?: string;
  ADMIN_PASSWORD?: string;
  SESSION_SECRET?: string;
  TURNSTILE_SECRET_KEY?: string;

  // Public / non-secret vars (in wrangler.jsonc or Dashboard)
  ADMIN_EMAIL?: string;
  CF_ACCESS_TEAM_DOMAIN?: string;
  CF_ACCESS_AUD?: string;
  VITE_GOOGLE_MAPS_API_KEY?: string;
  VITE_TURNSTILE_SITE_KEY?: string;
}

export interface SuspectDto {
  id: string;
  firstName: string;
  lastName: string;
  nickname: string;
  distinguishingMarks: string;
}

export interface VehicleDto {
  id: string;
  vehicleType: string;
  brandModel: string;
  color: string;
  licensePlate: string;
  distinguishingDetails: string;
}

export interface AttachmentDto {
  id: string;
  name: string;
  kind: 'evidence_photo' | 'site_diagram' | 'document';
  mimeType: string;
  url: string;
  r2Key?: string | null;
  caption: string;
  sizeBytes: number;
  uploadedAt: string;
  metadataStripped: boolean;
}

export interface FollowUpDto {
  id: string;
  sender: 'informant' | 'investigator';
  message: string;
  createdAt: string;
}

export interface CaseDto {
  id: string;
  caseCode: string;
  trackingCode: string;
  title: string;
  category: string;
  description: string;
  incidentDate: string;
  submittedAt: string;
  updatedAt: string;
  status: string;
  riskLevel: string;
  location: { lat: number; lng: number; address: string; landmark: string } | null;
  suspects: SuspectDto[];
  vehicles: VehicleDto[];
  attachments: AttachmentDto[];
  aiAnalysis: Record<string, unknown> | null;
  investigatorNotes: string;
  followUps: FollowUpDto[];
  driveFolder: string;
  isSample?: boolean;
}

export interface NetworkNodeDto {
  id: string;
  label: string;
  type: string;
  detail: string;
  x: number;
  y: number;
  linkedCaseIds: string[];
}

export interface NetworkEdgeDto {
  id: string;
  sourceId: string;
  targetId: string;
  relation: string;
  strength: 'strong' | 'moderate' | 'weak';
  evidenceNote?: string;
}

export interface ReportDto {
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
  classification: string;
}

export interface LineLogDto {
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

export interface DriveSyncDto {
  lastSyncedAt: string | null;
  rootFolderId: string | null;
  folderName: string;
  syncedFileCount: number;
}
