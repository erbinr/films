/** Filas por bloque: el max-rows por defecto de PostgREST en Supabase. Pedir más no sirve, el servidor recorta. */
export const PAGE_SIZE = 1000

type Page<T, E> = { data: T[] | null; error: E | null }

/**
 * Lee una tabla entera en bloques de `pageSize` con `.range(from, to)` hasta que un bloque venga corto,
 * para no quedarse en silencio con las primeras 1.000 filas. `fetchPage` debe usar un orden estable.
 * Si un bloque falla, devuelve ese error y nada más.
 */
export async function fetchAllPages<T, E>(
  fetchPage: (from: number, to: number) => PromiseLike<Page<T, E>>,
  pageSize = PAGE_SIZE,
): Promise<Page<T, E>> {
  const rows: T[] = []
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await fetchPage(from, from + pageSize - 1)
    if (error) return { data: null, error }
    const page = data ?? []
    rows.push(...page)
    if (page.length < pageSize) return { data: rows, error: null }
  }
}
