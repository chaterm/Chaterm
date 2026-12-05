<template>
  <svg
    class="settings-nav-icon"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.7"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <path
      v-for="d in ICON_PATHS[name]"
      :key="d"
      :d="d"
    />
  </svg>
</template>

<script setup lang="ts">
// Outline icons of the settings navigation, drawn in the same style as the left sidebar icons.
export type SettingsNavIconName =
  | 'general'
  | 'terminal'
  | 'extensions'
  | 'models'
  | 'billing'
  | 'aiPreferences'
  | 'mcp'
  | 'rules'
  | 'shortcuts'
  | 'trustedDevices'
  | 'privacy'
  | 'about'
  | 'documentation'

const ICON_PATHS: Record<SettingsNavIconName, string[]> = {
  general: [
    'M10.27 4.8 10.72 2.49h2.56l.45 2.31 2.14.89 1.95-1.32 1.81 1.81-1.32 1.95.89 2.14 2.31.45v2.56l-2.31.45-.89 2.14 1.32 1.95-1.81 1.81-1.95-1.32-2.14.89-.45 2.31h-2.56l-.45-2.31-2.14-.89-1.95 1.32-1.81-1.81 1.32-1.95-.89-2.14-2.31-.45v-2.56l2.31-.45.89-2.14-1.32-1.95 1.81-1.81 1.95 1.32z',
    'M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0z'
  ],
  terminal: ['M6 4h12a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3z', 'm7.5 9.5 3 2.5-3 2.5', 'M13 15h3.5'],
  extensions: [
    'M5 3.5h4A1.5 1.5 0 0 1 10.5 5v4A1.5 1.5 0 0 1 9 10.500H5A1.5 1.5 0 0 1 3.5 9V5A1.5 1.5 0 0 1 5 3.5z',
    'M5 13.5h4a1.5 1.5 0 0 1 1.5 1.5v4A1.5 1.5 0 0 1 9 20.500H5A1.5 1.5 0 0 1 3.5 19v-4A1.5 1.5 0 0 1 5 13.5z',
    'M15 13.5h4a1.5 1.5 0 0 1 1.5 1.5v4a1.5 1.5 0 0 1-1.5 1.500h-4a1.5 1.5 0 0 1-1.5-1.5v-4a1.5 1.5 0 0 1 1.5-1.5z',
    'M17 3.2 20.8 7 17 10.8 13.2 7z'
  ],
  models: ['M12 2.8 20 7.2v9.6l-8 4.4-8-4.4V7.2z', 'M4.3 7.4 12 11.8l7.7-4.4', 'M12 11.8v9'],
  billing: ['M5 5h14a2.5 2.5 0 0 1 2.5 2.5v9A2.5 2.5 0 0 1 19 19H5a2.5 2.5 0 0 1-2.5-2.5v-9A2.5 2.5 0 0 1 5 5z', 'M2.5 10h19', 'M6.5 15H10'],
  aiPreferences: ['M4 7h9', 'M17 7h3', 'M4 17h3', 'M11 17h9', 'M17 7a2 2 0 1 1-4 0 2 2 0 0 1 4 0z', 'M11 17a2 2 0 1 1-4 0 2 2 0 0 1 4 0z'],
  mcp: ['M9 3v5', 'M15 3v5', 'M6.5 8h11v3.5a5.5 5.5 0 0 1-11 0V8z', 'M12 17v4'],
  rules: ['M12 3 4.5 6v5.5c0 4.5 3 8 7.5 9.500 4.5-1.5 7.5-5 7.5-9.5V6L12 3z', 'm9 12 2.2 2.2L15.2 10'],
  shortcuts: [
    'M5 6h14a2.5 2.5 0 0 1 2.5 2.5v7A2.5 2.5 0 0 1 19 18H5a2.5 2.5 0 0 1-2.5-2.5v-7A2.5 2.5 0 0 1 5 6z',
    'M6.5 10h.01',
    'M10 10h.01',
    'M13.5 10h.01',
    'M17 10h.01',
    'M8 14h8'
  ],
  trustedDevices: ['M9.5 2.5h5A2.5 2.5 0 0 1 17 5v14a2.5 2.5 0 0 1-2.5 2.500h-5A2.5 2.5 0 0 1 7 19V5a2.5 2.5 0 0 1 2.5-2.5z', 'M11 18h2'],
  privacy: [
    'M7 10.5h10a2.5 2.5 0 0 1 2.5 2.5v5a2.5 2.5 0 0 1-2.5 2.500H7A2.5 2.5 0 0 1 4.5 18v-5A2.5 2.5 0 0 1 7 10.5z',
    'M8 10.5v-3a4 4 0 0 1 8 0v3'
  ],
  about: ['M20.5 12a8.5 8.5 0 1 1-17 0 8.5 8.5 0 0 1 17 0z', 'M12 11v5', 'M12 8h.01'],
  documentation: [
    'M12 6.5c-1.5-1.3-3.7-2-7-2a1 1 0 0 0-1 1v11.8a1 1 0 0 0 1 1c3.3 0 5.5.7 7 2 1.5-1.3 3.7-2 7-2a1 1 0 0 0 1-1V5.5a1 1 0 0 0-1-1c-3.3 0-5.5.7-7 2z',
    'M12 6.5v13.8'
  ]
}

defineProps<{ name: SettingsNavIconName }>()
</script>

<style lang="less" scoped>
.settings-nav-icon {
  flex-shrink: 0;
  width: 16px;
  height: 16px;
  margin-right: 8px;
}
</style>
