// Los géneros llegan de TMDB en español de España. Se muestran en español latino.
const LATAM: Record<string, string> = {
  Suspense: 'Suspenso',
  'Película de TV': 'Película para TV',
}

export function genreLabel(name: string): string {
  return LATAM[name] ?? name
}
