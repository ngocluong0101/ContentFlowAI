/** API types. Mirrors backend/app/schemas. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
export interface Paged<T> {
  items: T[]
  total: number
  page: number
  page_size: number
}

export interface Media {
  id: number
  size: number
  container: string
  duration: number
  width: number
  height: number
  aspect_ratio: string
  fps: number
  video_codec: string
  audio_codec: string
  sha256: string
  path: string
  created_at: string
}
export interface Video extends Media {
  name: string
  original_filename: string
  folder: string
  tags: string[]
  status: string
  has_thumbnail: boolean
  parent_video_id: number | null
  version_count: number
  updated_at: string
}
export interface Version extends Media {
  video_id: number
  kind: string
  label: string
}
export interface Segment {
  start: number
  end: number
  text: string
}
export interface SubtitleStyle {
  font: string
  size: number
  color: string
  outline_color: string
  outline: number
  bold: boolean
  position: 'top' | 'middle' | 'bottom'
  margin: number
}
export interface VideoDetail extends Video {
  versions: Version[]
  segments: Segment[]
  subtitle_style: SubtitleStyle
  transcript_language: string
}
export interface Facets {
  folders: { name: string; count: number }[]
  statuses: Record<string, number>
  tags: string[]
}
export interface Task {
  id: number
  kind: string
  video_id: number | null
  status: 'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled'
  progress: number
  message: string
  error: string
  result: Record<string, unknown>
  cancel_requested: boolean
  created_at: string
  started_at: string | null
  finished_at: string | null
}
export interface Asset {
  id: number
  name: string
  kind: 'image' | 'video'
  size: number
}
export interface Preset {
  id: string
  name: string
  width?: number
  height?: number
  fps?: number
  container?: string
  fit?: string
  min_seconds?: number
  max_seconds?: number
}

export interface PageOverride {
  title: string
  caption: string
  hashtags: string[]
}
export type Placement = 'none' | 'caption' | 'comment' | 'both'
export interface Content {
  id: number
  video_id: number
  version_id: number
  status: string
  revision: number
  title: string
  caption: string
  description: string
  hashtags: string[]
  keywords: string[]
  hook: string
  cta: string
  link: string
  topic: string
  audience: string
  language: string
  tone: string
  extra_content: string
  custom_instruction: string
  notes: string
  rights_info: string
  is_ai_generated: boolean
  target_account_ids: number[]
  page_overrides: Record<string, PageOverride>
  prompt_template_id: number | null
  affiliate_placement: Placement
  disclosure_text: string
  needs_product_tag: boolean
  needs_paid_partnership: boolean
  updated_at: string
  snapshot: { id: number; revision: number; created_at: string } | null
  previews: { account_id: number | null; page_name: string; title: string; text: string }[]
  issues: { level: 'error' | 'warning'; message: string }[]
  product_ids: number[]
  comment_preview: string
}
export interface ContentRow {
  id: number
  video_id: number
  video_name: string
  title: string
  status: string
  duration: number
  target_account_ids: number[]
  has_thumbnail: boolean
}
export interface Context {
  id: number
  name: string
  kind: string
  content: string
  scope: 'library' | 'video' | 'page'
  video_id: number | null
  account_id: number | null
  updated_at: string
}

export interface Prompt {
  id: number
  name: string
  category: string
  description: string
  is_favorite: boolean
  is_builtin: boolean
  current_version: number
  account_id: number | null
  video_id: number | null
  body: string
  required_variables: string[]
  variables: string[]
}
export interface PromptVersion {
  version: number
  body: string
  required_variables: string[]
  note: string
  created_at: string
}
export interface PromptMeta {
  categories: Record<string, string>
  variables: Record<string, string>
}
export interface Rendered {
  text: string
  used: string[]
  missing_required: string[]
  missing_optional: string[]
  unknown: string[]
}
export interface Parsed {
  format: 'json' | 'text' | 'invalid_json'
  fields: Record<string, string | string[]>
  warnings: string[]
  json_error: string
}
export interface ModelList {
  available: boolean
  models: { name: string; size: number; parameters: string; quantization: string }[]
  message: string
  hint: string
}

export interface Account {
  id: number
  platform: string
  external_id: string
  name: string
  avatar_url: string
  status: 'connected' | 'error' | 'disconnected'
  token_hint: string
  token_expires_at: string | null
  token_checked_at: string | null
  permissions: string[] | null
  missing_permissions: string[]
  last_error: string
  page_context: string
  preferences: { default_hashtags: string[]; default_cta: string }
  is_default: boolean
}
export interface AccountList {
  items: Account[]
  required_permissions: string[]
  insight_permission: string
  comment_permission: string
}
export interface Platform {
  id: string
  name: string
  available: boolean
  note: string
  docs_url: string
}

export interface Job {
  id: number
  platform: string
  account_id: number
  content_id: number
  status: string
  stage: string
  mode: string
  scheduled_at: string | null
  next_attempt_at: string | null
  attempts: number
  progress: number
  cancel_requested: boolean
  error_code: string
  error: string
  published_at: string | null
  permalink: string
  comment_status: string
  comment_error: string
  manual_status: string
  created_at: string
  page_name: string
  video_id: number
  title: string
}
export interface Attempt {
  id: number
  number: number
  outcome: string
  stage: string
  error_code: string
  error: string
  responses: unknown[]
  created_at: string
  finished_at: string | null
}
export interface HistoryItem {
  id: number
  job_id: number | null
  video_id: number | null
  page_name: string
  title: string
  text: string
  remote_video_id: string
  post_id: string
  permalink: string
  published_at: string
}
export interface LogItem {
  id: number
  level: string
  source: string
  message: string
  details: Record<string, unknown>
  created_at: string
}

export interface Slot {
  id?: string
  name: string
  time: string
  weekdays: number[]
}
export interface UserSettings {
  timezone: string
  graph_api_version: string
  publishing_paused: boolean
  safety_mode: boolean
  safety_min_gap_minutes: number
  safety_daily_cap: number
  missed_grace_minutes: number
  max_publish_attempts: number
  posting_slots: Slot[]
  max_concurrent_tasks: number
  max_upload_mb: number
  min_free_disk_mb: number
  ollama_url: string
  ollama_model: string
  ai_temperature: number
  ai_system_prompt: string
  affiliate_disclosure: string
  affiliate_campaigns: Campaign[]
  whisper_model: string
  auto_backup: boolean
  backup_keep: number
  log_retention_days: number
}
export interface Campaign {
  id: string
  name: string
  network: string
  sub_id: string
  product_ids: number[]
  starts_on: string | null
  ends_on: string | null
  note: string
}
export interface SettingsResponse {
  values: UserSettings
  environment: {
    storage_dir: string
    database: string
    backup_dir: string
    secret_store: string
    facebook_app_configured: boolean
  }
}
export interface Health {
  status: 'ok' | 'degraded'
  ffmpeg: { ok: boolean; version: string | null; missing: string[] }
  worker: { ok: boolean; last_seen: string | null }
  facebook: { connected: number; ok: boolean; problems: string[]; last_checked: string | null; graph_api_version: string }
  whisper: {
    installed: boolean
    model: string
    ready: boolean
    models: { name: string; size_mb: number; downloaded: boolean }[]
  }
  disk: { free: number; total: number }
  publishing_paused: boolean
}
export interface Dashboard {
  videos: number
  processing: number
  awaiting_approval: number
  scheduled: number
  published: number
  failed: number
  attention: number
  /** Posts per status. */
  jobs: Record<string, number>
  upcoming: Job[]
  activity: LogItem[]
}

export interface AnalyticsRow {
  history_id: number
  video_id: number | null
  platform: string
  title: string
  topic: string
  page_name: string
  permalink: string
  published_at: string
  fetched_at: string | null
  metrics: Record<string, number>
  unavailable: Record<string, string>
}

export interface Run {
  id: number
  mode: 'local' | 'external'
  model: string
  video_id: number | null
  template_id: number | null
  prompt: string
  result: string
  status: string
  error: string
  created_at: string
}
export interface AnalyticsData {
  metrics: Record<string, string>
  items: AnalyticsRow[]
  /** Running totals on each day numbers were fetched. */
  trend: Record<string, { date: string; value: number }[]>
}

export interface Product {
  id: number
  name: string
  category: string
  network: string
  external_id: string
  price_vnd: number | null
  commission_rate: number | null
  description: string
  benefits: string
  target_audience: string
  image_url: string
  image_asset_id: number | null
  product_url: string
  affiliate_url: string
  notes: string
  is_active: boolean
  video_count: number
}
export type ImportTarget = 'products' | 'orders' | 'clicks'
export interface AffiliateMeta {
  networks: Record<string, string>
  categories: string[]
  fields: Record<ImportTarget, Record<string, string>>
  required: Record<ImportTarget, string[]>
}
export interface ImportPreview {
  upload_id: string
  filename: string
  headers: string[]
  sample: Record<string, string>[]
  total: number
  mapping: Record<string, string>
}
export interface ManualTask {
  job: Job
  products: { product_id: number; name: string; url: string }[]
  needs_product_tag: boolean
  needs_paid_partnership: boolean
  comment: string
}
export interface AffiliateBreakdown {
  name: string
  clicks: number | null
  orders: number | null
  commission_completed: number | null
  commission_pending: number | null
  conversion_rate: number | null
}
export interface AffiliateAnalytics {
  has_data: boolean
  clicks: number | null
  orders: number | null
  by_status: Record<
    string,
    { orders: number; commission: number | null; order_value: number | null; wording: string[] }
  >
  conversion_rate: number | null
  conversion_note: string
  by_product: AffiliateBreakdown[]
  by_sub_id: AffiliateBreakdown[]
  by_day: AffiliateBreakdown[]
  undated_rows: number
  last_import: string | null
}
export interface AffiliateReport {
  id: number
  kind: 'orders' | 'clicks'
  network: string
  filename: string
  row_count: number
  skipped: number
  created_at: string
}
