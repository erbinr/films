import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ACCENTS } from '@/lib/accents'
import { APP_VERSION, BUILD_DATE, BUILD_ID } from '@/lib/version'
import { regionName, sortedRegions } from '@/lib/regions'
import { useAccent } from '@/accent/accent-context'
import { useAuth } from '@/auth/auth-context'
import { usePrefs } from '@/prefs/prefs-context'
import { currentPushSubscription, pushSupported, subscribePush, unsubscribePush } from '@/lib/push-client'
import { authHeaders } from '@/lib/session'
import { Button } from '@/components/ui/button'
import { cn } from 'cn'

export function SettingsPage() {
  const { id, setAccent } = useAccent()
  const { user, signOut, exitDemo } = useAuth()
  const prefs = usePrefs()
  const selfMember = prefs.household?.members.find((member) => member.userId === user?.id) ?? null
  const navigate = useNavigate()
  const [joinCode, setJoinCode] = useState('')
  const [pushOn, setPushOn] = useState<boolean | null>(null)
  const [pushBusy, setPushBusy] = useState(false)
  const logged = Boolean(user && !user.demo)

  useEffect(() => {
    void currentPushSubscription().then((subscription) => setPushOn(Boolean(subscription)))
  }, [])

  async function leave() {
    if (user?.demo) exitDemo()
    else await signOut()
    navigate('/', { replace: true })
  }

  async function togglePush() {
    if (!user || user.demo) return
    setPushBusy(true)
    try {
      if (pushOn) {
        await unsubscribePush(user.id)
        setPushOn(false)
      } else {
        await subscribePush(user.id)
        setPushOn(true)
      }
    } catch (error) {
      alert(error instanceof Error ? error.message : 'No se pudieron configurar los avisos.')
    } finally {
      setPushBusy(false)
    }
  }

  async function testPush() {
    if (!user || user.demo) return
    const response = await fetch('/api/notifications/test', { method: 'POST', headers: await authHeaders() })
    const body = (await response.json()) as { error?: string }
    if (!response.ok) alert(body.error || 'No se pudo enviar el aviso de prueba.')
  }

  return (
    <div className="flex min-h-[70dvh] w-full flex-col gap-10 px-3 py-4 md:px-10 md:py-6">
      <div>
        <h1 className="font-serif text-4xl">Perfil</h1>
        <p className="mt-2 max-w-lg text-muted-foreground">
          País, gustos de la casa y avisos. Lo de la cuenta se guarda para ti; sin sesión, queda en este navegador.
        </p>
      </div>

      <section className="max-w-xl space-y-3">
        <h2 className="font-serif text-2xl">País</h2>
        <p className="text-sm text-muted-foreground">
          La disponibilidad y el catálogo se filtran por este país. Las sugerencias del día siguen saliendo de lo que ven Erbin y Vane;
          si en tu país no están, no te aparecen. Cinema NOS es solo Portugal.
        </p>
        <label className="flex flex-col gap-1 text-sm">
          País de visionado
          <select
            className="h-11 rounded-lg border border-border bg-card px-3"
            value={prefs.country}
            onChange={(event) => void prefs.setCountry(event.target.value)}
          >
            {sortedRegions().map((region) => (
              <option key={region.code} value={region.code}>
                {region.name} ({region.code})
              </option>
            ))}
          </select>
        </label>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" className="h-11" onClick={() => void prefs.useMyLocation()}>
            Usar mi ubicación
          </Button>
          {prefs.suggestedCountry && prefs.suggestedCountry !== prefs.country && (
            <Button type="button" variant="outline" className="h-11" onClick={() => void prefs.useSuggestedCountry()}>
              Usar {regionName(prefs.suggestedCountry)} (red)
            </Button>
          )}
        </div>
        {prefs.regionStatus?.status === 'pending' && (
          <p className="text-sm text-muted-foreground">
            Preparando catálogo en {prefs.countryName}… {prefs.regionStatus.movies_done}/{prefs.regionStatus.movies_total}
          </p>
        )}
        {prefs.regionStatus?.status === 'error' && (
          <p className="text-sm text-destructive">
            {prefs.regionStatus.error}{' '}
            <button type="button" className="underline" onClick={() => void prefs.refreshRegion()}>
              Reintentar
            </button>
          </p>
        )}
      </section>

      <section className="max-w-xl space-y-3">
        <h2 className="font-serif text-2xl">Gustos de la casa</h2>
        <label className="flex items-center gap-3 text-sm">
          <input
            type="checkbox"
            checked={prefs.prefs.hideHorror}
            onChange={(event) => void prefs.setPrefs({ hideHorror: event.target.checked })}
          />
          Ocultar terror en el catálogo, las sugerencias y el sorteo
        </label>
        <label className="flex flex-col gap-1 text-sm">
          IMDb mínimo (opcional)
          <select
            className="h-11 rounded-lg border border-border bg-card px-3"
            value={prefs.prefs.minImdb ?? ''}
            onChange={(event) => void prefs.setPrefs({ minImdb: event.target.value ? Number(event.target.value) : null })}
          >
            <option value="">Sin mínimo</option>
            <option value="7">7+</option>
            <option value="7.5">7,5+</option>
            <option value="8">8+</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Rotten Tomatoes mínimo (opcional)
          <select
            className="h-11 rounded-lg border border-border bg-card px-3"
            value={prefs.prefs.minRt ?? ''}
            onChange={(event) => void prefs.setPrefs({ minRt: event.target.value ? Number(event.target.value) : null })}
          >
            <option value="">Sin mínimo</option>
            <option value="75">75+</option>
            <option value="80">80+</option>
            <option value="90">90+</option>
          </select>
        </label>
      </section>

      {logged && (
        <section className="max-w-xl space-y-3">
          <h2 className="font-serif text-2xl">Hogar</h2>
          <p className="text-sm text-muted-foreground">
            Comparte un código para ver las listas del otro, juntar lo que queréis ver y marcar a la vez lo que veis juntos.
          </p>
          {prefs.household ? (
            <div className="space-y-2">
              <p className="text-sm">
                Código: <span className="font-mono text-lg text-[var(--accent)]">{prefs.household.joinCode}</span>
              </p>
              {prefs.household.members.length > 1 && (
                <p className="text-sm text-muted-foreground">
                  En el hogar: {prefs.household.members.map((member) => member.name ?? 'sin nombre').join(', ')}
                </p>
              )}
              {selfMember && (
                <label className="flex min-h-11 items-center gap-3 text-sm">
                  <input
                    type="checkbox"
                    className="size-5 accent-[var(--accent)]"
                    checked={selfMember.canMark}
                    onChange={(event) => void prefs.setHouseholdCanMark(event.target.checked)}
                  />
                  Dejar que el hogar marque como vistas las películas que vemos juntos
                </label>
              )}
              <Button type="button" variant="outline" className="h-11" onClick={() => void prefs.leaveHousehold()}>
                Salir del hogar
              </Button>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button type="button" className="h-11" onClick={() => void prefs.createHousehold()}>
                Crear hogar
              </Button>
              <input
                value={joinCode}
                onChange={(event) => setJoinCode(event.target.value.toUpperCase())}
                placeholder="Código"
                className="h-11 w-32 rounded-lg border border-border bg-card px-3 font-mono"
                maxLength={6}
              />
              <Button type="button" variant="outline" className="h-11" onClick={() => void prefs.joinHousehold(joinCode)}>
                Unirme
              </Button>
            </div>
          )}
        </section>
      )}

      {logged && (
        <section className="max-w-xl space-y-3">
          <h2 className="font-serif text-2xl">Avisos</h2>
          <p className="text-sm text-muted-foreground">
            En el iPhone funcionan cuando Films está en la pantalla de inicio. No hay fecha de salida anticipada: el aviso «Ya no está»
            llega cuando la oferta desaparece.
          </p>
          {pushSupported() ? (
            <div className="flex flex-wrap gap-2">
              <Button type="button" className="h-11" disabled={pushBusy} onClick={() => void togglePush()}>
                {pushOn ? 'Cancelar avisos en este dispositivo' : 'Activar avisos en este dispositivo'}
              </Button>
              <Button type="button" variant="outline" className="h-11" disabled={!pushOn || pushBusy} onClick={() => void testPush()}>
                Enviar aviso de prueba
              </Button>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">Este navegador no admite avisos push. En iPhone, añade Films a la pantalla de inicio.</p>
          )}
          <Toggle label="Llegó (una de Para ver está en un proveedor)" checked={prefs.notify.arrivals} onChange={(value) => void prefs.setNotify({ arrivals: value })} />
          <Toggle label="Ya no está (desapareció de un proveedor)" checked={prefs.notify.departures} onChange={(value) => void prefs.setNotify({ departures: value })} />
          <Toggle
            label="Domingo: cartel de Forum Madeira (solo Portugal, o si lo pides abajo)"
            checked={prefs.notify.cinemaWeek}
            onChange={(value) => void prefs.setNotify({ cinemaWeek: value })}
          />
          {prefs.country !== 'PT' && (
            <Toggle
              label="Quiero los avisos del cinema de Madeira aunque no esté en Portugal"
              checked={prefs.notify.cinemaOptIn}
              onChange={(value) => void prefs.setNotify({ cinemaOptIn: value })}
            />
          )}
          <Toggle
            label="Viernes y sábado: películas recomendadas hoy (si están en tu país)"
            checked={prefs.notify.dailyPicks}
            onChange={(value) => void prefs.setNotify({ dailyPicks: value })}
          />
        </section>
      )}

      <section>
        <h2 className="font-serif text-2xl">Color</h2>
        <ul className="mt-4 grid max-w-xl grid-cols-2 gap-3 sm:grid-cols-4">
          {ACCENTS.map((accent) => (
            <li key={accent.id}>
              <button
                type="button"
                aria-pressed={id === accent.id}
                onClick={() => void setAccent(accent.id)}
                className={cn(
                  'flex min-h-16 w-full items-center gap-3 rounded-xl border px-3 text-left',
                  id === accent.id ? 'border-[var(--accent)]' : 'border-border',
                )}
              >
                <span className="size-7 rounded-full" style={{ background: accent.value }} />
                <span className="text-sm">{accent.label}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>

      <p>
        <Link to="/recuento" className="text-[var(--gold)]">
          Ver el recuento del año
        </Link>
      </p>

      <div className="mt-auto flex flex-col gap-4 pt-8">
        {user && (
          <Button type="button" variant="outline" className="h-11 w-fit" onClick={() => void leave()}>
            Cerrar sesión
          </Button>
        )}
        <p className="text-xs text-muted-foreground">
          Films {APP_VERSION} · {BUILD_ID} · {BUILD_DATE}
        </p>
      </div>
    </div>
  )
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (value: boolean) => void }) {
  return (
    <label className="flex items-start gap-3 text-sm">
      <input type="checkbox" className="mt-1" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      <span>{label}</span>
    </label>
  )
}
