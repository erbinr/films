// Atribución de TMDB (obligatoria) en una franja compacta: logo a la izquierda y el texto a su lado.
export function TmdbNotice() {
  return (
    <footer className="mt-10 flex w-full items-start gap-3 border-t border-border/60 px-3 pt-4 pb-[calc(5.5rem+env(safe-area-inset-bottom))] text-[11px] leading-snug text-muted-foreground md:px-10 md:pb-6">
      <img src="/tmdb.svg" alt="TMDB" className="mt-0.5 h-5 w-auto shrink-0 opacity-70" />
      <p className="max-w-xl">
        Usa TMDB y su API, sin respaldo, certificación ni aprobación de TMDB. Uso personal, no comercial.{' '}
        <a href="/privacy" className="underline underline-offset-2 hover:text-foreground">
          Privacidad
        </a>
        {' · '}
        <a href="/terms" className="underline underline-offset-2 hover:text-foreground">
          Condiciones
        </a>
      </p>
    </footer>
  )
}
