import { readBearer } from './auth'

export type AuthedUser = { id: string; email: string | null }

export function readUserBearer(header: string | null): string | null {
  if (!header) return null
  const match = /^Bearer\s+(\S+)$/i.exec(header.trim())
  const token = match?.[1]
  if (!token || token.length > 8192) return null
  return token
}

export async function authorizeUser(
  request: Request,
  env: { SUPABASE_URL: string; SUPABASE_SERVICE_ROLE_KEY: string },
): Promise<AuthedUser | Response> {
  const token = readUserBearer(request.headers.get('Authorization')) ?? readBearer(request.headers.get('Authorization'))
  if (!token) return jsonError('Hay que iniciar sesión.', 401)
  const response = await fetch(`${env.SUPABASE_URL}/auth/v1/user`, {
    headers: {
      Authorization: `Bearer ${token}`,
      apikey: env.SUPABASE_SERVICE_ROLE_KEY,
    },
  })
  if (!response.ok) return jsonError('Hay que iniciar sesión.', 401)
  const body = (await response.json()) as { id?: string; email?: string }
  if (!body.id) return jsonError('Hay que iniciar sesión.', 401)
  return { id: body.id, email: body.email ?? null }
}

export function jsonError(message: string, status: number): Response {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}
