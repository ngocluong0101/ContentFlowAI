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
  background: boolean
  background_color: string
  position: 'top' | 'middle' | 'bottom'
  margin: number
}
export interface Range {
  start: number
  end: number
}
export interface TextOverlay {
  text: string
  start: number
  end: number | null
  position: 'top' | 'middle' | 'bottom'
  size: number
  color: string
  background: boolean
}
/** The editing choices of a clip. Other fields of the server's recipe travel along untouched. */
export interface Recipe {
  preset: string
  width: number | null
  height: number | null
  fps: number | null
  container: string
  fit: string
  pad_color: string
  background_asset_id: number | null
  crop: { x: number; y: number; width: number; height: number } | null
  speed: number
  audio: 'keep' | 'mute'
  volume: number
  normalize_loudness: boolean
  fade_in: number
  fade_out: number
  burn_subtitles: boolean
  texts: TextOverlay[]
}
export interface ClipDraft {
  title: string
  hook: string
  caption: string
  cta: string
}
export interface Clip {
  id: number
  video_id: number
  name: string
  kind: string
  ranges: Range[]
  recipe: Recipe
  brand_kit_id: number | null
  draft: ClipDraft
  product_ids: number[]
  source: 'manual' | 'detected' | 'ai'
  reason: string
  revision: number
  status: string
  progress: number
  error: string
  task_id: number | null
  output_video_id: number | null
}
/** What may become a clip once the user picks it. */
export interface ClipProposal {
  name: string
  kind?: string
  ranges: Range[]
  draft?: ClipDraft
  reason: string
  source: Clip['source']
}
export interface ClipSuggestions {
  analysed: boolean
  has_transcript: boolean
  items: { start: number; end: number; reasons: string[]; text: string }[]
}
export interface BrandKit {
  id: number
  name: string
  color: string
  logo_asset_id: number | null
  logo_options: { position: string; width_percent: number; opacity: number; margin: number }
  subtitle_style: SubtitleStyle
  intro_asset_id: number | null
  outro_asset_id: number | null
  cta: string
  language: string
  tone: string
  account_ids: number[]
}
export interface OwnPreset {
  id?: string
  name: string
  width: number
  height: number
  fps: number
  fit: string
  container: string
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
  version_id?: number | null
  youtube?: YouTubeOptions | null
}
export interface YouTubeOptions {
  tags: string[]
  category_id: string
  language: string
  privacy: 'private' | 'unlisted' | 'public'
  /** null until the user answers. */
  made_for_kids: boolean | null
  paid_promotion: boolean
  synthetic_media: boolean
  notify_subscribers: boolean
  links_in_description: boolean
}
/** Same defaults as the server. */
export const YOUTUBE_DEFAULTS: YouTubeOptions = { tags: [], category_id: '22', language: 'vi', privacy: 'private', made_for_kids: null, paid_promotion: false, synthetic_media: false, notify_subscribers: false, links_in_description: false }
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
  seo: Seo
  prompt_template_id: number | null
  affiliate_placement: Placement
  disclosure_text: string
  needs_product_tag: boolean
  needs_paid_partnership: boolean
  updated_at: string
  snapshot: { id: number; revision: number; created_at: string } | null
  previews: { account_id: number | null; platform: string; page_name: string; title: string; text: string; issues: { level: 'error' | 'warning'; message: string }[] }[]
  issues: { level: 'error' | 'warning'; message: string }[]
  product_ids: number[]
  comment_preview: string
}
export interface Seo {
  main_keyword: string
  secondary_keywords: string[]
  chapters: { at: number; title: string }[]
  title_variants: string[]
  thumbnail_text: string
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

export interface Preferences {
  default_hashtags: string[]
  default_cta: string
  caption_style: string
  default_playlist_id: string
  youtube: { privacy: 'private' | 'unlisted' | 'public'; category_id: string; language: string }
}
export interface Account {
  id: number
  platform: string
  external_id: string
  name: string
  handle: string
  avatar_url: string
  status: 'connected' | 'error' | 'disconnected'
  token_hint: string
  token_expires_at: string | null
  token_checked_at: string | null
  permissions: string[] | null
  missing_permissions: string[]
  last_error: string
  page_context: string
  preferences: Preferences
  is_default: boolean
}
export interface AccountList {
  items: Account[]
  required_permissions: string[]
  insight_permission: string
  comment_permission: string
  youtube: YouTubeSetup
}
export interface YouTubeSetup {
  configured: boolean
  client_hint: string
  required_scopes: string[]
  manage_scope: string
  optional_scopes: Record<'manage' | 'engage' | 'analytics' | 'revenue', string>
}
export interface ConnectFlow {
  id: string
  status: 'waiting' | 'choose' | 'error' | 'closed'
  message: string
  hint: string
  channels: { id: string; name: string; handle: string; avatar_url: string }[]
}
export interface YouTubeQuota {
  buckets: { id: string; label: string; used: number; limit: number; state: 'ok' | 'warning' | 'exhausted' }[]
  resets_at: string
  console_url: string
}
export interface Platform {
  id: string
  name: string
  available: boolean
  note: string
  docs_url: string
  capabilities: Record<string, 'yes' | 'no' | 'manual' | 'optional'>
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
  paused: boolean
  error_code: string
  error: string
  published_at: string | null
  permalink: string
  visibility: string
  remote_video_id: string | null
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
  platform: string
  source: 'api' | 'manual'
  visibility: string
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
  youtube_upload_quota: number
  youtube_unit_quota: number
  posting_slots: Slot[]
  max_concurrent_tasks: number
  video_encoder: 'cpu' | 'nvidia'
  video_presets: OwnPreset[]
  max_upload_mb: number
  min_free_disk_mb: number
  ollama_url: string
  ollama_model: string
  ai_temperature: number
  ai_context_tokens: number
  ai_timeout_seconds: number
  ai_system_prompt: string
  affiliate_disclosure: string
  affiliate_campaigns: Campaign[]
  whisper_model: string
  auto_backup: boolean
  backup_keep: number
  backup_full_keep: number
  log_retention_days: number
}
export interface Campaign {
  id: string
  name: string
  network: string
  sub_id: string
  product_ids: number[]
  account_ids: number[]
  market: '' | 'vn' | 'global'
  series: string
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
  youtube: { connected: number; ok: boolean; problems: string[]; last_checked: string | null; quota: YouTubeQuota }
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
  /** Numbers taken when the post was 24h, 72h or 7d old. */
  at_age: Record<string, Record<string, number>>
}

export interface Run {
  id: number
  mode: 'local' | 'external'
  model: string
  video_id: number | null
  template_id: number | null
  conversation: string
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
  price_checked_at: string | null
  commission_source: string
  market: '' | 'vn' | 'global'
  selling_points: string
  verified_claims: string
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
  statuses: StatusWording[]
  already_imported: { id: number; created_at: string } | null
}
export interface StatusWording {
  text: string
  count: number
  status: RecordStatus
}
export type RecordStatus = 'pending' | 'completed' | 'paid' | 'cancelled' | 'unknown'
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
  commission_paid: number | null
  conversion_rate: number | null
}
export interface AffiliateAnalytics {
  has_data: boolean
  currency: string
  currencies: string[]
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
  rejected: { row: number; reason: string }[]
  currency: string
  current_rows: number
  reverted_at: string | null
  created_at: string
}
export interface TrackingLink {
  id: number
  network: string
  label: string
  url: string
  sub_id: string
  product_id: number | null
  video_id: number | null
  account_id: number | null
  campaign_id: string
  status: 'active' | 'archived'
  starts_at: string | null
  ends_at: string | null
  created_at: string
  product_name: string
  video_name: string
  page_name: string
  published: number
  warnings: string[]
}
export interface RevenueBlock {
  id: number | string
  name: string
  orders: number | null
  clicks: number | null
  commission: number | null
  commission_pending: number | null
  commission_completed: number | null
  commission_paid: number | null
  conversion_rate: number | null
  epc: number | null
  views?: number | null
  per_1000_views?: number | null
}
export interface RevenueMetric {
  value: number | null
  note: string
}
export interface Revenue {
  has_data: boolean
  currency: string
  currencies: string[]
  decimals: number
  statuses: Record<RecordStatus, { label: string; orders: number | null; commission: number | null }>
  orders: number | null
  clicks: number | null
  order_value: number | null
  metrics: Record<'conversion_rate' | 'epc' | 'per_1000_views' | 'ctr', RevenueMetric>
  attribution: Record<Attribution, { label: string; orders: number; commission: number | null }>
  by_video: RevenueBlock[]
  by_product: RevenueBlock[]
  by_campaign: RevenueBlock[]
  by_page: RevenueBlock[]
  by_network: RevenueBlock[]
  by_day: RevenueBlock[]
  undated_orders: number
  last_import: string | null
}
export type Attribution = 'matched' | 'manual' | 'ambiguous' | 'unmatched' | 'no_sub_id'
export interface RevenueRow {
  id: number
  row_key: string
  row_number: number
  report_id: number
  report_name: string
  network: string
  occurred_at: string | null
  order_id: string
  item_name: string
  product_name: string
  sub_id: string
  status_text: string
  status: RecordStatus
  currency: string
  order_value: number | null
  commission: number | null
  state: Attribution
  state_label: string
  link_id: number | null
  candidates: number[]
  video_id: number | null
  video_name: string
  campaign_name: string
}
export interface RowHistory {
  versions: { report_id: number; filename: string; imported_at: string; reverted: boolean; row_number: number; status: RecordStatus; status_text: string; commission: number | null; currency: string; is_current: boolean }[]
  decisions: { link_id: number | null; note: string; created_at: string }[]
}
export interface Preflight {
  ok: boolean
  checks: { id: string; label: string; ok: boolean; message: string; hint: string }[]
  page_name: string
  page_id: string
  title: string
  text: string
  comment: string
  platform: string
}
