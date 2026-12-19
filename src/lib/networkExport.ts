import type { NetworkEdge, NetworkNode, NodeType } from '../types';
import { NODE_TYPE_LABELS } from '../types';

const NODE_COLORS: Record<NodeType, { bg: string; border: string; ink: string }> = {
  person: { bg: '#EFF6FF', border: '#1E3A8A', ink: '#1E3A8A' },
  org: { bg: '#F1F5F9', border: '#334155', ink: '#0F172A' },
  location: { bg: '#ECFDF5', border: '#047857', ink: '#065F46' },
  account: { bg: '#FFFBEB', border: '#B45309', ink: '#92400E' },
  vehicle: { bg: '#FEF2F2', border: '#B91C1C', ink: '#991B1B' },
  evidence: { bg: '#F8FAFC', border: '#475569', ink: '#334155' },
};

/**
 * Renders the current investigation link-analysis graph onto a crisp 2x Canvas
 * so it can be embedded directly in Word (.docx) and PDF A4 reports.
 */
export function renderNetworkGraphToDataUrl(
  nodes: NetworkNode[],
  edges: NetworkEdge[]
): { dataUrl: string; bytes: Uint8Array; width: number; height: number } | null {
  if (nodes.length === 0) return null;

  const width = 1040;
  const height = 560;
  const canvas = document.createElement('canvas');
  canvas.width = width * 2;
  canvas.height = height * 2;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.scale(2, 2);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);

  // Subtle architectural grid
  ctx.strokeStyle = '#F1F5F9';
  ctx.lineWidth = 1;
  for (let x = 0; x <= width; x += 40) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
    ctx.stroke();
  }
  for (let y = 0; y <= height; y += 40) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }

  // Border frame
  ctx.strokeStyle = '#E2E8F0';
  ctx.strokeRect(0.5, 0.5, width - 1, height - 1);

  const byId: Record<string, NetworkNode> = {};
  for (const n of nodes) byId[n.id] = n;

  // Draw edges
  for (const edge of edges) {
    const s = byId[edge.sourceId];
    const t = byId[edge.targetId];
    if (!s || !t) continue;
    ctx.save();
    ctx.strokeStyle =
      edge.strength === 'strong' ? '#1E3A8A' : edge.strength === 'weak' ? '#94A3B8' : '#475569';
    ctx.lineWidth = edge.strength === 'strong' ? 2.2 : 1.4;
    if (edge.strength === 'weak') ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.moveTo(s.x, s.y);
    ctx.lineTo(t.x, t.y);
    ctx.stroke();
    ctx.restore();

    const mx = (s.x + t.x) / 2;
    const my = (s.y + t.y) / 2;
    ctx.font = '500 11px "IBM Plex Sans Thai", sans-serif';
    const tw = ctx.measureText(edge.relation).width;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(mx - tw / 2 - 5, my - 9, tw + 10, 18);
    ctx.fillStyle = '#334155';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(edge.relation, mx, my);
  }

  // Draw nodes
  for (const node of nodes) {
    const style = NODE_COLORS[node.type] || NODE_COLORS.person;
    const boxW = 168;
    const boxH = 54;
    const rx = node.x - boxW / 2;
    const ry = node.y - boxH / 2;

    ctx.fillStyle = style.bg;
    ctx.strokeStyle = style.border;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(rx, ry, boxW, boxH, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = style.ink;
    ctx.font = '600 10px "IBM Plex Sans Thai", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(NODE_TYPE_LABELS[node.type] || node.type, node.x, ry + 10);

    ctx.fillStyle = '#0F172A';
    ctx.font = '600 12px "IBM Plex Sans Thai", sans-serif';
    const clipped = node.label.length > 22 ? `${node.label.slice(0, 21)}…` : node.label;
    ctx.fillText(clipped, node.x, ry + 26);
  }

  const dataUrl = canvas.toDataURL('image/png');
  const base64 = dataUrl.split(',')[1] || '';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }

  return { dataUrl, bytes, width, height };
}
