import type { PushPayload } from './push'

// Avisos de la app de iOS, directos al servicio de Apple (APNs) con una clave .p8 de la cuenta de desarrollador.
export type ApnsEnv = {
  APNS_KEY_ID?: string
  APNS_TEAM_ID?: string
  /** Contenido del archivo .p8, con o sin las líneas BEGIN/END. */
  APNS_PRIVATE_KEY?: string
}

export type ApnsDevice = { id: string; user_id: string; token: string }

const TOPIC = 'com.erbinr.films'
/** Apple acepta cada credencial durante una hora y rechaza renovarla más de una vez cada 20 minutos. */
const TOKEN_TTL_MS = 45 * 60 * 1000

let cached: { key: string; jwt: string; at: number } | null = null

export function apnsReady(env: ApnsEnv): boolean {
  return Boolean(env.APNS_KEY_ID && env.APNS_TEAM_ID && env.APNS_PRIVATE_KEY)
}

export async function sendApns(env: ApnsEnv, device: ApnsDevice, payload: PushPayload): Promise<'ok' | 'gone' | 'error'> {
  if (!apnsReady(env)) return 'error'
  try {
    const response = await fetch(`https://api.push.apple.com/3/device/${device.token}`, {
      method: 'POST',
      headers: {
        authorization: `bearer ${await providerToken(env, Date.now())}`,
        'apns-topic': TOPIC,
        'apns-push-type': 'alert',
        'apns-expiration': String(Math.floor(Date.now() / 1000) + 24 * 60 * 60),
        ...(payload.tag ? { 'apns-collapse-id': payload.tag.slice(0, 64) } : {}),
      },
      body: JSON.stringify({ aps: { alert: { title: payload.title, body: payload.body }, sound: 'default' }, url: payload.url ?? '/' }),
    })
    if (response.ok) return 'ok'
    const reason = ((await response.json().catch(() => ({}))) as { reason?: string }).reason ?? ''
    if (response.status === 410 || reason === 'BadDeviceToken' || reason === 'DeviceTokenNotForTopic') return 'gone'
    console.error(JSON.stringify({ message: 'apns failed', status: response.status, reason }))
    return 'error'
  } catch (error) {
    console.error(JSON.stringify({ message: 'apns error', error: error instanceof Error ? error.message : 'unknown' }))
    return 'error'
  }
}

export async function providerToken(env: ApnsEnv, now: number): Promise<string> {
  const id = `${env.APNS_TEAM_ID}:${env.APNS_KEY_ID}`
  if (cached?.key === id && now - cached.at < TOKEN_TTL_MS) return cached.jwt
  const pem = (env.APNS_PRIVATE_KEY ?? '').replace(/-----[A-Z ]+-----|\\n|\s/g, '')
  const key = await crypto.subtle.importKey(
    'pkcs8',
    Uint8Array.from(atob(pem), (char) => char.charCodeAt(0)),
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  )
  const unsigned = `${encode({ alg: 'ES256', kid: env.APNS_KEY_ID })}.${encode({ iss: env.APNS_TEAM_ID, iat: Math.floor(now / 1000) })}`
  const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(unsigned))
  const jwt = `${unsigned}.${base64url(String.fromCharCode(...new Uint8Array(signature)))}`
  cached = { key: id, jwt, at: now }
  return jwt
}

const encode = (value: unknown) => base64url(JSON.stringify(value))
const base64url = (value: string) => btoa(value).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
