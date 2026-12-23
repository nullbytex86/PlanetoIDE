import type { AiProviderId } from '@shared/ai'
import { cx } from '../../components/ui/cx'
import { PROVIDER_ICON_REGISTRY } from './providerRegistry'

export interface ProviderIconProps {
  readonly providerId: AiProviderId
  /** Icon size in pixels (24–28 px recommended for provider rows). Defaults to 26. */
  readonly size?: number
  readonly className?: string
}

/**
 * Renders the verified local brand SVG for an AI provider from `PROVIDER_ICON_REGISTRY`.
 * Returns `null` when no verified logo exists so no fake/placeholder icon is ever drawn.
 */
export function ProviderIcon({ providerId, size = 26, className }: ProviderIconProps) {
  const asset = PROVIDER_ICON_REGISTRY[providerId]
  if (!asset) return null

  return (
    <span
      aria-hidden="true"
      style={{ width: size, height: size }}
      className={cx(
        'inline-flex shrink-0 items-center justify-center [&>svg]:h-full [&>svg]:w-full',
        asset.monochrome && 'text-[#F4F4F6]',
        className,
      )}
      dangerouslySetInnerHTML={{ __html: asset.svg }}
    />
  )
}
