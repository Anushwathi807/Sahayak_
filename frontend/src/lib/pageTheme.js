import { areaFor } from './nav'

// Each area of the app carries one colour from the schoolroom palette (see lib/nav.js): the
// section strip, the current tab and the current wizard step take it from here.
export function pageThemeFor(pathname = '') {
  return areaFor(pathname).theme
}

export function pageAccentFor(pathname = '') {
  return pageThemeFor(pathname).accent
}
