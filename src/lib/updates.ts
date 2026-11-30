export type VersionInfo = {
  version: string
  buildId: string
  buildDate?: string
}

export type UpdateDecision = 'none' | 'reload' | 'prompt'

export const UPDATE_RELOAD_KEY = 'films.update.reloadFor'
export const UPDATE_FAILED_KEY = 'films.update.failed'

export function parseVersionInfo(value: unknown): VersionInfo | null {
  if (!value || typeof value !== 'object') return null
  const record = value as { version?: unknown; buildId?: unknown; buildDate?: unknown }
  if (typeof record.version !== 'string' || !record.version) return null
  if (typeof record.buildId !== 'string' || !record.buildId) return null
  return {
    version: record.version,
    buildId: record.buildId,
    buildDate: typeof record.buildDate === 'string' ? record.buildDate : undefined,
  }
}

export function isNewerVersion(current: VersionInfo, remote: VersionInfo | null): boolean {
  if (!remote) return false
  return remote.version !== current.version || remote.buildId !== current.buildId
}

export function decideUpdate(input: {
  current: VersionInfo
  remote: VersionInfo | null
  midInteraction: boolean
  failedBuildId: string | null
}): UpdateDecision {
  if (!isNewerVersion(input.current, input.remote) || !input.remote) return 'none'
  if (input.failedBuildId && input.failedBuildId === input.remote.buildId && input.failedBuildId === `${input.remote.version}:${input.remote.buildId}`) {
    return 'prompt'
  }
  if (input.failedBuildId === updateKey(input.remote)) return 'prompt'
  if (input.midInteraction) return 'prompt'
  return 'reload'
}

export function updateKey(info: VersionInfo): string {
  return `${info.version}:${info.buildId}`
}

export function isMidInteraction(doc: Document = document): boolean {
  const el = doc.activeElement
  if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT')) return true
  if (el instanceof HTMLElement && el.isContentEditable) return true
  if (doc.querySelector('[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]')) return true
  return false
}

export function readUpdateFlag(storage: Pick<Storage, 'getItem'>, key: string): string | null {
  try {
    return storage.getItem(key)
  } catch {
    return null
  }
}

export function writeUpdateFlag(storage: Pick<Storage, 'setItem' | 'removeItem'>, key: string, value: string | null): void {
  try {
    if (value == null) storage.removeItem(key)
    else storage.setItem(key, value)
  } catch {
    // private mode
  }
}

/** Call once on boot. If a previous auto-reload did not pick up the new build, mark it failed. */
export function reconcileReloadAttempt(current: VersionInfo, storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>): string | null {
  const intended = readUpdateFlag(storage, UPDATE_RELOAD_KEY)
  if (!intended) return readUpdateFlag(storage, UPDATE_FAILED_KEY)
  if (intended === updateKey(current)) {
    writeUpdateFlag(storage, UPDATE_RELOAD_KEY, null)
    writeUpdateFlag(storage, UPDATE_FAILED_KEY, null)
    return null
  }
  writeUpdateFlag(storage, UPDATE_FAILED_KEY, intended)
  writeUpdateFlag(storage, UPDATE_RELOAD_KEY, null)
  return intended
}
