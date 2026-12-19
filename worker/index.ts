import { GoogleGenAI } from '@google/genai';
import { Hono } from 'hono';
import {
  authenticateAdminRequest,
  createSessionToken,
  hashPassword,
  verifyPasswordHash,
  verifyPlainSecret,
  verifyTurnstileToken,
} from './auth';
import {
  genCaseCode,
  genId,
  genTrackingCode,
  getCaseById,
  getMeta,
  insertAttachmentRecord,
  insertFollowUp,
  insertLineLog,
  loadVault,
  replaceCaseSuspects,
  replaceCaseVehicles,
  setMeta,
  uploadBase64ToR2,
} from './db';
import type { AttachmentDto, DriveSyncDto, Env, SuspectDto, VehicleDto } from './types';

type Variables = {
  adminSession: { role: 'admin'; email: string; via: 'password' | 'cf_access' };
};

const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_ATTACHMENT_BYTES = 4 * 1024 * 1024;
const ALLOWED_CATEGORIES = new Set([
  'narcotics',
  'theft',
  'fraud',
  'laundering',
  'gambling',
  'corruption',
  'trafficking',
  'contraband',
  'other',
]);
const ALLOWED_NODE_TYPES = new Set(['person', 'org', 'location', 'account', 'vehicle', 'evidence']);
const R2_KEY_PATTERN = /^cases\/[a-zA-Z0-9_-]+\/[a-zA-Z0-9_-]+\.(jpg|png|webp)$/;

function nowIso() {
  return new Date().toISOString();
}

function sanitizeText(val: unknown, maxLen = 5000): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function sanitizeSuspects(raw: unknown): SuspectDto[] {
  if (!Array.isArray(raw)) return [];
  const valid: SuspectDto[] = [];
  for (const item of raw.slice(0, 12)) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const firstName = sanitizeText(obj.firstName, 100);
    const lastName = sanitizeText(obj.lastName, 100);
    const nickname = sanitizeText(obj.nickname, 60);
    const distinguishingMarks = sanitizeText(obj.distinguishingMarks, 600);
    if (!firstName && !lastName && !nickname && !distinguishingMarks) continue;
    valid.push({
      id: typeof obj.id === 'string' && obj.id.trim() ? sanitizeText(obj.id, 60) : genId('sus'),
      firstName,
      lastName,
      nickname,
      distinguishingMarks,
    });
  }
  return valid;
}

function sanitizeVehicles(raw: unknown): VehicleDto[] {
  if (!Array.isArray(raw)) return [];
  const valid: VehicleDto[] = [];
  for (const item of raw.slice(0, 10)) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const vehicleType = sanitizeText(obj.vehicleType, 80);
    const brandModel = sanitizeText(obj.brandModel, 120);
    const color = sanitizeText(obj.color, 60);
    const licensePlate = sanitizeText(obj.licensePlate, 60);
    const distinguishingDetails = sanitizeText(obj.distinguishingDetails, 500);
    if (!vehicleType && !brandModel && !color && !licensePlate && !distinguishingDetails) continue;
    valid.push({
      id: typeof obj.id === 'string' && obj.id.trim() ? sanitizeText(obj.id, 60) : genId('veh'),
      vehicleType,
      brandModel,
      color,
      licensePlate,
      distinguishingDetails,
    });
  }
  return valid;
}

function formatSuspectsForPrompt(raw: SuspectDto[] | undefined): string {
  if (!raw || raw.length === 0) return 'ไม่ระบุ';
  return raw
    .map((s, i) => {
      const name = [s.firstName, s.lastName].filter(Boolean).join(' ') || 'ไม่ทราบชื่อจริง';
      const nick = s.nickname ? ` (ชื่อเล่น: ${s.nickname})` : '';
      const marks = s.distinguishingMarks ? ` | ตำหนิรูปพรรณ: ${s.distinguishingMarks}` : '';
      return `${i + 1}. ${name}${nick}${marks}`;
    })
    .join('\n');
}

function formatVehiclesForPrompt(raw: VehicleDto[] | undefined): string {
  if (!raw || raw.length === 0) return 'ไม่ระบุ';
  return raw
    .map((v, i) => {
      const desc = [
        v.vehicleType,
        v.brandModel,
        v.color ? `สี${v.color}` : '',
        v.licensePlate ? `ทะเบียน ${v.licensePlate}` : '',
        v.distinguishingDetails ? `ตำหนิรถ: ${v.distinguishingDetails}` : '',
      ]
        .filter(Boolean)
        .join(' ');
      return `${i + 1}. ${desc}`;
    })
    .join('\n');
}

function parseJsonSafe(rawText: string | undefined, fallback: unknown) {
  if (!rawText) return fallback;
  const trimmed = rawText.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(trimmed.slice(start, end + 1));
      } catch {
        return fallback;
      }
    }
    return fallback;
  }
}

function getConfigStatus(env: Env) {
  return {
    geminiConfigured: Boolean(env.GEMINI_API_KEY && env.GEMINI_API_KEY.trim().length > 0),
    lineConfigured: Boolean(
      env.LINE_CHANNEL_ACCESS_TOKEN?.trim() && env.LINE_TARGET_ID?.trim()
    ),
    mapsConfigured: Boolean(
      env.VITE_GOOGLE_MAPS_API_KEY && env.VITE_GOOGLE_MAPS_API_KEY.trim().length > 0
    ),
  };
}

function getAiClient(env: Env) {
  return new GoogleGenAI({
    apiKey: env.GEMINI_API_KEY,
    httpOptions: { headers: { 'User-Agent': 'intelvault-cf-worker' } },
  });
}

async function processAndStoreAttachments(
  env: Env,
  caseId: string,
  raw: unknown
): Promise<AttachmentDto[]> {
  if (!Array.isArray(raw)) return [];
  const stored: AttachmentDto[] = [];
  for (const item of raw.slice(0, 8)) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const mimeType = typeof obj.mimeType === 'string' ? obj.mimeType : '';
    const url = typeof obj.url === 'string' ? obj.url : '';
    const sizeBytes = Number(obj.sizeBytes || 0);
    if (!ALLOWED_IMAGE_MIMES.has(mimeType)) continue;
    if (!Number.isFinite(sizeBytes) || sizeBytes <= 0 || sizeBytes > MAX_ATTACHMENT_BYTES) continue;

    const attId = genId('att');
    const kind =
      obj.kind === 'site_diagram' || obj.kind === 'document' ? obj.kind : 'evidence_photo';
    const isDataUrl = url.startsWith(`data:${mimeType};base64,`);
    const isSafeAsset = url.startsWith('/src/assets/images/');
    const isExistingR2 = url.startsWith('/api/evidence/cases/');

    if (isDataUrl) {
      const uploaded = await uploadBase64ToR2(env, caseId, attId, mimeType, url);
      if (!uploaded) continue;
      stored.push({
        id: attId,
        name: sanitizeText(obj.name || 'attachment.jpg', 120),
        kind,
        mimeType,
        url: `/api/evidence/${uploaded.r2Key}`,
        r2Key: uploaded.r2Key,
        caption: sanitizeText(obj.caption || '', 300),
        sizeBytes: uploaded.sizeBytes,
        uploadedAt: nowIso(),
        metadataStripped: Boolean(obj.metadataStripped),
      });
    } else if (isSafeAsset || isExistingR2) {
      stored.push({
        id: attId,
        name: sanitizeText(obj.name || 'attachment.jpg', 120),
        kind,
        mimeType,
        url,
        r2Key: isExistingR2 ? url.slice('/api/evidence/'.length) : null,
        caption: sanitizeText(obj.caption || '', 300),
        sizeBytes,
        uploadedAt: nowIso(),
        metadataStripped: Boolean(obj.metadataStripped),
      });
    }
  }
  return stored;
}

const app = new Hono<{ Bindings: Env; Variables: Variables }>();

// Baseline safe response headers
app.use('*', async (c, next) => {
  await next();
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
});

// ========================
// PUBLIC AUTH & SESSION
// ========================
app.get('/api/auth/session', async (c) => {
  const env = c.env;
  const session = await authenticateAdminRequest(env, c.req.raw);
  const envPassSet = Boolean(env.ADMIN_PASSWORD && env.ADMIN_PASSWORD.trim().length > 0);
  const storedHash = envPassSet ? null : await getMeta<string>(env, 'admin_password_hash');
  const needsSetup = !envPassSet && !storedHash;

  return c.json({
    authenticated: Boolean(session),
    role: session ? 'admin' : 'public',
    email: session?.email || null,
    via: session?.via || null,
    needsSetup,
    adminEmailHint: env.ADMIN_EMAIL || '',
    turnstileSiteKey: env.VITE_TURNSTILE_SITE_KEY || '',
    cfAccessConfigured: Boolean(env.CF_ACCESS_TEAM_DOMAIN?.trim() && env.CF_ACCESS_AUD?.trim()),
    config: getConfigStatus(env),
  });
});

app.post('/api/auth/setup', async (c) => {
  const env = c.env;
  const envPassSet = Boolean(env.ADMIN_PASSWORD && env.ADMIN_PASSWORD.trim().length > 0);
  if (envPassSet) {
    return c.json({ error: 'ระบบตั้งรหัสผ่าน Admin ผ่าน Secret แล้ว ไม่สามารถตั้งซ้ำได้' }, 403);
  }
  const existingHash = await getMeta<string>(env, 'admin_password_hash');
  if (existingHash) {
    return c.json({ error: 'บัญชี Admin ถูกตั้งรหัสผ่านไปแล้ว' }, 403);
  }

  const body = (await c.req.json().catch(() => ({}))) as { password?: string };
  const password = typeof body.password === 'string' ? body.password : '';
  if (password.length < 8) {
    return c.json({ error: 'กรุณาตั้งรหัสผ่าน Admin อย่างน้อย 8 ตัวอักษร' }, 400);
  }

  const hash = await hashPassword(password);
  await setMeta(env, 'admin_password_hash', hash);

  const adminEmail = env.ADMIN_EMAIL?.trim() || 'admin@intelvault.local';
  const token = await createSessionToken(env, adminEmail);
  return c.json({ ok: true, token, role: 'admin', email: adminEmail }, 201);
});

app.post('/api/auth/login', async (c) => {
  const env = c.env;
  const body = (await c.req.json().catch(() => ({}))) as { password?: string };
  const password = typeof body.password === 'string' ? body.password : '';
  if (!password) {
    return c.json({ error: 'กรุณากรอกรหัสผ่าน Admin' }, 400);
  }

  const envPass = env.ADMIN_PASSWORD?.trim();
  let valid = false;
  if (envPass) {
    // Configured env secret always takes precedence
    valid = await verifyPlainSecret(password, envPass);
  } else {
    const storedHash = await getMeta<string>(env, 'admin_password_hash');
    if (!storedHash) {
      return c.json({ error: 'ยังไม่ได้ตั้งรหัสผ่าน Admin กรุณาตั้งค่าครั้งแรกก่อน' }, 409);
    }
    valid = await verifyPasswordHash(password, storedHash);
  }

  if (!valid) {
    return c.json({ error: 'รหัสผ่าน Admin ไม่ถูกต้อง' }, 401);
  }

  const adminEmail = env.ADMIN_EMAIL?.trim() || 'admin@intelvault.local';
  const token = await createSessionToken(env, adminEmail);
  return c.json({ ok: true, token, role: 'admin', email: adminEmail });
});

app.post('/api/auth/logout', (c) => c.json({ ok: true }));

// ========================
// PUBLIC ANONYMOUS TIP-OFF (NO LOGIN REQUIRED)
// ========================
app.post('/api/tips', async (c) => {
  const env = c.env;
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;

  // Optional Cloudflare Turnstile bot protection when secret is configured
  const turnstile = await verifyTurnstileToken(
    env,
    typeof body.turnstileToken === 'string' ? body.turnstileToken : undefined
  );
  if (!turnstile.ok) {
    return c.json({ error: turnstile.error || 'การยืนยันตัวตนไม่ผ่าน' }, 403);
  }

  const title = sanitizeText(body.title, 200);
  const description = sanitizeText(body.description, 6000);
  if (!title || !description) {
    return c.json({ error: 'กรุณาระบุหัวข้อและรายละเอียดเบาะแสให้ครบถ้วน' }, 400);
  }

  const category =
    typeof body.category === 'string' && ALLOWED_CATEGORIES.has(body.category)
      ? body.category
      : 'narcotics';

  let location: { lat: number; lng: number; address: string; landmark: string } | null = null;
  if (body.location && typeof body.location === 'object') {
    const locObj = body.location as Record<string, unknown>;
    const lat = Number(locObj.lat);
    const lng = Number(locObj.lng);
    if (Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
      location = {
        lat: Number(lat.toFixed(6)),
        lng: Number(lng.toFixed(6)),
        address: sanitizeText(locObj.address || `${lat.toFixed(5)}, ${lng.toFixed(5)}`, 300),
        landmark: sanitizeText(locObj.landmark || '', 200),
      };
    }
  }

  const caseId = genId('case');
  const caseCode = genCaseCode();
  const trackingCode = genTrackingCode();
  const timestamp = nowIso();
  const riskLevel = body.urgency === 'high' ? 'high' : body.urgency === 'low' ? 'low' : 'medium';
  const incidentDate = sanitizeText(body.incidentDate || timestamp.slice(0, 10), 20);

  const suspects = sanitizeSuspects(body.suspects);
  const vehicles = sanitizeVehicles(body.vehicles);
  const attachments = await processAndStoreAttachments(env, caseId, body.attachments);
  const hasSiteDiagram = attachments.some((a) => a.kind === 'site_diagram');
  const driveFolder = hasSiteDiagram
    ? '03_Site_Diagrams'
    : attachments.length > 0
      ? '02_Evidence_Images'
      : '01_Anonymous_Tips';

  // Insert case row first (parent for foreign keys)
  await env.DB.prepare(
    `INSERT INTO cases (
      id, case_code, tracking_code, title, category, description,
      incident_date, submitted_at, updated_at, status, risk_level,
      location_lat, location_lng, location_address, location_landmark,
      ai_analysis_json, investigator_notes, drive_folder, is_sample
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'new', ?, ?, ?, ?, ?, NULL, '', ?, 0)`
  )
    .bind(
      caseId,
      caseCode,
      trackingCode,
      title,
      category,
      description,
      incidentDate,
      timestamp,
      timestamp,
      riskLevel,
      location?.lat ?? null,
      location?.lng ?? null,
      location?.address ?? null,
      location?.landmark ?? null,
      driveFolder
    )
    .run();

  if (suspects.length > 0) await replaceCaseSuspects(env, caseId, suspects);
  if (vehicles.length > 0) await replaceCaseVehicles(env, caseId, vehicles);
  for (const att of attachments) {
    await insertAttachmentRecord(env, caseId, att);
  }

  // Return safe receipt to anonymous informant
  const caseRecord = {
    id: caseId,
    caseCode,
    trackingCode,
    title,
    category,
    description,
    incidentDate,
    submittedAt: timestamp,
    updatedAt: timestamp,
    status: 'new',
    riskLevel,
    location,
    suspects,
    vehicles,
    attachments: attachments.map((a) => ({ ...a, url: a.r2Key ? '' : a.url })),
    aiAnalysis: null,
    investigatorNotes: '',
    followUps: [],
    driveFolder,
  };

  return c.json({ caseRecord, trackingCode }, 201);
});

app.post('/api/tips/track', async (c) => {
  const env = c.env;
  const body = (await c.req.json().catch(() => ({}))) as { trackingCode?: string; message?: string };
  const code = sanitizeText(body.trackingCode, 40).toUpperCase();
  if (!code) {
    return c.json({ error: 'กรุณาระบุรหัสติดตามคดี' }, 400);
  }

  const row = await env.DB.prepare('SELECT * FROM cases WHERE UPPER(tracking_code) = ?')
    .bind(code)
    .first<Record<string, unknown>>();
  if (!row) {
    return c.json({ error: 'ไม่พบข้อมูลสำหรับรหัสติดตามนี้ กรุณาตรวจสอบอีกครั้ง' }, 404);
  }
  const caseId = String(row.id);

  const appendMessage = sanitizeText(body.message, 2000);
  if (appendMessage) {
    // Public tracking endpoint strictly enforces informant sender
    await insertFollowUp(env, caseId, {
      id: genId('fu'),
      sender: 'informant',
      message: appendMessage,
      createdAt: nowIso(),
    });
    await env.DB.prepare('UPDATE cases SET updated_at = ? WHERE id = ?')
      .bind(nowIso(), caseId)
      .run();
  }

  const [attCountRow, fuRes] = await Promise.all([
    env.DB.prepare('SELECT COUNT(*) as cnt FROM attachments WHERE case_id = ?')
      .bind(caseId)
      .first<{ cnt: number }>(),
    env.DB.prepare('SELECT * FROM follow_ups WHERE case_id = ? ORDER BY created_at ASC')
      .bind(caseId)
      .all<Record<string, unknown>>(),
  ]);

  const hasLoc = typeof row.location_lat === 'number' && typeof row.location_lng === 'number';
  return c.json({
    caseSummary: {
      id: caseId,
      caseCode: String(row.case_code),
      trackingCode: String(row.tracking_code),
      title: String(row.title),
      category: String(row.category),
      status: String(row.status),
      riskLevel: String(row.risk_level),
      incidentDate: String(row.incident_date),
      submittedAt: String(row.submitted_at),
      updatedAt: String(row.updated_at),
      location: hasLoc
        ? {
            lat: Number(row.location_lat),
            lng: Number(row.location_lng),
            address: String(row.location_address || ''),
            landmark: String(row.location_landmark || ''),
          }
        : null,
      attachmentCount: Number(attCountRow?.cnt || 0),
      followUps: (fuRes.results || []).map((f) => ({
        id: String(f.id),
        sender: f.sender === 'investigator' ? 'investigator' : 'informant',
        message: String(f.message || ''),
        createdAt: String(f.created_at || ''),
      })),
    },
  });
});

// ========================
// ADMIN AUTH MIDDLEWARE
// ========================
app.use('/api/*', async (c, next) => {
  const path = c.req.path;
  if (
    path.startsWith('/api/auth/') ||
    path === '/api/tips' ||
    path === '/api/tips/track'
  ) {
    return next();
  }
  const session = await authenticateAdminRequest(c.env, c.req.raw);
  if (!session) {
    return c.json({ error: 'ต้องเข้าสู่ระบบผู้ดูแลระบบ (Admin) ก่อนเข้าถึงข้อมูลนี้' }, 401);
  }
  c.set('adminSession', { role: session.role, email: session.email, via: session.via });
  return next();
});

// ========================
// PROTECTED ADMIN ROUTES
// ========================
app.get('/api/vault', async (c) => {
  const vault = await loadVault(c.env);
  return c.json({ ...vault, config: getConfigStatus(c.env) });
});

// Private R2 evidence image proxy (Admin-only)
app.get('/api/evidence/*', async (c) => {
  const prefix = '/api/evidence/';
  const key = decodeURIComponent(c.req.path.slice(prefix.length));
  if (!R2_KEY_PATTERN.test(key)) {
    return c.json({ error: 'Invalid evidence key' }, 400);
  }
  const obj = await c.env.EVIDENCE_BUCKET.get(key);
  if (!obj) {
    return c.json({ error: 'Evidence file not found' }, 404);
  }
  const headers = new Headers();
  obj.writeHttpMetadata(headers);
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Cache-Control', 'private, no-store');
  return new Response(obj.body, { headers });
});

app.patch('/api/cases/:id', async (c) => {
  const env = c.env;
  const caseId = c.req.param('id');
  const existing = await getCaseById(env, caseId);
  if (!existing) {
    return c.json({ error: 'ไม่พบแฟ้มคดี' }, 404);
  }
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const status = typeof body.status === 'string' ? sanitizeText(body.status, 30) : existing.status;
  const riskLevel =
    body.riskLevel === 'high' || body.riskLevel === 'medium' || body.riskLevel === 'low'
      ? body.riskLevel
      : existing.riskLevel;
  const investigatorNotes =
    typeof body.investigatorNotes === 'string'
      ? sanitizeText(body.investigatorNotes, 4000)
      : existing.investigatorNotes;

  let loc = existing.location;
  if (body.location && typeof body.location === 'object') {
    const l = body.location as Record<string, unknown>;
    const lat = Number(l.lat);
    const lng = Number(l.lng);
    if (Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
      loc = {
        lat: Number(lat.toFixed(6)),
        lng: Number(lng.toFixed(6)),
        address: sanitizeText(l.address || '', 300),
        landmark: sanitizeText(l.landmark || '', 200),
      };
    }
  }

  await env.DB.prepare(
    `UPDATE cases
     SET status = ?, risk_level = ?, investigator_notes = ?,
         location_lat = ?, location_lng = ?, location_address = ?, location_landmark = ?,
         updated_at = ?
     WHERE id = ?`
  )
    .bind(
      status,
      riskLevel,
      investigatorNotes,
      loc?.lat ?? null,
      loc?.lng ?? null,
      loc?.address ?? null,
      loc?.landmark ?? null,
      nowIso(),
      caseId
    )
    .run();

  if (Array.isArray(body.suspects)) {
    await replaceCaseSuspects(env, caseId, sanitizeSuspects(body.suspects));
  }
  if (Array.isArray(body.vehicles)) {
    await replaceCaseVehicles(env, caseId, sanitizeVehicles(body.vehicles));
  }
  if (typeof body.investigatorReply === 'string' && body.investigatorReply.trim()) {
    await insertFollowUp(env, caseId, {
      id: genId('fu'),
      sender: 'investigator',
      message: sanitizeText(body.investigatorReply, 2000),
      createdAt: nowIso(),
    });
  }

  const updated = await getCaseById(env, caseId);
  return c.json({ caseRecord: updated });
});

app.post('/api/cases/:id/attachments', async (c) => {
  const env = c.env;
  const caseId = c.req.param('id');
  const existing = await getCaseById(env, caseId);
  if (!existing) {
    return c.json({ error: 'ไม่พบแฟ้มคดี' }, 404);
  }
  const body = await c.req.json().catch(() => null);
  const added = await processAndStoreAttachments(env, caseId, [body]);
  if (added.length === 0) {
    return c.json({ error: 'รองรับเฉพาะไฟล์ภาพ JPEG, PNG หรือ WEBP ขนาดไม่เกิน 4 MB' }, 400);
  }
  await insertAttachmentRecord(env, caseId, added[0]);
  const nextFolder = added[0].kind === 'site_diagram' ? '03_Site_Diagrams' : existing.driveFolder;
  await env.DB.prepare('UPDATE cases SET drive_folder = ?, updated_at = ? WHERE id = ?')
    .bind(nextFolder, nowIso(), caseId)
    .run();

  const updated = await getCaseById(env, caseId);
  return c.json({ caseRecord: updated, attachment: added[0] }, 201);
});

app.delete('/api/cases/:id', async (c) => {
  const env = c.env;
  const caseId = c.req.param('id');
  const attRes = await env.DB.prepare('SELECT r2_key FROM attachments WHERE case_id = ?')
    .bind(caseId)
    .all<{ r2_key: string | null }>();
  const r2Keys = (attRes.results || []).map((r) => r.r2_key).filter((k): k is string => Boolean(k));
  if (r2Keys.length > 0) {
    await env.EVIDENCE_BUCKET.delete(r2Keys);
  }
  const res = await env.DB.prepare('DELETE FROM cases WHERE id = ?').bind(caseId).run();
  if (!res.meta.changes) {
    return c.json({ error: 'ไม่พบแฟ้มคดี' }, 404);
  }
  return c.json({ deleted: true });
});

// Network Graph CRUD
app.post('/api/network/nodes', async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const label = sanitizeText(body.label, 120);
  if (!label) return c.json({ error: 'กรุณาระบุชื่อโหนด' }, 400);
  const type = typeof body.type === 'string' && ALLOWED_NODE_TYPES.has(body.type) ? body.type : 'person';
  const node = {
    id: genId('node'),
    label,
    type,
    detail: sanitizeText(body.detail || '', 300),
    x: Number.isFinite(Number(body.x)) ? Math.round(Number(body.x)) : 450,
    y: Number.isFinite(Number(body.y)) ? Math.round(Number(body.y)) : 280,
    linkedCaseIds: Array.isArray(body.linkedCaseIds)
      ? body.linkedCaseIds.slice(0, 20).map((x) => sanitizeText(x, 80)).filter(Boolean)
      : [],
  };
  await c.env.DB.prepare(
    'INSERT INTO network_nodes (id, label, type, detail, x, y, linked_case_ids_json) VALUES (?, ?, ?, ?, ?, ?, ?)'
  )
    .bind(node.id, node.label, node.type, node.detail, node.x, node.y, JSON.stringify(node.linkedCaseIds))
    .run();
  return c.json({ node }, 201);
});

app.patch('/api/network/nodes/:id', async (c) => {
  const id = c.req.param('id');
  const existing = await c.env.DB.prepare('SELECT * FROM network_nodes WHERE id = ?')
    .bind(id)
    .first<Record<string, unknown>>();
  if (!existing) return c.json({ error: 'ไม่พบโหนด' }, 404);
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const x = Number.isFinite(Number(body.x)) ? Math.round(Number(body.x)) : Number(existing.x);
  const y = Number.isFinite(Number(body.y)) ? Math.round(Number(body.y)) : Number(existing.y);
  const label =
    typeof body.label === 'string' && body.label.trim()
      ? sanitizeText(body.label, 120)
      : String(existing.label);
  const detail =
    typeof body.detail === 'string' ? sanitizeText(body.detail, 300) : String(existing.detail || '');

  await c.env.DB.prepare('UPDATE network_nodes SET label = ?, detail = ?, x = ?, y = ? WHERE id = ?')
    .bind(label, detail, x, y, id)
    .run();
  return c.json({
    node: {
      id,
      label,
      type: String(existing.type),
      detail,
      x,
      y,
      linkedCaseIds: parseJsonSafe(String(existing.linked_case_ids_json || '[]'), []),
    },
  });
});

app.delete('/api/network/nodes/:id', async (c) => {
  const id = c.req.param('id');
  await c.env.DB.batch([
    c.env.DB.prepare('DELETE FROM network_edges WHERE source_id = ? OR target_id = ?').bind(id, id),
    c.env.DB.prepare('DELETE FROM network_nodes WHERE id = ?').bind(id),
  ]);
  return c.json({ deleted: true });
});

app.post('/api/network/edges', async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const sourceId = sanitizeText(body.sourceId, 80);
  const targetId = sanitizeText(body.targetId, 80);
  if (!sourceId || !targetId || sourceId === targetId) {
    return c.json({ error: 'กรุณาเลือกโหนดต้นทางและปลายทางที่แตกต่างกัน' }, 400);
  }
  const edge = {
    id: genId('edge'),
    sourceId,
    targetId,
    relation: sanitizeText(body.relation || 'เชื่อมโยง', 120),
    strength: body.strength === 'strong' || body.strength === 'weak' ? body.strength : 'moderate',
    evidenceNote: sanitizeText(body.evidenceNote || '', 300),
  };
  await c.env.DB.prepare(
    'INSERT INTO network_edges (id, source_id, target_id, relation, strength, evidence_note) VALUES (?, ?, ?, ?, ?, ?)'
  )
    .bind(edge.id, edge.sourceId, edge.targetId, edge.relation, edge.strength, edge.evidenceNote)
    .run();
  return c.json({ edge }, 201);
});

app.delete('/api/network/edges/:id', async (c) => {
  await c.env.DB.prepare('DELETE FROM network_edges WHERE id = ?').bind(c.req.param('id')).run();
  return c.json({ deleted: true });
});

// Reports CRUD
app.post('/api/reports', async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const title = sanitizeText(body.title, 240);
  if (!title) return c.json({ error: 'กรุณาระบุชื่อรายงาน' }, 400);
  const timestamp = nowIso();
  const id = typeof body.id === 'string' && body.id.trim() ? sanitizeText(body.id, 80) : genId('rpt');
  const existing = await c.env.DB.prepare('SELECT created_at FROM reports WHERE id = ?')
    .bind(id)
    .first<{ created_at: string }>();

  const classification =
    typeof body.classification === 'string' &&
    ['ลับมาก', 'ลับ', 'ปกปิด', 'เพื่อใช้ภายใน'].includes(body.classification)
      ? body.classification
      : 'ลับ';
  const caseIds = Array.isArray(body.caseIds)
    ? body.caseIds.slice(0, 20).map((x) => sanitizeText(x, 80)).filter(Boolean)
    : [];
  const report = {
    id,
    reportCode: sanitizeText(body.reportCode || `RPT-${new Date().getFullYear()}-${100 + (crypto.getRandomValues(new Uint16Array(1))[0] % 900)}`, 40),
    title,
    caseIds,
    createdAt: existing?.created_at || timestamp,
    updatedAt: timestamp,
    executiveSummary: sanitizeText(body.executiveSummary || '', 5000),
    factsAndFindings: sanitizeText(body.factsAndFindings || '', 8000),
    riskAssessment: sanitizeText(body.riskAssessment || '', 4000),
    networkAnalysis: sanitizeText(body.networkAnalysis || '', 4000),
    locationBrief: sanitizeText(body.locationBrief || '', 4000),
    recommendations: sanitizeText(body.recommendations || '', 5000),
    preparedBy: sanitizeText(body.preparedBy || 'ฝ่ายวิเคราะห์ข่าวกรอง (IntelVault TH)', 120),
    classification,
  };

  await c.env.DB.prepare(
    `INSERT INTO reports (
      id, report_code, title, case_ids_json, created_at, updated_at,
      executive_summary, facts_and_findings, risk_assessment, network_analysis,
      location_brief, recommendations, prepared_by, classification
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      report_code = excluded.report_code,
      title = excluded.title,
      case_ids_json = excluded.case_ids_json,
      updated_at = excluded.updated_at,
      executive_summary = excluded.executive_summary,
      facts_and_findings = excluded.facts_and_findings,
      risk_assessment = excluded.risk_assessment,
      network_analysis = excluded.network_analysis,
      location_brief = excluded.location_brief,
      recommendations = excluded.recommendations,
      prepared_by = excluded.prepared_by,
      classification = excluded.classification`
  )
    .bind(
      report.id,
      report.reportCode,
      report.title,
      JSON.stringify(report.caseIds),
      report.createdAt,
      report.updatedAt,
      report.executiveSummary,
      report.factsAndFindings,
      report.riskAssessment,
      report.networkAnalysis,
      report.locationBrief,
      report.recommendations,
      report.preparedBy,
      report.classification
    )
    .run();

  return c.json({ report }, 201);
});

app.delete('/api/reports/:id', async (c) => {
  await c.env.DB.prepare('DELETE FROM reports WHERE id = ?').bind(c.req.param('id')).run();
  return c.json({ deleted: true });
});

// AI Intelligence Analysis (Gemini Interactions API)
app.post('/api/ai/analyze', async (c) => {
  if (!c.env.GEMINI_API_KEY?.trim()) {
    return c.json({ error: 'ยังไม่ได้ตั้งค่า GEMINI_API_KEY ใน Cloudflare Secrets' }, 400);
  }
  const body = (await c.req.json().catch(() => ({}))) as { caseId?: string };
  const caseId = sanitizeText(body.caseId, 80);
  const vault = await loadVault(c.env);
  const target = vault.cases.find((x) => x.id === caseId);
  if (!target) return c.json({ error: 'ไม่พบแฟ้มคดีที่ต้องการวิเคราะห์' }, 404);

  const otherCasesContext = vault.cases
    .filter((x) => x.id !== target.id)
    .slice(0, 12)
    .map(
      (x) =>
        `- ${x.caseCode} (${x.category}): ${x.title} | สถานที่: ${x.location?.address || 'ไม่ระบุ'} | สรุป: ${x.description.slice(0, 200)}`
    )
    .join('\n');

  try {
    const ai = getAiClient(c.env);
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      store: false,
      system_instruction:
        'คุณคือนักวิเคราะห์ข่าวกรองและการสืบสวนอาชญากรรมระดับอาวุโสในประเทศไทย วิเคราะห์ข้อมูลเบาะแสเป็นภาษาไทยอย่างเป็นกลาง กระชับ เป็นทางการ และเน้นข้อเท็จจริง ห้ามแต่งเติมชื่อจริงของบุคคลหากไม่มีในข้อมูล ใช้คำอธิบายบทบาทแทนหากไม่ระบุชื่อ ส่งกลับเป็น JSON ตามสคีมาเท่านั้น',
      input: `วิเคราะห์เบาะแสคดีนี้:
รหัสคดี: ${target.caseCode}
ประเภทความผิด: ${target.category}
หัวข้อ: ${target.title}
วันที่เกิดเหตุ: ${target.incidentDate}
สถานที่/พิกัด: ${target.location ? `${target.location.address} (${target.location.lat}, ${target.location.lng})` : 'ไม่ระบุ'}
ข้อมูลผู้กระทำความผิด:
${formatSuspectsForPrompt(target.suspects)}
ลักษณะยานพาหนะ:
${formatVehiclesForPrompt(target.vehicles)}
จำนวนไฟล์แนบ: ${target.attachments.length} ไฟล์
รายละเอียด: ${target.description}

คดีอื่นในคลังเพื่อเทียบเคียงความเชื่อมโยง:
${otherCasesContext || 'ยังไม่มีคดีอื่น'}`,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            summary: { type: 'string' },
            riskLevel: { type: 'string', enum: ['high', 'medium', 'low'] },
            credibilityNote: { type: 'string' },
            offenseIndicators: { type: 'array', items: { type: 'string' } },
            keyEntities: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  name: { type: 'string' },
                  type: {
                    type: 'string',
                    enum: ['person', 'org', 'location', 'account', 'vehicle', 'evidence'],
                  },
                  detail: { type: 'string' },
                },
                required: ['name', 'type', 'detail'],
              },
            },
            recommendedActions: { type: 'array', items: { type: 'string' } },
            suggestedLinks: { type: 'array', items: { type: 'string' } },
          },
          required: [
            'summary',
            'riskLevel',
            'credibilityNote',
            'offenseIndicators',
            'keyEntities',
            'recommendedActions',
            'suggestedLinks',
          ],
        },
      },
    });

    const parsed = parseJsonSafe(interaction.output_text, null) as Record<string, unknown> | null;
    if (!parsed || typeof parsed.summary !== 'string') {
      return c.json({ error: 'ระบบ AI ส่งผลลัพธ์ไม่สมบูรณ์ กรุณาลองใหม่อีกครั้ง' }, 502);
    }
    const aiAnalysis = { ...parsed, analyzedAt: nowIso() };
    const nextRisk =
      parsed.riskLevel === 'high' || parsed.riskLevel === 'medium' || parsed.riskLevel === 'low'
        ? parsed.riskLevel
        : target.riskLevel;

    await c.env.DB.prepare(
      'UPDATE cases SET ai_analysis_json = ?, risk_level = ?, updated_at = ? WHERE id = ?'
    )
      .bind(JSON.stringify(aiAnalysis), nextRisk, nowIso(), target.id)
      .run();

    const updated = await getCaseById(c.env, target.id);
    return c.json({ caseRecord: updated, aiAnalysis });
  } catch (err) {
    console.error('AI analyze error:', err);
    return c.json({ error: 'ไม่สามารถเรียกใช้ระบบวิเคราะห์ AI ได้ชั่วคราว กรุณาตรวจสอบ GEMINI_API_KEY' }, 502);
  }
});

app.post('/api/ai/link-network', async (c) => {
  if (!c.env.GEMINI_API_KEY?.trim()) {
    return c.json({ error: 'ยังไม่ได้ตั้งค่า GEMINI_API_KEY ใน Cloudflare Secrets' }, 400);
  }
  const vault = await loadVault(c.env);
  const casesText = vault.cases
    .map(
      (x) =>
        `[${x.caseCode}] ${x.title} (${x.category}) | พื้นที่: ${x.location?.address || '-'} | ผู้ต้องสงสัย: ${formatSuspectsForPrompt(x.suspects).replaceAll('\n', '; ')} | ยานพาหนะ: ${formatVehiclesForPrompt(x.vehicles).replaceAll('\n', '; ')} | รายละเอียด: ${x.description.slice(0, 300)}`
    )
    .join('\n\n');
  const nodesText = vault.nodes.map((n) => `- ${n.id}: ${n.label} (${n.type})`).join('\n');

  try {
    const ai = getAiClient(c.env);
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      store: false,
      system_instruction:
        'คุณคือนักวิเคราะห์ผังเครือข่ายสืบสวน (Link Analysis) ค้นหาความเชื่อมโยงที่ซ่อนอยู่ระหว่างคดีต่าง ๆ และโหนดที่มีอยู่ เสนอโหนดใหม่ (ไม่ซ้ำกับของเดิม สูงสุด 3 โหนด) และเส้นเชื่อมใหม่ (สูงสุด 4 เส้น) ส่งกลับเป็น JSON ภาษาไทยเท่านั้น',
      input: `คดีทั้งหมดในคลัง:\n${casesText}\n\nโหนดที่มีอยู่แล้ว:\n${nodesText}`,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            insightSummary: { type: 'string' },
            suggestedNodes: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  label: { type: 'string' },
                  type: {
                    type: 'string',
                    enum: ['person', 'org', 'location', 'account', 'vehicle', 'evidence'],
                  },
                  detail: { type: 'string' },
                },
                required: ['label', 'type', 'detail'],
              },
            },
            suggestedEdges: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  sourceLabel: { type: 'string' },
                  targetLabel: { type: 'string' },
                  relation: { type: 'string' },
                  strength: { type: 'string', enum: ['strong', 'moderate', 'weak'] },
                },
                required: ['sourceLabel', 'targetLabel', 'relation', 'strength'],
              },
            },
          },
          required: ['insightSummary', 'suggestedNodes', 'suggestedEdges'],
        },
      },
    });
    const parsed = parseJsonSafe(interaction.output_text, null);
    if (!parsed) return c.json({ error: 'ระบบ AI ส่งผลลัพธ์ไม่สมบูรณ์' }, 502);
    return c.json(parsed);
  } catch (err) {
    console.error('AI link-network error:', err);
    return c.json({ error: 'ไม่สามารถวิเคราะห์ความเชื่อมโยงเครือข่ายได้ชั่วคราว' }, 502);
  }
});

app.post('/api/ai/generate-report', async (c) => {
  if (!c.env.GEMINI_API_KEY?.trim()) {
    return c.json({ error: 'ยังไม่ได้ตั้งค่า GEMINI_API_KEY ใน Cloudflare Secrets' }, 400);
  }
  const body = (await c.req.json().catch(() => ({}))) as { caseIds?: unknown };
  const caseIds = Array.isArray(body.caseIds) ? body.caseIds.map(String) : [];
  const vault = await loadVault(c.env);
  const selectedCases = vault.cases.filter((x) => caseIds.includes(x.id));
  if (selectedCases.length === 0) {
    return c.json({ error: 'กรุณาเลือกอย่างน้อย 1 คดีเพื่อสร้างรายงาน' }, 400);
  }

  const casesPayload = selectedCases
    .map(
      (x) => `รหัสคดี: ${x.caseCode}
หัวข้อ: ${x.title}
ประเภท: ${x.category} | ความเสี่ยง: ${x.riskLevel} | วันที่เกิดเหตุ: ${x.incidentDate}
พิกัดสถานที่: ${x.location ? `${x.location.address} (${x.location.lat}, ${x.location.lng})` : 'ไม่ระบุ'}
ข้อมูลผู้กระทำความผิด:
${formatSuspectsForPrompt(x.suspects)}
ลักษณะยานพาหนะ:
${formatVehiclesForPrompt(x.vehicles)}
รายละเอียด: ${x.description}
หลักฐาน/แผนผังแนบ: ${x.attachments.map((a) => `${a.kind}: ${a.caption}`).join('; ') || 'ไม่มี'}
ผลวิเคราะห์เบื้องต้น: ${typeof x.aiAnalysis?.summary === 'string' ? x.aiAnalysis.summary : 'ยังไม่มี'}`
    )
    .join('\n\n---\n\n');

  const networkSummary = vault.nodes.map((n) => `${n.label} (${n.type})`).join(', ');
  const edgeSummary = vault.edges
    .map((e) => {
      const s = vault.nodes.find((n) => n.id === e.sourceId)?.label || e.sourceId;
      const t = vault.nodes.find((n) => n.id === e.targetId)?.label || e.targetId;
      return `${s} --[${e.relation}]--> ${t}`;
    })
    .join('; ');

  try {
    const ai = getAiClient(c.env);
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      store: false,
      system_instruction:
        'คุณคือหัวหน้าพนักงานสืบสวนร่างรายงานสรุปผลการสืบสวนทางการของประเทศไทย ใช้ภาษาทางการ ชัดเจน เป็นลำดับขั้นตอน หลีกเลี่ยงการเปิดเผยตัวตนผู้แจ้งข่าว ส่งกลับเป็น JSON เท่านั้น',
      input: `ร่างรายงานการสืบสวนฉบับสมบูรณ์จากแฟ้มคดีต่อไปนี้:\n\n${casesPayload}\n\nข้อมูลเครือข่าย:\nโหนด: ${networkSummary}\nความสัมพันธ์: ${edgeSummary}`,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            executiveSummary: { type: 'string' },
            factsAndFindings: { type: 'string' },
            riskAssessment: { type: 'string' },
            networkAnalysis: { type: 'string' },
            locationBrief: { type: 'string' },
            recommendations: { type: 'string' },
          },
          required: [
            'title',
            'executiveSummary',
            'factsAndFindings',
            'riskAssessment',
            'networkAnalysis',
            'locationBrief',
            'recommendations',
          ],
        },
      },
    });
    const parsed = parseJsonSafe(interaction.output_text, null);
    if (!parsed) return c.json({ error: 'ระบบ AI ส่งข้อมูลรายงานไม่สมบูรณ์ กรุณาลองใหม่' }, 502);
    return c.json(parsed);
  } catch (err) {
    console.error('AI report error:', err);
    return c.json({ error: 'ไม่สามารถร่างรายงานด้วย AI ได้ชั่วคราว' }, 502);
  }
});

// LINE Messaging API push
app.post('/api/line/push', async (c) => {
  const channelToken = c.env.LINE_CHANNEL_ACCESS_TOKEN?.trim();
  const targetId = c.env.LINE_TARGET_ID?.trim();
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const caseCode = sanitizeText(body.caseCode || 'INFO', 40);
  const title = sanitizeText(body.title || 'แจ้งเตือนพิกัดและเบาะแสลับ', 100);
  const message = sanitizeText(body.message || '', 3000);
  const location = body.location as { lat?: unknown; lng?: unknown; address?: unknown } | undefined;

  if (!channelToken || !targetId) {
    return c.json(
      {
        code: 'LINE_NOT_CONFIGURED',
        error:
          'ยังไม่ได้ตั้งค่า LINE_CHANNEL_ACCESS_TOKEN และ LINE_TARGET_ID ใน Cloudflare Secrets กรุณาใช้ปุ่ม "แชร์เข้าแอป LINE" เพื่อส่งข้อมูลและพิกัดได้ทันที',
      },
      400
    );
  }

  const messages: Array<Record<string, unknown>> = [
    { type: 'text', text: message || `แจ้งเบาะแส ${caseCode}: ${title}` },
  ];
  let coords: { lat: number; lng: number } | null = null;
  if (location && Number.isFinite(Number(location.lat)) && Number.isFinite(Number(location.lng))) {
    const lat = Number(location.lat);
    const lng = Number(location.lng);
    coords = { lat, lng };
    messages.push({
      type: 'location',
      title: title.slice(0, 100),
      address: sanitizeText(location.address || `${lat.toFixed(6)}, ${lng.toFixed(6)}`, 100),
      latitude: lat,
      longitude: lng,
    });
  }

  try {
    const lineRes = await fetch('https://api.line.me/v2/bot/message/push', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${channelToken}`,
      },
      body: JSON.stringify({ to: targetId, messages }),
    });
    if (!lineRes.ok) {
      const errText = await lineRes.text();
      const log = {
        id: genId('line'),
        caseCode,
        title,
        channel: 'messaging_api' as const,
        status: 'failed' as const,
        coordinates: coords,
        messagePreview: message.slice(0, 160),
        errorMessage: `LINE API ${lineRes.status}: ${errText.slice(0, 120)}`,
        dispatchedAt: nowIso(),
      };
      await insertLineLog(c.env, log);
      return c.json({ error: 'LINE Messaging API ปฏิเสธคำขอ กรุณาตรวจสอบโทเค็นและ Target ID', log }, 502);
    }

    const log = {
      id: genId('line'),
      caseCode,
      title,
      channel: 'messaging_api' as const,
      status: 'sent' as const,
      coordinates: coords,
      messagePreview: message.slice(0, 160),
      dispatchedAt: nowIso(),
    };
    await insertLineLog(c.env, log);
    return c.json({ ok: true, log });
  } catch (err) {
    console.error('LINE push error:', err);
    return c.json({ error: 'เกิดข้อผิดพลาดในการเชื่อมต่อไปยัง LINE Messaging API' }, 502);
  }
});

app.post('/api/line/log-share', async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const cObj = body.coordinates as { lat?: unknown; lng?: unknown } | undefined;
  const coords =
    cObj && Number.isFinite(Number(cObj.lat)) && Number.isFinite(Number(cObj.lng))
      ? { lat: Number(cObj.lat), lng: Number(cObj.lng) }
      : null;
  const log = {
    id: genId('line'),
    caseCode: sanitizeText(body.caseCode || 'INFO', 40),
    title: sanitizeText(body.title || 'แชร์พิกัดเข้า LINE', 120),
    channel: 'share_link' as const,
    status: 'opened' as const,
    coordinates: coords,
    messagePreview: sanitizeText(body.messagePreview || '', 160),
    dispatchedAt: nowIso(),
  };
  await insertLineLog(c.env, log);
  return c.json({ ok: true, log });
});

// Backup JSON import into D1 + R2
app.post('/api/vault/import', async (c) => {
  const env = c.env;
  const data = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!data || !Array.isArray(data.cases)) {
    return c.json({ error: 'โครงสร้างไฟล์สำรองข้อมูลไม่ถูกต้อง (ต้องมีรายการ cases)' }, 400);
  }
  const mode = c.req.query('mode') === 'replace' ? 'replace' : 'merge';

  if (mode === 'replace') {
    await env.DB.batch([
      env.DB.prepare('DELETE FROM follow_ups'),
      env.DB.prepare('DELETE FROM attachments'),
      env.DB.prepare('DELETE FROM suspects'),
      env.DB.prepare('DELETE FROM vehicles'),
      env.DB.prepare('DELETE FROM cases'),
      env.DB.prepare('DELETE FROM network_edges'),
      env.DB.prepare('DELETE FROM network_nodes'),
      env.DB.prepare('DELETE FROM reports'),
    ]);
  }

  for (const rawCase of data.cases.slice(0, 100)) {
    if (!rawCase || typeof rawCase !== 'object') continue;
    const obj = rawCase as Record<string, unknown>;
    const caseId = sanitizeText(obj.id || genId('case'), 80);
    const exists = await env.DB.prepare('SELECT id FROM cases WHERE id = ?').bind(caseId).first();
    if (exists) continue;
    const loc = obj.location && typeof obj.location === 'object' ? (obj.location as Record<string, unknown>) : null;
    await env.DB.prepare(
      `INSERT OR IGNORE INTO cases (
        id, case_code, tracking_code, title, category, description,
        incident_date, submitted_at, updated_at, status, risk_level,
        location_lat, location_lng, location_address, location_landmark,
        ai_analysis_json, investigator_notes, drive_folder, is_sample
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        caseId,
        sanitizeText(obj.caseCode || genCaseCode(), 40),
        sanitizeText(obj.trackingCode || genTrackingCode(), 40),
        sanitizeText(obj.title || 'ไม่มีหัวข้อ', 200),
        ALLOWED_CATEGORIES.has(String(obj.category)) ? String(obj.category) : 'narcotics',
        sanitizeText(obj.description || '', 6000),
        sanitizeText(obj.incidentDate || nowIso().slice(0, 10), 20),
        sanitizeText(obj.submittedAt || nowIso(), 40),
        sanitizeText(obj.updatedAt || nowIso(), 40),
        sanitizeText(obj.status || 'new', 30),
        obj.riskLevel === 'high' || obj.riskLevel === 'low' ? obj.riskLevel : 'medium',
        loc && Number.isFinite(Number(loc.lat)) ? Number(loc.lat) : null,
        loc && Number.isFinite(Number(loc.lng)) ? Number(loc.lng) : null,
        loc ? sanitizeText(loc.address || '', 300) : null,
        loc ? sanitizeText(loc.landmark || '', 200) : null,
        obj.aiAnalysis ? JSON.stringify(obj.aiAnalysis) : null,
        sanitizeText(obj.investigatorNotes || '', 4000),
        sanitizeText(obj.driveFolder || '01_Anonymous_Tips', 40),
        obj.isSample ? 1 : 0
      )
      .run();

    const suspects = sanitizeSuspects(obj.suspects);
    if (suspects.length > 0) await replaceCaseSuspects(env, caseId, suspects);
    const vehicles = sanitizeVehicles(obj.vehicles);
    if (vehicles.length > 0) await replaceCaseVehicles(env, caseId, vehicles);
    const attachments = await processAndStoreAttachments(env, caseId, obj.attachments);
    for (const att of attachments) {
      await insertAttachmentRecord(env, caseId, att);
    }
  }

  if (Array.isArray(data.nodes)) {
    for (const n of data.nodes.slice(0, 200)) {
      if (!n || typeof n !== 'object') continue;
      const obj = n as Record<string, unknown>;
      await env.DB.prepare(
        'INSERT OR IGNORE INTO network_nodes (id, label, type, detail, x, y, linked_case_ids_json) VALUES (?, ?, ?, ?, ?, ?, ?)'
      )
        .bind(
          sanitizeText(obj.id || genId('node'), 80),
          sanitizeText(obj.label || '', 120),
          ALLOWED_NODE_TYPES.has(String(obj.type)) ? String(obj.type) : 'person',
          sanitizeText(obj.detail || '', 300),
          Number.isFinite(Number(obj.x)) ? Math.round(Number(obj.x)) : 450,
          Number.isFinite(Number(obj.y)) ? Math.round(Number(obj.y)) : 280,
          JSON.stringify(Array.isArray(obj.linkedCaseIds) ? obj.linkedCaseIds.slice(0, 20) : [])
        )
        .run();
    }
  }

  if (Array.isArray(data.edges)) {
    for (const e of data.edges.slice(0, 400)) {
      if (!e || typeof e !== 'object') continue;
      const obj = e as Record<string, unknown>;
      await env.DB.prepare(
        'INSERT OR IGNORE INTO network_edges (id, source_id, target_id, relation, strength, evidence_note) VALUES (?, ?, ?, ?, ?, ?)'
      )
        .bind(
          sanitizeText(obj.id || genId('edge'), 80),
          sanitizeText(obj.sourceId || '', 80),
          sanitizeText(obj.targetId || '', 80),
          sanitizeText(obj.relation || 'เชื่อมโยง', 120),
          obj.strength === 'strong' || obj.strength === 'weak' ? obj.strength : 'moderate',
          sanitizeText(obj.evidenceNote || '', 300)
        )
        .run();
    }
  }

  if (Array.isArray(data.reports)) {
    for (const r of data.reports.slice(0, 100)) {
      if (!r || typeof r !== 'object') continue;
      const obj = r as Record<string, unknown>;
      await env.DB.prepare(
        `INSERT OR IGNORE INTO reports (
          id, report_code, title, case_ids_json, created_at, updated_at,
          executive_summary, facts_and_findings, risk_assessment, network_analysis,
          location_brief, recommendations, prepared_by, classification
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
        .bind(
          sanitizeText(obj.id || genId('rpt'), 80),
          sanitizeText(obj.reportCode || 'RPT-IMPORT', 40),
          sanitizeText(obj.title || 'รายงาน', 240),
          JSON.stringify(Array.isArray(obj.caseIds) ? obj.caseIds.slice(0, 20) : []),
          sanitizeText(obj.createdAt || nowIso(), 40),
          sanitizeText(obj.updatedAt || nowIso(), 40),
          sanitizeText(obj.executiveSummary || '', 5000),
          sanitizeText(obj.factsAndFindings || '', 8000),
          sanitizeText(obj.riskAssessment || '', 4000),
          sanitizeText(obj.networkAnalysis || '', 4000),
          sanitizeText(obj.locationBrief || '', 4000),
          sanitizeText(obj.recommendations || '', 5000),
          sanitizeText(obj.preparedBy || 'IntelVault TH', 120),
          sanitizeText(obj.classification || 'ลับ', 30)
        )
        .run();
    }
  }

  const vault = await loadVault(env);
  return c.json({ ok: true, vault: { ...vault, config: getConfigStatus(env) } });
});

// Google Drive REST API v3 sync (uses caller Bearer token, never persisted)
app.post('/api/drive/sync', async (c) => {
  const authHeader = c.req.header('X-Drive-Access-Token') || '';
  if (!authHeader.startsWith('Bearer ') || authHeader.length < 20) {
    return c.json(
      { error: 'กรุณาระบุ Google Drive OAuth Access Token ใน X-Drive-Access-Token header' },
      401
    );
  }
  const headers = { Authorization: authHeader, 'Content-Type': 'application/json' };
  try {
    const folderName = 'IntelVault_TH_Database';
    const searchUrl = new URL('https://www.googleapis.com/drive/v3/files');
    searchUrl.searchParams.set(
      'q',
      `name='${folderName}' and mimeType='application/vnd.google-apps.folder' and trashed=false`
    );
    searchUrl.searchParams.set('fields', 'files(id,name)');
    const searchRes = await fetch(searchUrl.toString(), { headers: { Authorization: authHeader } });
    if (!searchRes.ok) {
      return c.json(
        { error: 'ไม่สามารถยืนยันสิทธิ์กับ Google Drive ได้ กรุณาตรวจสอบว่า Token ยังไม่หมดอายุและมีสิทธิ์ drive.file' },
        401
      );
    }
    const searchJson = (await searchRes.json()) as { files?: Array<{ id: string }> };
    let rootFolderId = searchJson.files?.[0]?.id;
    if (!rootFolderId) {
      const createRes = await fetch('https://www.googleapis.com/drive/v3/files', {
        method: 'POST',
        headers,
        body: JSON.stringify({ name: folderName, mimeType: 'application/vnd.google-apps.folder' }),
      });
      if (!createRes.ok) {
        return c.json({ error: 'ไม่สามารถสร้างโฟลเดอร์ฐานข้อมูลใน Google Drive ได้' }, 502);
      }
      const created = (await createRes.json()) as { id: string };
      rootFolderId = created.id;
    }

    const vault = await loadVault(c.env);
    const boundary = `intelvault_${genId('b')}`;
    const snapshotName = `intelvault_snapshot_${new Date().toISOString().slice(0, 10)}.json`;
    const metadataPart = JSON.stringify({
      name: snapshotName,
      mimeType: 'application/json',
      parents: [rootFolderId],
    });
    const bodyPayload =
      `--${boundary}\r\n` +
      `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
      `${metadataPart}\r\n` +
      `--${boundary}\r\n` +
      `Content-Type: application/json\r\n\r\n` +
      `${JSON.stringify(vault, null, 2)}\r\n` +
      `--${boundary}--`;

    const uploadRes = await fetch(
      'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart',
      {
        method: 'POST',
        headers: {
          Authorization: authHeader,
          'Content-Type': `multipart/related; boundary=${boundary}`,
        },
        body: bodyPayload,
      }
    );
    if (!uploadRes.ok) {
      return c.json({ error: 'สร้างโฟลเดอร์สำเร็จ แต่อัปโหลดไฟล์สำรองไม่สำเร็จ' }, 502);
    }

    const driveSync: DriveSyncDto = {
      lastSyncedAt: nowIso(),
      rootFolderId,
      folderName,
      syncedFileCount: vault.cases.length + vault.reports.length + 1,
    };
    await setMeta(c.env, 'drive_sync', driveSync);
    return c.json({ ok: true, driveSync, snapshotName });
  } catch (err) {
    console.error('Drive sync error:', err);
    return c.json({ error: 'เกิดข้อผิดพลาดในการเชื่อมต่อ Google Drive API' }, 502);
  }
});

// Fallback: serve React SPA static assets from Cloudflare Assets binding
app.all('*', (c) => c.env.ASSETS.fetch(c.req.raw));

export default app;
