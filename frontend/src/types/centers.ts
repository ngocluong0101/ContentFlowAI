/** API types of the management centers, research and AI tasks. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import type { RecordStatus } from '@/types'

export type PlatformId = 'facebook' | 'youtube'

export interface Capability {
  label: string
  state: 'supported' | 'permission' | 'manual' | 'unsupported' | 'unknown'
  note: string
}
export interface ChannelPost {
  key: string
  origin: 'app' | 'manual' | 'platform'
  history_id: number | null
  post_id: number | null
  account_id: number | null
  account_name: string
  remote_id: string
  title: string
  text: string
  permalink: string
  thumbnail_url: string
  privacy: string
  duration: number | null
  published_at: string | null
  synced_at: string | null
  video_id: number | null
  campaign_id: string
  metrics: Record<string, number>
  metrics_at: string | null
}
export interface ViewerComment {
  id: string
  text: string
  created_at: string | null
  target_id: string
  parent_id: string
  likes: number
  replies: number
  is_mine: boolean
  answered: boolean
  can_reply: boolean
  link: string
  is_question: boolean
  state: 'open' | 'handled' | 'replied'
  post_title: string
  video_id: number | null
}
export interface PlatformAction {
  id: number
  kind: string
  target_id: string
  params: Record<string, unknown>
  status: 'running' | 'succeeded' | 'failed' | 'unknown'
  remote_id: string
  error: string
  created_at: string
}
export interface Playlist {
  id: string
  title: string
  privacy: string
  count: number
  link: string
}
export interface CaptionTrack {
  id: string
  language: string
  name: string
  status: string
  automatic: boolean
}
export interface Issue {
  level: 'error' | 'warning' | 'info'
  message: string
}
export interface PageInsights {
  metrics: Record<string, { label: string; metric: string; days: { date: string; value: number }[]; reason: string }>
  fetched_at: string
  source: string
}
export interface YouTubeReports {
  reports: Record<string, { label: string; columns: string[]; rows: (string | number)[][]; reason: string }>
  metrics: Record<string, string>
  titles: Record<string, string>
  fetched_at: string
  source: string
}

export interface Niche {
  id: number
  name: string
  market: 'vn' | 'global'
  language: string
  audience: string
  pillars: string[]
  goal: string
  needs: string
  product_ids: number[]
  account_ids: number[]
  notes: string
  updated_at: string
}
export interface Reference {
  id: number
  niche_id: number | null
  kind: 'page' | 'channel' | 'video' | 'other'
  name: string
  url: string
  hook: string
  format: string
  topic: string
  cta: string
  lesson: string
  notes: string
  tags: string[]
  source: string
  created_at: string
}
export interface IdeaFields {
  title: string
  topic: string
  hook: string
  format: string
  script: string
  notes: string
  source: string
  platform: '' | 'facebook' | 'youtube_shorts' | 'youtube_long'
  account_id: number | null
  niche_id: number | null
  product_ids: number[]
  campaign_id: string
  series: string
  episode: number | null
  priority: 'low' | 'normal' | 'high'
  stage: string
  planned_on: string | null
  deadline: string | null
}
export interface Idea extends IdeaFields {
  id: number
  video_id: number | null
  video_name: string
  archived: boolean
  stage_derived: boolean
  problem: boolean
}
export interface IdeaList {
  items: Idea[]
  stages: Record<string, string>
  manual_stages: string[]
  series: string[]
}
export interface Plan {
  items: { idea_id: number; title: string; planned_on: string }[]
  left_over: number
  free_slots: number
  until: string
  late: number[]
}

export interface AiTask {
  id: string
  label: string
  group: string
  result: 'ideas' | 'fields' | 'subtitles' | 'text'
  needs: string[]
  fields: Record<string, string>
}
export interface AiAnswer {
  result: AiTask['result']
  values: Record<string, unknown>
  ideas: IdeaFields[]
  srt: string
  problems: { field: string; message: string }[]
}
export interface Conversation {
  id: string
  title: string
  video_id: number | null
  model: string
  turns: number
  last_at: string
}

export interface CampaignOverview {
  accounts: { id: number; name: string; platform: string }[]
  products: { id: number; name: string }[]
  links: { id: number; sub_id: string; status: string; video_id: number | null; video_name: string; account_name: string }[]
  posts: { key: string; origin: string; title: string; account_name: string; permalink: string; published_at: string | null; platform: string }[]
  ideas: Idea[]
  revenue: { currency: string; decimals: number; statuses: Record<RecordStatus, { orders: number | null; commission: number | null }>; orders: number | null; clicks: number | null }
  funnel: Record<string, { kind: 'auto' | 'manual'; label: string; note: string }[]>
}
