import {
  AlignmentType,
  BorderStyle,
  Document,
  ExternalHyperlink,
  HeadingLevel,
  ImageRun,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import { saveAs } from 'file-saver';
import {
  CATEGORY_LABELS,
  NODE_TYPE_LABELS,
  RISK_LABELS,
  STATUS_LABELS,
} from '../types';
import type {
  CaseRecord,
  InvestigationReport,
  NetworkEdge,
  NetworkNode,
} from '../types';
import { formatThaiDateTime } from './formatUtils';
import { loadImageBytesForDocx } from './imageUtils';
import { buildGoogleMapsUrl } from './lineUtils';
import { renderNetworkGraphToDataUrl } from './networkExport';

const FONT_NAME = 'IBM Plex Sans Thai';

function makeParagraph(text: string, opts?: { bold?: boolean; size?: number; color?: string; spaceAfter?: number }) {
  return new Paragraph({
    spacing: { after: opts?.spaceAfter ?? 120, line: 300 },
    children: [
      new TextRun({
        text,
        font: FONT_NAME,
        bold: opts?.bold ?? false,
        size: opts?.size ?? 22,
        color: opts?.color ?? '0F172A',
      }),
    ],
  });
}

function makeHeading(text: string) {
  return new Paragraph({
    heading: HeadingLevel.HEADING_2,
    spacing: { before: 260, after: 120 },
    border: {
      bottom: { style: BorderStyle.SINGLE, size: 6, color: 'CBD5E1' },
    },
    children: [
      new TextRun({
        text,
        font: FONT_NAME,
        bold: true,
        size: 26,
        color: '1E3A8A',
      }),
    ],
  });
}

function makeCell(text: string, opts?: { bold?: boolean; shade?: string; widthPct?: number }) {
  return new TableCell({
    width: opts?.widthPct ? { size: opts.widthPct, type: WidthType.PERCENTAGE } : undefined,
    shading: opts?.shade ? { fill: opts.shade } : undefined,
    margins: { top: 80, bottom: 80, left: 120, right: 120 },
    children: [
      new Paragraph({
        children: [
          new TextRun({
            text,
            font: FONT_NAME,
            bold: opts?.bold ?? false,
            size: 20,
            color: '0F172A',
          }),
        ],
      }),
    ],
  });
}

export async function exportReportToDocx(params: {
  report: InvestigationReport;
  cases: CaseRecord[];
  nodes: NetworkNode[];
  edges: NetworkEdge[];
}) {
  const { report, cases, nodes, edges } = params;
  const children: Array<Paragraph | Table> = [];

  // Header & classification stamp
  children.push(
    new Paragraph({
      alignment: AlignmentType.RIGHT,
      spacing: { after: 80 },
      children: [
        new TextRun({
          text: `ชั้นความลับ: ${report.classification}`,
          font: FONT_NAME,
          bold: true,
          size: 20,
          color: 'B91C1C',
        }),
      ],
    })
  );

  children.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 60 },
      children: [
        new TextRun({
          text: 'รายงานการสืบสวนและวิเคราะห์ข่าวกรอง',
          font: FONT_NAME,
          bold: true,
          size: 34,
          color: '0F172A',
        }),
      ],
    })
  );

  children.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 200 },
      children: [
        new TextRun({
          text: report.title,
          font: FONT_NAME,
          bold: true,
          size: 26,
          color: '1E3A8A',
        }),
      ],
    })
  );

  // Document metadata table
  children.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          children: [
            makeCell('เลขที่รายงาน', { bold: true, shade: 'F1F5F9', widthPct: 25 }),
            makeCell(report.reportCode, { widthPct: 25 }),
            makeCell('วันที่จัดทำ', { bold: true, shade: 'F1F5F9', widthPct: 25 }),
            makeCell(formatThaiDateTime(report.updatedAt), { widthPct: 25 }),
          ],
        }),
        new TableRow({
          children: [
            makeCell('จัดทำโดย', { bold: true, shade: 'F1F5F9', widthPct: 25 }),
            makeCell(report.preparedBy, { widthPct: 25 }),
            makeCell('จำนวนคดีอ้างอิง', { bold: true, shade: 'F1F5F9', widthPct: 25 }),
            makeCell(`${cases.length} แฟ้มคดี`, { widthPct: 25 }),
          ],
        }),
      ],
    })
  );

  // Core narrative sections
  children.push(makeHeading('1. บทสรุปผู้บริหาร'));
  for (const line of report.executiveSummary.split('\n').filter(Boolean)) {
    children.push(makeParagraph(line));
  }

  children.push(makeHeading('2. ข้อเท็จจริงและผลการสืบสวนเบื้องต้น'));
  for (const line of report.factsAndFindings.split('\n').filter(Boolean)) {
    children.push(makeParagraph(line));
  }

  // Case reference table with coordinates & links
  if (cases.length > 0) {
    children.push(makeHeading('3. ตารางสรุปแฟ้มคดีและพิกัดสถานที่จริง'));
    const headerRow = new TableRow({
      children: [
        makeCell('รหัสคดี', { bold: true, shade: 'E2E8F0', widthPct: 16 }),
        makeCell('หัวข้อ / หมวดหมู่', { bold: true, shade: 'E2E8F0', widthPct: 34 }),
        makeCell('สถานะ / ระดับ', { bold: true, shade: 'E2E8F0', widthPct: 20 }),
        makeCell('สถานที่และพิกัด GPS', { bold: true, shade: 'E2E8F0', widthPct: 30 }),
      ],
    });
    const dataRows = cases.map((c) => {
      const locCellChildren: Array<TextRun | ExternalHyperlink> = [
        new TextRun({
          text: c.location
            ? `${c.location.address}\n(${c.location.lat.toFixed(5)}, ${c.location.lng.toFixed(5)}) `
            : 'ไม่ระบุพิกัด',
          font: FONT_NAME,
          size: 19,
          color: '0F172A',
        }),
      ];
      if (c.location) {
        locCellChildren.push(
          new ExternalHyperlink({
            link: buildGoogleMapsUrl(c.location.lat, c.location.lng),
            children: [
              new TextRun({
                text: '[เปิด Google Maps]',
                font: FONT_NAME,
                size: 18,
                color: '1D4ED8',
                underline: {},
              }),
            ],
          })
        );
      }
      return new TableRow({
        children: [
          makeCell(c.caseCode, { bold: true }),
          makeCell(`${c.title}\n(${CATEGORY_LABELS[c.category]})`),
          makeCell(`${STATUS_LABELS[c.status]}\n${RISK_LABELS[c.riskLevel]}`),
          new TableCell({
            margins: { top: 80, bottom: 80, left: 120, right: 120 },
            children: [new Paragraph({ children: locCellChildren })],
          }),
        ],
      });
    });
    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [headerRow, ...dataRows],
      })
    );

    const suspectRows = cases.flatMap((c) =>
      (c.suspects || []).map((s) => ({ ...s, caseCode: c.caseCode }))
    );
    if (suspectRows.length > 0) {
      children.push(
        new Paragraph({
          spacing: { before: 180, after: 80 },
          children: [
            new TextRun({
              text: '3.1 ข้อมูลผู้กระทำความผิด / ผู้ต้องสงสัย',
              font: FONT_NAME,
              bold: true,
              size: 22,
              color: '0F172A',
            }),
          ],
        })
      );
      children.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({
              children: [
                makeCell('รหัสคดี', { bold: true, shade: 'E2E8F0', widthPct: 16 }),
                makeCell('ชื่อ–นามสกุล', { bold: true, shade: 'E2E8F0', widthPct: 26 }),
                makeCell('ชื่อเล่น', { bold: true, shade: 'E2E8F0', widthPct: 14 }),
                makeCell('ตำหนิรูปพรรณ', { bold: true, shade: 'E2E8F0', widthPct: 44 }),
              ],
            }),
            ...suspectRows.map(
              (s) =>
                new TableRow({
                  children: [
                    makeCell(s.caseCode, { bold: true }),
                    makeCell([s.firstName, s.lastName].filter(Boolean).join(' ') || '-'),
                    makeCell(s.nickname || '-'),
                    makeCell(s.distinguishingMarks || '-'),
                  ],
                })
            ),
          ],
        })
      );
    }

    const vehicleRows = cases.flatMap((c) =>
      (c.vehicles || []).map((v) => ({ ...v, caseCode: c.caseCode }))
    );
    if (vehicleRows.length > 0) {
      children.push(
        new Paragraph({
          spacing: { before: 180, after: 80 },
          children: [
            new TextRun({
              text: '3.2 ลักษณะยานพาหนะที่เกี่ยวข้อง',
              font: FONT_NAME,
              bold: true,
              size: 22,
              color: '0F172A',
            }),
          ],
        })
      );
      children.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({
              children: [
                makeCell('รหัสคดี', { bold: true, shade: 'E2E8F0', widthPct: 15 }),
                makeCell('ประเภท / ยี่ห้อ–รุ่น', { bold: true, shade: 'E2E8F0', widthPct: 25 }),
                makeCell('สี', { bold: true, shade: 'E2E8F0', widthPct: 12 }),
                makeCell('ทะเบียน', { bold: true, shade: 'E2E8F0', widthPct: 18 }),
                makeCell('ลักษณะเด่น', { bold: true, shade: 'E2E8F0', widthPct: 30 }),
              ],
            }),
            ...vehicleRows.map(
              (v) =>
                new TableRow({
                  children: [
                    makeCell(v.caseCode, { bold: true }),
                    makeCell([v.vehicleType, v.brandModel].filter(Boolean).join(' ') || '-'),
                    makeCell(v.color || '-'),
                    makeCell(v.licensePlate || '-'),
                    makeCell(v.distinguishingDetails || '-'),
                  ],
                })
            ),
          ],
        })
      );
    }
  }

  children.push(makeHeading('4. การประเมินความเสี่ยง'));
  for (const line of report.riskAssessment.split('\n').filter(Boolean)) {
    children.push(makeParagraph(line));
  }

  // Network Analysis + embedded PNG diagram
  children.push(makeHeading('5. การวิเคราะห์และผังเชื่อมโยงเครือข่าย'));
  for (const line of report.networkAnalysis.split('\n').filter(Boolean)) {
    children.push(makeParagraph(line));
  }

  const netImg = renderNetworkGraphToDataUrl(nodes, edges);
  if (netImg) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 120, after: 80 },
        children: [
          new ImageRun({
            data: netImg.bytes,
            transformation: { width: 580, height: Math.round((netImg.height / netImg.width) * 580) },
            type: 'png',
          }),
        ],
      })
    );
    children.push(
      makeParagraph('ภาพที่ 1: ผังเชื่อมโยงเครือข่ายบุคคล องค์กร สถานที่ และทรัพย์สินที่เกี่ยวข้อง', {
        size: 18,
        color: '475569',
        spaceAfter: 160,
      })
    );
  }

  if (nodes.length > 0) {
    const nodeRows = [
      new TableRow({
        children: [
          makeCell('ชื่อโหนด / เป้าหมาย', { bold: true, shade: 'E2E8F0', widthPct: 32 }),
          makeCell('ประเภท', { bold: true, shade: 'E2E8F0', widthPct: 22 }),
          makeCell('รายละเอียดประกอบ', { bold: true, shade: 'E2E8F0', widthPct: 46 }),
        ],
      }),
      ...nodes.slice(0, 20).map(
        (n) =>
          new TableRow({
            children: [
              makeCell(n.label, { bold: true }),
              makeCell(NODE_TYPE_LABELS[n.type] || n.type),
              makeCell(n.detail || '-'),
            ],
          })
      ),
    ];
    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: nodeRows,
      })
    );
  }

  // Location brief + Evidence/Site diagrams
  children.push(makeHeading('6. สรุปพิกัดสถานที่ แผนผัง และภาพประกอบหลักฐาน'));
  for (const line of report.locationBrief.split('\n').filter(Boolean)) {
    children.push(makeParagraph(line));
  }

  const allAttachments = cases.flatMap((c) =>
    c.attachments.map((att) => ({ ...att, caseCode: c.caseCode }))
  );
  for (let i = 0; i < Math.min(allAttachments.length, 6); i++) {
    const att = allAttachments[i];
    const imgData = await loadImageBytesForDocx(att.url);
    if (!imgData) continue;
    const maxW = 500;
    const targetW = Math.min(maxW, imgData.width);
    const targetH = Math.round((imgData.height / imgData.width) * targetW);
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 120, after: 60 },
        children: [
          new ImageRun({
            data: imgData.bytes,
            transformation: { width: targetW, height: targetH },
            type: imgData.type,
          }),
        ],
      })
    );
    children.push(
      makeParagraph(
        `ภาพประกอบ (${att.caseCode}): ${att.caption || att.name} [ล้างข้อมูลเมทาดาทาผู้แจ้งแล้ว]`,
        { size: 18, color: '475569', spaceAfter: 160 }
      )
    );
  }

  // Recommendations
  children.push(makeHeading('7. ข้อเสนอแนะและแนวทางปฏิบัติขั้นถัดไป'));
  for (const line of report.recommendations.split('\n').filter(Boolean)) {
    children.push(makeParagraph(line));
  }

  // Security footer note
  children.push(
    new Paragraph({
      spacing: { before: 300 },
      border: { top: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' } },
      children: [
        new TextRun({
          text: 'หมายเหตุความปลอดภัย: รายงานฉบับนี้จัดทำโดยไม่เปิดเผยตัวตนหรือข้อมูลระบุตัวตนของผู้แจ้งเบาะแส จัดเก็บโครงสร้างอ้างอิงตามมาตรฐานฐานข้อมูล IntelVault TH',
          font: FONT_NAME,
          size: 18,
          color: '64748B',
        }),
      ],
    })
  );

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            margin: { top: 850, bottom: 850, left: 900, right: 900 },
          },
        },
        children,
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  saveAs(blob, `${report.reportCode}_${new Date().toISOString().slice(0, 10)}.docx`);
}
