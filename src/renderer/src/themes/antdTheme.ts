import { theme } from 'ant-design-vue'
import type { ThemePreset } from '../../../shared/themes/types'

// Field tokens point at the theme's CSS variables instead of concrete colors.
// Ant Design writes component tokens into its stylesheet verbatim, so inputs
// and selects follow the active theme, including the translucent surfaces of
// background-image mode, without per-component style overrides.
const FIELD_TOKENS = {
  colorText: 'var(--text-color)',
  colorTextPlaceholder: 'var(--text-color-tertiary)',
  colorBgContainer: 'var(--bg-color-secondary)',
  colorBorder: 'var(--border-color)',
  // Hover and focus border, and the focus ring around it
  colorPrimaryHover: 'var(--primary-color)',
  controlOutline: 'color-mix(in srgb, var(--primary-color) 20%, transparent)'
}

// The default button sits on the same surface as a field, with a lighter border
// so it keeps its shape on panels of that same color. Hover and active keep Ant
// Design's derived primary shades.
const BUTTON_TOKENS = {
  colorText: FIELD_TOKENS.colorText,
  colorBgContainer: FIELD_TOKENS.colorBgContainer,
  colorBorder: 'var(--border-color-light)'
}

// Select shares the field tokens for its trigger and adds the dropdown's.
const SELECT_TOKENS = {
  ...FIELD_TOKENS,
  // Dropdown panel, hovered option, selected option
  colorBgElevated: 'var(--bg-color-secondary)',
  controlItemBgHover: 'var(--hover-bg-color)',
  controlItemBgActive: 'var(--active-bg-color)'
}

// Dropdown menus and cascader panels use the same surface and item tints as the
// select dropdown.
const OVERLAY_TOKENS = {
  colorText: FIELD_TOKENS.colorText,
  colorBgElevated: SELECT_TOKENS.colorBgElevated,
  controlItemBgHover: SELECT_TOKENS.controlItemBgHover,
  controlItemBgActive: SELECT_TOKENS.controlItemBgActive,
  controlItemBgActiveHover: SELECT_TOKENS.controlItemBgActive,
  // Divider between cascader columns
  colorSplit: 'var(--border-color-light)'
}

const COMPONENT_TOKENS = {
  Input: FIELD_TOKENS,
  Select: SELECT_TOKENS,
  Dropdown: OVERLAY_TOKENS,
  Cascader: OVERLAY_TOKENS,
  // Popconfirm bubbles sit on the same surface as the other overlays
  Popover: { colorBgElevated: SELECT_TOKENS.colorBgElevated, colorText: FIELD_TOKENS.colorText, colorTextHeading: FIELD_TOKENS.colorText },
  Popconfirm: { colorText: FIELD_TOKENS.colorText },
  // Tooltips use the overlay surface instead of Ant Design's fixed gray
  Tooltip: { colorBgDefault: SELECT_TOKENS.colorBgElevated, colorTextLightSolid: FIELD_TOKENS.colorText },
  Button: BUTTON_TOKENS,
  // Form labels and radio labels use the plain text color rather than Ant Design's translucent one
  Form: { colorTextHeading: FIELD_TOKENS.colorText },
  Radio: { colorText: FIELD_TOKENS.colorText }
}

// Ant Design's dark algorithm darkens the primary seed (#3b82f6 becomes #3572d4),
// which would leave its buttons, switches and links a shade off from everything
// styled with --primary-color. Keep the preset's accent exactly as given.
// The status colors are kept the same way, so a danger button or a form error
// is the same red as everything styled with --error-color.
const darkAlgorithm: typeof theme.darkAlgorithm = (seed, mapToken) => ({
  ...theme.darkAlgorithm(seed, mapToken),
  colorPrimary: seed.colorPrimary,
  colorError: seed.colorError,
  colorSuccess: seed.colorSuccess,
  colorWarning: seed.colorWarning
})

/**
 * Ant Design theme for a preset: the dark or light algorithm by appearance,
 * seeded with the preset's accent and text color. Only dark themes seed the
 * background. Seeding it on a light theme turns inputs, dropdowns and modals
 * from white into the page's off-white.
 */
export function buildAntdTheme({ appearance, uiTokens }: ThemePreset) {
  const token = {
    colorPrimary: uiTokens['--button-bg-color'],
    colorTextBase: uiTokens['--text-color'],
    colorError: uiTokens['--error-color'],
    colorSuccess: uiTokens['--success-color'],
    colorWarning: uiTokens['--warning-color']
  }
  return appearance === 'dark'
    ? { algorithm: darkAlgorithm, token: { ...token, colorBgBase: uiTokens['--bg-color'] }, components: COMPONENT_TOKENS }
    : { algorithm: theme.defaultAlgorithm, token, components: COMPONENT_TOKENS }
}
