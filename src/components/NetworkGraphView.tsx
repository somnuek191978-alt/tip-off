import { useRef, useState } from 'react';
import {
  BrainCircuit,
  Download,
  Link2,
  Plus,
  Trash2,
} from 'lucide-react';
import { apiFetch } from '../lib/apiClient';
import { renderNetworkGraphToDataUrl } from '../lib/networkExport';
import type { NetworkEdge, NetworkNode, NodeType } from '../types';
import { NODE_TYPE_LABELS } from '../types';

const NODE_STYLE: Record<NodeType, { bg: string; border: string; label: string }> = {
  person: { bg: '#EFF6FF', border: '#1E3A8A', label: '#1E3A8A' },
  org: { bg: '#F1F5F9', border: '#334155', label: '#0F172A' },
  location: { bg: '#ECFDF5', border: '#047857', label: '#065F46' },
  account: { bg: '#FFFBEB', border: '#B45309', label: '#92400E' },
  vehicle: { bg: '#FEF2F2', border: '#B91C1C', label: '#991B1B' },
  evidence: { bg: '#F8FAFC', border: '#475569', label: '#334155' },
};

interface NetworkGraphViewProps {
  nodes: NetworkNode[];
  edges: NetworkEdge[];
  onRefreshVault: () => Promise<void>;
}

export function NetworkGraphView({ nodes, edges, onRefreshVault }: NetworkGraphViewProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [localCoords, setLocalCoords] = useState<Record<string, { x: number; y: number }>>({});
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(nodes[0]?.id || null);

  // Add node form
  const [newLabel, setNewLabel] = useState('');
  const [newType, setNewType] = useState<NodeType>('person');
  const [newDetail, setNewDetail] = useState('');

  // Add edge form
  const [sourceId, setSourceId] = useState(nodes[0]?.id || '');
  const [targetId, setTargetId] = useState(nodes[1]?.id || '');
  const [relation, setRelation] = useState('');
  const [strength, setStrength] = useState<'strong' | 'moderate' | 'weak'>('moderate');

  // AI link suggestion
  const [aiBusy, setAiBusy] = useState(false);
  const [aiResult, setAiResult] = useState<{
    insightSummary: string;
    suggestedNodes: Array<{ label: string; type: NodeType; detail: string }>;
    suggestedEdges: Array<{
      sourceLabel: string;
      targetLabel: string;
      relation: string;
      strength: 'strong' | 'moderate' | 'weak';
    }>;
  } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const getPos = (node: NetworkNode) => localCoords[node.id] || { x: node.x, y: node.y };

  // Compute node degrees for central hub insights
  const degreeMap: Record<string, number> = {};
  for (const e of edges) {
    degreeMap[e.sourceId] = (degreeMap[e.sourceId] || 0) + 1;
    degreeMap[e.targetId] = (degreeMap[e.targetId] || 0) + 1;
  }
  const topHubs = [...nodes]
    .sort((a, b) => (degreeMap[b.id] || 0) - (degreeMap[a.id] || 0))
    .slice(0, 5);

  const selectedNode = nodes.find((n) => n.id === selectedNodeId) || null;

  const toSvgCoords = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    const x = Math.max(92, Math.min(948, ((clientX - rect.left) / rect.width) * 1040));
    const y = Math.max(40, Math.min(520, ((clientY - rect.top) / rect.height) * 560));
    return { x: Math.round(x), y: Math.round(y) };
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!draggingId) return;
    const pt = toSvgCoords(e.clientX, e.clientY);
    if (!pt) return;
    setLocalCoords((prev) => ({ ...prev, [draggingId]: pt }));
  };

  const handlePointerUp = async () => {
    if (!draggingId) return;
    const id = draggingId;
    const finalPos = localCoords[id];
    setDraggingId(null);
    if (finalPos) {
      await apiFetch(`/api/network/nodes/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(finalPos),
      });
      await onRefreshVault();
    }
  };

  const handleAddNode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLabel.trim()) return;
    const res = await apiFetch('/api/network/nodes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        label: newLabel.trim(),
        type: newType,
        detail: newDetail.trim(),
        x: 240 + (nodes.length % 4) * 170,
        y: 120 + (nodes.length % 3) * 140,
      }),
    });
    if (res.ok) {
      setNewLabel('');
      setNewDetail('');
      await onRefreshVault();
      setNotice('เพิ่มโหนดลงผังเครือข่ายสำเร็จแล้ว');
    }
  };

  const handleAddEdge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sourceId || !targetId || sourceId === targetId) return;
    const res = await apiFetch('/api/network/edges', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sourceId,
        targetId,
        relation: relation.trim() || 'เชื่อมโยง',
        strength,
      }),
    });
    if (res.ok) {
      setRelation('');
      await onRefreshVault();
      setNotice('เชื่อมโยงความสัมพันธ์สำเร็จแล้ว');
    }
  };

  const handleDeleteNode = async (id: string) => {
    await apiFetch(`/api/network/nodes/${id}`, { method: 'DELETE' });
    setSelectedNodeId(null);
    await onRefreshVault();
  };

  const handleDeleteEdge = async (id: string) => {
    await apiFetch(`/api/network/edges/${id}`, { method: 'DELETE' });
    await onRefreshVault();
  };

  const handleAiLink = async () => {
    setAiBusy(true);
    setNotice(null);
    try {
      const res = await apiFetch('/api/ai/link-network', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) {
        setNotice(data.error || 'ไม่สามารถวิเคราะห์เครือข่ายด้วย AI ได้');
        return;
      }
      setAiResult(data);
    } catch {
      setNotice('เชื่อมต่อระบบวิเคราะห์เครือข่ายไม่สำเร็จ');
    } finally {
      setAiBusy(false);
    }
  };

  const handleApplyAiSuggestion = async () => {
    if (!aiResult) return;
    for (const sn of aiResult.suggestedNodes) {
      const exists = nodes.some((n) => n.label.toLowerCase() === sn.label.toLowerCase());
      if (!exists) {
        await apiFetch('/api/network/nodes', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            label: sn.label,
            type: sn.type,
            detail: sn.detail,
            x: 300 + Math.floor(Math.random() * 440),
            y: 120 + Math.floor(Math.random() * 320),
          }),
        });
      }
    }
    await onRefreshVault();
    // Re-fetch nodes snapshot for matching edge labels
    const latestRes = await apiFetch('/api/vault');
    if (latestRes.ok) {
      const latest = (await latestRes.json()) as { nodes: NetworkNode[] };
      for (const se of aiResult.suggestedEdges) {
        const s = latest.nodes.find((n) => n.label.includes(se.sourceLabel) || se.sourceLabel.includes(n.label));
        const t = latest.nodes.find((n) => n.label.includes(se.targetLabel) || se.targetLabel.includes(n.label));
        if (s && t && s.id !== t.id) {
          await apiFetch('/api/network/edges', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              sourceId: s.id,
              targetId: t.id,
              relation: se.relation,
              strength: se.strength,
            }),
          });
        }
      }
      await onRefreshVault();
    }
    setAiResult(null);
    setNotice('เพิ่มโหนดและเส้นเชื่อมที่ AI แนะนำลงผังเครือข่ายเรียบร้อยแล้ว');
  };

  const handleExportPng = () => {
    const mergedNodes = nodes.map((n) => ({ ...n, ...getPos(n) }));
    const img = renderNetworkGraphToDataUrl(mergedNodes, edges);
    if (!img) return;
    const link = document.createElement('a');
    link.href = img.dataUrl;
    link.download = `intelvault_network_${new Date().toISOString().slice(0, 10)}.png`;
    link.click();
  };

  const nodeById: Record<string, NetworkNode> = {};
  for (const n of nodes) nodeById[n.id] = n;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 border-b border-[#E2E8F0] pb-5 md:flex-row md:items-end">
        <div>
          <p className="text-xs font-medium text-[#64748B]">
            Link Analysis · ลากจัดวางโหนดได้อิสระ และบันทึกตำแหน่งอัตโนมัติ
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-[#0F172A]">
            ผังเชื่อมโยงเครือข่ายการสืบสวน
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={aiBusy}
            onClick={() => void handleAiLink()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#1E3A8A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#172554] disabled:opacity-60 whitespace-nowrap"
          >
            <BrainCircuit className="h-4 w-4" />
            {aiBusy ? 'กำลังค้นหา...' : 'ให้ AI ค้นหาความเชื่อมโยง'}
          </button>
          <button
            type="button"
            onClick={handleExportPng}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-4 py-2 text-xs font-medium text-[#0F172A] hover:bg-slate-50 whitespace-nowrap"
          >
            <Download className="h-4 w-4" />
            บันทึกภาพ PNG
          </button>
        </div>
      </div>

      {notice && (
        <div className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs text-[#1E3A8A]">
          {notice}
        </div>
      )}

      {aiResult && (
        <div className="space-y-3 rounded-xl border border-[#CBD5E1] bg-white p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-[#1E3A8A]">
                ข้อเสนอแนะความเชื่อมโยงเครือข่ายโดย AI
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-[#334155]">
                {aiResult.insightSummary}
              </p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setAiResult(null)}
                className="rounded-lg border border-[#CBD5E1] px-3 py-1.5 text-xs font-medium text-[#475569] hover:bg-slate-50"
              >
                ปิด
              </button>
              <button
                type="button"
                onClick={() => void handleApplyAiSuggestion()}
                className="rounded-lg bg-[#1E3A8A] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#172554]"
              >
                เพิ่มลงผังทั้งหมด
              </button>
            </div>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <div className="rounded-lg bg-[#F8FAFC] p-3 text-xs">
              <p className="font-semibold text-[#0F172A]">โหนดที่แนะนำ ({aiResult.suggestedNodes.length})</p>
              <ul className="mt-1.5 space-y-1 text-[#475569]">
                {aiResult.suggestedNodes.map((n, i) => (
                  <li key={i}>
                    • {n.label} ({NODE_TYPE_LABELS[n.type]}) — {n.detail}
                  </li>
                ))}
              </ul>
            </div>
            <div className="rounded-lg bg-[#F8FAFC] p-3 text-xs">
              <p className="font-semibold text-[#0F172A]">เส้นเชื่อมที่แนะนำ ({aiResult.suggestedEdges.length})</p>
              <ul className="mt-1.5 space-y-1 text-[#475569]">
                {aiResult.suggestedEdges.map((e, i) => (
                  <li key={i}>
                    • {e.sourceLabel} → {e.targetLabel} ({e.relation})
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* Interactive SVG Canvas */}
      <div className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] bg-[#F8FAFC] px-4 py-2.5 text-[11px] text-[#64748B]">
          <span>
            โหนดทั้งหมด <span className="font-mono font-semibold text-[#0F172A] tabular-nums">{nodes.length}</span> ·
            เส้นเชื่อม <span className="font-mono font-semibold text-[#0F172A] tabular-nums">{edges.length}</span>
          </span>
          <span>ลากกล่องโหนดเพื่อจัดตำแหน่ง · เส้นหนา = หลักฐานชัดเจน · เส้นประ = ต้องสงสัย</span>
        </div>

        <svg
          ref={svgRef}
          viewBox="0 0 1040 560"
          className="h-[460px] w-full cursor-grab select-none bg-white active:cursor-grabbing md:h-[520px]"
          onPointerMove={handlePointerMove}
          onPointerUp={() => void handlePointerUp()}
          onPointerLeave={() => void handlePointerUp()}
        >
          <defs>
            <pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse">
              <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#F1F5F9" strokeWidth="1" />
            </pattern>
          </defs>
          <rect width="1040" height="560" fill="url(#grid)" />

          {/* Edges */}
          {edges.map((edge) => {
            const sNode = nodeById[edge.sourceId];
            const tNode = nodeById[edge.targetId];
            if (!sNode || !tNode) return null;
            const s = getPos(sNode);
            const t = getPos(tNode);
            const mx = (s.x + t.x) / 2;
            const my = (s.y + t.y) / 2;
            return (
              <g key={edge.id}>
                <line
                  x1={s.x}
                  y1={s.y}
                  x2={t.x}
                  y2={t.y}
                  stroke={
                    edge.strength === 'strong'
                      ? '#1E3A8A'
                      : edge.strength === 'weak'
                        ? '#94A3B8'
                        : '#475569'
                  }
                  strokeWidth={edge.strength === 'strong' ? 2.4 : 1.5}
                  strokeDasharray={edge.strength === 'weak' ? '6 4' : undefined}
                />
                <rect
                  x={mx - Math.min(92, edge.relation.length * 4 + 14)}
                  y={my - 10}
                  width={Math.min(184, edge.relation.length * 8 + 28)}
                  height={20}
                  rx={4}
                  fill="#FFFFFF"
                  stroke="#E2E8F0"
                  strokeWidth="0.8"
                />
                <text
                  x={mx}
                  y={my + 3.5}
                  textAnchor="middle"
                  fontSize="10.5"
                  fill="#334155"
                  fontFamily="IBM Plex Sans Thai, sans-serif"
                >
                  {edge.relation.slice(0, 26)}
                </text>
              </g>
            );
          })}

          {/* Nodes */}
          {nodes.map((node) => {
            const pos = getPos(node);
            const st = NODE_STYLE[node.type] || NODE_STYLE.person;
            const isSelected = node.id === selectedNodeId;
            return (
              <g
                key={node.id}
                transform={`translate(${pos.x - 84}, ${pos.y - 28})`}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  setSelectedNodeId(node.id);
                  setDraggingId(node.id);
                }}
                style={{ cursor: 'move' }}
              >
                <rect
                  width="168"
                  height="56"
                  rx="8"
                  fill={st.bg}
                  stroke={isSelected ? '#0F172A' : st.border}
                  strokeWidth={isSelected ? 2.4 : 1.5}
                />
                <text
                  x="84"
                  y="19"
                  textAnchor="middle"
                  fontSize="10"
                  fontWeight="600"
                  fill={st.label}
                  fontFamily="IBM Plex Sans Thai, sans-serif"
                >
                  {NODE_TYPE_LABELS[node.type]}
                </text>
                <text
                  x="84"
                  y="39"
                  textAnchor="middle"
                  fontSize="12"
                  fontWeight="600"
                  fill="#0F172A"
                  fontFamily="IBM Plex Sans Thai, sans-serif"
                >
                  {node.label.length > 22 ? `${node.label.slice(0, 21)}…` : node.label}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Controls row: Add Node + Add Edge + Inspector / Top Hubs */}
      <div className="grid gap-6 lg:grid-cols-3">
        <form onSubmit={handleAddNode} className="space-y-3 rounded-xl border border-[#E2E8F0] bg-white p-5">
          <h2 className="flex items-center gap-1.5 text-xs font-semibold text-[#0F172A]">
            <Plus className="h-3.5 w-3.5" />
            เพิ่มโหนดใหม่เข้าเครือข่าย
          </h2>
          <input
            type="text"
            required
            value={newLabel}
            onChange={(e) => setNewLabel(e.target.value)}
            placeholder="ชื่อบุคคล องค์กร สถานที่ หรือบัญชี..."
            className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs focus:border-[#1E3A8A] focus:outline-none"
          />
          <select
            value={newType}
            onChange={(e) => setNewType(e.target.value as NodeType)}
            className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs focus:border-[#1E3A8A] focus:outline-none"
          >
            {(Object.keys(NODE_TYPE_LABELS) as NodeType[]).map((t) => (
              <option key={t} value={t}>
                {NODE_TYPE_LABELS[t]}
              </option>
            ))}
          </select>
          <input
            type="text"
            value={newDetail}
            onChange={(e) => setNewDetail(e.target.value)}
            placeholder="รายละเอียดหรือบทบาทประกอบ..."
            className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs focus:border-[#1E3A8A] focus:outline-none"
          />
          <button
            type="submit"
            className="w-full rounded-lg bg-[#0F172A] px-4 py-2 text-xs font-medium text-white hover:bg-slate-800"
          >
            เพิ่มโหนด
          </button>
        </form>

        <form onSubmit={handleAddEdge} className="space-y-3 rounded-xl border border-[#E2E8F0] bg-white p-5">
          <h2 className="flex items-center gap-1.5 text-xs font-semibold text-[#0F172A]">
            <Link2 className="h-3.5 w-3.5" />
            เชื่อมโยงความสัมพันธ์ระหว่างโหนด
          </h2>
          <select
            value={sourceId}
            onChange={(e) => setSourceId(e.target.value)}
            className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs"
          >
            <option value="">เลือกโหนดต้นทาง</option>
            {nodes.map((n) => (
              <option key={n.id} value={n.id}>
                {n.label}
              </option>
            ))}
          </select>
          <select
            value={targetId}
            onChange={(e) => setTargetId(e.target.value)}
            className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs"
          >
            <option value="">เลือกโหนดปลายทาง</option>
            {nodes.map((n) => (
              <option key={n.id} value={n.id}>
                {n.label}
              </option>
            ))}
          </select>
          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              value={relation}
              onChange={(e) => setRelation(e.target.value)}
              placeholder="เช่น โอนเงิน, เช่าพื้นที่"
              className="rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs"
            />
            <select
              value={strength}
              onChange={(e) => setStrength(e.target.value as 'strong' | 'moderate' | 'weak')}
              className="rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-2 text-xs"
            >
              <option value="strong">หลักฐานชัดเจน</option>
              <option value="moderate">ปานกลาง</option>
              <option value="weak">ต้องสงสัย</option>
            </select>
          </div>
          <button
            type="submit"
            className="w-full rounded-lg bg-[#1E3A8A] px-4 py-2 text-xs font-medium text-white hover:bg-[#172554]"
          >
            สร้างเส้นเชื่อม
          </button>
        </form>

        {/* Inspector + Hub Summary */}
        <div className="space-y-4 rounded-xl border border-[#E2E8F0] bg-white p-5">
          <h2 className="text-xs font-semibold text-[#0F172A]">จุดศูนย์กลางเครือข่าย (Central Hubs)</h2>
          <div className="divide-y divide-[#F1F5F9]">
            {topHubs.map((hub) => (
              <div key={hub.id} className="flex items-center justify-between py-1.5 text-xs">
                <button
                  type="button"
                  onClick={() => setSelectedNodeId(hub.id)}
                  className="truncate text-left font-medium text-[#334155] hover:text-[#1E3A8A]"
                >
                  {hub.label}
                </button>
                <span className="font-mono text-[#64748B] tabular-nums">
                  {degreeMap[hub.id] || 0} เส้น
                </span>
              </div>
            ))}
          </div>

          {selectedNode && (
            <div className="border-t border-[#E2E8F0] pt-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-[11px] font-semibold text-[#1E3A8A]">
                    {NODE_TYPE_LABELS[selectedNode.type]}
                  </p>
                  <p className="text-xs font-bold text-[#0F172A]">{selectedNode.label}</p>
                  <p className="mt-0.5 text-[11px] text-[#64748B]">{selectedNode.detail || '-'}</p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleDeleteNode(selectedNode.id)}
                  className="rounded p-1 text-[#64748B] hover:bg-red-50 hover:text-[#B91C1C]"
                  title="ลบโหนดนี้"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="mt-2 space-y-1">
                {edges
                  .filter((e) => e.sourceId === selectedNode.id || e.targetId === selectedNode.id)
                  .map((e) => {
                    const otherId = e.sourceId === selectedNode.id ? e.targetId : e.sourceId;
                    const other = nodeById[otherId];
                    return (
                      <div key={e.id} className="flex items-center justify-between text-[11px] text-[#475569]">
                        <span className="truncate">
                          {e.relation} → {other?.label || otherId}
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleDeleteEdge(e.id)}
                          className="ml-2 text-[#B91C1C] hover:underline shrink-0"
                        >
                          ลบ
                        </button>
                      </div>
                    );
                  })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
