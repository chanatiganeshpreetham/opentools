import type { Layout } from '../../lib/pdf/annotate/textLayout'
import { smoothPath, toSvgPath } from '../../lib/pdf/annotate/ink'
import { kindLabel, type PageObject } from '../../lib/pdf/annotate/model'

export const SVG_FONT: Record<string, string> = {
  noto: "'Noto Sans OT', 'Noto Sans', Arial, sans-serif",
  helvetica: 'Helvetica, Arial, sans-serif',
  times: "'Times New Roman', Times, serif",
  courier: "'Courier New', Courier, monospace",
}

/** Short human description for lists and screen readers (text is data, never markup). */
export function describe(o: PageObject): string {
  if (o.label) return o.label
  if (o.kind === 'text') {
    const t = o.text.replace(/\s+/g, ' ').trim()
    return `${kindLabel.text} "${t.length > 30 ? `${t.slice(0, 29)}…` : t}"`
  }
  return kindLabel[o.kind]
}

/** The drawing of one object in its own frame (centre = origin, unrotated). Same geometry as the PDF export. */
export function ObjectSvg({
  o,
  layout,
  imageUrl,
}: {
  o: PageObject
  layout?: Layout
  imageUrl?: string
}) {
  const w = o.w
  const h = o.kind === 'text' ? (layout?.height ?? o.h) : o.h
  const common = { opacity: o.kind === 'cover' ? 1 : o.opacity }
  switch (o.kind) {
    case 'rect':
      return (
        <rect
          {...common}
          x={-w / 2}
          y={-h / 2}
          width={w}
          height={h}
          fill={o.fill || 'none'}
          stroke={o.strokeWidth > 0 ? o.stroke : 'none'}
          strokeWidth={o.strokeWidth}
          strokeDasharray={o.dashed ? `${o.strokeWidth * 3} ${o.strokeWidth * 2}` : undefined}
        />
      )
    case 'ellipse':
      return (
        <ellipse
          {...common}
          cx={0}
          cy={0}
          rx={w / 2}
          ry={h / 2}
          fill={o.fill || 'none'}
          stroke={o.strokeWidth > 0 ? o.stroke : 'none'}
          strokeWidth={o.strokeWidth}
          strokeDasharray={o.dashed ? `${o.strokeWidth * 3} ${o.strokeWidth * 2}` : undefined}
        />
      )
    case 'line':
    case 'arrow': {
      const x1 = o.flipX ? w / 2 : -w / 2
      const y1 = o.flipY ? h / 2 : -h / 2
      const x2 = -x1
      const y2 = -y1
      const sw = Math.max(0.1, o.strokeWidth)
      const len = Math.hypot(x2 - x1, y2 - y1)
      const head = Math.min(len * 0.6, Math.max(8, sw * 4))
      const ang = Math.atan2(y2 - y1, x2 - x1)
      const bx = x2 - Math.cos(ang) * head * 0.9
      const by = y2 - Math.sin(ang) * head * 0.9
      const hw = head * 0.45
      return (
        <g
          {...common}
          stroke={o.stroke}
          strokeWidth={sw}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill={o.stroke}
        >
          <line
            x1={x1}
            y1={y1}
            x2={o.kind === 'arrow' ? bx : x2}
            y2={o.kind === 'arrow' ? by : y2}
          />
          {o.kind === 'arrow' && (
            <polygon
              stroke="none"
              points={`${x2},${y2} ${bx - Math.sin(ang) * hw},${by + Math.cos(ang) * hw} ${bx + Math.sin(ang) * hw},${by - Math.cos(ang) * hw}`}
            />
          )}
        </g>
      )
    }
    case 'ink': {
      const sx = o.w / Math.max(1e-6, o.bw)
      const sy = o.h / Math.max(1e-6, o.bh)
      return (
        <g
          {...common}
          fill="none"
          stroke={o.stroke}
          strokeWidth={Math.max(0.1, o.strokeWidth)}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          {o.strokes.map((s, i) =>
            s.length >= 2 ? <path key={i} d={toSvgPath(smoothPath(s, sx, sy))} /> : null,
          )}
        </g>
      )
    }
    case 'highlight':
      return (
        <rect
          x={-w / 2}
          y={-h / 2}
          width={w}
          height={h}
          fill={o.color}
          opacity={o.opacity}
          style={{ mixBlendMode: 'multiply' }}
        />
      )
    case 'underline':
    case 'strike': {
      const y = o.kind === 'underline' ? h / 2 - o.strokeWidth / 2 : 0
      return (
        <line
          {...common}
          x1={-w / 2}
          y1={y}
          x2={w / 2}
          y2={y}
          stroke={o.color}
          strokeWidth={o.strokeWidth}
        />
      )
    }
    case 'cover':
      return (
        <rect
          x={-w / 2}
          y={-h / 2}
          width={w}
          height={h}
          fill={o.fill}
          stroke="#64748b"
          strokeWidth={0.5}
          strokeDasharray="3 2"
          vectorEffect="non-scaling-stroke"
        />
      )
    case 'image':
      return imageUrl ? (
        <image
          {...common}
          href={imageUrl}
          x={-w / 2}
          y={-h / 2}
          width={w}
          height={h}
          preserveAspectRatio="none"
        />
      ) : (
        <rect x={-w / 2} y={-h / 2} width={w} height={h} fill="#e2e8f0" />
      )
    case 'text':
      return (
        <g {...common} fill={o.color} style={{ fontKerning: 'none', fontVariantLigatures: 'none' }}>
          {layout?.lines.map((l, i) =>
            l.parts.map((p, j) => (
              <text
                key={`${i}-${j}`}
                x={-w / 2 + p.x}
                y={-h / 2 + l.baseline}
                fontFamily={SVG_FONT[o.font.family]}
                fontSize={o.size}
                fontWeight={o.font.bold ? 700 : 400}
                fontStyle={o.font.italic ? 'italic' : 'normal'}
                xmlSpace="preserve"
                style={{ whiteSpace: 'pre' }}
              >
                {p.text}
              </text>
            )),
          )}
          {/* a faint box so an empty or still loading text box can be found and grabbed */}
          <rect
            x={-w / 2}
            y={-h / 2}
            width={w}
            height={h}
            fill="transparent"
            stroke="#64748b"
            strokeWidth={0.5}
            strokeDasharray="2 2"
            vectorEffect="non-scaling-stroke"
          />
        </g>
      )
  }
}
