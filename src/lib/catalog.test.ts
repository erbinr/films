import { describe, expect, it } from 'vitest'
import { filterMovies, isOnCatalogShelf, moviesOnShelf, pickSuggestionDate, catalogPool, youtubeId, wantsHidden, wasInCinema, withCinemaSeen } from '@/lib/catalog'
import { MOVIE_COLUMNS, MOVIE_SELECT } from '@/data/movie-columns'
import { visibleRatings } from '@/lib/format'
import type { MovieDetails } from '@/lib/types'

const movie = (patch: Partial<MovieDetails>): MovieDetails => ({
  id: patch.id ?? '1',
  tmdb_id: 1,
  imdb_id: null,
  title: patch.title ?? 'Dune',
  original_title: patch.original_title ?? null,
  original_language: patch.original_language ?? null,
  title_es: patch.title_es ?? null,
  title_pt: patch.title_pt ?? null,
  title_en: patch.title_en ?? null,
  year: patch.year ?? 2024,
  country_code: patch.country_code ?? null,
  genres: patch.genres ?? ['Ciencia ficción'],
  runtime: patch.runtime === undefined ? 100 : patch.runtime,
  overview: null,
  poster_url: null,
  backdrop_url: null,
  trailer_url: null,
  imdb_rating: patch.imdb_rating ?? null,
  rt_score: patch.rt_score ?? null,
  metascore: patch.metascore ?? null,
  tmdb_vote_average: patch.tmdb_vote_average ?? null,
  director: 'Denis Villeneuve',
  main_cast: patch.main_cast ?? null,
  created_at: patch.created_at ?? '2026-01-01T00:00:00Z',
  catalog_visible: patch.catalog_visible ?? true,
  catalog_source: patch.catalog_source ?? 'catalog',
  in_cinema: patch.in_cinema ?? false,
  cinema_left_at: patch.cinema_left_at ?? null,
  cinema_first_seen_at: patch.cinema_first_seen_at ?? null,
  availability: patch.availability ?? [],
})

describe('pickSuggestionDate', () => {
  it('usa hoy, o la fecha más reciente que ya pasó', () => {
    expect(pickSuggestionDate(['2026-11-01', '2026-11-14', '2026-12-01'], '2026-11-14')).toBe('2026-11-14')
    expect(pickSuggestionDate(['2026-11-01', '2026-12-01'], '2026-11-14')).toBe('2026-11-01')
    expect(pickSuggestionDate(['2026-12-01'], '2026-11-14')).toBe('2026-12-01')
    expect(pickSuggestionDate([], '2026-11-14')).toBeNull()
  })
})

describe('visibleRatings', () => {
  it('reserva TMDB para cuando no hay IMDb ni RT', () => {
    expect(visibleRatings({ imdb_rating: 8.2, rt_score: 95, tmdb_vote_average: 7 })).toEqual({
      imdb: 8.2,
      rt: 95,
      metascore: null,
      tmdb: null,
    })
    expect(visibleRatings({ imdb_rating: null, rt_score: null, tmdb_vote_average: 7.4 }).tmdb).toBe(7.4)
    expect(visibleRatings({ imdb_rating: null, rt_score: null, tmdb_vote_average: 0 }).tmdb).toBeNull()
  })

  it('usa Metacritic antes que TMDB cuando faltan IMDb y RT', () => {
    expect(visibleRatings({ imdb_rating: null, rt_score: null, metascore: 71, tmdb_vote_average: 7.4 })).toEqual({
      imdb: null,
      rt: null,
      metascore: 71,
      tmdb: null,
    })
    expect(visibleRatings({ imdb_rating: 7.9, rt_score: null, metascore: 71, tmdb_vote_average: 7.4 }).metascore).toBeNull()
  })
})

describe('filterMovies', () => {
  const rows = [
    movie({
      id: 'a',
      title: 'Dune: Part Two',
      imdb_rating: 8.4,
      rt_score: 92,
      availability: [
        {
          id: '1',
          movie_id: 'a',
          provider: 'prime',
          type: 'subscription',
          price_eur: null,
          url: null,
          country: 'PT',
          checked_at: '',
        },
      ],
    }),
    movie({
      id: 'b',
      title: 'F1',
      genres: ['Acción'],
      imdb_rating: 7.6,
      rt_score: 82,
      availability: [
        {
          id: '2',
          movie_id: 'b',
          provider: 'appletv_plus',
          type: 'subscription',
          price_eur: null,
          url: null,
          country: 'PT',
          checked_at: '',
        },
      ],
    }),
  ]

  it('filtra por proveedor y nota mínima', () => {
    const visible = filterMovies(rows, {
      q: 'dune',
      provider: 'prime',
      genre: '',
      minImdb: 8,
      minRt: null,
      maxRuntime: null,
      type: 'subscription',
      cinema: '',
      sort: 'imdb',
    })
    expect(visible.map((item) => item.id)).toEqual(['a'])
  })

  it('ordena por fecha de alta, las más recientes primero', () => {
    const dated = [
      movie({ id: 'old', title: 'Vieja', created_at: '2026-01-01T10:00:00Z' }),
      movie({ id: 'new', title: 'Nueva', created_at: '2026-11-20T10:00:00Z' }),
      movie({ id: 'mid', title: 'Media', created_at: '2026-06-15T10:00:00Z' }),
      movie({ id: 'none', title: 'Sin fecha', created_at: null }),
    ]
    const empty = { q: '', provider: '', genre: '', minImdb: null, minRt: null, maxRuntime: null, type: '' as const, cinema: '' as const }
    expect(filterMovies(dated, { ...empty, sort: 'added' }).map((item) => item.id)).toEqual(['new', 'mid', 'old', 'none'])
  })

  it('busca por actor y filtra por duración máxima', () => {
    const cast = (name: string) => [{ tmdb_id: 1, name, character: null, profile_url: null, order: 0 }]
    const pool = [
      movie({ id: 'corta', title: 'Corta', runtime: 95, main_cast: cast('Penélope Cruz') }),
      movie({ id: 'larga', title: 'Larga', runtime: 170, main_cast: cast('Penélope Cruz') }),
      movie({ id: 'sin', title: 'Sin duración', runtime: null, main_cast: cast('Otra Persona') }),
    ]
    const empty = { q: '', provider: '', genre: '', minImdb: null, minRt: null, maxRuntime: null, type: '' as const, cinema: '' as const, sort: 'title' as const }
    expect(filterMovies(pool, { ...empty, q: 'penélope' }).map((item) => item.id)).toEqual(['corta', 'larga'])
    expect(filterMovies(pool, { ...empty, maxRuntime: 120 }).map((item) => item.id)).toEqual(['corta'])
  })

  it('ordena por título con collation de español y portugués', () => {
    const named = [
      movie({ id: 'z', title: 'Óscar', original_title: 'Óscar' }),
      movie({ id: 'a', title: 'Água', original_title: 'Água' }),
      movie({ id: 'n', title: 'Ñandú', original_title: 'Ñandú' }),
      movie({ id: 'b', title: 'Bicho', original_title: 'Bicho' }),
    ]
    const empty = { q: '', provider: '', genre: '', minImdb: null, minRt: null, maxRuntime: null, type: '' as const, cinema: '' as const }
    expect(filterMovies(named, { ...empty, sort: 'title' }).map((item) => item.id)).toEqual(['a', 'b', 'n', 'z'])
  })
})

describe('moviesOnShelf', () => {
  it('esconde vistas y ocultas de la sala', () => {
    const rows = [movie({ id: 'a' }), movie({ id: 'b', title: 'F1' }), movie({ id: 'c', title: 'I Swear' })]
    const visible = moviesOnShelf(
      rows,
      [
        { movie_id: 'a', status: 'watched' },
        { movie_id: 'c', status: 'not_interested' },
      ],
      'sala',
    )
    expect(visible.map((item) => item.id)).toEqual(['b'])
    expect(moviesOnShelf(rows, [{ movie_id: 'a', status: 'watched' }], 'vistas').map((item) => item.id)).toEqual(['a'])
  })
})

describe('fichas de cartelera', () => {
  const enCines = movie({ id: 'cine', title: 'Estreno', catalog_source: 'cinema', in_cinema: true })
  const oculta = movie({ id: 'oculta', title: 'Ya se fue', catalog_source: 'cinema', catalog_visible: false })
  const normal = movie({ id: 'normal', title: 'Dune' })

  it('la lista principal enseña lo que se ve en casa y lo que está en cartelera, nunca las ocultas', () => {
    expect(isOnCatalogShelf(normal, true)).toBe(true)
    expect(isOnCatalogShelf(normal, false)).toBe(false)
    expect(isOnCatalogShelf(enCines, false)).toBe(true)
    expect(isOnCatalogShelf(oculta, false)).toBe(false)
    expect(isOnCatalogShelf(oculta, true)).toBe(false)
  })

  it('al buscar por nombre aparecen también las ocultas, sin duplicar', () => {
    const shelf = [normal, enCines]
    const all = [normal, enCines, oculta]
    const base = { q: '', genre: '', provider: '', type: '' as const, cinema: '' as const, minImdb: null, minRt: null, maxRuntime: null, sort: 'title' as const }
    expect(wantsHidden(base)).toBe(false)
    expect(wantsHidden({ ...base, q: '  ' })).toBe(false)
    expect(catalogPool(shelf, all, false)).toEqual(shelf)
    expect(wantsHidden({ ...base, q: 'fue' })).toBe(true)
    const pool = catalogPool(shelf, all, true)
    expect(pool.map((item) => item.id)).toEqual(['normal', 'cine', 'oculta'])
    const found = filterMovies(pool, { ...base, q: 'ya se fue' })
    expect(found.map((item) => item.id)).toEqual(['oculta'])
  })

  it('filtro de cartelera: en cines ahora, o todas las que pasaron por el cine (también ocultas)', () => {
    const salio = movie({ id: 'salio', title: 'Catálogo que estuvo en cines', cinema_left_at: '2026-11-01T00:00:00Z' })
    const all = [normal, enCines, oculta, salio]
    const base = { q: '', genre: '', provider: '', type: '' as const, cinema: '' as const, minImdb: null, minRt: null, maxRuntime: null, sort: 'title' as const }
    const shelf = [normal, enCines, salio]
    expect(filterMovies(catalogPool(shelf, all, wantsHidden({ ...base, cinema: 'now' })), { ...base, cinema: 'now' }).map((item) => item.id)).toEqual(['cine'])
    const todas = { ...base, cinema: 'all' as const }
    expect(wantsHidden(todas)).toBe(true)
    expect(filterMovies(catalogPool(shelf, all, true), todas).map((item) => item.id).sort()).toEqual(['cine', 'oculta', 'salio'])
  })

  it('una oculta vista sale en Vistas', () => {
    expect(moviesOnShelf([oculta], [{ movie_id: 'oculta', status: 'watched' }], 'vistas').map((item) => item.id)).toEqual(['oculta'])
  })

  describe('cinema_first_seen_at', () => {
    const base = { q: '', genre: '', provider: '', type: '' as const, cinema: '' as const, minImdb: null, minRt: null, maxRuntime: null, sort: 'title' as const }
    const vista = movie({ id: 'vista', title: 'Vista en NOS', cinema_first_seen_at: '2026-12-01T00:00:00Z' })
    const oculta2 = movie({ id: 'oculta2', title: 'Oculta vista en el cine', catalog_visible: false, cinema_first_seen_at: '2026-12-01T00:00:00Z' })

    it('wasInCinema: cierta solo con la marca, falsa sin nada', () => {
      expect(wasInCinema(vista)).toBe(true)
      expect(wasInCinema(normal)).toBe(false)
    })

    it('cine=all la incluye y cine=now no', () => {
      const all = [normal, enCines, vista]
      expect(filterMovies(all, { ...base, cinema: 'all' }).map((item) => item.id).sort()).toEqual(['cine', 'vista'])
      expect(filterMovies(all, { ...base, cinema: 'now' }).map((item) => item.id)).toEqual(['cine'])
    })

    it('Vistas con cine=all muestra las ocultas que pasaron por el cine', () => {
      const filters = { ...base, cinema: 'all' as const }
      const pool = catalogPool([normal, vista], [normal, vista, oculta2], wantsHidden(filters))
      const statuses = [{ movie_id: 'oculta2', status: 'watched' }, { movie_id: 'vista', status: 'watched' }]
      expect(filterMovies(moviesOnShelf(pool, statuses, 'vistas'), filters).map((item) => item.id).sort()).toEqual(['oculta2', 'vista'])
    })

    it('el snapshot se actualiza tras La vi en el cine, sin pisar una marca previa', () => {
      const updated = withCinemaSeen([normal, vista], 'normal', '2026-12-13T12:00:00Z')
      expect(updated[0].cinema_first_seen_at).toBe('2026-12-13T12:00:00Z')
      expect(wasInCinema(updated[0])).toBe(true)
      expect(updated[1]).toBe(vista)
      expect(withCinemaSeen([vista], 'vista', '2027-01-01T00:00:00Z')[0].cinema_first_seen_at).toBe('2026-12-01T00:00:00Z')
    })

    it('MOVIE_SELECT incluye la columna', () => {
      expect(MOVIE_COLUMNS).toContain('cinema_first_seen_at')
      expect(MOVIE_SELECT).toContain('cinema_first_seen_at')
    })
  })
})

describe('youtubeId', () => {
  it('lee el id de una url de YouTube', () => {
    expect(youtubeId('https://www.youtube.com/watch?v=Way9Dexny3w')).toBe('Way9Dexny3w')
    expect(youtubeId(null)).toBeNull()
  })
})
