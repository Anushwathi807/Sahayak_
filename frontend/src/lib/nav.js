// The app's map: four areas, each a colour from the schoolroom palette. The desktop bar, its
// drop-down panels, the section strip under it and the phone tab bar all read from this list.
export const AREAS = [
  {
    id: 'overview',
    label: 'Home',
    icon: 'home',
    theme: { accent: '#0277a3', deep: '#01457a', tint: '#e1f1f7' }, // ocean
    blurb: 'Today at a glance, and how your class is doing.',
    items: [
      { to: '/home', label: 'Home', icon: 'home', also: ['/content'], hint: "Ask Sahayak, today's periods, fact of the day" },
      { to: '/analytics', label: 'Analytics', icon: 'monitoring', hint: 'Grade bands and who needs help first' },
    ],
  },
  {
    id: 'plan',
    label: 'Plan',
    icon: 'calendar_view_week',
    theme: { accent: '#4f6f00', deep: '#1e3700', tint: '#eef5d8' }, // leaf and forest
    blurb: 'Plan the week, then the whole term.',
    items: [
      { to: '/lesson-planner', label: 'Lesson planner', icon: 'calendar_view_week', hint: 'A fair multi-grade week, rotated by code' },
      { to: '/term-planner', label: 'Term planner', icon: 'event_note', hint: 'Chapters spread around holidays and exams' },
    ],
  },
  {
    id: 'prepare',
    label: 'Prepare',
    icon: 'auto_stories',
    theme: { accent: '#1d7a82', deep: '#1d4f58', tint: '#e0f3f4' }, // teal
    blurb: 'Stories, pictures and projects in your language.',
    items: [
      { to: '/library', label: 'Library', icon: 'menu_book', hint: 'Everything you made, and your textbook pages' },
      { to: '/visual-aid', label: 'Visual aids', icon: 'schema', hint: 'A picture and a blackboard diagram' },
      { to: '/projects', label: 'Project ideas', icon: 'science', hint: 'Projects per grade, materials sorted by cost' },
    ],
  },
  {
    id: 'assess',
    label: 'Assess',
    icon: 'assignment',
    theme: { accent: '#01457a', deep: '#001b4a', tint: '#e3ecf5' }, // deep blue and navy
    blurb: 'Worksheets, checking, reading and marks.',
    items: [
      { to: '/worksheets', label: 'Worksheets', icon: 'assignment', hint: 'Multi-grade worksheets with answer keys' },
      { to: '/answer-sheets', label: 'Check answer sheets', icon: 'fact_check', hint: 'Photograph a sheet, review the marks' },
      { to: '/reading', label: 'Reading check', icon: 'record_voice_over', hint: 'Accuracy and words per minute, aloud' },
      { to: '/students', label: 'Students and marks', icon: 'groups', hint: 'Roster, quizzes and parent messages' },
    ],
  },
]

export const SETTINGS = { to: '/settings', label: 'Settings', icon: 'settings' }
const ACCOUNT = { id: 'account', label: 'Account', icon: 'settings', theme: { accent: '#4a5866', deep: '#2c3844', tint: '#e8eff3' }, items: [SETTINGS] }

const matches = (item, pathname) =>
  pathname === item.to || pathname.startsWith(`${item.to}/`) || item.also?.some((p) => pathname.startsWith(p))

export function areaFor(pathname = '') {
  if (matches(SETTINGS, pathname)) return ACCOUNT
  return AREAS.find((area) => area.items.some((item) => matches(item, pathname))) ?? AREAS[0]
}

export function isCurrent(item, pathname) {
  return matches(item, pathname)
}
