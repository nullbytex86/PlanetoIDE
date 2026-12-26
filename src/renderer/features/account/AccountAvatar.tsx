import type { GitHubAccount } from '@shared/account'
import { CircleUserRound } from 'lucide-react'
import { useState } from 'react'
import { cx } from '../../components/ui/cx'

function initialsOf(account: GitHubAccount): string {
  const source = (account.name?.trim() || account.login).trim()
  const [first, second] = source.split(/[\s._-]+/).filter(Boolean)
  if (first !== undefined && second !== undefined) {
    return `${first[0] ?? ''}${second[0] ?? ''}`.toUpperCase()
  }
  return source.slice(0, 2).toUpperCase()
}

export function AccountAvatar(props: {
  readonly account: GitHubAccount | null
  readonly size: 'sm' | 'lg'
  readonly active?: boolean
  readonly ringSurface?: 'activitybar' | 'card'
}) {
  const { account, size, active = false, ringSurface = 'card' } = props
  const [failedSrc, setFailedSrc] = useState<string | null>(null)

  const avatarUrl = account?.avatarUrl ?? null
  const showImage = avatarUrl !== null && avatarUrl !== failedSrc
  const isSmall = size === 'sm'
  const ringOffset = ringSurface === 'activitybar' ? 'ring-offset-activitybar' : 'ring-offset-card'
  const dotRing = ringSurface === 'activitybar' ? 'ring-activitybar' : 'ring-card'

  if (account === null) {
    return (
      <CircleUserRound
        aria-hidden="true"
        className={isSmall ? 'size-icon-lg' : 'text-fg-secondary size-6'}
        strokeWidth={1.75}
      />
    )
  }

  return (
    <span className={cx('relative inline-flex shrink-0', isSmall ? 'size-6' : 'size-12')}>
      {showImage ? (
        <img
          src={avatarUrl}
          alt=""
          onError={() => setFailedSrc(avatarUrl)}
          className={cx(
            'size-full rounded-full object-cover transition-shadow',
            active
              ? `ring-accent-orange ring-2 ring-offset-1 ${ringOffset}`
              : 'ring-1 ring-white/15',
          )}
        />
      ) : (
        <span
          aria-hidden="true"
          className={cx(
            'bg-elevated text-fg flex size-full items-center justify-center rounded-full font-semibold tracking-tight select-none',
            isSmall ? 'text-[10px]' : 'text-[15px]',
            active
              ? `ring-accent-orange ring-2 ring-offset-1 ${ringOffset}`
              : 'ring-1 ring-white/15',
          )}
        >
          {initialsOf(account)}
        </span>
      )}
      <span
        aria-hidden="true"
        className={cx(
          'bg-success absolute rounded-full ring-2',
          dotRing,
          isSmall ? '-right-0.5 -bottom-0.5 size-2' : 'right-0 bottom-0 size-2.5',
        )}
      />
    </span>
  )
}
