import { describe, expect, it } from 'vitest'
import { filmPageUrl, listingsFromGraphql, matchTitle, sessionsForTheater } from './nos'

const THEATER = 'd895b009-af87-4393-b9e7-c334e231a903'

describe('listingsFromGraphql', () => {
  it('lee el cartel del cine y descarta fichas sin id', () => {
    const listings = listingsFromGraphql({
      data: {
        theaterList: {
          items: [
            {
              movies: [
                {
                  uuid: 'c63a4520-6a9d-4980-80bd-ce50dbeb883a',
                  aggregateformatnumber: 'f2394e10-2860-48a8-9def-2b376eab1bf3',
                  title: 'Heart of the Beast ',
                  originaltitle: 'Heart of the Beast',
                  detailurl: '/filmes/heart-of-the-beast--1789740.html',
                  genre: 'Drama',
                  synopsis: { plaintext: '  Un hombre y un oso.  ' },
                  releasedate: '2026-09-19T01:00',
                  portraitimages: { path: '//cdn.nos.pt/cinemas/poster.jpg' },
                },
                { title: 'Sin id' },
              ],
            },
          ],
        },
      },
    })
    expect(listings).toEqual([
      {
        nosId: 'c63a4520-6a9d-4980-80bd-ce50dbeb883a',
        aggregateId: 'f2394e10-2860-48a8-9def-2b376eab1bf3',
        title: 'Heart of the Beast',
        originalTitle: 'Heart of the Beast',
        detailPath: '/filmes/heart-of-the-beast--1789740.html',
        posterUrl: 'https://cdn.nos.pt/cinemas/poster.jpg',
        genre: 'Drama',
        year: 2026,
        synopsis: 'Un hombre y un oso.',
      },
    ])
  })
})

describe('sessionsForTheater', () => {
  it('se queda con Forum Madeira y normaliza versión y formato', () => {
    const sessions = sessionsForTheater(
      {
        days: [
          {
            name: 'Hoje',
            theaters: [
              {
                name: 'Cinemas NOS Colombo',
                theaterId: 'otro',
                sessions: [{ operationalDate: '2026-11-14Z', time: '21:00', version: 'VO', format: '2d', description: 'Sala 9' }],
              },
              {
                theaterId: THEATER,
                sessions: [
                  { operationalDate: '2026-11-14Z', time: '16:15', version: 'VO', format: '2d', description: 'Sala 1' },
                  { operationalDate: '2026-11-14Z', time: '13:40', version: 'VP', format: '3d', description: 'Sala 4' },
                  { operationalDate: '2026-11-14Z', time: '13:40', version: 'VP', format: '3d', description: 'Sala 4' },
                ],
              },
            ],
          },
        ],
      },
      THEATER,
    )
    expect(sessions.map((item) => item.time)).toEqual(['13:40', '16:15'])
    expect(sessions[0]).toMatchObject({ version: 'VP', format: '3D', room: 'Sala 4', date: '2026-11-14' })
  })
})

describe('film page', () => {
  it('apunta a la ficha NOS con el cine ya elegido', () => {
    expect(filmPageUrl('/filmes/verity-200021101.html')).toBe(
      'https://www.cinemas.nos.pt/filmes/verity-200021101.html?cinema=ForumMadeira',
    )
    expect(matchTitle({ title: 'O Gato do Chapéu (VP)', originalTitle: 'The Cat in the Hat' })).toBe('The Cat in the Hat')
  })
})
