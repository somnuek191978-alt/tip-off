import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express from 'express';
import { GoogleGenAI } from '@google/genai';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';
const DATA_DIR = path.resolve(process.cwd(), 'data');
const VAULT_FILE = path.join(DATA_DIR, 'vault_store.json');

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_ATTACHMENT_BYTES = 4 * 1024 * 1024; // 4 MB per attachment

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function nowIso() {
  return new Date().toISOString();
}

function genCaseCode() {
  const num = crypto.randomInt(1000, 9999);
  const year = new Date().getFullYear();
  return `INV-${year}-${num}`;
}

function genTrackingCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const seg = () =>
    Array.from({ length: 4 }, () => chars[crypto.randomInt(0, chars.length)]).join('');
  return `ANON-${seg()}-${seg()}-${seg()}`;
}

function genId(prefix: string) {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

function createInitialVault() {
  const t1 = '2026-12-16T09:15:00.000Z';
  const t2 = '2026-12-17T14:40:00.000Z';
  const t3 = '2026-12-18T19:20:00.000Z';

  return {
    cases: [
      {
        id: 'case_sample_01',
        caseCode: 'INV-2026-4102',
        trackingCode: 'ANON-K8M2-P4R9-X7T3',
        title: 'โกดังลักลอบเก็บสินค้าหนีภาษีและถังสารเคมีไม่ระบุแหล่งที่มา',
        category: 'contraband',
        description:
          'ได้รับเบาะแสพบรถบรรทุกห้องเย็นไม่มีตราสัญลักษณ์เข้า-ออกโกดังท้ายซอยช่วง 01:00–04:00 น. สัปดาห์ละ 3 ครั้ง มีการขนถ่ายกล่องพัสดุปิดทับฉลากและถังสารเคมีสีฟ้าไปยังรถกระบะตู้ทึบ 2 คัน (ทะเบียน กทม. หมวด 3ฒข) โดยเจ้าของเช่าพื้นที่ผ่านนายหน้าบริษัทขนส่งแห่งหนึ่ง',
        incidentDate: '2026-12-15',
        submittedAt: t1,
        updatedAt: t2,
        status: 'investigating',
        riskLevel: 'high',
        location: {
          lat: 13.5991,
          lng: 100.5968,
          address: 'ถนนปู่เจ้าสมิงพราย ตำบลสำโรงกลาง อำเภอพระประแดง สมุทรปราการ',
          landmark: 'ใกล้แยกทางเข้าเขตคลังสินค้าฝั่งตะวันออก',
        },
        attachments: [
          {
            id: 'att_sample_01a',
            name: 'warehouse_exterior_daylight.jpg',
            kind: 'evidence_photo',
            mimeType: 'image/jpeg',
            url: '/src/assets/images/sample_evidence_warehouse_1797697273174.jpg',
            caption: 'ภาพภายนอกโกดังและลานขนถ่ายสินค้า (ถ่ายจากถนนสาธารณะ)',
            sizeBytes: 342100,
            uploadedAt: t1,
            metadataStripped: true,
          },
          {
            id: 'att_sample_01b',
            name: 'site_layout_diagram_01.jpg',
            kind: 'site_diagram',
            mimeType: 'image/jpeg',
            url: '/src/assets/images/sample_site_blueprint_1797697270563.jpg',
            caption: 'แผนผังพื้นที่โกดัง จุดเข้า-ออกรถบรรทุก และช่องขนถ่าย D1–D3',
            sizeBytes: 289400,
            uploadedAt: t1,
            metadataStripped: true,
          },
        ],
        aiAnalysis: {
          summary:
            'พบพฤติการณ์ลักลอบขนถ่ายสินค้าหนีภาษีหรือสารเคมีควบคุมในช่วงเวลากลางคืน โดยใช้อำพรางผ่านรถบรรทุกห้องเย็นและบริษัทขนส่งนอมินี ควรเฝ้าระวังเส้นทางเชื่อมโยงสู่เขตกระจายสินค้าในกรุงเทพฯ ชั้นใน',
          riskLevel: 'high',
          credibilityNote: 'ข้อมูลมีรายละเอียดเวลา ยานพาหนะ ภาพถ่ายสถานที่ และแผนผังประกอบชัดเจน มีความน่าเชื่อถือสูง',
          offenseIndicators: [
            'ขนถ่ายสินค้าช่วงเวลาวิกาลหลีกเลี่ยงการตรวจสอบ',
            'ปิดทับฉลากสินค้าและไม่ติดตราสัญลักษณ์บริษัทบนยานพาหนะ',
            'เช่าโกดังผ่านนายหน้าเพื่อปกปิดผู้ได้รับผลประโยชน์ที่แท้จริง',
          ],
          keyEntities: [
            { name: 'โกดังท้ายซอยสำโรงกลาง', type: 'location', detail: 'จุดพักสินค้าและขนถ่าย D1–D3' },
            { name: 'รถกระบะตู้ทึบ หมวด 3ฒข', type: 'vehicle', detail: 'กระจายสินค้าช่วง 01:00–04:00 น.' },
            { name: 'บริษัทขนส่งนายหน้า (ไม่ระบุชื่อ)', type: 'org', detail: 'ผู้ทำสัญญาเช่าโกดังแทน' },
          ],
          recommendedActions: [
            'ประสานกรมศุลกากรและกรมโรงงานอุตสาหกรรมตรวจสอบประวัติใบอนุญาตเช่าคลังสินค้า',
            'วางกำลังเฝ้าสังเกตการณ์เส้นทางเข้า-ออกช่วงเวลา 00:30–04:30 น. เพื่อบันทึกป้ายทะเบียนเต็ม',
            'ตรวจสอบเส้นทางการเงินค่าเช่าโกดังเทียบกับคดีบัญชีม้า INV-2026-4118',
          ],
          suggestedLinks: [
            'มีความเชื่อมโยงด้านรูปแบบนายหน้าขนส่งกับคดี INV-2026-4118 (เครือข่ายบัญชีม้าห้วยขวาง)',
          ],
          analyzedAt: t2,
        },
        investigatorNotes: 'ข้อมูลตัวอย่างสาธิตสำหรับการทดสอบระบบ — สามารถแก้ไข วิเคราะห์ใหม่ หรือลบออกได้',
        followUps: [
          {
            id: 'fu_01',
            sender: 'investigator',
            message: 'ได้รับข้อมูลภาพถ่ายและแผนผังครบถ้วนแล้ว อยู่ระหว่างประสานตรวจสอบพื้นที่ช่วงกลางคืน',
            createdAt: t2,
          },
        ],
        driveFolder: '03_Site_Diagrams',
        isSample: true,
      },
      {
        id: 'case_sample_02',
        caseCode: 'INV-2026-4118',
        trackingCode: 'ANON-R5N8-D2W6-J9Q4',
        title: 'เครือข่ายบัญชีม้าและจุดรวบรวมเอกสารการเงินผิดกฎหมายย่านห้วยขวาง',
        category: 'laundering',
        description:
          'ผู้แจ้งระบุพบกลุ่มบุคคลเช่าห้องชุดชั้น 4 เพื่อรวบรวมสมุดบัญชีธนาคาร บัตรเอทีเอ็ม และซิมโทรศัพท์ลงทะเบียนในนามบุคคลอื่น มีการโอนเงินหมุนเวียนช่วงดึกเข้าสู่บัญชีบริษัทขนส่งและกระเป๋าเงินดิจิทัล โดยใช้เอกสารใบแจ้งยอดปลอมอำพรางรายได้',
        incidentDate: '2026-12-17',
        submittedAt: t2,
        updatedAt: t3,
        status: 'reviewing',
        riskLevel: 'high',
        location: {
          lat: 13.7768,
          lng: 100.5735,
          address: 'ถนนรัชดาภิเษก แขวงห้วยขวาง เขตห้วยขวาง กรุงเทพมหานคร',
          landmark: 'อาคารสำนักงานและห้องชุดพักอาศัยใกล้แยกห้วยขวาง',
        },
        attachments: [
          {
            id: 'att_sample_02a',
            name: 'redacted_financial_logs.jpg',
            kind: 'document',
            mimeType: 'image/jpeg',
            url: '/src/assets/images/sample_evidence_documents_1797697271602.jpg',
            caption: 'สำเนาเอกสารใบแจ้งยอดบัญชีและแฟ้มบันทึกหลักฐานที่ปกปิดข้อมูลส่วนบุคคลแล้ว',
            sizeBytes: 318200,
            uploadedAt: t2,
            metadataStripped: true,
          },
        ],
        aiAnalysis: {
          summary:
            'พบโครงสร้างการทำงานลักษณะศูนย์บัญชีม้าและฟอกเงินผ่านบริษัทนอมินีด้านขนส่ง มีการเคลื่อนย้ายเงินหมุนเวียนในเวลาเดียวกับการขนส่งสินค้าในคดี INV-2026-4102',
          riskLevel: 'high',
          credibilityNote: 'มีหลักฐานเอกสารประกอบลักษณะธุรกรรมผิดปกติ ควรตรวจสอบเส้นทางบัญชีร่วมกับ ปปง.',
          offenseIndicators: [
            'ครอบครองสมุดบัญชีและซิมโทรศัพท์จำนวนมากในนามบุคคลอื่น',
            'พบเอกสารรายการเดินบัญชีที่ผ่านการปกปิดหรือแก้ไขตัวเลข',
            'โอนเงินช่วงเวลาเดียวกับเครือข่ายขนส่งสินค้าหนีภาษี',
          ],
          keyEntities: [
            { name: 'ห้องชุดชั้น 4 ย่านห้วยขวาง', type: 'location', detail: 'จุดรวบรวมอุปกรณ์บัญชีม้า' },
            { name: 'ชุดบัญชีม้า 01–04', type: 'account', detail: 'บัญชีหมุนเวียนเข้าสู่บริษัทขนส่ง' },
            { name: 'นายหน้าผู้ประสานงาน (นามแฝง K)', type: 'person', detail: 'ผู้ติดต่อเช่าทั้งโกดังและห้องชุด' },
          ],
          recommendedActions: [
            'ประสานสถาบันการเงินอายัดและขอรายการเดินบัญชีตามหมายตรวจสอบ',
            'ตรวจสอบภาพกล้องวงจรปิดบริเวณลิฟต์และลานจอดรถช่วงเวลามีการนำส่งเอกสาร',
          ],
          suggestedLinks: ['เชื่อมโยงกับบริษัทขนส่งนายหน้าในคดี INV-2026-4102'],
          analyzedAt: t3,
        },
        investigatorNotes: 'ข้อมูลตัวอย่างสาธิตสำหรับการทดสอบระบบเชื่อมโยงเครือข่ายและส่งออกรายงาน',
        followUps: [],
        driveFolder: '02_Evidence_Images',
        isSample: true,
      },
      {
        id: 'case_sample_03',
        caseCode: 'INV-2026-4131',
        trackingCode: 'ANON-V3H7-M9K1-B6C5',
        title: 'เบาะแสจุดลักลอบชักชวนเล่นพนันออนไลน์และจ่ายเงินสดย่านบางกะปิ',
        category: 'gambling',
        description:
          'ประชาชนในพื้นที่แจ้งพบอาคารพาณิชย์ปิดทึบเปิดรับสมัครสมาชิกเว็บพนันและจ่ายเงินรางวัลผ่านบัญชีโอนด่วน มีรถจักรยานยนต์รับส่งเอกสารและเงินสดเข้า-ออกช่วง 20:00–02:00 น. เป็นประจำ',
        incidentDate: '2026-12-18',
        submittedAt: t3,
        updatedAt: t3,
        status: 'new',
        riskLevel: 'medium',
        location: {
          lat: 13.7651,
          lng: 100.6476,
          address: 'ถนนลาดพร้าว แขวงคลองจั่น เขตบางกะปิ กรุงเทพมหานคร',
          landmark: 'อาคารพาณิชย์ 3 ชั้นติดซอยแยกด้านข้างตลาด',
        },
        attachments: [],
        aiAnalysis: null,
        investigatorNotes: 'รอเจ้าหน้าที่กดวิเคราะห์ด้วย AI เพื่อสกัดข้อมูลเบื้องต้น',
        followUps: [],
        driveFolder: '01_Anonymous_Tips',
        isSample: true,
      },
    ],
    nodes: [
      {
        id: 'node_01',
        label: 'ผู้ประสานงาน (นามแฝง K)',
        type: 'person',
        detail: 'ผู้ติดต่อทำสัญญาเช่าโกดังและประสานบัญชีม้า',
        x: 420,
        y: 160,
        linkedCaseIds: ['case_sample_01', 'case_sample_02'],
      },
      {
        id: 'node_02',
        label: 'บริษัทขนส่งนายหน้า',
        type: 'org',
        detail: 'นิติบุคคลบังหน้าในการเช่าคลังสินค้าและรับโอนเงิน',
        x: 420,
        y: 320,
        linkedCaseIds: ['case_sample_01', 'case_sample_02'],
      },
      {
        id: 'node_03',
        label: 'โกดังท้ายซอยสำโรงกลาง',
        type: 'location',
        detail: 'สมุทรปราการ · จุดพักและขนถ่าย D1–D3',
        x: 190,
        y: 260,
        linkedCaseIds: ['case_sample_01'],
      },
      {
        id: 'node_04',
        label: 'รถกระบะตู้ทึบ 3ฒข',
        type: 'vehicle',
        detail: 'เคลื่อนย้ายพัสดุช่วง 01:00–04:00 น.',
        x: 190,
        y: 420,
        linkedCaseIds: ['case_sample_01'],
      },
      {
        id: 'node_05',
        label: 'ห้องชุดชั้น 4 ห้วยขวาง',
        type: 'location',
        detail: 'กทม. · ศูนย์รวบรวมสมุดบัญชีและซิม',
        x: 660,
        y: 220,
        linkedCaseIds: ['case_sample_02'],
      },
      {
        id: 'node_06',
        label: 'ชุดบัญชีม้า 01–04',
        type: 'account',
        detail: 'รับโอนเงินหมุนเวียนและกระจายค่าเช่า',
        x: 660,
        y: 390,
        linkedCaseIds: ['case_sample_02', 'case_sample_03'],
      },
      {
        id: 'node_07',
        label: 'จุดพนันออนไลน์ บางกะปิ',
        type: 'location',
        detail: 'อาคารพาณิชย์ 3 ชั้น · รอตรวจสอบบัญชีเชื่อมโยง',
        x: 840,
        y: 300,
        linkedCaseIds: ['case_sample_03'],
      },
    ],
    edges: [
      {
        id: 'edge_01',
        sourceId: 'node_01',
        targetId: 'node_02',
        relation: 'สั่งการ / ควบคุมเบื้องหลัง',
        strength: 'strong',
      },
      {
        id: 'edge_02',
        sourceId: 'node_02',
        targetId: 'node_03',
        relation: 'ทำสัญญาเช่าโกดัง',
        strength: 'strong',
      },
      {
        id: 'edge_03',
        sourceId: 'node_03',
        targetId: 'node_04',
        relation: 'ขนถ่ายสินค้าช่วงกลางคืน',
        strength: 'moderate',
      },
      {
        id: 'edge_04',
        sourceId: 'node_01',
        targetId: 'node_05',
        relation: 'ติดต่อเช่าพื้นที่',
        strength: 'moderate',
      },
      {
        id: 'edge_05',
        sourceId: 'node_05',
        targetId: 'node_06',
        relation: 'ควบคุมสมุดบัญชี/ซิม',
        strength: 'strong',
      },
      {
        id: 'edge_06',
        sourceId: 'node_06',
        targetId: 'node_02',
        relation: 'โอนเงินค่าเช่าและหมุนเวียน',
        strength: 'strong',
      },
      {
        id: 'edge_07',
        sourceId: 'node_06',
        targetId: 'node_07',
        relation: 'ต้องสงสัยรับโอนยอดพนัน',
        strength: 'weak',
      },
    ],
    reports: [
      {
        id: 'rpt_sample_01',
        reportCode: 'RPT-2026-088',
        title: 'รายงานสืบสวนเบื้องต้น: ความเชื่อมโยงเครือข่ายขนส่งสินค้าหนีภาษีและบัญชีม้า',
        caseIds: ['case_sample_01', 'case_sample_02'],
        createdAt: t3,
        updatedAt: t3,
        executiveSummary:
          'จากการรวบรวมเบาะแสลับจำนวน 2 คดี พบสัญญาณความเชื่อมโยงระหว่างโกดังพักสินค้าหนีภาษีในจังหวัดสมุทรปราการ และศูนย์รวบรวมบัญชีม้าย่านห้วยขวาง ผ่านนิติบุคคลขนส่งนายหน้าและชุดบัญชีหมุนเวียนเดียวกัน',
        factsAndFindings:
          '1. คดี INV-2026-4102 พบรถบรรทุกห้องเย็นและรถกระบะตู้ทึบเข้า-ออกโกดังช่วง 01:00–04:00 น. พร้อมภาพถ่ายสถานที่จริงและแผนผังจุดขนถ่าย D1–D3\n2. คดี INV-2026-4118 พบการเก็บรวบรวมสมุดบัญชีและซิมโทรศัพท์ในห้องชุดชั้น 4 พร้อมรายการเดินบัญชีที่ต้องสงสัยว่าโอนเข้าบริษัทขนส่งนายหน้า',
        riskAssessment:
          'ระดับความเสี่ยงสูง เนื่องจากเกี่ยวข้องกับทั้งสินค้าหนีภาษี/สารเคมีควบคุม และเครือข่ายฟอกเงินที่อาจเชื่อมโยงถึงจุดรับพนันออนไลน์เพิ่มเติม',
        networkAnalysis:
          'ผู้ประสานงาน (นามแฝง K) และบริษัทขนส่งนายหน้าทำหน้าที่เป็นจุดศูนย์กลาง (Central Hub) เชื่อมระหว่างจุดพักสินค้าและชุดบัญชีม้า 01–04',
        locationBrief:
          'จุดที่ 1: โกดังสำโรงกลาง จ.สมุทรปราการ (13.5991, 100.5968)\nจุดที่ 2: ห้องชุดย่านห้วยขวาง กทม. (13.7768, 100.5735)',
        recommendations:
          '1. ขออนุมัติเฝ้าระวังพื้นที่โกดังสำโรงกลางช่วงเวลาวิกาลเพื่อยืนยันทะเบียนยานพาหนะเต็ม\n2. ประสานหน่วยงานตรวจสอบเส้นทางการเงินเพื่อระงับบัญชีม้า 01–04\n3. ตรวจสอบความเชื่อมโยงเพิ่มเติมกับเบาะแสคดี INV-2026-4131 เขตบางกะปิ',
        preparedBy: 'ฝ่ายวิเคราะห์ข่าวกรอง (IntelVault TH)',
        classification: 'ลับ',
      },
    ],
    lineLogs: [],
    driveSync: {
      lastSyncedAt: null,
      rootFolderId: null,
      folderName: 'IntelVault_TH_Database',
      syncedFileCount: 0,
    },
  };
}

function readVault() {
  ensureDataDir();
  if (!fs.existsSync(VAULT_FILE)) {
    const initial = createInitialVault();
    fs.writeFileSync(VAULT_FILE, JSON.stringify(initial, null, 2), 'utf8');
    return initial;
  }
  try {
    const raw = fs.readFileSync(VAULT_FILE, 'utf8');
    return JSON.parse(raw);
  } catch {
    const initial = createInitialVault();
    fs.writeFileSync(VAULT_FILE, JSON.stringify(initial, null, 2), 'utf8');
    return initial;
  }
}

function writeVault(vault: ReturnType<typeof createInitialVault>) {
  ensureDataDir();
  const tmpFile = `${VAULT_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(vault, null, 2), 'utf8');
  fs.renameSync(tmpFile, VAULT_FILE);
}

function getConfigStatus() {
  return {
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0),
    lineConfigured: Boolean(
      process.env.LINE_CHANNEL_ACCESS_TOKEN &&
        process.env.LINE_CHANNEL_ACCESS_TOKEN.trim().length > 0 &&
        process.env.LINE_TARGET_ID &&
        process.env.LINE_TARGET_ID.trim().length > 0
    ),
    mapsConfigured: Boolean(
      process.env.VITE_GOOGLE_MAPS_API_KEY && process.env.VITE_GOOGLE_MAPS_API_KEY.trim().length > 0
    ),
  };
}

function sanitizeText(val: unknown, maxLen = 5000): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function sanitizeSuspects(raw: unknown): Array<Record<string, string>> {
  if (!Array.isArray(raw)) return [];
  const valid: Array<Record<string, string>> = [];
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

function sanitizeVehicles(raw: unknown): Array<Record<string, string>> {
  if (!Array.isArray(raw)) return [];
  const valid: Array<Record<string, string>> = [];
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

function formatSuspectsForPrompt(raw: unknown): string {
  if (!Array.isArray(raw) || raw.length === 0) return 'ไม่ระบุ';
  return raw
    .map((s: Record<string, string>, i: number) => {
      const name = [s.firstName, s.lastName].filter(Boolean).join(' ') || 'ไม่ทราบชื่อจริง';
      const nick = s.nickname ? ` (ชื่อเล่น: ${s.nickname})` : '';
      const marks = s.distinguishingMarks ? ` | ตำหนิรูปพรรณ: ${s.distinguishingMarks}` : '';
      return `${i + 1}. ${name}${nick}${marks}`;
    })
    .join('\n');
}

function formatVehiclesForPrompt(raw: unknown): string {
  if (!Array.isArray(raw) || raw.length === 0) return 'ไม่ระบุ';
  return raw
    .map((v: Record<string, string>, i: number) => {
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

function validateAttachments(raw: unknown): Array<Record<string, unknown>> {
  if (!Array.isArray(raw)) return [];
  const valid: Array<Record<string, unknown>> = [];
  for (const item of raw.slice(0, 8)) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const mimeType = typeof obj.mimeType === 'string' ? obj.mimeType : '';
    const url = typeof obj.url === 'string' ? obj.url : '';
    const sizeBytes = Number(obj.sizeBytes || 0);
    if (!ALLOWED_IMAGE_MIMES.has(mimeType)) continue;
    if (sizeBytes > MAX_ATTACHMENT_BYTES) continue;
    const isSafeDataUrl = url.startsWith(`data:${mimeType};base64,`);
    const isSafeAsset = url.startsWith('/src/assets/images/');
    if (!isSafeDataUrl && !isSafeAsset) continue;
    valid.push({
      id: genId('att'),
      name: sanitizeText(obj.name || 'attachment.jpg', 120),
      kind:
        obj.kind === 'site_diagram' || obj.kind === 'document' ? obj.kind : 'evidence_photo',
      mimeType,
      url,
      caption: sanitizeText(obj.caption || '', 300),
      sizeBytes,
      uploadedAt: nowIso(),
      metadataStripped: Boolean(obj.metadataStripped),
    });
  }
  return valid;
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

const EPHEMERAL_SESSION_KEY = crypto.randomBytes(32);

function getSessionSecretKey(): Buffer {
  const configured = process.env.SESSION_SECRET?.trim();
  if (configured && configured.length >= 16) {
    return Buffer.from(configured, 'utf8');
  }
  return EPHEMERAL_SESSION_KEY;
}

function hashPasswordNode(password: string): string {
  const salt = crypto.randomBytes(16).toString('base64url');
  const derived = crypto.scryptSync(password, salt, 32).toString('base64url');
  return `scrypt$${salt}$${derived}`;
}

function verifyPasswordHashNode(password: string, stored: string): boolean {
  const parts = stored.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const expected = Buffer.from(parts[2], 'base64url');
  const actual = crypto.scryptSync(password, parts[1], expected.length);
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

function verifyPlainSecretNode(input: string, configured: string): boolean {
  const a = crypto.createHash('sha256').update(input).digest();
  const b = crypto.createHash('sha256').update(configured).digest();
  return crypto.timingSafeEqual(a, b);
}

function signSessionTokenNode(email: string): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(
    JSON.stringify({
      role: 'admin',
      email,
      via: 'password',
      exp: Math.floor(Date.now() / 1000) + 60 * 60 * 12,
    })
  ).toString('base64url');
  const signingInput = `${header}.${payload}`;
  const sig = crypto.createHmac('sha256', getSessionSecretKey()).update(signingInput).digest('base64url');
  return `${signingInput}.${sig}`;
}

function verifySessionTokenNode(token: string): { role: 'admin'; email: string } | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const signingInput = `${parts[0]}.${parts[1]}`;
    const expectedSig = crypto.createHmac('sha256', getSessionSecretKey()).update(signingInput).digest();
    const providedSig = Buffer.from(parts[2], 'base64url');
    if (expectedSig.length !== providedSig.length || !crypto.timingSafeEqual(expectedSig, providedSig)) {
      return null;
    }
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as {
      role?: string;
      email?: string;
      exp?: number;
    };
    if (payload.role !== 'admin' || typeof payload.exp !== 'number') return null;
    if (payload.exp < Math.floor(Date.now() / 1000)) return null;
    return { role: 'admin', email: payload.email || 'admin' };
  } catch {
    return null;
  }
}

function extractAdminSession(req: express.Request): { role: 'admin'; email: string } | null {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  return token ? verifySessionTokenNode(token) : null;
}

async function createApp() {
  const app = express();
  app.use(express.json({ limit: '25mb' }));

  // Minimal safe security headers (compatible with AI Studio iframe)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // 0. Public Auth & Session endpoints (2-role separation)
  app.get('/api/auth/session', (req, res) => {
    const session = extractAdminSession(req);
    const vault = readVault() as Record<string, unknown>;
    const adminAuth = (vault.adminAuth || {}) as { passwordHash?: string };
    const envPassSet = Boolean(process.env.ADMIN_PASSWORD?.trim());
    const needsSetup = !envPassSet && !adminAuth.passwordHash;
    res.json({
      authenticated: Boolean(session),
      role: session ? 'admin' : 'public',
      email: session?.email || null,
      via: session ? 'password' : null,
      needsSetup,
      adminEmailHint: process.env.ADMIN_EMAIL?.trim() || 'somnuek191978@gmail.com',
      turnstileSiteKey: process.env.VITE_TURNSTILE_SITE_KEY?.trim() || '',
      cfAccessConfigured: Boolean(
        process.env.CF_ACCESS_TEAM_DOMAIN?.trim() && process.env.CF_ACCESS_AUD?.trim()
      ),
      config: getConfigStatus(),
    });
  });

  app.post('/api/auth/setup', (req, res) => {
    if (process.env.ADMIN_PASSWORD?.trim()) {
      res.status(403).json({ error: 'ระบบตั้งรหัสผ่าน Admin ผ่าน Secret แล้ว ไม่สามารถตั้งซ้ำได้' });
      return;
    }
    const vault = readVault() as ReturnType<typeof createInitialVault> & {
      adminAuth?: { passwordHash?: string; claimedAt?: string };
    };
    if (vault.adminAuth?.passwordHash) {
      res.status(403).json({ error: 'บัญชี Admin ถูกตั้งรหัสผ่านไปแล้ว' });
      return;
    }
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (password.length < 8) {
      res.status(400).json({ error: 'กรุณาตั้งรหัสผ่าน Admin อย่างน้อย 8 ตัวอักษร' });
      return;
    }
    vault.adminAuth = {
      passwordHash: hashPasswordNode(password),
      claimedAt: nowIso(),
    };
    writeVault(vault);
    const email = process.env.ADMIN_EMAIL?.trim() || 'somnuek191978@gmail.com';
    const token = signSessionTokenNode(email);
    res.status(201).json({ ok: true, token, role: 'admin', email });
  });

  app.post('/api/auth/login', (req, res) => {
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!password) {
      res.status(400).json({ error: 'กรุณากรอกรหัสผ่าน Admin' });
      return;
    }
    const envPass = process.env.ADMIN_PASSWORD?.trim();
    let valid = false;
    if (envPass) {
      valid = verifyPlainSecretNode(password, envPass);
    } else {
      const vault = readVault() as { adminAuth?: { passwordHash?: string } };
      if (!vault.adminAuth?.passwordHash) {
        res.status(409).json({ error: 'ยังไม่ได้ตั้งรหัสผ่าน Admin กรุณาตั้งค่าครั้งแรกก่อน' });
        return;
      }
      valid = verifyPasswordHashNode(password, vault.adminAuth.passwordHash);
    }
    if (!valid) {
      res.status(401).json({ error: 'รหัสผ่าน Admin ไม่ถูกต้อง' });
      return;
    }
    const email = process.env.ADMIN_EMAIL?.trim() || 'somnuek191978@gmail.com';
    const token = signSessionTokenNode(email);
    res.json({ ok: true, token, role: 'admin', email });
  });

  app.post('/api/auth/logout', (_req, res) => {
    res.json({ ok: true });
  });

  // Require Admin auth on all /api/* routes except public tip-off & auth endpoints
  app.use('/api', (req, res, next) => {
    const p = req.path;
    if (p.startsWith('/auth/') || p === '/tips' || p === '/tips/track') {
      next();
      return;
    }
    const session = extractAdminSession(req);
    if (!session) {
      res.status(401).json({ error: 'ต้องเข้าสู่ระบบผู้ดูแลระบบ (Admin) ก่อนเข้าถึงข้อมูลนี้' });
      return;
    }
    next();
  });

  // 1. Get entire vault + config status booleans (exclude adminAuth hash from response)
  app.get('/api/vault', (_req, res) => {
    const vault = readVault() as Record<string, unknown>;
    const { adminAuth: _omit, ...safeVault } = vault;
    res.json({ ...safeVault, config: getConfigStatus() });
  });

  // 2. Submit anonymous tip (zero IP/UA logging)
  app.post('/api/tips', (req, res) => {
    const body = req.body || {};
    const title = sanitizeText(body.title, 200);
    const description = sanitizeText(body.description, 6000);
    if (!title || !description) {
      res.status(400).json({ error: 'กรุณาระบุหัวข้อและรายละเอียดเบาะแสให้ครบถ้วน' });
      return;
    }

    const allowedCategories = new Set([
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
    const category = allowedCategories.has(body.category) ? body.category : 'narcotics';

    let location = null;
    if (body.location && typeof body.location === 'object') {
      const lat = Number(body.location.lat);
      const lng = Number(body.location.lng);
      if (Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
        location = {
          lat: Number(lat.toFixed(6)),
          lng: Number(lng.toFixed(6)),
          address: sanitizeText(body.location.address || `${lat.toFixed(5)}, ${lng.toFixed(5)}`, 300),
          landmark: sanitizeText(body.location.landmark || '', 200),
        };
      }
    }

    const attachments = validateAttachments(body.attachments);
    const suspects = sanitizeSuspects(body.suspects);
    const vehicles = sanitizeVehicles(body.vehicles);
    const hasSiteDiagram = attachments.some((a) => a.kind === 'site_diagram');
    const timestamp = nowIso();
    const newCase = {
      id: genId('case'),
      caseCode: genCaseCode(),
      trackingCode: genTrackingCode(),
      title,
      category,
      description,
      incidentDate: sanitizeText(body.incidentDate || timestamp.slice(0, 10), 20),
      submittedAt: timestamp,
      updatedAt: timestamp,
      status: 'new',
      riskLevel: body.urgency === 'high' ? 'high' : body.urgency === 'low' ? 'low' : 'medium',
      location,
      suspects,
      vehicles,
      attachments,
      aiAnalysis: null,
      investigatorNotes: '',
      followUps: [],
      driveFolder: hasSiteDiagram
        ? '03_Site_Diagrams'
        : attachments.length > 0
          ? '02_Evidence_Images'
          : '01_Anonymous_Tips',
    };

    const vault = readVault();
    vault.cases.unshift(newCase);
    writeVault(vault);

    res.status(201).json({ caseRecord: newCase, trackingCode: newCase.trackingCode });
  });

  // 3. Anonymous tracking lookup / follow-up
  app.post('/api/tips/track', (req, res) => {
    const code = sanitizeText(req.body?.trackingCode, 40).toUpperCase();
    if (!code) {
      res.status(400).json({ error: 'กรุณาระบุรหัสติดตามคดี' });
      return;
    }
    const vault = readVault();
    const found = vault.cases.find((c: { trackingCode: string }) => c.trackingCode.toUpperCase() === code);
    if (!found) {
      res.status(404).json({ error: 'ไม่พบข้อมูลสำหรับรหัสติดตามนี้ กรุณาตรวจสอบอีกครั้ง' });
      return;
    }
    const appendMessage = sanitizeText(req.body?.message, 2000);
    if (appendMessage) {
      const followUp = {
        id: genId('fu'),
        sender: 'informant',
        message: appendMessage,
        createdAt: nowIso(),
      };
      found.followUps = Array.isArray(found.followUps) ? [...found.followUps, followUp] : [followUp];
      found.updatedAt = nowIso();
      writeVault(vault);
    }
    res.json({
      caseSummary: {
        id: found.id,
        caseCode: found.caseCode,
        trackingCode: found.trackingCode,
        title: found.title,
        category: found.category,
        status: found.status,
        riskLevel: found.riskLevel,
        incidentDate: found.incidentDate,
        submittedAt: found.submittedAt,
        updatedAt: found.updatedAt,
        location: found.location,
        attachmentCount: found.attachments.length,
        followUps: found.followUps || [],
      },
    });
  });

  // 4. Update / Delete case
  app.patch('/api/cases/:id', (req, res) => {
    const vault = readVault();
    const idx = vault.cases.findIndex((c: { id: string }) => c.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'ไม่พบแฟ้มคดี' });
      return;
    }
    const target = vault.cases[idx];
    const body = req.body || {};
    if (typeof body.status === 'string') target.status = body.status;
    if (typeof body.riskLevel === 'string') target.riskLevel = body.riskLevel;
    if (typeof body.investigatorNotes === 'string') {
      target.investigatorNotes = sanitizeText(body.investigatorNotes, 4000);
    }
    if (Array.isArray(body.suspects)) {
      target.suspects = sanitizeSuspects(body.suspects);
    }
    if (Array.isArray(body.vehicles)) {
      target.vehicles = sanitizeVehicles(body.vehicles);
    }
    if (body.location && typeof body.location === 'object') {
      const lat = Number(body.location.lat);
      const lng = Number(body.location.lng);
      if (Number.isFinite(lat) && Number.isFinite(lng)) {
        target.location = {
          lat: Number(lat.toFixed(6)),
          lng: Number(lng.toFixed(6)),
          address: sanitizeText(body.location.address || '', 300),
          landmark: sanitizeText(body.location.landmark || '', 200),
        };
      }
    }
    if (typeof body.investigatorReply === 'string' && body.investigatorReply.trim()) {
      target.followUps = [
        ...(target.followUps || []),
        {
          id: genId('fu'),
          sender: 'investigator',
          message: sanitizeText(body.investigatorReply, 2000),
          createdAt: nowIso(),
        },
      ];
    }
    target.updatedAt = nowIso();
    writeVault(vault);
    res.json({ caseRecord: target });
  });

  app.post('/api/cases/:id/attachments', (req, res) => {
    const vault = readVault();
    const target = vault.cases.find((c: { id: string }) => c.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'ไม่พบแฟ้มคดี' });
      return;
    }
    const added = validateAttachments([req.body]);
    if (added.length === 0) {
      res.status(400).json({ error: 'รองรับเฉพาะไฟล์ภาพ JPEG, PNG หรือ WEBP ขนาดไม่เกิน 4 MB' });
      return;
    }
    target.attachments = [...(target.attachments || []), ...added];
    if (added[0].kind === 'site_diagram') {
      target.driveFolder = '03_Site_Diagrams';
    }
    target.updatedAt = nowIso();
    writeVault(vault);
    res.status(201).json({ caseRecord: target, attachment: added[0] });
  });

  app.delete('/api/cases/:id', (req, res) => {
    const vault = readVault();
    const nextCases = vault.cases.filter((c: { id: string }) => c.id !== req.params.id);
    if (nextCases.length === vault.cases.length) {
      res.status(404).json({ error: 'ไม่พบแฟ้มคดี' });
      return;
    }
    vault.cases = nextCases;
    writeVault(vault);
    res.json({ deleted: true });
  });

  // 5. Network Graph CRUD
  app.post('/api/network/nodes', (req, res) => {
    const body = req.body || {};
    const label = sanitizeText(body.label, 120);
    if (!label) {
      res.status(400).json({ error: 'กรุณาระบุชื่อโหนด' });
      return;
    }
    const allowedTypes = new Set(['person', 'org', 'location', 'account', 'vehicle', 'evidence']);
    const node = {
      id: genId('node'),
      label,
      type: allowedTypes.has(body.type) ? body.type : 'person',
      detail: sanitizeText(body.detail || '', 300),
      x: Number.isFinite(Number(body.x)) ? Number(body.x) : 450,
      y: Number.isFinite(Number(body.y)) ? Number(body.y) : 280,
      linkedCaseIds: Array.isArray(body.linkedCaseIds) ? body.linkedCaseIds.slice(0, 20) : [],
    };
    const vault = readVault();
    vault.nodes.push(node);
    writeVault(vault);
    res.status(201).json({ node });
  });

  app.patch('/api/network/nodes/:id', (req, res) => {
    const vault = readVault();
    const node = vault.nodes.find((n: { id: string }) => n.id === req.params.id);
    if (!node) {
      res.status(404).json({ error: 'ไม่พบโหนด' });
      return;
    }
    if (Number.isFinite(Number(req.body?.x))) node.x = Math.round(Number(req.body.x));
    if (Number.isFinite(Number(req.body?.y))) node.y = Math.round(Number(req.body.y));
    if (typeof req.body?.label === 'string' && req.body.label.trim()) {
      node.label = sanitizeText(req.body.label, 120);
    }
    if (typeof req.body?.detail === 'string') node.detail = sanitizeText(req.body.detail, 300);
    writeVault(vault);
    res.json({ node });
  });

  app.delete('/api/network/nodes/:id', (req, res) => {
    const vault = readVault();
    vault.nodes = vault.nodes.filter((n: { id: string }) => n.id !== req.params.id);
    vault.edges = vault.edges.filter(
      (e: { sourceId: string; targetId: string }) =>
        e.sourceId !== req.params.id && e.targetId !== req.params.id
    );
    writeVault(vault);
    res.json({ deleted: true });
  });

  app.post('/api/network/edges', (req, res) => {
    const body = req.body || {};
    const sourceId = sanitizeText(body.sourceId, 80);
    const targetId = sanitizeText(body.targetId, 80);
    const relation = sanitizeText(body.relation || 'เชื่อมโยง', 120);
    if (!sourceId || !targetId || sourceId === targetId) {
      res.status(400).json({ error: 'กรุณาเลือกโหนดต้นทางและปลายทางที่แตกต่างกัน' });
      return;
    }
    const edge = {
      id: genId('edge'),
      sourceId,
      targetId,
      relation,
      strength:
        body.strength === 'strong' || body.strength === 'weak' ? body.strength : 'moderate',
      evidenceNote: sanitizeText(body.evidenceNote || '', 300),
    };
    const vault = readVault();
    vault.edges.push(edge);
    writeVault(vault);
    res.status(201).json({ edge });
  });

  app.delete('/api/network/edges/:id', (req, res) => {
    const vault = readVault();
    vault.edges = vault.edges.filter((e: { id: string }) => e.id !== req.params.id);
    writeVault(vault);
    res.json({ deleted: true });
  });

  // 6. Reports CRUD
  app.post('/api/reports', (req, res) => {
    const body = req.body || {};
    const title = sanitizeText(body.title, 240);
    if (!title) {
      res.status(400).json({ error: 'กรุณาระบุชื่อรายงาน' });
      return;
    }
    const timestamp = nowIso();
    const report = {
      id: body.id && typeof body.id === 'string' ? body.id : genId('rpt'),
      reportCode: sanitizeText(body.reportCode || `RPT-${new Date().getFullYear()}-${crypto.randomInt(100, 999)}`, 40),
      title,
      caseIds: Array.isArray(body.caseIds) ? body.caseIds.slice(0, 20) : [],
      createdAt: timestamp,
      updatedAt: timestamp,
      executiveSummary: sanitizeText(body.executiveSummary || '', 5000),
      factsAndFindings: sanitizeText(body.factsAndFindings || '', 8000),
      riskAssessment: sanitizeText(body.riskAssessment || '', 4000),
      networkAnalysis: sanitizeText(body.networkAnalysis || '', 4000),
      locationBrief: sanitizeText(body.locationBrief || '', 4000),
      recommendations: sanitizeText(body.recommendations || '', 5000),
      preparedBy: sanitizeText(body.preparedBy || 'ฝ่ายวิเคราะห์ข่าวกรอง (IntelVault TH)', 120),
      classification: ['ลับมาก', 'ลับ', 'ปกปิด', 'เพื่อใช้ภายใน'].includes(body.classification)
        ? body.classification
        : 'ลับ',
    };
    const vault = readVault();
    const existingIdx = vault.reports.findIndex((r: { id: string }) => r.id === report.id);
    if (existingIdx >= 0) {
      report.createdAt = vault.reports[existingIdx].createdAt;
      vault.reports[existingIdx] = report;
    } else {
      vault.reports.unshift(report);
    }
    writeVault(vault);
    res.status(201).json({ report });
  });

  app.delete('/api/reports/:id', (req, res) => {
    const vault = readVault();
    vault.reports = vault.reports.filter((r: { id: string }) => r.id !== req.params.id);
    writeVault(vault);
    res.json({ deleted: true });
  });

  // 7. AI Intelligence Analysis (Gemini Interactions API, gemini-helium, store: false)
  app.post('/api/ai/analyze', async (req, res) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(400).json({ error: 'ยังไม่ได้ตั้งค่า GEMINI_API_KEY ใน Settings > Secrets' });
      return;
    }
    const caseId = sanitizeText(req.body?.caseId, 80);
    const vault = readVault();
    const target = vault.cases.find((c: { id: string }) => c.id === caseId);
    if (!target) {
      res.status(404).json({ error: 'ไม่พบแฟ้มคดีที่ต้องการวิเคราะห์' });
      return;
    }

    const otherCasesContext = vault.cases
      .filter((c: { id: string }) => c.id !== target.id)
      .slice(0, 12)
      .map((c: { caseCode: string; title: string; category: string; description: string; location: { address: string } | null }) =>
        `- ${c.caseCode} (${c.category}): ${c.title} | สถานที่: ${c.location?.address || 'ไม่ระบุ'} | สรุป: ${c.description.slice(0, 200)}`
      )
      .join('\n');

    try {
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
        res.status(502).json({ error: 'ระบบ AI ส่งผลลัพธ์ไม่สมบูรณ์ กรุณาลองใหม่อีกครั้ง' });
        return;
      }

      const aiAnalysis = {
        ...parsed,
        analyzedAt: nowIso(),
      };
      target.aiAnalysis = aiAnalysis;
      if (parsed.riskLevel === 'high' || parsed.riskLevel === 'medium' || parsed.riskLevel === 'low') {
        target.riskLevel = parsed.riskLevel;
      }
      target.updatedAt = nowIso();
      writeVault(vault);
      res.json({ caseRecord: target, aiAnalysis });
    } catch (err) {
      console.error('AI analyze error:', err);
      res.status(502).json({ error: 'ไม่สามารถเรียกใช้ระบบวิเคราะห์ AI ได้ชั่วคราว กรุณาลองใหม่หรือตรวจสอบ GEMINI_API_KEY' });
    }
  });

  // 8. AI Network Link Discovery
  app.post('/api/ai/link-network', async (_req, res) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(400).json({ error: 'ยังไม่ได้ตั้งค่า GEMINI_API_KEY ใน Settings > Secrets' });
      return;
    }
    const vault = readVault();
    const casesText = vault.cases
      .map(
        (c: {
          id: string;
          caseCode: string;
          title: string;
          category: string;
          description: string;
          location: { address: string } | null;
          suspects?: unknown[];
          vehicles?: unknown[];
        }) =>
          `[${c.caseCode}] ${c.title} (${c.category}) | พื้นที่: ${c.location?.address || '-'} | ผู้ต้องสงสัย: ${formatSuspectsForPrompt(c.suspects).replaceAll('\n', '; ')} | ยานพาหนะ: ${formatVehiclesForPrompt(c.vehicles).replaceAll('\n', '; ')} | รายละเอียด: ${c.description.slice(0, 300)}`
      )
      .join('\n\n');
    const nodesText = vault.nodes
      .map((n: { id: string; label: string; type: string }) => `- ${n.id}: ${n.label} (${n.type})`)
      .join('\n');

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        store: false,
        system_instruction:
          'คุณคือนักวิเคราะห์ผังเครือข่ายสืบสวน (Link Analysis) ค้นหาความเชื่อมโยงที่ซ่อนอยู่ระหว่างคดีต่าง ๆ และโหนดที่มีอยู่ เสนอโหนดใหม่ (ไม่ซ้ำกับของเดิม สูงสุด 3 โหนด) และเส้นเชื่อมใหม่ (สูงสุด 4 เส้น) อ้างอิงรหัสโหนดเดิมได้หากมี ส่งกลับเป็น JSON ภาษาไทยเท่านั้น',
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
      if (!parsed) {
        res.status(502).json({ error: 'ระบบ AI ส่งผลลัพธ์ไม่สมบูรณ์' });
        return;
      }
      res.json(parsed);
    } catch (err) {
      console.error('AI link-network error:', err);
      res.status(502).json({ error: 'ไม่สามารถวิเคราะห์ความเชื่อมโยงเครือข่ายได้ชั่วคราว' });
    }
  });

  // 9. AI Investigation Report Generator
  app.post('/api/ai/generate-report', async (req, res) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(400).json({ error: 'ยังไม่ได้ตั้งค่า GEMINI_API_KEY ใน Settings > Secrets' });
      return;
    }
    const caseIds = Array.isArray(req.body?.caseIds) ? req.body.caseIds : [];
    const vault = readVault();
    const selectedCases = vault.cases.filter((c: { id: string }) => caseIds.includes(c.id));
    if (selectedCases.length === 0) {
      res.status(400).json({ error: 'กรุณาเลือกอย่างน้อย 1 คดีเพื่อสร้างรายงาน' });
      return;
    }

    const casesPayload = selectedCases
      .map(
        (c: {
          caseCode: string;
          title: string;
          category: string;
          incidentDate: string;
          description: string;
          riskLevel: string;
          location: { lat: number; lng: number; address: string } | null;
          suspects?: unknown[];
          vehicles?: unknown[];
          aiAnalysis: { summary: string; recommendedActions: string[] } | null;
          attachments: Array<{ caption: string; kind: string }>;
        }) => `รหัสคดี: ${c.caseCode}
หัวข้อ: ${c.title}
ประเภท: ${c.category} | ความเสี่ยง: ${c.riskLevel} | วันที่เกิดเหตุ: ${c.incidentDate}
พิกัดสถานที่: ${c.location ? `${c.location.address} (${c.location.lat}, ${c.location.lng})` : 'ไม่ระบุ'}
ข้อมูลผู้กระทำความผิด:
${formatSuspectsForPrompt(c.suspects)}
ลักษณะยานพาหนะ:
${formatVehiclesForPrompt(c.vehicles)}
รายละเอียด: ${c.description}
หลักฐาน/แผนผังแนบ: ${c.attachments.map((a) => `${a.kind}: ${a.caption}`).join('; ') || 'ไม่มี'}
ผลวิเคราะห์เบื้องต้น: ${c.aiAnalysis?.summary || 'ยังไม่มี'}`
      )
      .join('\n\n---\n\n');

    const networkSummary = vault.nodes
      .map((n: { label: string; type: string }) => `${n.label} (${n.type})`)
      .join(', ');
    const edgeSummary = vault.edges
      .map((e: { sourceId: string; targetId: string; relation: string }) => {
        const s = vault.nodes.find((n: { id: string; label: string }) => n.id === e.sourceId)?.label || e.sourceId;
        const t = vault.nodes.find((n: { id: string; label: string }) => n.id === e.targetId)?.label || e.targetId;
        return `${s} --[${e.relation}]--> ${t}`;
      })
      .join('; ');

    try {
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
      if (!parsed) {
        res.status(502).json({ error: 'ระบบ AI ส่งข้อมูลรายงานไม่สมบูรณ์ กรุณาลองใหม่' });
        return;
      }
      res.json(parsed);
    } catch (err) {
      console.error('AI report error:', err);
      res.status(502).json({ error: 'ไม่สามารถร่างรายงานด้วย AI ได้ชั่วคราว' });
    }
  });

  // 10. LINE Messaging API Push (Text + Native Location Pin)
  app.post('/api/line/push', async (req, res) => {
    const channelToken = process.env.LINE_CHANNEL_ACCESS_TOKEN?.trim();
    const targetId = process.env.LINE_TARGET_ID?.trim();
    const caseCode = sanitizeText(req.body?.caseCode || 'INFO', 40);
    const title = sanitizeText(req.body?.title || 'แจ้งเตือนพิกัดและเบาะแสลับ', 100);
    const message = sanitizeText(req.body?.message || '', 3000);
    const location = req.body?.location;

    if (!channelToken || !targetId) {
      res.status(400).json({
        code: 'LINE_NOT_CONFIGURED',
        error:
          'ยังไม่ได้ตั้งค่า LINE_CHANNEL_ACCESS_TOKEN และ LINE_TARGET_ID ใน Settings > Secrets ของระบบ กรุณาใช้ปุ่ม "แชร์เข้าแอป LINE" เพื่อส่งข้อมูลและพิกัดได้ทันที',
      });
      return;
    }

    const messages: Array<Record<string, unknown>> = [
      {
        type: 'text',
        text: message || `แจ้งเบาะแส ${caseCode}: ${title}`,
      },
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

      const vault = readVault();
      if (!lineRes.ok) {
        const errText = await lineRes.text();
        const log = {
          id: genId('line'),
          caseCode,
          title,
          channel: 'messaging_api',
          status: 'failed',
          coordinates: coords,
          messagePreview: message.slice(0, 160),
          errorMessage: `LINE API ${lineRes.status}: ${errText.slice(0, 120)}`,
          dispatchedAt: nowIso(),
        };
        vault.lineLogs.unshift(log);
        writeVault(vault);
        res.status(502).json({ error: 'LINE Messaging API ปฏิเสธคำขอ กรุณาตรวจสอบโทเค็นและ Target ID', log });
        return;
      }

      const log = {
        id: genId('line'),
        caseCode,
        title,
        channel: 'messaging_api',
        status: 'sent',
        coordinates: coords,
        messagePreview: message.slice(0, 160),
        dispatchedAt: nowIso(),
      };
      vault.lineLogs.unshift(log);
      writeVault(vault);
      res.json({ ok: true, log });
    } catch (err) {
      console.error('LINE push error:', err);
      res.status(502).json({ error: 'เกิดข้อผิดพลาดในการเชื่อมต่อไปยัง LINE Messaging API' });
    }
  });

  app.post('/api/line/log-share', (req, res) => {
    const body = req.body || {};
    const vault = readVault();
    const coords =
      body.coordinates &&
      Number.isFinite(Number(body.coordinates.lat)) &&
      Number.isFinite(Number(body.coordinates.lng))
        ? { lat: Number(body.coordinates.lat), lng: Number(body.coordinates.lng) }
        : null;
    const log = {
      id: genId('line'),
      caseCode: sanitizeText(body.caseCode || 'INFO', 40),
      title: sanitizeText(body.title || 'แชร์พิกัดเข้า LINE', 120),
      channel: 'share_link',
      status: 'opened',
      coordinates: coords,
      messagePreview: sanitizeText(body.messagePreview || '', 160),
      dispatchedAt: nowIso(),
    };
    vault.lineLogs.unshift(log);
    writeVault(vault);
    res.json({ ok: true, log });
  });

  // 11. Vault JSON Import (from Google Drive backup package)
  app.post('/api/vault/import', (req, res) => {
    const data = req.body;
    if (!data || typeof data !== 'object' || !Array.isArray(data.cases)) {
      res.status(400).json({ error: 'โครงสร้างไฟล์สำรองข้อมูลไม่ถูกต้อง (ต้องมีรายการ cases)' });
      return;
    }
    const vault = readVault();
    const mode = req.query.mode === 'replace' ? 'replace' : 'merge';
    if (mode === 'replace') {
      vault.cases = data.cases;
      vault.nodes = Array.isArray(data.nodes) ? data.nodes : [];
      vault.edges = Array.isArray(data.edges) ? data.edges : [];
      vault.reports = Array.isArray(data.reports) ? data.reports : [];
    } else {
      const existingCaseIds = new Set(vault.cases.map((c: { id: string }) => c.id));
      for (const c of data.cases) {
        if (c && typeof c === 'object' && typeof c.id === 'string' && !existingCaseIds.has(c.id)) {
          vault.cases.push(c);
        }
      }
      if (Array.isArray(data.nodes)) {
        const existingNodes = new Set(vault.nodes.map((n: { id: string }) => n.id));
        for (const n of data.nodes) {
          if (n && typeof n === 'object' && typeof n.id === 'string' && !existingNodes.has(n.id)) {
            vault.nodes.push(n);
          }
        }
      }
      if (Array.isArray(data.edges)) {
        const existingEdges = new Set(vault.edges.map((e: { id: string }) => e.id));
        for (const e of data.edges) {
          if (e && typeof e === 'object' && typeof e.id === 'string' && !existingEdges.has(e.id)) {
            vault.edges.push(e);
          }
        }
      }
      if (Array.isArray(data.reports)) {
        const existingReports = new Set(vault.reports.map((r: { id: string }) => r.id));
        for (const r of data.reports) {
          if (r && typeof r === 'object' && typeof r.id === 'string' && !existingReports.has(r.id)) {
            vault.reports.push(r);
          }
        }
      }
    }
    writeVault(vault);
    res.json({ ok: true, vault: { ...vault, config: getConfigStatus() } });
  });

  // 12. Direct Google Drive REST API v3 Sync (uses caller's short-lived Bearer token, never persisted)
  app.post('/api/drive/sync', async (req, res) => {
    const rawHeader = req.headers['x-drive-access-token'];
    const authHeader = typeof rawHeader === 'string' ? rawHeader : '';
    if (!authHeader || !authHeader.startsWith('Bearer ') || authHeader.length < 20) {
      res.status(401).json({ error: 'กรุณาระบุ Google Drive OAuth Access Token ใน X-Drive-Access-Token header' });
      return;
    }

    const headers = {
      Authorization: authHeader,
      'Content-Type': 'application/json',
    };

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
        res.status(searchRes.status).json({
          error: 'ไม่สามารถยืนยันสิทธิ์กับ Google Drive ได้ กรุณาตรวจสอบว่า Token ยังไม่หมดอายุและมีสิทธิ์ drive.file',
        });
        return;
      }
      const searchJson = (await searchRes.json()) as { files?: Array<{ id: string; name: string }> };
      let rootFolderId = searchJson.files?.[0]?.id;

      if (!rootFolderId) {
        const createFolderRes = await fetch('https://www.googleapis.com/drive/v3/files', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            name: folderName,
            mimeType: 'application/vnd.google-apps.folder',
          }),
        });
        if (!createFolderRes.ok) {
          res.status(502).json({ error: 'ไม่สามารถสร้างโฟลเดอร์ฐานข้อมูลใน Google Drive ได้' });
          return;
        }
        const created = (await createFolderRes.json()) as { id: string };
        rootFolderId = created.id;
      }

      // Ensure 5 structured subfolders
      const subfolders = [
        '01_Anonymous_Tips',
        '02_Evidence_Images',
        '03_Site_Diagrams',
        '04_Network_Graphs',
        '05_Reports_PDF_DOCX',
      ];
      for (const sf of subfolders) {
        const qUrl = new URL('https://www.googleapis.com/drive/v3/files');
        qUrl.searchParams.set(
          'q',
          `name='${sf}' and '${rootFolderId}' in parents and mimeType='application/vnd.google-apps.folder' and trashed=false`
        );
        qUrl.searchParams.set('fields', 'files(id)');
        const qRes = await fetch(qUrl.toString(), { headers: { Authorization: authHeader } });
        if (qRes.ok) {
          const qJson = (await qRes.json()) as { files?: Array<{ id: string }> };
          if (!qJson.files?.length) {
            await fetch('https://www.googleapis.com/drive/v3/files', {
              method: 'POST',
              headers,
              body: JSON.stringify({
                name: sf,
                mimeType: 'application/vnd.google-apps.folder',
                parents: [rootFolderId],
              }),
            });
          }
        }
      }

      // Upload full JSON snapshot into root folder via multipart upload
      const vault = readVault();
      const boundary = `intelvault_${crypto.randomBytes(8).toString('hex')}`;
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
        res.status(502).json({ error: 'สร้างโฟลเดอร์สำเร็จ แต่อัปโหลดไฟล์สำรองไม่สำเร็จ' });
        return;
      }

      vault.driveSync = {
        lastSyncedAt: nowIso(),
        rootFolderId,
        folderName,
        syncedFileCount: vault.cases.length + vault.reports.length + 1,
      };
      writeVault(vault);
      res.json({ ok: true, driveSync: vault.driveSync, snapshotName });
    } catch (err) {
      console.error('Drive sync error:', err);
      res.status(502).json({ error: 'เกิดข้อผิดพลาดในการเชื่อมต่อ Google Drive API' });
    }
  });

  // Vite dev middleware OR static dist serving
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`IntelVault TH server listening on http://localhost:${PORT}`);
  });
}

createApp().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
