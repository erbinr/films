import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import { useAuth } from '@/auth/auth-context'
import { supabase } from '@/lib/supabase'
import { DEFAULT_PREFS, type HousePrefs } from '@/lib/prefs'
import { DEFAULT_COUNTRY, normalizeCountry, regionName } from '@/lib/regions'

const COUNTRY_KEY = 'films.country'
const PREFS_KEY = 'films.prefs'
const NOTIFY_KEY = 'films.notify'

export type NotifyPrefs = {
  arrivals: boolean
  departures: boolean
  cinemaWeek: boolean
  dailyPicks: boolean
  cinemaOptIn: boolean
}

export const DEFAULT_NOTIFY: NotifyPrefs = {
  arrivals: true,
  departures: true,
  cinemaWeek: true,
  dailyPicks: true,
  cinemaOptIn: false,
}

export type HouseholdState = {
  id: string
  joinCode: string | null
  /** Miembros con nombre y foto (requiere films_0012). Vacío si la base aún no lo tiene. */
  members: HouseholdMember[]
}

export type HouseholdMember = {
  userId: string
  name: string | null
  avatarUrl: string | null
  /** Deja que otro miembro marque vistas por esta persona. */
  canMark: boolean
}

export type RegionStatus = {
  country: string
  status: 'pending' | 'ready' | 'error'
  movies_done: number
  movies_total: number
  error: string | null
}

type PrefsValue = {
  country: string
  countryName: string
  prefs: HousePrefs
  notify: NotifyPrefs
  household: HouseholdState | null
  suggestedCountry: string | null
  regionStatus: RegionStatus | null
  providerNames: Record<string, string>
  setCountry: (country: string) => Promise<void>
  setPrefs: (patch: Partial<HousePrefs>) => Promise<void>
  setNotify: (patch: Partial<NotifyPrefs>) => Promise<void>
  useMyLocation: () => Promise<void>
  useSuggestedCountry: () => Promise<void>
  createHousehold: () => Promise<void>
  joinHousehold: (code: string) => Promise<void>
  leaveHousehold: () => Promise<void>
  setHouseholdCanMark: (value: boolean) => Promise<void>
  refreshRegion: () => Promise<void>
}

const PrefsContext = createContext<PrefsValue | null>(null)

type ProfileRow = {
  country: string | null
  hide_horror: boolean | null
  min_imdb: number | string | null
  min_rt: number | string | null
  household_id: string | null
  notify_arrivals: boolean | null
  notify_departures: boolean | null
  notify_cinema_week: boolean | null
  notify_daily_picks: boolean | null
  notify_cinema_opt_in: boolean | null
}

export function PrefsProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const [country, setCountryState] = useState(() => readStoredCountry())
  const [prefs, setPrefsState] = useState(() => readStoredPrefs())
  const [notify, setNotifyState] = useState(() => readStoredNotify())
  const [household, setHousehold] = useState<HouseholdState | null>(null)
  const [suggestedCountry, setSuggestedCountry] = useState<string | null>(null)
  const [regionStatus, setRegionStatus] = useState<RegionStatus | null>(null)
  const [providerNames, setProviderNames] = useState<Record<string, string>>({})

  useEffect(() => {
    void fetch('/api/geo')
      .then((response) => response.json())
      .then((body: { country?: string | null }) => {
        if (body.country) setSuggestedCountry(normalizeCountry(body.country, body.country))
      })
      .catch(() => undefined)
  }, [])

  useEffect(() => {
    void supabase
      .from('films_provider_names')
      .select('slug, name')
      .then(({ data }) => {
        if (!data) return
        setProviderNames(Object.fromEntries(data.map((row) => [row.slug, row.name])))
      })
  }, [])

  useEffect(() => {
    if (!user || user.demo) return
    let active = true
    void supabase
      .from('films_profiles')
      .select(
        'country, hide_horror, min_imdb, min_rt, household_id, notify_arrivals, notify_departures, notify_cinema_week, notify_daily_picks, notify_cinema_opt_in',
      )
      .eq('user_id', user.id)
      .maybeSingle()
      .then(async ({ data }) => {
        if (!active || !data) return
        applyProfile(data as ProfileRow, setCountryState, setPrefsState, setNotifyState)
        if (data.household_id) {
          const [{ data: house }, loaded] = await Promise.all([
            supabase.from('films_households').select('id, join_code').eq('id', data.household_id).maybeSingle(),
            loadMembers(data.household_id),
          ])
          const members = await syncIdentity(loaded, user.id, user.name, user.avatarUrl)
          if (active && house) setHousehold({ id: house.id, joinCode: house.join_code, members })
        } else if (active) setHousehold(null)
      })
    return () => {
      active = false
    }
  }, [user])

  const persistProfile = useCallback(
    async (patch: Record<string, unknown>) => {
      if (!user || user.demo) return
      const { error } = await supabase.from('films_profiles').upsert({ user_id: user.id, ...patch }, { onConflict: 'user_id' })
      if (error) throw error
    },
    [user],
  )

  const setCountry = useCallback(
    async (next: string) => {
      const code = normalizeCountry(next)
      setCountryState(code)
      store(COUNTRY_KEY, code)
      try {
        await persistProfile({ country: code })
      } catch {
        toast.error('No se pudo guardar el país en la cuenta.')
      }
    },
    [persistProfile],
  )

  const setPrefs = useCallback(
    async (patch: Partial<HousePrefs>) => {
      const next = { ...prefs, ...patch }
      setPrefsState(next)
      store(PREFS_KEY, JSON.stringify(next))
      try {
        await persistProfile({
          hide_horror: next.hideHorror,
          min_imdb: next.minImdb,
          min_rt: next.minRt,
        })
      } catch {
        toast.error('No se pudieron guardar las preferencias.')
      }
    },
    [persistProfile, prefs],
  )

  const setNotify = useCallback(
    async (patch: Partial<NotifyPrefs>) => {
      const next = { ...notify, ...patch }
      setNotifyState(next)
      store(NOTIFY_KEY, JSON.stringify(next))
      try {
        await persistProfile({
          notify_arrivals: next.arrivals,
          notify_departures: next.departures,
          notify_cinema_week: next.cinemaWeek,
          notify_daily_picks: next.dailyPicks,
          notify_cinema_opt_in: next.cinemaOptIn,
        })
      } catch {
        toast.error('No se pudieron guardar los avisos.')
      }
    },
    [notify, persistProfile],
  )

  const refreshRegion = useCallback(async () => {
    if (country === DEFAULT_COUNTRY) {
      setRegionStatus({ country, status: 'ready', movies_done: 0, movies_total: 0, error: null })
      return
    }
    try {
      const response = await fetch(`/api/region/${country}`)
      const body = (await response.json()) as RegionStatus & { error?: string }
      if (!response.ok) throw new Error(body.error || 'No se pudo preparar el país.')
      setRegionStatus(body)
      if (body.status === 'pending') {
        window.setTimeout(() => {
          void refreshRegion()
        }, 4000)
      }
    } catch (error) {
      setRegionStatus({
        country,
        status: 'error',
        movies_done: 0,
        movies_total: 0,
        error: error instanceof Error ? error.message : 'No se pudo preparar el país.',
      })
    }
  }, [country])

  useEffect(() => {
    void refreshRegion()
  }, [refreshRegion])

  const useSuggestedCountry = useCallback(async () => {
    if (suggestedCountry) await setCountry(suggestedCountry)
  }, [setCountry, suggestedCountry])

  const useMyLocation = useCallback(async () => {
    const fromGps = await countryFromGeolocation()
    if (fromGps) {
      await setCountry(fromGps)
      toast(`País: ${regionName(fromGps)}`)
      return
    }
    if (suggestedCountry) {
      await setCountry(suggestedCountry)
      toast(`Usamos la ubicación de la red: ${regionName(suggestedCountry)}`)
      return
    }
    toast.error('No se pudo leer la ubicación.')
  }, [setCountry, suggestedCountry])

  const createHousehold = useCallback(async () => {
    if (!user || user.demo) return
    const { data, error } = await supabase.rpc('films_create_household')
    if (error) {
      toast.error(error.message)
      return
    }
    const row = data as { household_id?: string; join_code?: string }
    if (row.household_id && row.join_code) {
      setHousehold({ id: row.household_id, joinCode: row.join_code, members: await loadMembers(row.household_id) })
      toast('Hogar creado. Comparte el código.')
    }
  }, [user])

  const joinHousehold = useCallback(
    async (code: string) => {
      if (!user || user.demo) return
      const { data, error } = await supabase.rpc('films_join_household', { code })
      if (error) {
        toast.error(error.message)
        return
      }
      const row = data as { household_id?: string; join_code?: string }
      if (row.household_id) {
        setHousehold({ id: row.household_id, joinCode: row.join_code ?? code, members: await loadMembers(row.household_id) })
        toast('Te has unido al hogar.')
      }
    },
    [user],
  )

  const leaveHousehold = useCallback(async () => {
    if (!user || user.demo) return
    const { error } = await supabase.rpc('films_leave_household')
    if (error) {
      toast.error(error.message)
      return
    }
    setHousehold(null)
    toast('Has salido del hogar.')
  }, [user])

  const setHouseholdCanMark = useCallback(
    async (value: boolean) => {
      if (!user || user.demo) return
      const previous = household
      setHousehold((current) =>
        current
          ? { ...current, members: current.members.map((member) => (member.userId === user.id ? { ...member, canMark: value } : member)) }
          : current,
      )
      try {
        await persistProfile({ household_can_mark: value })
      } catch {
        setHousehold(previous)
        toast.error('No se pudo guardar')
      }
    },
    [household, persistProfile, user],
  )

  const value = useMemo<PrefsValue>(
    () => ({
      country,
      countryName: regionName(country),
      prefs,
      notify,
      household,
      suggestedCountry,
      regionStatus,
      providerNames,
      setCountry,
      setPrefs,
      setNotify,
      useMyLocation,
      useSuggestedCountry,
      createHousehold,
      joinHousehold,
      leaveHousehold,
      setHouseholdCanMark,
      refreshRegion,
    }),
    [
      country,
      createHousehold,
      household,
      joinHousehold,
      leaveHousehold,
      notify,
      prefs,
      providerNames,
      refreshRegion,
      regionStatus,
      setCountry,
      setNotify,
      setPrefs,
      setHouseholdCanMark,
      suggestedCountry,
      useMyLocation,
      useSuggestedCountry,
    ],
  )
  return <PrefsContext.Provider value={value}>{children}</PrefsContext.Provider>
}

export function usePrefs(): PrefsValue {
  const value = useContext(PrefsContext)
  if (!value) throw new Error('usePrefs fuera de PrefsProvider')
  return value
}

function applyProfile(
  data: ProfileRow,
  setCountryState: (value: string) => void,
  setPrefsState: (value: HousePrefs) => void,
  setNotifyState: (value: NotifyPrefs) => void,
) {
  if (data.country) {
    const code = normalizeCountry(data.country)
    setCountryState(code)
    store(COUNTRY_KEY, code)
  }
  const nextPrefs: HousePrefs = {
    hideHorror: data.hide_horror ?? DEFAULT_PREFS.hideHorror,
    minImdb: data.min_imdb == null ? null : Number(data.min_imdb),
    minRt: data.min_rt == null ? null : Number(data.min_rt),
  }
  if (Number.isNaN(nextPrefs.minImdb)) nextPrefs.minImdb = null
  if (Number.isNaN(nextPrefs.minRt)) nextPrefs.minRt = null
  setPrefsState(nextPrefs)
  store(PREFS_KEY, JSON.stringify(nextPrefs))
  const nextNotify: NotifyPrefs = {
    arrivals: data.notify_arrivals ?? true,
    departures: data.notify_departures ?? true,
    cinemaWeek: data.notify_cinema_week ?? true,
    dailyPicks: data.notify_daily_picks ?? true,
    cinemaOptIn: data.notify_cinema_opt_in ?? false,
  }
  setNotifyState(nextNotify)
  store(NOTIFY_KEY, JSON.stringify(nextNotify))
}

function readStoredCountry(): string {
  return normalizeCountry(read(COUNTRY_KEY), DEFAULT_COUNTRY)
}

function readStoredPrefs(): HousePrefs {
  try {
    const raw = read(PREFS_KEY)
    if (!raw) return DEFAULT_PREFS
    const parsed = JSON.parse(raw) as Partial<HousePrefs>
    return {
      hideHorror: parsed.hideHorror ?? true,
      minImdb: typeof parsed.minImdb === 'number' ? parsed.minImdb : null,
      minRt: typeof parsed.minRt === 'number' ? parsed.minRt : null,
    }
  } catch {
    return DEFAULT_PREFS
  }
}

function readStoredNotify(): NotifyPrefs {
  try {
    const raw = read(NOTIFY_KEY)
    if (!raw) return DEFAULT_NOTIFY
    return { ...DEFAULT_NOTIFY, ...(JSON.parse(raw) as Partial<NotifyPrefs>) }
  } catch {
    return DEFAULT_NOTIFY
  }
}

function read(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function store(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {
    // private mode
  }
}

async function countryFromGeolocation(): Promise<string | null> {
  if (!navigator.geolocation) return null
  const position = await new Promise<GeolocationPosition | null>((resolve) => {
    navigator.geolocation.getCurrentPosition((value) => resolve(value), () => resolve(null), {
      enableHighAccuracy: false,
      timeout: 8000,
      maximumAge: 10 * 60 * 1000,
    })
  })
  if (!position) return null
  try {
    const url = new URL('https://nominatim.openstreetmap.org/reverse')
    url.searchParams.set('lat', String(position.coords.latitude))
    url.searchParams.set('lon', String(position.coords.longitude))
    url.searchParams.set('format', 'json')
    url.searchParams.set('zoom', '3')
    const response = await fetch(url)
    if (!response.ok) return null
    const body = (await response.json()) as { address?: { country_code?: string } }
    const code = body.address?.country_code?.toUpperCase()
    return code && /^[A-Z]{2}$/.test(code) ? code : null
  } catch {
    return null
  }
}

// Nombre y foto de cada miembro del hogar. Antes de la migración films_0012 la consulta falla: sin nombres.
async function loadMembers(householdId: string): Promise<HouseholdMember[]> {
  const { data, error } = await supabase
    .from('films_profiles')
    .select('user_id, display_name, avatar_url, household_can_mark')
    .eq('household_id', householdId)
  if (error || !data) return []
  return data.map((row) => ({
    userId: row.user_id as string,
    name: (row.display_name as string | null) ?? null,
    avatarUrl: (row.avatar_url as string | null) ?? null,
    canMark: row.household_can_mark !== false,
  }))
}

// Guarda el nombre (de pila) y la foto de Google en el perfil si han cambiado, para que el resto del hogar los vea.
async function syncIdentity(members: HouseholdMember[], userId: string, name: string, avatarUrl: string | null): Promise<HouseholdMember[]> {
  const self = members.find((member) => member.userId === userId)
  if (!self) return members
  const firstName = name.trim().split(/\s+/)[0] || null
  if (self.name === firstName && self.avatarUrl === avatarUrl) return members
  const { error } = await supabase.from('films_profiles').update({ display_name: firstName, avatar_url: avatarUrl }).eq('user_id', userId)
  if (error) return members
  return members.map((member) => (member.userId === userId ? { ...member, name: firstName, avatarUrl } : member))
}
