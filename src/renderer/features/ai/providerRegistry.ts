import type { AiProviderId } from '@shared/ai'
import claudeSvg from '../../assets/providers/claude.svg?raw'
import copilotSvg from '../../assets/providers/copilot.svg?raw'
import deepseekSvg from '../../assets/providers/deepseek.svg?raw'
import geminiSvg from '../../assets/providers/gemini.svg?raw'
import grokSvg from '../../assets/providers/grok.svg?raw'
import lmstudioSvg from '../../assets/providers/lmstudio.svg?raw'
import mistralSvg from '../../assets/providers/mistral.svg?raw'
import ollamaSvg from '../../assets/providers/ollama.svg?raw'
import openaiSvg from '../../assets/providers/openai.svg?raw'
import openrouterSvg from '../../assets/providers/openrouter.svg?raw'

export interface ProviderIconAsset {
  readonly svg: string
  /** True when the upstream SVG uses `currentColor` and should inherit light foreground ink. */
  readonly monochrome: boolean
  readonly source: string
  readonly assetPath: string
}

/**
 * Central registry mapping each AI provider ID to its verified local SVG asset.
 * Providers without a verified brand logo intentionally map to `null` (no fabricated icons).
 */
export const PROVIDER_ICON_REGISTRY: Readonly<Record<AiProviderId, ProviderIconAsset | null>> = {
  anthropic: {
    svg: claudeSvg,
    monochrome: false,
    source: '@lobehub/icons-static-svg@1.107.0 (claude-color.svg)',
    assetPath: 'src/renderer/assets/providers/claude.svg',
  },
  openai: {
    svg: openaiSvg,
    monochrome: true,
    source: '@lobehub/icons-static-svg@1.107.0 (openai.svg)',
    assetPath: 'src/renderer/assets/providers/openai.svg',
  },
  gemini: {
    svg: geminiSvg,
    monochrome: false,
    source: '@lobehub/icons-static-svg@1.107.0 (gemini-color.svg)',
    assetPath: 'src/renderer/assets/providers/gemini.svg',
  },
  deepseek: {
    svg: deepseekSvg,
    monochrome: false,
    source: '@lobehub/icons-static-svg@1.107.0 (deepseek-color.svg)',
    assetPath: 'src/renderer/assets/providers/deepseek.svg',
  },
  ollama: {
    svg: ollamaSvg,
    monochrome: true,
    source: '@lobehub/icons-static-svg@1.107.0 (ollama.svg)',
    assetPath: 'src/renderer/assets/providers/ollama.svg',
  },
  mistral: {
    svg: mistralSvg,
    monochrome: false,
    source: '@lobehub/icons-static-svg@1.107.0 (mistral-color.svg)',
    assetPath: 'src/renderer/assets/providers/mistral.svg',
  },
  openrouter: {
    svg: openrouterSvg,
    monochrome: true,
    source: '@lobehub/icons-static-svg@1.107.0 (openrouter.svg)',
    assetPath: 'src/renderer/assets/providers/openrouter.svg',
  },
  xai: {
    svg: grokSvg,
    monochrome: true,
    source: '@lobehub/icons-static-svg@1.107.0 (grok.svg)',
    assetPath: 'src/renderer/assets/providers/grok.svg',
  },
  copilot: {
    svg: copilotSvg,
    monochrome: true,
    source: '@lobehub/icons-static-svg@1.107.0 (githubcopilot.svg)',
    assetPath: 'src/renderer/assets/providers/copilot.svg',
  },
  lmstudio: {
    svg: lmstudioSvg,
    monochrome: true,
    source: '@lobehub/icons-static-svg@1.107.0 (lmstudio.svg)',
    assetPath: 'src/renderer/assets/providers/lmstudio.svg',
  },
  lemonade: null,
  custom: null,
}
