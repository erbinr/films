import { PlayIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { youtubeId } from '@/lib/catalog'

export function TrailerDialog({
  url,
  title,
  open,
  onOpenChange,
}: {
  url: string | null
  title: string
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const id = youtubeId(url)
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="pr-8 font-serif text-2xl">Tráiler · {title}</DialogTitle>
          <DialogDescription>Tráiler en inglés, desde YouTube.</DialogDescription>
        </DialogHeader>
        {id ? (
          <div className="aspect-video overflow-hidden rounded-lg bg-black">
            <iframe
              className="h-full w-full"
              src={`https://www.youtube-nocookie.com/embed/${id}?rel=0`}
              title={`Tráiler de ${title}`}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
            />
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Esta película no tiene tráiler en inglés.</p>
        )}
      </DialogContent>
    </Dialog>
  )
}

export function TrailerButton({ onClick }: { onClick: () => void }) {
  return (
    <Button type="button" variant="secondary" className="h-11" onClick={onClick}>
      <PlayIcon />
      Tráiler
    </Button>
  )
}
