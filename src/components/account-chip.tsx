import { Link } from 'react-router-dom'
import type { SessionUser } from '@/lib/types'

export function AccountChip({ user, className = '' }: { user: SessionUser; className?: string }) {
  return (
    <Link to="/ajustes" className={`inline-flex min-h-11 items-center gap-2 ${className}`}>
      {user.avatarUrl ? (
        <img src={user.avatarUrl} alt="" className="size-8 rounded-full object-cover" />
      ) : (
        <span className="grid size-8 place-items-center rounded-full bg-[var(--accent)] text-sm font-semibold text-[#1a140c]">
          {user.name.slice(0, 1).toUpperCase()}
        </span>
      )}
      <span className="max-w-28 truncate text-sm">{user.name}</span>
    </Link>
  )
}
