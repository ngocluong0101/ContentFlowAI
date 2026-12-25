/** Shared queries and a mutation helper with consistent feedback. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { useMutation, useQuery, useQueryClient, type QueryKey } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { api, ApiError } from '@/lib/api'
import { formatDateTime } from '@/lib/time'
import type { AccountList, Dashboard, Health, SettingsResponse, Task } from '@/types'

export function showError(error: unknown) {
  if (error instanceof ApiError) toast.error(error.message, { description: error.hint || undefined, duration: 8000 })
  else toast.error('Có lỗi ngoài dự kiến.', { description: String(error) })
}

/** Runs an API call, reports the outcome, then refreshes the given query roots. */
export function useAction<A, R>(
  run: (argument: A) => Promise<R>,
  options: { success?: string | ((result: R) => string | undefined); refresh?: string[]; onDone?: (result: R) => void } = {},
) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: run,
    onSuccess: (result) => {
      const message = typeof options.success === 'function' ? options.success(result) : options.success
      if (message) toast.success(message)
      options.onDone?.(result)
    },
    onError: showError,
    // Also after failures: the error often means the screen was out of date.
    onSettled: () => Promise.all((options.refresh ?? []).map((key) => client.invalidateQueries({ queryKey: [key] }))),
  })
}

export const useSettings = () => useQuery({ queryKey: ['settings'], queryFn: () => api.get<SettingsResponse>('/settings') })

export function useZone() {
  const zone = useSettings().data?.values.timezone ?? 'Asia/Ho_Chi_Minh'
  return { zone, at: (value: string | null | undefined) => formatDateTime(value, zone) }
}

export const useHealth = () =>
  useQuery({ queryKey: ['health'], queryFn: () => api.get<Health>('/health'), refetchInterval: 10_000 })

export const useDashboard = () =>
  useQuery({ queryKey: ['dashboard'], queryFn: () => api.get<Dashboard>('/dashboard'), refetchInterval: 10_000 })

export const useAccounts = () =>
  useQuery({ queryKey: ['accounts'], queryFn: () => api.get<AccountList>('/accounts/facebook') })

/** Polls quickly while something runs, slowly otherwise. */
export const useTasks = (videoId?: number) =>
  useQuery({
    queryKey: ['tasks', videoId ?? 'all'] as QueryKey,
    queryFn: () => api.get<Task[]>('/tasks', { video_id: videoId }),
    refetchInterval: (query) =>
      query.state.data?.some((task) => task.status === 'queued' || task.status === 'running') ? 1500 : 15_000,
  })

export function useDebounced<T>(value: T, delay = 250): T {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delay)
    return () => clearTimeout(timer)
  }, [value, delay])
  return settled
}

export function useHotkey(key: string, handler: (event: KeyboardEvent) => void, options: { ctrl?: boolean } = {}) {
  useEffect(() => {
    const listener = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement
      const typing = target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)
      const ctrl = event.ctrlKey || event.metaKey
      if (event.key.toLowerCase() !== key || ctrl !== Boolean(options.ctrl)) return
      if (!options.ctrl && (typing || document.querySelector('[role=dialog],[role=alertdialog]'))) return
      event.preventDefault()
      handler(event)
    }
    window.addEventListener('keydown', listener)
    return () => window.removeEventListener('keydown', listener)
  })
}

/** State kept in localStorage, for layout preferences only. */
export function useStored<T extends string | number | boolean>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(key) ?? 'null') as unknown
      return typeof saved === typeof initial ? (saved as T) : initial
    } catch {
      return initial
    }
  })
  useEffect(() => localStorage.setItem(key, JSON.stringify(value)), [key, value])
  return [value, setValue] as const
}
