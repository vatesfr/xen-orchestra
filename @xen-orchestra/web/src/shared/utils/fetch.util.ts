import { ApiError } from '@/shared/error/api.error.ts'
import { HttpCodes } from '@core/types/http-codes.type.ts'

export const BASE_URL = '/rest/v0'

const DEFAULT_OPTIONS: RequestInit = {
  headers: {
    'Content-Type': 'application/json',
  },
  credentials: 'same-origin',
}

export async function fetchRequest<T = unknown>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const requestOptions: RequestInit = {
    ...DEFAULT_OPTIONS,
    ...options,
    headers: {
      ...DEFAULT_OPTIONS.headers,
      ...(options?.headers || {}),
    },
  }

  try {
    const response = await fetch(`${BASE_URL}/${endpoint}`, requestOptions)

    let data: T | Record<string, unknown> | undefined
    if (response.status !== HttpCodes.NoContent) {
      data = await response.json()
    } else {
      data = undefined
    }

    if (!response.ok) {
      throw new ApiError(response.statusText, {
        cause: data as Record<string, unknown>,
        status: response.status,
      })
    }

    return data as T
  } catch (error) {
    if (error instanceof ApiError) {
      throw error
    }

    throw new Error((error as Error).message)
  }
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
