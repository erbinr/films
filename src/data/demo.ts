import { todayInLisbon } from '@/lib/format'
import type { Availability, CatalogSnapshot, MovieDetails, Suggestion } from '@/lib/types'

const img = (path: string, size: 'w780' | 'w1280') => `https://image.tmdb.org/t/p/${size}${path}`

// Solo para ?demo=1. En producción la ficha la escribe el Worker desde TMDB.
const movies: MovieDetails[] = [
  movie('a1000000-0000-4000-8000-000000000001', {
    tmdb_id: 687163,
    imdb_id: 'tt12042730',
    title: 'Project Hail Mary',
    original_title: 'Project Hail Mary',
    original_language: 'en',
    title_es: 'Proyecto Hail Mary',
    title_pt: 'Projeto Hail Mary',
    title_en: 'Project Hail Mary',
    year: 2026,
    country_code: 'US',
    genres: ['Ciencia ficción', 'Aventura'],
    runtime: 157,
    overview:
      'El profesor Ryland Grace despierta en una nave, a años luz de casa, sin recordar quién es. Cuando la memoria vuelve, descubre que tiene que resolver por qué se apaga el Sol.',
    poster_url: img('/iOb2fjXLbpJgyQXe46n1WtGCnaa.jpg', 'w780'),
    backdrop_url: img('/8Tfys3mDZVp4tNoH2ktm06a0Tau.jpg', 'w1280'),
    trailer_url: 'https://www.youtube.com/watch?v=m08TxIsFTRI',
    imdb_rating: 8.2,
    rt_score: 95,
    metascore: null,
    tmdb_vote_average: 8.2,
    director: 'Phil Lord, Christopher Miller',
    availability: [
      offer('prime', 'subscription', null, 'https://www.justwatch.com/pt/filme/projeto-hail-mary'),
    ],
  }),
  movie('a1000000-0000-4000-8000-000000000002', {
    tmdb_id: 693134,
    imdb_id: 'tt15239678',
    title: 'Dune: Part Two',
    original_title: 'Dune: Part Two',
    original_language: 'en',
    title_es: 'Dune: Parte dos',
    title_pt: 'Duna: Parte Dois',
    title_en: 'Dune: Part Two',
    year: 2024,
    country_code: 'US',
    genres: ['Ciencia ficción', 'Aventura'],
    runtime: 167,
    overview:
      'Paul Atreides se une a Chani y a los fremen. Entre la venganza y el destino del universo, intenta evitar un futuro que solo él alcanza a ver.',
    poster_url: img('/6izwz7rsy95ARzTR3poZ8H6c5pp.jpg', 'w780'),
    backdrop_url: img('/eZ239CUp1d6OryZEBPnO2n87gMG.jpg', 'w1280'),
    trailer_url: 'https://www.youtube.com/watch?v=Way9Dexny3w',
    imdb_rating: 8.4,
    rt_score: 92,
    metascore: null,
    tmdb_vote_average: 8.1,
    director: 'Denis Villeneuve',
    main_cast: [
      { tmdb_id: 1190668, name: 'Timothée Chalamet', character: 'Paul Atreides', profile_url: 'https://image.tmdb.org/t/p/w185/BE2sdjpgsa2rNTFa66f7vrovIA.jpg', order: 0 },
      { tmdb_id: 1192628, name: 'Zendaya', character: 'Chani', profile_url: 'https://image.tmdb.org/t/p/w185/3WdOloHpjtXI9o4WGZc6GeErk0N.jpg', order: 1 },
      { tmdb_id: 16866, name: 'Rebecca Ferguson', character: 'Lady Jessica', profile_url: 'https://image.tmdb.org/t/p/w185/lJloTOheuLDipOR2tYzxog7QeWD.jpg', order: 2 },
      { tmdb_id: 11701, name: 'Josh Brolin', character: 'Gurney Halleck', profile_url: 'https://image.tmdb.org/t/p/w185/sL0wprlCJBmuorKfx1i0JsMnsHl.jpg', order: 3 },
      { tmdb_id: 117642, name: 'Austin Butler', character: 'Feyd-Rautha', profile_url: 'https://image.tmdb.org/t/p/w185/os69oGCOvqcvHhOJ4s6oYjQBJMI.jpg', order: 4 },
      { tmdb_id: 1190667, name: 'Florence Pugh', character: 'Princess Irulan', profile_url: 'https://image.tmdb.org/t/p/w185/7eLIuXjWPJg5s2ScQH6ZXZ5yxTJ.jpg', order: 5 },
    ],
    availability: [
      offer('prime', 'subscription', null, 'https://www.justwatch.com/pt/filme/dune-part-two'),
    ],
  }),
  movie('a1000000-0000-4000-8000-000000000003', {
    tmdb_id: 1317149,
    imdb_id: 'tt31514146',
    title: 'I Swear',
    original_title: 'I Swear',
    title_pt: null,
    year: 2025,
    country_code: 'GB',
    genres: ['Drama', 'Historia'],
    runtime: 121,
    overview:
      'A los 15 le diagnostican síndrome de Tourette. John Davidson crece en contra de lo que esperan de él, apoyado en la bondad de unas pocas personas.',
    poster_url: img('/vUwyhNWBKkSwK8ELvEeBRwV724h.jpg', 'w780'),
    backdrop_url: img('/4mKczHAW4XPDXGk7V5k7Ui3dgUk.jpg', 'w1280'),
    trailer_url: 'https://www.youtube.com/watch?v=10ynpduiRpM',
    imdb_rating: 8.3,
    rt_score: 96,
    metascore: null,
    tmdb_vote_average: null,
    director: 'Kirk Jones',
    availability: [offer('netflix', 'subscription', null, 'https://www.netflix.com/title/82681782')],
  }),
  movie('a1000000-0000-4000-8000-000000000004', {
    tmdb_id: 911430,
    imdb_id: 'tt16311594',
    title: 'F1',
    original_title: 'F1',
    title_pt: null,
    year: 2025,
    country_code: 'US',
    genres: ['Acción', 'Drama'],
    runtime: 156,
    overview:
      'Sonny Hayes sale del retiro para liderar un equipo de Fórmula 1 que se cae a pedazos, y para tutelar a un piloto joven que no piensa frenar.',
    poster_url: img('/9PXZIUsSDh4alB80jheWX4fhZmy.jpg', 'w780'),
    backdrop_url: img('/lkDYN0whyE82mcM20rwtwjbniKF.jpg', 'w1280'),
    trailer_url: 'https://www.youtube.com/watch?v=CT2_P2DZBR0',
    imdb_rating: 7.6,
    rt_score: 82,
    metascore: null,
    tmdb_vote_average: null,
    director: 'Joseph Kosinski',
    availability: [
      offer(
        'appletv_plus',
        'subscription',
        null,
        'https://tv.apple.com/pt/movie/f1-the-movie/umc.cmc.3t6dvnnr87zwd4wmvpdx5came',
      ),
    ],
  }),
  movie('a1000000-0000-4000-8000-000000000005', {
    tmdb_id: 812583,
    imdb_id: 'tt14364480',
    title: 'Wake Up Dead Man: A Knives Out Mystery',
    original_title: 'Wake Up Dead Man: A Knives Out Mystery',
    title_pt: 'Acorda, Defunto: Um Mistério Knives Out',
    year: 2025,
    country_code: 'US',
    genres: ['Suspense', 'Misterio', 'Comedia'],
    runtime: 145,
    overview:
      'El joven sacerdote Jud Duplenticy llega a una parroquia que no cuadra. Tras un asesinato imposible, la policía llama a Benoit Blanc.',
    poster_url: img('/iV9LM8aUb83BjCCx2RUnKE5sSQg.jpg', 'w780'),
    backdrop_url: img('/fiRDzpcJe7qz3yIR43hdXIE3NHv.jpg', 'w1280'),
    trailer_url: 'https://www.youtube.com/watch?v=0hc8yz5-d5Y',
    imdb_rating: 7.3,
    rt_score: 92,
    metascore: null,
    tmdb_vote_average: null,
    director: 'Rian Johnson',
    availability: [
      offer(
        'netflix',
        'subscription',
        null,
        'https://www.justwatch.com/pt/filme/acorda-defunto-um-misterio-knives-out',
      ),
    ],
  }),
  movie('a1000000-0000-4000-8000-000000000006', {
    tmdb_id: 1054867,
    imdb_id: 'tt30144839',
    title: 'One Battle After Another',
    original_title: 'One Battle After Another',
    title_pt: 'Batalha Atrás de Batalha',
    year: 2025,
    country_code: 'US',
    genres: ['Suspense', 'Crimen', 'Comedia'],
    runtime: 162,
    overview:
      'Bob, un revolucionario acabado, vive escondido con su hija Willa. Dieciséis años después, su némesis reaparece y ella desaparece.',
    poster_url: img('/lbBWwxBht4JFP5PsuJ5onpMqugW.jpg', 'w780'),
    backdrop_url: img('/hiazLNa1UXuX35OTnMQRKOx3eTk.jpg', 'w1280'),
    trailer_url: 'https://www.youtube.com/watch?v=hg8AGTyYMBA',
    imdb_rating: 7.6,
    rt_score: 94,
    metascore: null,
    tmdb_vote_average: null,
    director: 'Paul Thomas Anderson',
    availability: [
      offer(
        'appletv_store',
        'rent',
        5.99,
        'https://www.justwatch.com/pt/filme/the-battle-of-baktan-cross',
      ),
    ],
  }),
]

const reasons = [
  'Un profesor, una nave y un problema que no cabe en la pizarra.',
  'La segunda parte de Dune, para verla con calma y en pantalla grande.',
  'La historia real de John Davidson. Corta, y con una crítica altísima.',
  'Kosinski, Brad Pitt y un equipo de Fórmula 1 al borde del colapso.',
  'Benoit Blanc vuelve: un asesinato que no encaja en la parroquia.',
  'Paul Thomas Anderson: un padre, una hija y un pasado que regresa.',
]

export function demoCatalog(): Pick<CatalogSnapshot, 'movies' | 'suggestions'> {
  const date = todayInLisbon()
  const suggestions: Suggestion[] = movies.map((item, index) => ({
    date,
    movie_id: item.id,
    position: index + 1,
    reason: reasons[index] ?? 'Seleccionada para la sala.',
  }))
  return { movies, suggestions }
}

type CinemaFields = 'catalog_visible' | 'catalog_source' | 'in_cinema' | 'cinema_left_at' | 'cinema_first_seen_at'

function movie(
  id: string,
  fields: Omit<MovieDetails, 'id' | 'availability' | 'original_language' | 'title_es' | 'title_en' | 'created_at' | 'main_cast' | CinemaFields> &
    Partial<Pick<MovieDetails, 'original_language' | 'title_es' | 'title_en' | 'created_at' | 'main_cast'>> & { availability: Availability[] },
): MovieDetails {
  return {
    original_language: 'en',
    title_es: null,
    title_en: fields.title ?? null,
    created_at: '2026-03-01T00:00:00Z',
    main_cast: null,
    catalog_visible: true,
    catalog_source: 'catalog',
    in_cinema: false,
    cinema_left_at: null,
    cinema_first_seen_at: null,
    ...fields,
    id,
    availability: fields.availability.map((row) => ({ ...row, movie_id: id })),
  }
}

function offer(
  provider: Availability['provider'],
  type: Availability['type'],
  price: number | null,
  url: string,
): Availability {
  return {
    id: `${provider}-${type}`,
    movie_id: '',
    provider,
    type,
    price_eur: price,
    url,
    country: 'PT',
    checked_at: '2026-11-14T00:00:00Z',
  }
}
