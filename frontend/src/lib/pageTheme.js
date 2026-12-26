// One accent per area of the app, so each page carries its own quiet colour: the header mark,
// the panel ticks, the current step and the nav preview all take it from here. Hues sit in the
// same muted register as the chalk frame; buttons, links and scores keep their fixed meanings.
const THEMES = {
  '/home': { accent: '#1b6e66', deep: '#134f49', tint: '#e2efed', icon: 'home' },
  '/content': { accent: '#9c4257', deep: '#742f40', tint: '#f7e9ec', icon: 'auto_stories' },
  '/analytics': { accent: '#0f6f8c', deep: '#0b5266', tint: '#e4f1f5', icon: 'monitoring' },
  '/lesson-planner': { accent: '#2f6b45', deep: '#224f33', tint: '#e6f2e9', icon: 'calendar_view_week' },
  '/term-planner': { accent: '#3f6a2f', deep: '#2e4f22', tint: '#e8f1e3', icon: 'event_note' },
  '/answer-sheets': { accent: '#7a4a8c', deep: '#5b3669', tint: '#f1e9f4', icon: 'fact_check' },
  '/reading': { accent: '#a0522d', deep: '#7a3e22', tint: '#f8ebe3', icon: 'record_voice_over' },
  '/library': { accent: '#8a5a18', deep: '#664110', tint: '#f7eedd', icon: 'menu_book' },
  '/visual-aid': { accent: '#2c5f9e', deep: '#204675', tint: '#e7eef7', icon: 'schema' },
  '/projects': { accent: '#8e3d63', deep: '#6a2d49', tint: '#f6e8ee', icon: 'science' },
  '/worksheets': { accent: '#6b4fa0', deep: '#513a7a', tint: '#efeaf6', icon: 'assignment' },
  '/students': { accent: '#4a6b66', deep: '#37504c', tint: '#e9f0ee', icon: 'groups' },
  '/settings': { accent: '#55606b', deep: '#3f4850', tint: '#eaedf0', icon: 'settings' },
}

const FALLBACK = { accent: '#1b6e66', deep: '#134f49', tint: '#e2efed', icon: 'home' }

// The longest matching route prefix wins, so nested views inherit their section's colour.
export function pageThemeFor(pathname = '') {
  let best = null
  for (const route of Object.keys(THEMES)) {
    if (pathname === route || pathname.startsWith(`${route}/`)) {
      if (!best || route.length > best.length) best = route
    }
  }
  return best ? THEMES[best] : FALLBACK
}

export function pageAccentFor(pathname = '') {
  return pageThemeFor(pathname).accent
}

export function pageIconFor(pathname = '') {
  return pageThemeFor(pathname).icon
}
