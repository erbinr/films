export type Region = {
  code: string
  name: string
}

// Regiones habituales de TMDB watch/providers, nombres en español.
export const REGIONS: Region[] = [
  { code: 'PT', name: 'Portugal' },
  { code: 'VE', name: 'Venezuela' },
  { code: 'ES', name: 'España' },
  { code: 'US', name: 'Estados Unidos' },
  { code: 'MX', name: 'México' },
  { code: 'AR', name: 'Argentina' },
  { code: 'CO', name: 'Colombia' },
  { code: 'CL', name: 'Chile' },
  { code: 'PE', name: 'Perú' },
  { code: 'BR', name: 'Brasil' },
  { code: 'UY', name: 'Uruguay' },
  { code: 'EC', name: 'Ecuador' },
  { code: 'BO', name: 'Bolivia' },
  { code: 'PY', name: 'Paraguay' },
  { code: 'CR', name: 'Costa Rica' },
  { code: 'PA', name: 'Panamá' },
  { code: 'DO', name: 'República Dominicana' },
  { code: 'GT', name: 'Guatemala' },
  { code: 'HN', name: 'Honduras' },
  { code: 'SV', name: 'El Salvador' },
  { code: 'NI', name: 'Nicaragua' },
  { code: 'CU', name: 'Cuba' },
  { code: 'GB', name: 'Reino Unido' },
  { code: 'IE', name: 'Irlanda' },
  { code: 'FR', name: 'Francia' },
  { code: 'DE', name: 'Alemania' },
  { code: 'IT', name: 'Italia' },
  { code: 'NL', name: 'Países Bajos' },
  { code: 'BE', name: 'Bélgica' },
  { code: 'CH', name: 'Suiza' },
  { code: 'AT', name: 'Austria' },
  { code: 'SE', name: 'Suecia' },
  { code: 'NO', name: 'Noruega' },
  { code: 'DK', name: 'Dinamarca' },
  { code: 'FI', name: 'Finlandia' },
  { code: 'PL', name: 'Polonia' },
  { code: 'CZ', name: 'Chequia' },
  { code: 'RO', name: 'Rumanía' },
  { code: 'HU', name: 'Hungría' },
  { code: 'GR', name: 'Grecia' },
  { code: 'TR', name: 'Turquía' },
  { code: 'CA', name: 'Canadá' },
  { code: 'AU', name: 'Australia' },
  { code: 'NZ', name: 'Nueva Zelanda' },
  { code: 'JP', name: 'Japón' },
  { code: 'KR', name: 'Corea del Sur' },
  { code: 'IN', name: 'India' },
  { code: 'SG', name: 'Singapur' },
  { code: 'PH', name: 'Filipinas' },
  { code: 'TH', name: 'Tailandia' },
  { code: 'ID', name: 'Indonesia' },
  { code: 'MY', name: 'Malasia' },
  { code: 'ZA', name: 'Sudáfrica' },
  { code: 'AE', name: 'Emiratos Árabes Unidos' },
  { code: 'IL', name: 'Israel' },
]

const BY_CODE = new Map(REGIONS.map((region) => [region.code, region]))

export const DEFAULT_COUNTRY = 'PT'

export function isCountryCode(value: string | null | undefined): value is string {
  return Boolean(value && /^[A-Z]{2}$/.test(value))
}

export function normalizeCountry(value: string | null | undefined, fallback = DEFAULT_COUNTRY): string {
  const code = value?.trim().toUpperCase()
  return isCountryCode(code) ? code : fallback
}

export function regionName(code: string): string {
  return BY_CODE.get(code)?.name ?? code
}

export function sortedRegions(): Region[] {
  const preferred = new Set(['PT', 'VE'])
  return [
    ...REGIONS.filter((region) => preferred.has(region.code)),
    ...REGIONS.filter((region) => !preferred.has(region.code)).sort((a, b) => a.name.localeCompare(b.name, 'es')),
  ]
}
