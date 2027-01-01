/** Names shared by the research and idea screens. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { useQuery } from '@tanstack/react-query'
import { api } from '@/lib/api'
import type { Tone } from '@/lib/labels'
import type { Paged, Product } from '@/types'
import type { IdeaFields, IdeaList, Niche } from '@/types/centers'

export const PLACES: [IdeaFields['platform'], string][] = [['', 'Chưa chọn'], ['facebook', 'Facebook Reels'], ['youtube_shorts', 'YouTube Shorts'], ['youtube_long', 'YouTube dài']]
export const placeName = (id: string) => PLACES.find(([p]) => p === id)?.[1] ?? ''
export const PRIORITIES: Record<IdeaFields['priority'], [string, Tone]> = { high: ['Cao', 'warn'], normal: ['Vừa', 'neutral'], low: ['Thấp', 'neutral'] }
export const SOURCES: Record<string, string> = { manual: 'Tự viết', chatgpt: 'ChatGPT', claude: 'Claude', gemini: 'Gemini', ollama: 'Ollama', other: 'AI khác' }
export const MARKETS: [string, string][] = [['vn', 'Việt Nam'], ['global', 'Quốc tế']]
export const dateText = (date: string | null) => date?.split('-').reverse().join('/') ?? ''

export const BLANK_IDEA: IdeaFields = { title: '', topic: '', hook: '', format: '', script: '', notes: '', source: 'manual', platform: '', account_id: null, niche_id: null, product_ids: [], campaign_id: '', series: '', episode: null, priority: 'normal', stage: 'idea', planned_on: null, deadline: null }

export const useNiches = () => useQuery({ queryKey: ['niches'], queryFn: () => api.get<Niche[]>('/niches') })
export const useIdeas = (filters: Record<string, string | number | null>) => useQuery({ queryKey: ['ideas', filters], queryFn: () => api.get<IdeaList>('/ideas', filters), placeholderData: (previous: IdeaList | undefined) => previous })
export const useProducts = () => useQuery({ queryKey: ['products', 'picker'], queryFn: () => api.get<Paged<Product>>('/affiliate/products', { active: true, page_size: 200 }) }).data?.items ?? []
