import { supabase } from '@/lib/supabase'

export async function loadVapidPublicKey(): Promise<string | null> {
  try {
    const response = await fetch('/api/config')
    if (!response.ok) return null
    const body = (await response.json()) as { vapidPublicKey?: string | null }
    return body.vapidPublicKey ?? null
  } catch {
    return null
  }
}

export function pushSupported(): boolean {
  return typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
}

export async function currentPushSubscription(): Promise<PushSubscription | null> {
  if (!pushSupported()) return null
  const registration = await navigator.serviceWorker.ready
  return registration.pushManager.getSubscription()
}

export async function subscribePush(userId: string): Promise<PushSubscription> {
  if (!pushSupported()) throw new Error('Este navegador no admite avisos.')
  const key = await loadVapidPublicKey()
  if (!key) throw new Error('Falta la clave pública de avisos. Prueba más tarde.')
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') throw new Error('Hay que permitir los avisos en el sistema.')
  const registration = await navigator.serviceWorker.ready
  const subscription = await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToUint8Array(key) as BufferSource,
  })
  const json = subscription.toJSON()
  if (!json.endpoint || !json.keys?.p256dh || !json.keys.auth) throw new Error('No se pudo crear la suscripción.')
  const { error } = await supabase.from('films_push_subscriptions').upsert(
    {
      user_id: userId,
      endpoint: json.endpoint,
      p256dh: json.keys.p256dh,
      auth: json.keys.auth,
      user_agent: navigator.userAgent,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'endpoint' },
  )
  if (error) throw new Error('No se pudo guardar la suscripción.')
  return subscription
}

export async function unsubscribePush(userId: string): Promise<void> {
  const subscription = await currentPushSubscription()
  if (subscription) {
    await supabase.from('films_push_subscriptions').delete().eq('user_id', userId).eq('endpoint', subscription.endpoint)
    await subscription.unsubscribe()
  }
}

function urlBase64ToUint8Array(value: string): Uint8Array {
  const padding = '='.repeat((4 - (value.length % 4)) % 4)
  const base64 = (value + padding).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(base64)
  const output = new Uint8Array(raw.length)
  for (let index = 0; index < raw.length; index += 1) output[index] = raw.charCodeAt(index)
  return output
}
