import type { GraphRow, RowAnchor } from "./graph-layout.ts";

export const ROW_HEIGHT = 30;
export const LANE_WIDTH = 16;
const NODE_RADIUS = 6;
// Paleta própria das colunas (contraste bom no fundo escuro).
export const LANE_COLORS = ["#3ddc97", "#5aa9ff", "#ff7ab6", "#ffb547", "#b48cff", "#4fd6e0", "#ff6b6b", "#c3e66e"];

export function laneColor(lane: number): string {
  return LANE_COLORS[lane % LANE_COLORS.length];
}

function laneX(lane: number): number {
  return lane * LANE_WIDTH + LANE_WIDTH / 2 + 4;
}

function anchorY(anchor: RowAnchor): number {
  if (anchor === "top") return 0;
  return anchor === "mid" ? ROW_HEIGHT / 2 : ROW_HEIGHT;
}

/** Caminho do segmento: reto na mesma coluna, curva suave ao trocar de coluna. */
function segmentPath(fromLane: number, fromAnchor: RowAnchor, toLane: number, toAnchor: RowAnchor): string {
  const [x1, y1, x2, y2] = [laneX(fromLane), anchorY(fromAnchor), laneX(toLane), anchorY(toAnchor)];
  if (x1 === x2) return `M${x1},${y1} L${x2},${y2}`;
  const midY = (y1 + y2) / 2;
  return `M${x1},${y1} C${x1},${midY} ${x2},${midY} ${x2},${y2}`;
}

interface GraphCellProps {
  row: GraphRow;
  width: number;
  isMerge: boolean;
  isHead: boolean;
}

/** Desenho do grafo para UMA linha de commit (cada linha tem seu SVG; as pontas se encontram entre linhas). */
export function GraphCell({ row, width, isMerge, isHead }: GraphCellProps) {
  const color = laneColor(row.lane);
  const cx = laneX(row.lane);
  return (
    <svg className="graph-cell" width={width} height={ROW_HEIGHT} aria-hidden="true">
      {row.segments.map((segment, index) => (
        <path key={index} d={segmentPath(segment.fromLane, segment.fromAnchor, segment.toLane, segment.toAnchor)} stroke={laneColor(segment.colorLane)} strokeWidth={2} fill="none" />
      ))}
      {isHead && <circle cx={cx} cy={ROW_HEIGHT / 2} r={NODE_RADIUS + 3} fill="none" stroke={color} strokeWidth={1.5} opacity={0.7} />}
      <circle cx={cx} cy={ROW_HEIGHT / 2} r={isMerge ? NODE_RADIUS - 2 : NODE_RADIUS} fill={isMerge ? "var(--bg)" : color} stroke={color} strokeWidth={2} />
    </svg>
  );
}

/** Bolinha tracejada da linha "mudanças não commitadas". */
export function WipCell({ lane, width, connectsBelow }: { lane: number; width: number; connectsBelow: boolean }) {
  const color = laneColor(lane);
  return (
    <svg className="graph-cell" width={width} height={ROW_HEIGHT} aria-hidden="true">
      {connectsBelow && <path d={`M${laneX(lane)},${ROW_HEIGHT / 2} L${laneX(lane)},${ROW_HEIGHT}`} stroke={color} strokeWidth={2} strokeDasharray="3 3" />}
      <circle cx={laneX(lane)} cy={ROW_HEIGHT / 2} r={NODE_RADIUS} fill="var(--bg)" stroke={color} strokeWidth={2} strokeDasharray="3 2" />
    </svg>
  );
}
