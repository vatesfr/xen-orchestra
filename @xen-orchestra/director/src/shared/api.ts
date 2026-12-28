// The portal only talks to Director, with its session cookie: it never holds an XO token

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string
  ) {
    super(message)
  }
}

export async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const res = await fetch('/api' + path, {
    method: init.method ?? 'GET',
    credentials: 'same-origin',
    headers: init.body === undefined ? undefined : { 'content-type': 'application/json' },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  })
  if (res.status === 401) {
    window.location.href = '/auth/login?returnTo=' + encodeURIComponent('/' + window.location.hash)
    throw new ApiError(401, 'session expirée')
  }
  const data = await res.json().catch(() => null)
  if (!res.ok) {
    throw new ApiError(res.status, data?.error ?? `erreur ${res.status}`)
  }
  return data as T
}
