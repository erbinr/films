import { useEffect, useRef } from 'react'
import { BrowserRouter, Navigate, Outlet, Route, Routes, useNavigate, useSearchParams } from 'react-router-dom'
import { AccentProvider } from '@/accent/accent-context'
import { AuthProvider, useAuth } from '@/auth/auth-context'
import { CatalogProvider } from '@/catalog/catalog-context'
import { Shell } from '@/components/shell'
import { Toaster } from '@/components/ui/sonner'
import { CatalogPage } from '@/pages/catalog'
import { CinemaPage } from '@/pages/cinema'
import { HomePage } from '@/pages/home'
import { LibraryPage } from '@/pages/library'
import { ListDetailPage, ListsPage } from '@/pages/lists'
import { LoginPage } from '@/pages/login'
import { MoviePage } from '@/pages/movie'
import { SettingsPage } from '@/pages/settings'

export default function App() {
  return (
    <AuthProvider>
      <AccentProvider>
        <BrowserRouter>
          <DemoQuery />
          <ResumeNext />
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route element={<BrowseLayout />}>
              <Route element={<Shell />}>
                <Route index element={<HomePage />} />
                <Route path="catalogo" element={<CatalogPage />} />
                <Route path="cinema" element={<CinemaPage />} />
                <Route path="pelicula/:id" element={<MoviePage />} />
                <Route path="vistas" element={<LibraryPage status="watched" />} />
                <Route path="para-ver" element={<LibraryPage status="watchlist" />} />
                <Route path="listas" element={<ListsPage />} />
                <Route path="listas/:id" element={<ListDetailPage />} />
                <Route path="ajustes" element={<SettingsPage />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Route>
            </Route>
          </Routes>
          <Toaster />
        </BrowserRouter>
      </AccentProvider>
    </AuthProvider>
  )
}

function BrowseLayout() {
  return (
    <CatalogProvider>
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
