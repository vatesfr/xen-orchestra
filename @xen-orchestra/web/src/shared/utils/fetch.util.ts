import { ApiError } from '@/shared/error/api.error.ts'
import { HttpCodes } from '@core/types/http-codes.type.ts'

export const BASE_URL = '/rest/v0'

const DEFAULT_OPTIONS: RequestInit = {
  headers: {
    'Content-Type': 'application/json',
  },
  credentials: 'same-origin',
}

// An error does not always come from the REST API: an unknown route or a reverse proxy answers in HTML
async function readErrorBody(response: Response): Promise<Record<string, unknown>> {
  try {
    return await response.json()
  } catch {
    return { error: `${response.status} ${response.statusText}`.trim() }
  }
}

async function sendRequest<T>(
  endpoint: string,
  options: RequestInit,
  readBody: (response: Response) => Promise<T>
): Promise<T> {
  const requestOptions: RequestInit = {
    ...DEFAULT_OPTIONS,
    ...options,
    headers: {
      ...DEFAULT_OPTIONS.headers,
      ...(options.headers || {}),
    },
  }

  try {
    const response = await fetch(`${BASE_URL}/${endpoint}`, requestOptions)

    if (!response.ok) {
      throw new ApiError(response.statusText, {
        cause: await readErrorBody(response),
        status: response.status,
      })
    }

    return await readBody(response)
  } catch (error) {
    if (error instanceof ApiError) {
      throw error
    }

    throw new Error((error as Error).message)
  }
}

export async function fetchRequest<T = unknown>(endpoint: string, options: RequestInit = {}): Promise<T> {
  return sendRequest(endpoint, options, async response =>
    response.status !== HttpCodes.NoContent ? await response.json() : undefined
  )
}

function fetchWithBody<T>(method: 'PATCH' | 'POST' | 'PUT', endpoint: string, body?: unknown): Promise<T> {
  return fetchRequest<T>(endpoint, {
    method,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })
}

export async function fetchPost<T>(endpoint: string, body?: unknown): Promise<T> {
  return fetchWithBody<T>('POST', endpoint, body)
}

export async function fetchPut<T>(endpoint: string, body?: unknown): Promise<T> {
  return fetchWithBody<T>('PUT', endpoint, body)
}

export async function fetchPatch<T>(endpoint: string, body?: unknown): Promise<T> {
  return fetchWithBody<T>('PATCH', endpoint, body)
}

export async function fetchDelete(endpoint: string): Promise<void> {
  return fetchRequest<void>(endpoint, {
    method: 'DELETE',
  })
}

export async function fetchGet<T>(endpoint: string): Promise<T> {
  return fetchRequest<T>(endpoint, {
    method: 'GET',
  })
}

// An undefined value leaves its parameter out
export function withQuery(endpoint: string, query: Record<string, string | undefined> = {}): string {
  const params = new URLSearchParams()

  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined) {
      params.set(key, value)
    }
  }

  return params.size > 0 ? `${endpoint}?${params}` : endpoint
}

export async function fetchUpload<T>(
  endpoint: string,
  file: File,
  query?: Record<string, string | undefined>
): Promise<T> {
  return fetchRequest<T>(withQuery(endpoint, query), {
    method: 'POST',
    body: file,
    headers: { 'Content-Type': 'application/octet-stream' },
  })
}

export type DownloadedFile = {
  content: Blob
  // The name given by the server, if any
  name: string | undefined
}

// Resolves once the whole file is received: rejects if the server interrupts it
export async function fetchPostDownload(endpoint: string, body?: unknown): Promise<DownloadedFile> {
  return sendRequest(
    endpoint,
    { method: 'POST', body: body !== undefined ? JSON.stringify(body) : undefined },
    async response => ({
      content: await response.blob(),
      name: response.headers.get('Content-Disposition')?.match(/filename="([^"]+)"/)?.[1],
    })
  )
}
