import { useState, type ReactNode } from 'react'
import { BookmarkIcon, CheckIcon, EllipsisIcon, EyeOffIcon, PlusIcon, StarIcon } from 'lucide-react'
import { DropdownMenu } from 'radix-ui'
import { useAuth } from '@/auth/auth-context'
import { useCatalog } from '@/catalog/catalog-context'
import { usePrefs } from '@/prefs/prefs-context'
import { RateSheet } from '@/components/rate-sheet'
import { SignInPrompt } from '@/components/sign-in-prompt'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { cn } from 'cn'

export function MovieActions({ movieId, compact = false }: { movieId: string; compact?: boolean }) {
  const { user } = useAuth()
  const catalog = useCatalog()
  const status = catalog.statusFor(movieId)
  const [open, setOpen] = useState(false)
  const [rateOpen, setRateOpen] = useState(false)
  const [needLogin, setNeedLogin] = useState(false)
  const [name, setName] = useState('')
  const movie = catalog.movieFor(movieId) ?? null
  const { household } = usePrefs()
  // «La vimos juntos»: el resto del hogar que lo permite y que aún no la tiene vista.
  const companions = (household?.members ?? []).filter(
    (member) =>
      member.userId !== user?.id &&
      member.canMark &&
      !catalog.partnerStatuses.some((row) => row.user_id === member.userId && row.movie_id === movieId && row.status === 'watched'),
  )
  const together =
    status?.status !== 'watched' && companions.length > 0
      ? {
          ids: companions.map((member) => member.userId),
          label:
            companions.length === 1 && companions[0].name
              ? `La vimos juntos (márcala también para ${companions[0].name})`
              : 'La vimos juntos (márcala también para el resto del hogar)',
        }
      : null

  function requireUser(action: () => void) {
    if (!user) {
      setNeedLogin(true)
      return
    }
    action()
  }

  return (
    <>
      <div className={cn('flex flex-wrap items-center gap-2', compact && 'gap-1.5')}>
        <Button
          type="button"
          variant={status?.status === 'watchlist' ? 'default' : 'outline'}
          className="h-11"
          aria-pressed={status?.status === 'watchlist'}
          onClick={() => requireUser(() => void catalog.setStatus(movieId, status?.status === 'watchlist' ? null : 'watchlist'))}
        >
          <BookmarkIcon />
          Para ver
        </Button>
        <Button
          type="button"
          variant={status?.status === 'watched' ? 'default' : 'outline'}
          className="h-11"
          aria-pressed={status?.status === 'watched'}
          onClick={() => requireUser(() => setRateOpen(true))}
        >
          <CheckIcon />
          {status?.status === 'watched' && status.rating != null ? `Vista, ${status.rating}/10` : 'Vista'}
        </Button>
        <DropdownMenu.Root modal={false}>
          <DropdownMenu.Trigger asChild>
            <Button type="button" variant="ghost" className="h-11 w-11 px-0" aria-label="Más acciones">
              <EllipsisIcon />
            </Button>
          </DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content
              align="start"
              sideOffset={6}
              className="z-50 min-w-52 rounded-xl border border-border bg-[var(--butaca)] p-1 text-sm shadow-2xl data-[state=open]:animate-in data-[state=open]:fade-in-0"
            >
              {status?.status === 'watched' && (
                <MenuItem onSelect={() => setRateOpen(true)}>
                  <StarIcon className="size-4" />
                  Cambiar tu nota
                </MenuItem>
              )}
              <MenuItem onSelect={() => requireUser(() => setOpen(true))}>
                <PlusIcon className="size-4" />
                Añadir a una lista
              </MenuItem>
              <MenuItem
                onSelect={() =>
                  requireUser(() => {
                    void catalog.setStatus(movieId, status?.status === 'not_interested' ? null : 'not_interested')
                  })
                }
              >
                <EyeOffIcon className="size-4" />
                {status?.status === 'not_interested' ? 'Volver a mostrarla' : 'No me interesa'}
              </MenuItem>
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>
      </div>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-serif text-2xl">Añadir a una lista</DialogTitle>
            <DialogDescription>Las listas son tuyas. Nadie más las ve.</DialogDescription>
          </DialogHeader>
          <ul className="max-h-64 space-y-2 overflow-auto">
            {catalog.lists.length === 0 && (
              <li className="text-sm text-muted-foreground">Todavía no tienes listas.</li>
            )}
            {catalog.lists.map((list) => {
              const checked = catalog.items.some((item) => item.list_id === list.id && item.movie_id === movieId)
              return (
                <li key={list.id}>
                  <label className="flex items-start gap-3 rounded-lg border border-border px-3 py-3">
                    <input
                      type="checkbox"
                      className="mt-1 size-4 accent-[var(--gold)]"
                      checked={checked}
                      onChange={() => void catalog.toggleListItem(list.id, movieId)}
                    />
                    <span>
                      <span className="block font-medium">{list.name}</span>
                      {list.description && <span className="block text-sm text-muted-foreground">{list.description}</span>}
                    </span>
                  </label>
                </li>
              )
            })}
          </ul>
          <form
            className="space-y-3 border-t border-border pt-4"
            onSubmit={(event) => {
              event.preventDefault()
              const trimmed = name.trim()
              if (!trimmed) return
              void catalog.createList(trimmed, null).then((list) => {
                if (!list) return
                setName('')
                void catalog.toggleListItem(list.id, movieId)
              })
            }}
          >
            <Label htmlFor={`lista-${movieId}`}>Nueva lista</Label>
            <div className="flex gap-2">
              <Input id={`lista-${movieId}`} value={name} onChange={(event) => setName(event.target.value)} placeholder="Domingo en el sofá" className="h-11" />
              <Button type="submit" className="h-11">
                Crear
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
      <RateSheet
        open={rateOpen}
        onOpenChange={setRateOpen}
        movie={movie}
        initial={status?.rating ?? 7}
        alreadyWatched={status?.status === 'watched'}
        together={together}
        onSave={(rating, withIds) => {
          void catalog.markWatched(movieId, rating, withIds)
          setRateOpen(false)
        }}
        onClear={() => {
          void catalog.setStatus(movieId, null)
          setRateOpen(false)
        }}
      />
      <SignInPrompt open={needLogin} onOpenChange={setNeedLogin} />
    </>
  )
}

function MenuItem({ children, onSelect }: { children: ReactNode; onSelect: () => void }) {
  return (
    <DropdownMenu.Item
      onSelect={onSelect}
      className="flex min-h-11 cursor-default items-center gap-2 rounded-lg px-3 text-[var(--cream)] outline-none data-[highlighted]:bg-white/8"
    >
      {children}
    </DropdownMenu.Item>
  )
}
