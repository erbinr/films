export function TmdbNotice() {
  return (
    <footer className="mt-16 flex w-full flex-col gap-3 border-t border-border/70 px-3 pt-6 pb-28 text-xs text-muted-foreground md:px-10 md:pb-8">
      <img src="/tmdb.svg" alt="TMDB" className="h-6 w-auto self-start opacity-70" />
      <p className="max-w-xl text-balance">
        Este sitio usa TMDB y la API de TMDB, pero no está respaldado, certificado ni aprobado por TMDB.
      </p>
      <p>Uso personal, no comercial.</p>
      <p>
        <a href="/privacy" className="underline-offset-2 hover:text-foreground hover:underline">
          Política de privacidad
        </a>
        {' · '}
        <a href="/terms" className="underline-offset-2 hover:text-foreground hover:underline">
          Condiciones del servicio
        </a>
      </p>
    </footer>
  )
}
