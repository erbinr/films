import { buildPushPayload } from '@block65/webcrypto-web-push'

export type PushEnv = {
  VAPID_PUBLIC_KEY?: string
  VAPID_PRIVATE_KEY?: string
  VAPID_SUBJECT?: string
}

export type StoredSubscription = {
  id: string
  user_id: string
  endpoint: string
  p256dh: string
  auth: string
}

export type PushPayload = {
  title: string
  body: string
  url?: string
  tag?: string
}

export function vapidReady(env: PushEnv): boolean {
  return Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY)
}

export async function sendWebPush(
  env: PushEnv,
  subscription: StoredSubscription,
  payload: PushPayload,
): Promise<'ok' | 'gone' | 'error'> {
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) return 'error'
  const request = await buildPushPayload(
    {
      data: JSON.stringify(payload),
      options: { ttl: 60 * 60 * 24, urgency: 'normal', topic: payload.tag },
    },
    {
      endpoint: subscription.endpoint,
      expirationTime: null,
      keys: { p256dh: subscription.p256dh, auth: subscription.auth },
    },
    {
      subject: env.VAPID_SUBJECT || 'https://films.erbinr.com',
      publicKey: env.VAPID_PUBLIC_KEY,
      privateKey: env.VAPID_PRIVATE_KEY,
    },
  )
  try {
    const response = await fetch(subscription.endpoint, request)
    if (response.status === 201 || response.status === 200 || response.status === 202) return 'ok'
    if (response.status === 404 || response.status === 410) return 'gone'
    console.error(JSON.stringify({ message: 'web push failed', status: response.status }))
    return 'error'
  } catch (error) {
    console.error(JSON.stringify({ message: 'web push error', error: error instanceof Error ? error.message : 'unknown' }))
    return 'error'
  }
}
