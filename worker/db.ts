import type {
  AttachmentDto,
  CaseDto,
  DriveSyncDto,
  Env,
  FollowUpDto,
  LineLogDto,
  NetworkEdgeDto,
  NetworkNodeDto,
  ReportDto,
  SuspectDto,
  VehicleDto,
} from './types';

function nowIso() {
  return new Date().toISOString();
}

export function genId(prefix: string): string {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${prefix}_${hex}`;
}

export function genCaseCode(): string {
  const arr = crypto.getRandomValues(new Uint32Array(1));
  const num = 1000 + (arr[0] % 9000);
  return `INV-${new Date().getFullYear()}-${num}`;
}

export function genTrackingCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const seg = () => {
    const arr = crypto.getRandomValues(new Uint8Array(4));
    return Array.from(arr, (b) => chars[b % chars.length]).join('');
  };
  return `ANON-${seg()}-${seg()}-${seg()}`;
}

function parseJsonColumn<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== 'string' || !raw.trim()) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export async function getMeta<T>(env: Env, key: string): Promise<T | null> {
  const row = await env.DB.prepare('SELECT value_json FROM app_meta WHERE key = ?')
    .bind(key)
    .first<{ value_json: string }>();
  if (!row) return null;
  return parseJsonColumn<T | null>(row.value_json, null);
}

export async function setMeta(env: Env, key: string, value: unknown): Promise<void> {
  await env.DB.prepare(
    `INSERT INTO app_meta (key, value_json, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`
  )
    .bind(key, JSON.stringify(value), nowIso())
    .run();
}

export async function uploadBase64ToR2(
  env: Env,
  caseId: string,
  attId: string,
  mimeType: string,
  dataUrl: string
): Promise<{ r2Key: string; sizeBytes: number } | null> {
  const prefix = `data:${mimeType};base64,`;
  if (!dataUrl.startsWith(prefix)) return null;
  const b64 = dataUrl.slice(prefix.length);
  const ext = mimeType === 'image/png' ? 'png' : mimeType === 'image/webp' ? 'webp' : 'jpg';
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const r2Key = `cases/${caseId}/${attId}.${ext}`;
  await env.EVIDENCE_BUCKET.put(r2Key, bytes, {
    httpMetadata: { contentType: mimeType },
  });
  return { r2Key, sizeBytes: bytes.byteLength };
}

export async function getCaseById(env: Env, caseId: string): Promise<CaseDto | null> {
  const row = await env.DB.prepare('SELECT * FROM cases WHERE id = ?').bind(caseId).first<Record<string, unknown>>();
  if (!row) return null;
  const [suspectsRes, vehiclesRes, attRes, fuRes] = await Promise.all([
    env.DB.prepare('SELECT * FROM suspects WHERE case_id = ? ORDER BY sort_order ASC').bind(caseId).all<Record<string, unknown>>(),
    env.DB.prepare('SELECT * FROM vehicles WHERE case_id = ? ORDER BY sort_order ASC').bind(caseId).all<Record<string, unknown>>(),
    env.DB.prepare('SELECT * FROM attachments WHERE case_id = ? ORDER BY uploaded_at ASC').bind(caseId).all<Record<string, unknown>>(),
    env.DB.prepare('SELECT * FROM follow_ups WHERE case_id = ? ORDER BY created_at ASC').bind(caseId).all<Record<string, unknown>>(),
  ]);
  return mapCaseRow(
    row,
    suspectsRes.results || [],
    vehiclesRes.results || [],
    attRes.results || [],
    fuRes.results || []
  );
}

function mapCaseRow(
  row: Record<string, unknown>,
  suspectRows: Record<string, unknown>[],
  vehicleRows: Record<string, unknown>[],
  attachmentRows: Record<string, unknown>[],
  followUpRows: Record<string, unknown>[]
): CaseDto {
  const hasLoc =
    typeof row.location_lat === 'number' && typeof row.location_lng === 'number';
  return {
    id: String(row.id),
    caseCode: String(row.case_code),
    trackingCode: String(row.tracking_code),
    title: String(row.title),
    category: String(row.category),
    description: String(row.description),
    incidentDate: String(row.incident_date),
    submittedAt: String(row.submitted_at),
    updatedAt: String(row.updated_at),
    status: String(row.status),
    riskLevel: String(row.risk_level),
    location: hasLoc
      ? {
          lat: Number(row.location_lat),
          lng: Number(row.location_lng),
          address: String(row.location_address || ''),
          landmark: String(row.location_landmark || ''),
        }
      : null,
    suspects: suspectRows.map((s) => ({
      id: String(s.id),
      firstName: String(s.first_name || ''),
      lastName: String(s.last_name || ''),
      nickname: String(s.nickname || ''),
      distinguishingMarks: String(s.distinguishing_marks || ''),
    })),
    vehicles: vehicleRows.map((v) => ({
      id: String(v.id),
      vehicleType: String(v.vehicle_type || ''),
      brandModel: String(v.brand_model || ''),
      color: String(v.color || ''),
      licensePlate: String(v.license_plate || ''),
      distinguishingDetails: String(v.distinguishing_details || ''),
    })),
    attachments: attachmentRows.map((a) => ({
      id: String(a.id),
      name: String(a.name || ''),
      kind: (a.kind === 'site_diagram' || a.kind === 'document' ? a.kind : 'evidence_photo'),
      mimeType: String(a.mime_type || 'image/jpeg'),
      url: a.r2_key ? `/api/evidence/${String(a.r2_key)}` : String(a.public_url || ''),
      r2Key: a.r2_key ? String(a.r2_key) : null,
      caption: String(a.caption || ''),
      sizeBytes: Number(a.size_bytes || 0),
      uploadedAt: String(a.uploaded_at || ''),
      metadataStripped: Boolean(a.metadata_stripped),
    })),
    aiAnalysis: parseJsonColumn<Record<string, unknown> | null>(row.ai_analysis_json, null),
    investigatorNotes: String(row.investigator_notes || ''),
    followUps: followUpRows.map((f) => ({
      id: String(f.id),
      sender: f.sender === 'investigator' ? 'investigator' : 'informant',
      message: String(f.message || ''),
      createdAt: String(f.created_at || ''),
    })),
    driveFolder: String(row.drive_folder || '01_Anonymous_Tips'),
    isSample: Boolean(row.is_sample),
  };
}

export async function loadVault(env: Env) {
  const [casesRes, suspectsRes, vehiclesRes, attRes, fuRes, nodesRes, edgesRes, reportsRes, lineRes, driveMeta] =
    await Promise.all([
      env.DB.prepare('SELECT * FROM cases ORDER BY submitted_at DESC').all<Record<string, unknown>>(),
      env.DB.prepare('SELECT * FROM suspects ORDER BY sort_order ASC').all<Record<string, unknown>>(),
      env.DB.prepare('SELECT * FROM vehicles ORDER BY sort_order ASC').all<Record<string, unknown>>(),
      env.DB.prepare('SELECT * FROM attachments ORDER BY uploaded_at ASC').all<Record<string, unknown>>(),
      env.DB.prepare('SELECT * FROM follow_ups ORDER BY created_at ASC').all<Record<string, unknown>>(),
      env.DB.prepare('SELECT * FROM network_nodes').all<Record<string, unknown>>(),
      env.DB.prepare('SELECT * FROM network_edges').all<Record<string, unknown>>(),
      env.DB.prepare('SELECT * FROM reports ORDER BY updated_at DESC').all<Record<string, unknown>>(),
      env.DB.prepare('SELECT * FROM line_logs ORDER BY dispatched_at DESC LIMIT 100').all<Record<string, unknown>>(),
      getMeta<DriveSyncDto>(env, 'drive_sync'),
    ]);

  const byCase = <T extends Record<string, unknown>>(rows: T[]) => {
    const map = new Map<string, T[]>();
    for (const r of rows) {
      const cid = String(r.case_id);
      const list = map.get(cid) || [];
      list.push(r);
      map.set(cid, list);
    }
    return map;
  };

  const sMap = byCase(suspectsRes.results || []);
  const vMap = byCase(vehiclesRes.results || []);
  const aMap = byCase(attRes.results || []);
  const fMap = byCase(fuRes.results || []);

  const cases: CaseDto[] = (casesRes.results || []).map((c) => {
    const cid = String(c.id);
    return mapCaseRow(c, sMap.get(cid) || [], vMap.get(cid) || [], aMap.get(cid) || [], fMap.get(cid) || []);
  });

  const nodes: NetworkNodeDto[] = (nodesRes.results || []).map((n) => ({
    id: String(n.id),
    label: String(n.label),
    type: String(n.type),
    detail: String(n.detail || ''),
    x: Number(n.x || 450),
    y: Number(n.y || 280),
    linkedCaseIds: parseJsonColumn<string[]>(n.linked_case_ids_json, []),
  }));

  const edges: NetworkEdgeDto[] = (edgesRes.results || []).map((e) => ({
    id: String(e.id),
    sourceId: String(e.source_id),
    targetId: String(e.target_id),
    relation: String(e.relation || ''),
    strength: e.strength === 'strong' || e.strength === 'weak' ? e.strength : 'moderate',
    evidenceNote: String(e.evidence_note || ''),
  }));

  const reports: ReportDto[] = (reportsRes.results || []).map((r) => ({
    id: String(r.id),
    reportCode: String(r.report_code),
    title: String(r.title),
    caseIds: parseJsonColumn<string[]>(r.case_ids_json, []),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
    executiveSummary: String(r.executive_summary || ''),
    factsAndFindings: String(r.facts_and_findings || ''),
    riskAssessment: String(r.risk_assessment || ''),
    networkAnalysis: String(r.network_analysis || ''),
    locationBrief: String(r.location_brief || ''),
    recommendations: String(r.recommendations || ''),
    preparedBy: String(r.prepared_by || ''),
    classification: String(r.classification || 'ลับ'),
  }));

  const lineLogs: LineLogDto[] = (lineRes.results || []).map((l) => ({
    id: String(l.id),
    caseCode: String(l.case_code),
    title: String(l.title),
    channel: l.channel === 'messaging_api' ? 'messaging_api' : 'share_link',
    status: l.status === 'sent' || l.status === 'failed' ? l.status : 'opened',
    coordinates:
      typeof l.lat === 'number' && typeof l.lng === 'number'
        ? { lat: Number(l.lat), lng: Number(l.lng) }
        : null,
    messagePreview: String(l.message_preview || ''),
    errorMessage: l.error_message ? String(l.error_message) : undefined,
    dispatchedAt: String(l.dispatched_at),
  }));

  const driveSync: DriveSyncDto = driveMeta || {
    lastSyncedAt: null,
    rootFolderId: null,
    folderName: 'IntelVault_TH_Database',
    syncedFileCount: 0,
  };

  return { cases, nodes, edges, reports, lineLogs, driveSync };
}

export async function replaceCaseSuspects(env: Env, caseId: string, suspects: SuspectDto[]) {
  const stmts = [
    env.DB.prepare('DELETE FROM suspects WHERE case_id = ?').bind(caseId),
    ...suspects.map((s, idx) =>
      env.DB.prepare(
        'INSERT INTO suspects (id, case_id, first_name, last_name, nickname, distinguishing_marks, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?)'
      ).bind(s.id, caseId, s.firstName, s.lastName, s.nickname, s.distinguishingMarks, idx)
    ),
  ];
  await env.DB.batch(stmts);
}

export async function replaceCaseVehicles(env: Env, caseId: string, vehicles: VehicleDto[]) {
  const stmts = [
    env.DB.prepare('DELETE FROM vehicles WHERE case_id = ?').bind(caseId),
    ...vehicles.map((v, idx) =>
      env.DB.prepare(
        'INSERT INTO vehicles (id, case_id, vehicle_type, brand_model, color, license_plate, distinguishing_details, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
      ).bind(v.id, caseId, v.vehicleType, v.brandModel, v.color, v.licensePlate, v.distinguishingDetails, idx)
    ),
  ];
  await env.DB.batch(stmts);
}

export async function insertFollowUp(env: Env, caseId: string, fu: FollowUpDto) {
  await env.DB.prepare(
    'INSERT INTO follow_ups (id, case_id, sender, message, created_at) VALUES (?, ?, ?, ?, ?)'
  )
    .bind(fu.id, caseId, fu.sender, fu.message, fu.createdAt)
    .run();
}

export async function insertAttachmentRecord(env: Env, caseId: string, att: AttachmentDto) {
  await env.DB.prepare(
    `INSERT INTO attachments (id, case_id, name, kind, mime_type, r2_key, public_url, caption, size_bytes, uploaded_at, metadata_stripped)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      att.id,
      caseId,
      att.name,
      att.kind,
      att.mimeType,
      att.r2Key || null,
      att.r2Key ? null : att.url,
      att.caption,
      att.sizeBytes,
      att.uploadedAt,
      att.metadataStripped ? 1 : 0
    )
    .run();
}

export async function insertLineLog(env: Env, log: LineLogDto) {
  await env.DB.prepare(
    `INSERT INTO line_logs (id, case_code, title, channel, status, lat, lng, message_preview, error_message, dispatched_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      log.id,
      log.caseCode,
      log.title,
      log.channel,
      log.status,
      log.coordinates?.lat ?? null,
      log.coordinates?.lng ?? null,
      log.messagePreview,
      log.errorMessage ?? null,
      log.dispatchedAt
    )
    .run();
}
