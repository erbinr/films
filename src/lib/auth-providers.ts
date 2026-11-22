export const oauthProviders = [
  { id: 'google' as const, label: 'Continuar con Google' },
  // Apple: añade { id: 'apple' as const, label: 'Continuar con Apple' }
  // y activa el proveedor en Supabase. signInWithOAuth ya acepta 'apple'.
]
