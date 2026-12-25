// La bienvenida que sugiere iniciar sesión sale una sola vez en cada navegador.
const KEY = 'films.welcome'

export function wasWelcomed(): boolean {
  try {
    return localStorage.getItem(KEY) === '1'
  } catch {
    // sin almacenamiento no se podría recordar y saldría siempre: mejor no enseñarla
    return true
  }
}

export function rememberWelcome() {
  try {
    localStorage.setItem(KEY, '1')
  } catch {
    // sin almacenamiento: no se recuerda
  }
}

/** Quien abre un enlace a una película quiere ver esa película: la bienvenida espera a la próxima vez. */
export function opensOnMovie(pathname: string): boolean {
  return pathname.startsWith('/pelicula/')
}
