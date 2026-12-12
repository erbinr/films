export function PageState({
  title,
  detail,
  onRetry,
}: {
  title: string
  detail?: string | null
  onRetry?: () => void
}) {
  return (
    <div className="px-3 py-16 md:px-10">
      <h1 className="max-w-xl font-serif text-4xl text-balance">{title}</h1>
      {detail && (
        <details className="mt-4 max-w-xl text-sm text-muted-foreground">
          <summary>Detalle técnico</summary>
          <p className="mt-2 break-words">{detail}</p>
        </details>
      )}
      {onRetry && (
        <button type="button" onClick={onRetry} className="mt-6 text-[var(--gold)]">
          Reintentar
        </button>
      )}
    </div>
  )
}
