import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { setAnimations, useAnimations } from '@/lib/animations'
import { ACCENTS } from '@/lib/accents'
import { APP_VERSION, BUILD_DATE, BUILD_ID } from '@/lib/version'
import { regionName, sortedRegions } from '@/lib/regions'
import { useAccent } from '@/accent/accent-context'
import { useAuth } from '@/auth/auth-context'
import { usePrefs } from '@/prefs/prefs-context'
import { currentPushSubscription, pushSupported, subscribePush, unsubscribePush } from '@/lib/push-client'
import { authHeaders } from '@/lib/session'
import { AvailabilityAlerts } from '@/components/availability-alerts'
import { WatchReview } from '@/components/watch-review'
import { AiSettings } from '@/components/ai-settings'
import { isAiUser } from '@/lib/ai-sorteo'
import { todayInLisbon } from '@/lib/format'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { cn } from 'cn'

export function SettingsPage() {
  const { id, setAccent } = useAccent()
  const { user, signOut, exitDemo } = useAuth()
  const prefs = usePrefs()
  const animations = useAnimations()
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

  const householdNames = prefs.household?.members.map((member) => member.name ?? 'Sin nombre todavía') ?? []

  return (
    <div className="flex min-h-[70dvh] w-full flex-col gap-10 px-3 py-4 md:px-10 md:py-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="font-serif text-3xl font-semibold md:text-4xl">Perfil</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {user ? (user.demo ? 'Catálogo de ejemplo' : user.name) : 'Sin sesión: lo que elijas queda en este navegador.'}
          </p>
        </div>
        <AvailabilityAlerts />
      </div>

      {!user && (
        <Link to="/login?next=%2Fajustes" className="inline-flex h-12 w-fit items-center rounded-xl bg-[var(--accent)] px-5 font-semibold text-[var(--primary-foreground)]">
          Iniciar sesión con Google
        </Link>
      )}

      {logged && (
        <Group title="Hogar" note="Comparte el código para ver las listas del otro, juntar lo que quieren ver y marcar a la vez lo que ven juntos.">
          {prefs.household ? (
            <div className="space-y-1">
              <p className="py-2 text-sm">
                {householdNames.length > 1 ? householdNames.join(' y ') : 'Solo tú por ahora'}
                <span className="text-muted-foreground"> · código </span>
                <span className="font-semibold tracking-wider text-[var(--accent)]">{prefs.household.joinCode}</span>
              </p>
              {selfMember && (
                <Toggle
                  label="Marcar juntos lo que vemos juntos"
                  checked={selfMember.canMark}
                  onChange={(value) => void prefs.setHouseholdCanMark(value)}
                />
              )}
              <Button type="button" variant="outline" className="mt-3 h-11" onClick={() => void prefs.leaveHousehold()}>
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
                aria-label="Código del hogar"
                className="h-11 w-32 rounded-xl border border-border bg-transparent px-3 tracking-wider"
                maxLength={6}
              />
              <Button type="button" variant="outline" className="h-11" onClick={() => void prefs.joinHousehold(joinCode)}>
                Unirme
              </Button>
            </div>
          )}
        </Group>
      )}

      {logged && (
        <Group
          title={`Repasar vistas de ${todayInLisbon().slice(0, 4)}`}
          note="El recuento solo cuenta lo que está en el diario. Marca cuáles de tus vistas vieron este año, en casa o en el cine; se apuntan con un día al azar del año que puedes cambiar. Las que dejes en «No» no cuentan."
        >
          <WatchReview />
        </Group>
      )}

      {logged && user && isAiUser(user.id) && (
        <Group title="Sorteo con IA" note="En «¿Qué vemos?», la IA elige entre todas las candidatas y explica por qué. Solo pueden usarlo ustedes dos.">
          <AiSettings userId={user.id} />
        </Group>
      )}

      {logged && (
        <Group title="Avisos" note="En el iPhone funcionan cuando Films está en la pantalla de inicio. «Ya no está» llega cuando la oferta desaparece; no hay fecha de salida anticipada.">
          <Toggle label="Llega una de Para ver" checked={prefs.notify.arrivals} onChange={(value) => void prefs.setNotify({ arrivals: value })} />
          <Toggle label="Desaparece de una plataforma" checked={prefs.notify.departures} onChange={(value) => void prefs.setNotify({ departures: value })} />
          <Toggle label="Cartelera de Forum Madeira, los domingos" checked={prefs.notify.cinemaWeek} onChange={(value) => void prefs.setNotify({ cinemaWeek: value })} />
          {prefs.country !== 'PT' && (
            <Toggle
              label="Avisos del cine de Madeira aunque no esté en Portugal"
              checked={prefs.notify.cinemaOptIn}
              onChange={(value) => void prefs.setNotify({ cinemaOptIn: value })}
            />
          )}
          <Toggle label="Recomendadas, viernes y sábado" checked={prefs.notify.dailyPicks} onChange={(value) => void prefs.setNotify({ dailyPicks: value })} />
          {pushSupported() ? (
            <div className="flex flex-wrap gap-2 pt-3">
              <Button type="button" className="h-11" disabled={pushBusy} onClick={() => void togglePush()}>
                {pushOn ? 'Desactivar en este dispositivo' : 'Activar en este dispositivo'}
              </Button>
              <Button type="button" variant="outline" className="h-11" disabled={!pushOn || pushBusy} onClick={() => void testPush()}>
                Enviar uno de prueba
              </Button>
            </div>
          ) : (
            <p className="pt-3 text-sm text-muted-foreground">Este navegador no admite avisos. En iPhone, agrega Films a la pantalla de inicio.</p>
          )}
        </Group>
      )}

      <Group title="Gustos">
        <Toggle label="Ocultar terror" checked={prefs.prefs.hideHorror} onChange={(value) => void prefs.setPrefs({ hideHorror: value })} />
        <SelectRow
          label="IMDb mínimo"
          value={prefs.prefs.minImdb == null ? '' : String(prefs.prefs.minImdb)}
          onChange={(value) => void prefs.setPrefs({ minImdb: value ? Number(value) : null })}
          options={[
            ['', 'Sin mínimo'],
            ['7', '7+'],
            ['7.5', '7,5+'],
            ['8', '8+'],
          ]}
        />
        <SelectRow
          label="Rotten Tomatoes mínimo"
          value={prefs.prefs.minRt == null ? '' : String(prefs.prefs.minRt)}
          onChange={(value) => void prefs.setPrefs({ minRt: value ? Number(value) : null })}
          options={[
            ['', 'Sin mínimo'],
            ['75', '75+'],
            ['80', '80+'],
            ['90', '90+'],
          ]}
        />
      </Group>

      <Group
        title="País"
        note="La disponibilidad y el catálogo se filtran por este país. Las sugerencias del día salen de lo que ven Erbin y Vane; si en tu país no están, no aparecen. El cine NOS es solo de Portugal."
      >
        <SelectRow
          label="País de visionado"
          value={prefs.country}
          onChange={(value) => void prefs.setCountry(value)}
          options={sortedRegions().map((region) => [region.code, `${region.name} (${region.code})`])}
        />
        <div className="flex flex-wrap gap-2 pt-3">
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
          <p className="pt-2 text-sm text-muted-foreground">
            Preparando el catálogo en {prefs.countryName}… {prefs.regionStatus.movies_done}/{prefs.regionStatus.movies_total}
          </p>
        )}
        {prefs.regionStatus?.status === 'error' && (
          <p className="pt-2 text-sm text-destructive">
            {prefs.regionStatus.error}{' '}
            <button type="button" className="underline" onClick={() => void prefs.refreshRegion()}>
              Reintentar
            </button>
          </p>
        )}
      </Group>

      <Group title="Color">
        <ul className="grid grid-cols-4 gap-3 pt-1 sm:grid-cols-8">
          {ACCENTS.map((accent) => (
            <li key={accent.id} className="flex flex-col items-center gap-1.5">
              <button
                type="button"
                aria-pressed={id === accent.id}
                aria-label={accent.label}
                onClick={() => void setAccent(accent.id)}
                className={cn(
                  'size-11 rounded-full ring-offset-2 ring-offset-[var(--sala)]',
                  id === accent.id ? 'ring-2 ring-[var(--cream)]' : '',
                )}
                style={{ background: accent.value }}
              />
              <span className="text-[11px] text-muted-foreground">{accent.label}</span>
            </li>
          ))}
        </ul>
      </Group>

      <Group title="Animaciones" note="Santa pasa del 24 de noviembre al 5 de enero, y los fuegos artificiales del 26 al 31 de diciembre en su lugar. Se guarda en este navegador.">
        <Toggle label="Santa en trineo" checked={animations.santa} onChange={(value) => setAnimations({ santa: value })} />
        <Toggle label="Fuegos artificiales" checked={animations.fireworks} onChange={(value) => setAnimations({ fireworks: value })} />
      </Group>

      <div className="mt-auto flex flex-col gap-4 pt-4">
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

function Group({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section className="max-w-xl">
      <h2 className="font-serif text-xl font-semibold">{title}</h2>
      {note && <p className="mt-1 text-xs text-muted-foreground">{note}</p>}
      <div className="mt-2">{children}</div>
    </section>
  )
}

function SelectRow({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: string
  options: string[][]
  onChange: (value: string) => void
}) {
  return (
    <label className="flex min-h-12 items-center justify-between gap-3 border-b border-border/60 text-sm">
      <span>{label}</span>
      <select
        className="h-9 max-w-[55%] rounded-lg bg-[var(--butaca)] px-2 text-sm text-[var(--cream)]"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        {options.map(([optionValue, optionLabel]) => (
          <option key={optionValue} value={optionValue}>
            {optionLabel}
          </option>
        ))}
      </select>
    </label>
  )
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (value: boolean) => void }) {
  return (
    <div className="flex min-h-12 items-center justify-between gap-3 border-b border-border/60 text-sm">
      <span>{label}</span>
      <Switch checked={checked} onChange={onChange} label={label} />
    </div>
  )
}
