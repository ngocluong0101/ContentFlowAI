/**
 * One measure, one hue. `rows` ranks named items; `columns` shows days in order; `line` shows a total over time.
 * Every page that uses it also shows the same numbers in a table.
 *
 * @author: Ngoc Luong <ngocluongg0101@gmail.com>
 */
import { Area, AreaChart, Bar, BarChart, CartesianGrid, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'

export interface Point {
  key: string | number
  label: string
  value: number
  detail?: string
}

const ink = 'rgb(var(--ink))'
const muted = 'rgb(var(--muted))'
const fill = 'rgb(var(--accent))'
const cut = (text: string, length: number) => (text.length > length ? `${text.slice(0, length - 1)}…` : text)

export function Chart(props: { items: Point[]; format: (value: number) => string; name: string; kind?: 'rows' | 'columns' | 'line'; axis?: string }) {
  const { items, format, kind = 'rows' } = props
  const tip = (
    <Tooltip
      cursor={kind === 'line' ? { stroke: 'rgb(var(--line-strong))' } : { fill: 'rgb(var(--raised))' }}
      isAnimationActive={false}
      content={({ active, payload }) => {
        const point = active ? (payload?.[0]?.payload as Point | undefined) : undefined
        if (!point) return null
        return (
          <div className="max-w-[min(16rem,55vw)] break-words rounded-lg border border-line-strong bg-panel px-3 py-2 text-xs shadow-pop">
            <p className="font-medium">{point.label}</p>
            <p className="mt-0.5 text-sm font-semibold tabular-nums">{format(point.value)}</p>
            {point.detail && <p className="text-muted">{point.detail}</p>}
          </div>
        )
      }}
    />
  )
  if (kind === 'line')
    return (
      <div role="img" aria-label={`Biểu đồ đường: ${props.name}`} className="h-64">
        <ResponsiveContainer>
          <AreaChart data={items} margin={{ top: 12, right: 16, bottom: 16, left: 8 }}>
            <CartesianGrid vertical={false} stroke="rgb(var(--line))" />
            <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: muted, fontSize: 12 }} minTickGap={32} label={props.axis ? { value: props.axis, position: 'insideBottom', offset: -10, fill: muted, fontSize: 12 } : undefined} />
            <YAxis tickLine={false} axisLine={false} tick={{ fill: muted, fontSize: 12 }} tickFormatter={format} width={72} domain={[0, 'auto']} />
            {tip}
            <Area dataKey="value" type="linear" stroke={fill} strokeWidth={2} fill={fill} fillOpacity={0.1} dot={items.length < 32 ? { r: 3, fill, strokeWidth: 0 } : false} activeDot={{ r: 5, fill, stroke: 'rgb(var(--panel))', strokeWidth: 2 }} isAnimationActive={false} />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    )
  if (kind === 'columns')
    return (
      <div role="img" aria-label={`Biểu đồ cột: ${props.name}`} className="h-56">
        <ResponsiveContainer>
          <BarChart data={items} margin={{ top: 8, right: 8, bottom: 0, left: 8 }} barCategoryGap={2}>
            <CartesianGrid vertical={false} stroke="rgb(var(--line))" />
            <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: muted, fontSize: 12 }} minTickGap={24} />
            <YAxis tickLine={false} axisLine={false} tick={{ fill: muted, fontSize: 12 }} tickFormatter={format} width={84} />
            {tip}
            <Bar dataKey="value" fill={fill} radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    )
  return (
    <div role="img" aria-label={`Biểu đồ thanh: ${props.name}`} style={{ height: items.length * 34 + 8 }}>
      <ResponsiveContainer>
        <BarChart data={items} layout="vertical" margin={{ top: 0, right: 96, bottom: 0, left: 0 }}>
          <XAxis type="number" hide domain={[0, 'dataMax']} />
          <YAxis type="category" dataKey="key" width={190} tickLine={false} axisLine={false} interval={0} tick={({ x, y, index }: { x: number; y: number; index: number }) => (
            <text x={x - 182} y={y} dy={4} fontSize={12} fill={ink}>{cut(items[index]?.label ?? '', 28)}</text>
          )} />
          {tip}
          <Bar dataKey="value" fill={fill} radius={[0, 4, 4, 0]} barSize={14} isAnimationActive={false}>
            <LabelList dataKey="value" position="right" fontSize={12} fill={ink} formatter={(value: unknown) => format(Number(value))} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
