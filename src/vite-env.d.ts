export {}

declare global {
  const __APP_VERSION__: string
  const __BUILD_ID__: string
  const __BUILD_DATE__: string
}

declare global {
  interface ImportMetaEnv {
    readonly VITE_SUPABASE_URL?: string
    readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string
    readonly VITE_GOOGLE_CLIENT_ID?: string
  }
}
