/**
 * One measure, one hue. `rows` ranks named items; `columns` shows days in order.
 * Every page that uses it also shows the same numbers in a table.
 *
 * @author: Ngoc Luong <ngocluongg0101@gmail.com>
 */
import { Bar, BarChart, CartesianGrid, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'

export interface Point {
  key: string | number
  label: string
  value: number
  detail?: string
}

const ink = 'rgb(var(--ink))'
const muted = 'rgb(var(--muted))'
const cut = (text: string, length: number) => (text.length > length ? `${text.slice(0, length - 1)}…` : text)

export function Chart(props: { items: Point[]; format: (value: number) => string; name: string; kind?: 'rows' | 'columns' }) {
  const { items, format, kind = 'rows' } = props
  const tip = (
    <Tooltip
      cursor={{ fill: 'rgb(var(--raised))' }}
      isAnimationActive={false}
      content={({ active, payload }) => {
        const point = active ? (payload?.[0]?.payload as Point | undefined) : undefined
        if (!point) return null
        return (
          <div className="max-w-xs rounded-md border bg-raised px-3 py-2 text-xs shadow-lg">
            <p className="font-medium">{point.label}</p>
            <p className="tabular-nums">{format(point.value)}</p>
            {point.detail && <p className="text-muted">{point.detail}</p>}
          </div>
        )
      }}
    />
  )
  if (kind === 'columns')
    return (
      <div role="img" aria-label={`Biểu đồ cột: ${props.name}`} className="h-56">
        <ResponsiveContainer>
          <BarChart data={items} margin={{ top: 8, right: 8, bottom: 0, left: 8 }} barCategoryGap={2}>
            <CartesianGrid vertical={false} stroke="rgb(var(--line))" />
            <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: muted, fontSize: 11 }} minTickGap={24} />
            <YAxis tickLine={false} axisLine={false} tick={{ fill: muted, fontSize: 11 }} tickFormatter={format} width={84} />
            {tip}
            <Bar dataKey="value" fill="rgb(var(--chart))" radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} />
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
          <Bar dataKey="value" fill="rgb(var(--chart))" radius={[0, 4, 4, 0]} barSize={14} isAnimationActive={false}>
            <LabelList dataKey="value" position="right" fontSize={12} fill={ink} formatter={(value: unknown) => format(Number(value))} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
