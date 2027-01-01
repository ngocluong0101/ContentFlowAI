/** Automation runs, the daily workbench, reports, experiments and the quality check. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
export interface RunTemplate {
  id: string
  name: string
  description: string
  needs: 'video' | 'product' | ''
  steps: { id: string; label: string; note: string; gate: boolean }[]
}
export interface RunRow {
  id: number
  template: string
  template_name: string
  name: string
  status: 'running' | 'waiting' | 'succeeded' | 'failed' | 'cancelled'
  created_at: string
  updated_at: string
  done: number
  total: number
  current: string
  message: string
}
export interface RunStep {
  id: string
  status: 'pending' | 'running' | 'waiting' | 'done' | 'skipped' | 'failed'
  message: string
  error: string
  attempts: number
  label: string
  note: string
  gate: boolean
  can_skip: boolean
  can_continue: boolean
  items: { key: string; label: string; status: '' | 'asking' | 'done' | 'needs_answer'; error: string }[]
  report: WeeklyReport | null
  todo: WorkItem[] | null
}
export interface Run extends RunRow {
  input: Record<string, unknown>
  steps: RunStep[]
  log: { at: string; step: string; level: string; text: string }[]
  proposals: { title: string; detail: string; start: number | null; end: number | null }[]
  videos: { id: number; name: string; status: string }[]
  ideas: { id: number; title: string; video_id: number | null }[]
}
export interface WorkItem {
  id: string
  level: 'urgent' | 'today' | 'info'
  count: number
  title: string
  hint: string
  to: string
}
export interface Workbench {
  day: string
  items: WorkItem[]
  disk: { free: number; total: number }
}
export interface WeeklyReport {
  since: string
  until: string
  imported: number
  posts: { platform: string; account: string; source: string; count: number }[]
  problems: Record<string, number>
  videos: Record<string, number>
  ideas: { id: string; label: string; count: number }[]
  tasks: { label: string; succeeded: number; failed: number; cancelled: number; minutes: number }[]
  affiliate: {
    has_data: boolean
    currency: string
    currencies: string[]
    decimals: number
    orders: number | null
    statuses: Record<string, { label: string; orders: number | null; commission: number | null }>
    last_import: string | null
  }
  todo: { title: string; count: number; level: string }[]
}
export interface ExperimentFields {
  name: string
  hypothesis: string
  variable: string
  audience: string
  campaign_id: string
  platform: 'facebook' | 'youtube'
  metric: string
  window: '24h' | '72h' | '7d'
  success: string
  review_on: string | null
  arms: { label: string; note: string; history_ids: number[]; value: number | null }[]
  status: 'planned' | 'running' | 'done'
  conclusion: string
}
export interface ArmResult {
  label: string
  note: string
  history_ids: number[]
  value: number | null
  posts: { history_id: number; title: string; permalink: string; published_at: string; value: number | null; reason: string }[]
  measured: number
  average: number | null
}
export interface Experiment extends Omit<ExperimentFields, 'arms'> {
  id: number
  metric_label: string
  arms: ArmResult[]
  notes: string[]
}
export interface Quality {
  items: { level: 'error' | 'warning' | 'info'; group: string; text: string; hint: string; to: string }[]
  counts: { error: number; warning: number; info: number }
  revision: number
}
