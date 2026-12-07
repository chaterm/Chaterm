import { Tooltip } from 'ant-design-vue'

// Seconds the pointer must rest on a trigger before its tooltip opens. Ant
// Design's 0.1 makes every button flash a tooltip as the pointer crosses a
// toolbar.
export const TOOLTIP_MOUSE_ENTER_DELAY = 0.5

/**
 * Ant Design Vue has no app-wide setting for the tooltip delay, so change the
 * component's own default. A tooltip that sets mouse-enter-delay keeps its
 * value. Call before the app mounts.
 */
export function applyTooltipDefaults(): void {
  const props = Tooltip.props as Record<string, { default?: unknown }>
  props.mouseEnterDelay.default = TOOLTIP_MOUSE_ENTER_DELAY
}
