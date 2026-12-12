import { lazy, Suspense, useEffect, useRef } from 'react'
import { BrowserRouter, Navigate, Outlet, Route, Routes, useNavigate, useSearchParams } from 'react-router-dom'
import { AccentProvider } from '@/accent/accent-context'
import { AuthProvider, useAuth } from '@/auth/auth-context'
import { CatalogProvider } from '@/catalog/catalog-context'
import { AppUpdates } from '@/components/app-updates'
import { ScrollManager } from '@/components/scroll-manager'
import { Shell } from '@/components/shell'
import { Toaster } from '@/components/ui/sonner'
import { PrefsProvider } from '@/prefs/prefs-context'
import { PageState } from '@/components/page-state'

const HomePage = lazy(() => import('@/pages/home').then((module) => ({ default: module.HomePage })))
const CatalogPage = lazy(() => import('@/pages/catalog').then((module) => ({ default: module.CatalogPage })))
const CinemaPage = lazy(() => import('@/pages/cinema').then((module) => ({ default: module.CinemaPage })))
const LibraryPage = lazy(() => import('@/pages/library').then((module) => ({ default: module.LibraryPage })))
const ListsPage = lazy(() => import('@/pages/lists').then((module) => ({ default: module.ListsPage })))
const ListDetailPage = lazy(() => import('@/pages/lists').then((module) => ({ default: module.ListDetailPage })))
const MoviePage = lazy(() => import('@/pages/movie').then((module) => ({ default: module.MoviePage })))
const PersonPage = lazy(() => import('@/pages/person').then((module) => ({ default: module.PersonPage })))
const SettingsPage = lazy(() => import('@/pages/settings').then((module) => ({ default: module.SettingsPage })))
const RecuentoPage = lazy(() => import('@/pages/recuento').then((module) => ({ default: module.RecuentoPage })))
const LoginPage = lazy(() => import('@/pages/login').then((module) => ({ default: module.LoginPage })))

export default function App() {
  return (
    <AuthProvider>
      <AccentProvider>
        <PrefsProvider>
          <BrowserRouter>
            <ScrollManager />
            <DemoQuery />
            <ResumeNext />
            <Suspense fallback={<PageState title="Cargando…" />}>
              <Routes>
                <Route path="/login" element={<LoginPage />} />
                <Route element={<BrowseLayout />}>
                  <Route element={<Shell />}>
                    <Route index element={<HomePage />} />
                    <Route path="catalogo" element={<CatalogPage />} />
                    <Route path="cinema" element={<CinemaPage />} />
                    <Route path="pelicula/:id" element={<MoviePage />} />
                    <Route path="persona/:id" element={<PersonPage />} />
                    <Route path="vistas" element={<LibraryPage status="watched" />} />
                    <Route path="para-ver" element={<LibraryPage status="watchlist" />} />
                    <Route path="listas" element={<ListsPage />} />
                    <Route path="listas/:id" element={<ListDetailPage />} />
                    <Route path="ajustes" element={<SettingsPage />} />
                    <Route path="recuento" element={<RecuentoPage />} />
                    <Route path="*" element={<Navigate to="/" replace />} />
                  </Route>
                </Route>
              </Routes>
            </Suspense>
            <Toaster />
            <AppUpdates />
          </BrowserRouter>
        </PrefsProvider>
      </AccentProvider>
    </AuthProvider>
  )
}

function BrowseLayout() {
  const { user } = useAuth()
  // Una cuenta nueva (o la demo) empieza con su propio catálogo y su propia caché, sin restos de la anterior.
  const session = user ? `${user.id}:${user.demo ? 'demo' : 'live'}` : 'anon'
  return (
    <CatalogProvider key={session}>
      <Outlet />
    </CatalogProvider>
  )
}

function DemoQuery() {
  const [params, setParams] = useSearchParams()
  const { enterDemo } = useAuth()
  useEffect(() => {
    if (params.get('demo') !== '1') return
    enterDemo()
    const next = new URLSearchParams(params)
    next.delete('demo')
    setParams(next, { replace: true })
  }, [enterDemo, params, setParams])
  return null
}

function ResumeNext() {
  const { user, ready } = useAuth()
  const navigate = useNavigate()
  const done = useRef(false)
  useEffect(() => {
    if (!ready || !user || user.demo || done.current) return
    const next = sessionStorage.getItem('films.next')
    if (!next || !next.startsWith('/') || next.startsWith('//')) return
    done.current = true
    sessionStorage.removeItem('films.next')
    navigate(next, { replace: true })
  }, [navigate, ready, user])
  return null
}
