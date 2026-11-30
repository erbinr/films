import { supabase } from '@/lib/supabase'

export async function accessToken(): Promise<string | null> {
  const { data } = await supabase.auth.getSession()
  return data.session?.access_token ?? null
}

export async function authHeaders(): Promise<HeadersInit> {
  const token = await accessToken()
  return token ? { Authorization: `Bearer ${token}` } : {}
}
