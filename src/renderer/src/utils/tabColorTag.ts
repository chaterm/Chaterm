import { getAssetColorTagColor } from '../../../shared/assetColorTag'

/**
 * Mark a dockview tab element with its asset's color tag.
 * The color is exposed as the --tab-color-tag CSS variable and the
 * has-color-tag class, which the layout styles as a dot before the title.
 * An unknown or empty tag leaves the element untouched.
 */
export function decorateTabWithColorTag(tabElement: HTMLElement | null | undefined, colorTag: unknown): void {
  const color = getAssetColorTagColor(colorTag)
  if (!tabElement || !color) return
  tabElement.classList.add('has-color-tag')
  tabElement.style.setProperty('--tab-color-tag', color)
}
