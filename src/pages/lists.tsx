import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '@/auth/auth-context'
import { useCatalog } from '@/catalog/catalog-context'
import { SignInPrompt } from '@/components/sign-in-prompt'
import { MovieCard } from '@/components/movie-card'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { PageState } from '@/pages/home'

export function ListsPage() {
  const { user } = useAuth()
  const catalog = useCatalog()
  const [open, setOpen] = useState(false)
  const [needLogin, setNeedLogin] = useState(false)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  if (catalog.loading && catalog.lists.length === 0 && catalog.movies.length === 0) return <PageState title="Cargando listas…" />

  return (
    <div className="px-3 py-4 md:px-10 md:py-6">
      <div className="flex items-end justify-between gap-4">
        <div>
          <h1 className="font-serif text-4xl">Listas</h1>
          <p className="mt-2 text-muted-foreground">Para lo que no cabe en Para ver.</p>
        </div>
        <Button type="button" className="h-11" onClick={() => (user ? setOpen(true) : setNeedLogin(true))}>
          Nueva lista
        </Button>
      </div>
      {!user ? (
        <p className="mt-8 max-w-md text-muted-foreground">Inicia sesión para guardar listas con nombre.</p>
      ) : catalog.lists.length === 0 ? (
        <p className="mt-8 max-w-md text-muted-foreground">No tienes listas. Crea una para el domingo, o para lo que no entra en Para ver.</p>
      ) : (
        <ul className="mt-8 grid gap-4 sm:grid-cols-2">
          {catalog.lists.map((list) => {
            const count = catalog.items.filter((item) => item.list_id === list.id).length
            return (
              <li key={list.id}>
                <Link to={`/listas/${list.id}`} className="block rounded-2xl border border-border bg-card p-5 hover:border-[var(--gold)]/50">
                  <h2 className="font-serif text-2xl">{list.name}</h2>
                  {list.description && <p className="mt-2 text-sm text-muted-foreground">{list.description}</p>}
                  <p className="mt-4 text-sm text-[var(--gold)]">
                    {count} {count === 1 ? 'película' : 'películas'}
                  </p>
                </Link>
              </li>
            )
          })}
        </ul>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="font-serif text-2xl">Nueva lista</DialogTitle>
            <DialogDescription>Un nombre corto basta.</DialogDescription>
          </DialogHeader>
          <form
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault()
              if (!name.trim()) return
              void catalog.createList(name.trim(), description.trim() || null).then((list) => {
                if (!list) return
                setName('')
                setDescription('')
                setOpen(false)
              })
            }}
          >
            <Label htmlFor="nombre-lista">Nombre</Label>
            <Input id="nombre-lista" value={name} onChange={(event) => setName(event.target.value)} className="h-11" required />
            <Label htmlFor="desc-lista">Descripción</Label>
            <Textarea id="desc-lista" value={description} onChange={(event) => setDescription(event.target.value)} />
            <Button type="submit" className="h-11">
              Crear
            </Button>
          </form>
        </DialogContent>
      </Dialog>
      <SignInPrompt open={needLogin} onOpenChange={setNeedLogin} />
    </div>
  )
}

export function ListDetailPage() {
  const { id } = useParams()
  const catalog = useCatalog()
  const navigate = useNavigate()
  const list = catalog.lists.find((item) => item.id === id)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [editing, setEditing] = useState(false)
  const [confirming, setConfirming] = useState(false)
  if (catalog.loading && !list) return <PageState title="Cargando la lista…" />
  if (!list) return <PageState title="Esa lista no existe." />
  const movies = catalog.items
    .filter((item) => item.list_id === list.id)
    .sort((a, b) => a.position - b.position)
    .map((item) => catalog.movies.find((movie) => movie.id === item.movie_id))
    .filter((movie) => movie != null)

  return (
    <div className="px-3 py-4 md:px-10 md:py-6">
      <p className="text-xs tracking-[0.2em] text-[var(--gold)] uppercase">Lista</p>
      <h1 className="mt-2 font-serif text-4xl">{list.name}</h1>
      {list.description && <p className="mt-2 max-w-xl text-muted-foreground">{list.description}</p>}
      <div className="mt-4 flex gap-4 text-sm">
        <button
          type="button"
          className="text-[var(--gold)]"
          onClick={() => {
            setName(list.name)
            setDescription(list.description ?? '')
            setEditing(true)
          }}
        >
          Renombrar
        </button>
        <button type="button" className="text-[#f07167]" onClick={() => setConfirming(true)}>
          Eliminar
        </button>
      </div>
      {movies.length === 0 ? (
        <p className="mt-8 text-muted-foreground">La lista está vacía. Desde una ficha, pulsa Añadir a lista.</p>
      ) : (
        <div className="mt-8 grid grid-cols-2 gap-x-3 gap-y-8 sm:grid-cols-3 lg:grid-cols-4">
          {movies.map((movie) => (
            <div key={movie.id} className="space-y-2">
              <MovieCard movie={movie} />
              <button type="button" className="text-sm text-muted-foreground" onClick={() => void catalog.toggleListItem(list.id, movie.id)}>
                Quitar de la lista
              </button>
            </div>
          ))}
        </div>
      )}
      <Dialog open={editing} onOpenChange={setEditing}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="font-serif text-2xl">Renombrar</DialogTitle>
            <DialogDescription>El nombre que veréis en la sala.</DialogDescription>
          </DialogHeader>
          <form
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault()
              void catalog.updateList(list.id, name.trim() || list.name, description.trim() || null)
              setEditing(false)
            }}
          >
            <Label htmlFor="rename">Nombre</Label>
            <Input id="rename" value={name} onChange={(event) => setName(event.target.value)} className="h-11" />
            <Label htmlFor="redesc">Descripción</Label>
            <Textarea id="redesc" value={description} onChange={(event) => setDescription(event.target.value)} />
            <Button type="submit" className="h-11">
              Guardar
            </Button>
          </form>
        </DialogContent>
      </Dialog>
      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="font-serif text-2xl">¿Eliminar «{list.name}»?</DialogTitle>
            <DialogDescription>Las películas del catálogo no se borran.</DialogDescription>
          </DialogHeader>
          <Button
            type="button"
            variant="destructive"
            className="h-11"
            onClick={() => {
              void catalog.deleteList(list.id).then(() => navigate('/listas'))
            }}
          >
            Eliminar lista
          </Button>
        </DialogContent>
      </Dialog>
    </div>
  )
}
