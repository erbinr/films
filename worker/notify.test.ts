import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { providerToken } from './apns'
import { sendTestNotification } from './notify'

const DB = { SUPABASE_URL: 'https://db.test', SUPABASE_SERVICE_ROLE_KEY: 'x' }
let pair: CryptoKeyPair
let apns: { APNS_KEY_ID: string; APNS_TEAM_ID: string; APNS_PRIVATE_KEY: string }

beforeAll(async () => {
  pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair
  const der = Buffer.from(await crypto.subtle.exportKey('pkcs8', pair.privateKey)).toString('base64')
  apns = { APNS_KEY_ID: 'KEY', APNS_TEAM_ID: 'TEAM', APNS_PRIVATE_KEY: `-----BEGIN PRIVATE KEY-----\n${der}\n-----END PRIVATE KEY-----\n` }
})

afterEach(() => vi.unstubAllGlobals())

/** Base con un iPhone de `yo`; `apple` decide qué contesta Apple. */
function stubNetwork(apple: () => Response, devices: () => Response = () => Response.json([{ id: 'd1', user_id: 'yo', token: 'abc' }])) {
  const calls: Array<{ url: string; init: RequestInit }> = []
  vi.stubGlobal('fetch', async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = String(input instanceof Request ? input.url : input)
    calls.push({ url, init })
    if (url.includes('api.push.apple.com')) return apple()
    if (url.includes('films_apns_devices') && init.method === 'GET') return devices()
    return Response.json([])
  })
  return calls
}

describe('avisos de iOS', () => {
  it('firma la credencial con ES256 y la reutiliza', async () => {
    const jwt = await providerToken(apns, 1_800_000_000_000)
    const [header, claims, signature] = jwt.split('.')
    expect(JSON.parse(Buffer.from(header!, 'base64url').toString())).toEqual({ alg: 'ES256', kid: 'KEY' })
    expect(JSON.parse(Buffer.from(claims!, 'base64url').toString())).toEqual({ iss: 'TEAM', iat: 1_800_000_000 })
    const valid = await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' }, pair.publicKey, Buffer.from(signature!, 'base64url'), new TextEncoder().encode(`${header}.${claims}`),
    )
    expect(valid).toBe(true)
    expect(await providerToken(apns, 1_800_000_000_000 + 60_000)).toBe(jwt)
    expect(await providerToken(apns, 1_800_000_000_000 + 50 * 60_000)).not.toBe(jwt)
  })

  it('envía el aviso al iPhone sin necesitar Web Push', async () => {
    const calls = stubNetwork(() => new Response(null, { status: 200 }))
    expect(await sendTestNotification({ ...DB, ...apns }, 'yo')).toEqual({ sent: 1 })
    const push = calls.find((call) => call.url === 'https://api.push.apple.com/3/device/abc')!
    expect(JSON.parse(String(push.init.body))).toMatchObject({ aps: { alert: { title: 'Films te avisa' } }, url: '/ajustes' })
    expect(calls.some((call) => call.url.includes('films_push_subscriptions'))).toBe(false)
  })

  it('borra el dispositivo que Apple da de baja', async () => {
    const calls = stubNetwork(() => Response.json({ reason: 'Unregistered' }, { status: 410 }))
    expect(await sendTestNotification({ ...DB, ...apns }, 'yo')).toEqual({ sent: 0 })
    expect(calls.some((call) => call.init.method === 'DELETE' && call.url.includes('films_apns_devices?id=in.(d1)'))).toBe(true)
  })

  it('sin la tabla o sin claves lo dice y no se rompe', async () => {
    stubNetwork(() => new Response(null), () => Response.json({ message: 'no existe' }, { status: 404 }))
    await expect(sendTestNotification({ ...DB, ...apns }, 'yo')).rejects.toThrow('no está suscrito')
    await expect(sendTestNotification(DB, 'yo')).rejects.toThrow('Faltan las claves')
  })
})
