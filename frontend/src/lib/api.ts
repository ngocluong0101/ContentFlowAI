/**
 * HTTP client for the local API: JSON calls, raw uploads with progress, and event streams.
 *
 * @author: Ngoc Luong <ngocluongg0101@gmail.com>
 */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly hint = '',
    readonly status = 0,
    readonly details: unknown = null,
  ) {
    super(message)
  }
}

type Query = Record<string, string | number | boolean | null | undefined>

export function withQuery(path: string, query: Query = {}): string {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) if (value != null && value !== '') params.set(key, String(value))
  const text = params.toString()
  return text ? `${path}?${text}` : path
}

function toError(status: number, body: unknown): ApiError {
  const error = (body as { error?: { code: string; message: string; hint?: string; details?: unknown } } | null)?.error
  if (error) return new ApiError(error.message, error.code, error.hint ?? '', status, error.details)
  return new ApiError('Máy chủ ứng dụng không phản hồi đúng.', `http_${status}`, 'Kiểm tra cửa sổ chạy backend.', status)
}

const offline = () =>
  new ApiError('Không kết nối được tới ứng dụng.', 'offline', 'Backend có thể đã dừng. Hãy chạy lại script khởi động.')

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  let response: Response
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers: body === undefined ? undefined : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw offline()
  }
  if (response.status === 204) return undefined as T
  const data: unknown = await response.json().catch(() => null)
  if (!response.ok) throw toError(response.status, data)
  return data as T
}

export const api = {
  get: <T>(path: string, query?: Query) => request<T>('GET', withQuery(path, query)),
  post: <T>(path: string, body?: unknown) => request<T>('POST', path, body),
  put: <T>(path: string, body: unknown) => request<T>('PUT', path, body),
  patch: <T>(path: string, body: unknown) => request<T>('PATCH', path, body),
  delete: (path: string) => request<void>('DELETE', path),
}

/** Sends the file itself as the body. XMLHttpRequest is used because fetch cannot report upload progress. */
export function uploadFile<T>(
  path: string,
  file: File,
  onProgress: (fraction: number) => void = () => {},
  signal?: AbortSignal,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('POST', `/api${path}`)
    xhr.responseType = 'json'
    xhr.setRequestHeader('content-type', 'application/octet-stream')
    xhr.upload.onprogress = (event) => event.lengthComputable && onProgress(event.loaded / event.total)
    xhr.onload = () =>
      xhr.status < 300 ? resolve(xhr.response as T) : reject(toError(xhr.status, xhr.response as unknown))
    xhr.onerror = () => reject(offline())
    xhr.onabort = () => reject(new ApiError('Đã hủy tải lên.', 'aborted'))
    signal?.addEventListener('abort', () => xhr.abort())
    xhr.send(file)
  })
}

export interface GenerateBody {
  prompt: string
  model: string
  system: string
  temperature: number
  json_output: boolean
  history?: { role: 'user' | 'assistant'; content: string }[]
  video_id: number | null
  template_id: number | null
  conversation?: string
  /** false keeps the prompt and answer out of the history. */
  keep?: boolean
}

/** Streams text from the local model. Aborting the signal stops the model too. */
export async function streamGenerate(body: GenerateBody, onToken: (text: string) => void, signal: AbortSignal) {
  let response: Response
  try {
    response = await fetch('/api/ai/generate', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal,
    })
  } catch (error) {
    if (signal.aborted) throw error
    throw offline()
  }
  if (!response.ok || !response.body) throw toError(response.status, await response.json().catch(() => null))
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
  let buffer = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += value
    const events = buffer.split('\n\n')
    buffer = events.pop() ?? ''
    for (const event of events) {
      const name = /^event: (.*)$/m.exec(event)?.[1]
      const data: unknown = JSON.parse(/^data: (.*)$/m.exec(event)?.[1] ?? 'null')
      if (name === 'token') onToken(data as string)
      if (name === 'error') {
        const e = data as { code: string; message: string; hint: string }
        throw new ApiError(e.message, e.code, e.hint)
      }
      if (name === 'done') return
    }
  }
  throw new ApiError('Kết nối bị ngắt trước khi hoàn tất.', 'stream_cut')
}
