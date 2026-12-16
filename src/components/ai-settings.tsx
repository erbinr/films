import { useEffect, useState } from 'react'
import { AiSpendTable } from '@/components/ai-spend'
import { Segmented } from '@/components/ui/segmented'
import { fetchAiStatus } from '@/lib/ai-client'
import { AI_PROVIDER_LABEL, AI_PROVIDERS, type AiProvider, type AiStatus } from '@/lib/ai-sorteo'
import { supabase } from '@/lib/supabase'

// Perfil (solo Erbin y Vane): proveedor del sorteo con IA y gasto compartido.
export function AiSettings({ userId }: { userId: string }) {
  const [status, setStatus] = useState<AiStatus | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    let active = true
    fetchAiStatus()
      .then((value) => active && setStatus(value))
      .catch((reason: unknown) => active && setError(reason instanceof Error ? reason.message : 'No se pudo leer el estado.'))
    return () => {
      active = false
    }
  }, [])

  async function choose(provider: AiProvider) {
    if (!status || saving || !status.available[provider]) return
    const previous = status
    setSaving(true)
    setStatus({ ...status, preferred: provider, active: provider })
    const { error: saveError } = await supabase.from('films_profiles').upsert({ user_id: userId, ai_provider: provider }, { onConflict: 'user_id' })
    setSaving(false)
    if (saveError) {
      setStatus(previous)
      setError('No se pudo guardar el proveedor.')
    }
  }

  if (error && !status) return <p className="py-2 text-sm text-muted-foreground">{error}</p>
  if (!status) return <p className="py-2 text-sm text-muted-foreground">Cargando…</p>
  const none = !status.available.gemini && !status.available.claude
  return (
    <div className="space-y-4">
      <div>
        <p className="mb-2 text-sm text-muted-foreground">Proveedor</p>
        <Segmented
          label="Proveedor de IA"
          value={status.active ?? status.preferred ?? 'gemini'}
          onChange={(value) => void choose(value)}
          options={AI_PROVIDERS.map((provider) => ({
            value: provider,
            label: status.available[provider] ? AI_PROVIDER_LABEL[provider] : `${AI_PROVIDER_LABEL[provider]} (sin clave)`,
            disabled: !status.available[provider],
          }))}
        />
        {none && <p className="mt-2 text-xs text-muted-foreground">Ningún proveedor tiene clave en el servidor: el sorteo usa el azar.</p>}
        {error && <p className="mt-2 text-xs text-[var(--accent)]">{error}</p>}
      </div>
      <AiSpendTable spend={status.spend} />
      <p className="text-xs text-muted-foreground">Gasto de los dos juntos, en dólares, calculado con los tokens de cada llamada.</p>
    </div>
  )
}
