// Color tags a user can assign to an asset, e.g. red for production hosts.
// The tag is shown on the asset's terminal tab and as a strip above its terminal.

export const ASSET_COLOR_TAGS = [
  { id: 'red', color: '#e5484d' },
  { id: 'orange', color: '#f76b15' },
  { id: 'yellow', color: '#e2a900' },
  { id: 'green', color: '#30a46c' },
  { id: 'blue', color: '#3e8eed' },
  { id: 'purple', color: '#8e4ec6' }
] as const

export type AssetColorTagId = (typeof ASSET_COLOR_TAGS)[number]['id']

// Returns the tag id when it is a known tag, otherwise null (no tag).
export function normalizeAssetColorTag(value: unknown): AssetColorTagId | null {
  return ASSET_COLOR_TAGS.find((tag) => tag.id === value)?.id ?? null
}

// CSS color of a tag id, or an empty string when the id is not a known tag.
export function getAssetColorTagColor(value: unknown): string {
  return ASSET_COLOR_TAGS.find((tag) => tag.id === value)?.color ?? ''
}
