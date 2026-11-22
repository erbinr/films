import { Link, useLocation } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'

export function SignInPrompt({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const location = useLocation()
  const next = encodeURIComponent(`${location.pathname}${location.search}`)
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="font-serif text-2xl">Inicia sesión para guardar</DialogTitle>
          <DialogDescription>
            El catálogo se puede mirar sin cuenta. Vistas, para ver y las listas se guardan solo si entras con Google.
          </DialogDescription>
        </DialogHeader>
        <Button asChild className="h-11">
          <Link to={`/login?next=${next}`}>Iniciar sesión</Link>
        </Button>
      </DialogContent>
    </Dialog>
  )
}
