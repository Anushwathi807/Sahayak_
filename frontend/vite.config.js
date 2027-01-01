import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

// Settings a deployed build cannot work without. Without VITE_API_BASE the site would quietly
// call http://localhost:8000 and fail for every teacher, so builds on CI stop instead.
const REQUIRED_ON_CI = ['VITE_API_BASE', 'VITE_FIREBASE_API_KEY', 'VITE_FIREBASE_AUTH_DOMAIN', 'VITE_FIREBASE_PROJECT_ID', 'VITE_FIREBASE_APP_ID']

// https://vite.dev/config/
export default defineConfig(({ command, mode }) => {
  if (command === 'build' && process.env.CI) {
    const env = { ...loadEnv(mode, process.cwd()), ...process.env }
    const missing = REQUIRED_ON_CI.filter((name) => !env[name])
    if (missing.length) throw new Error(`Missing build settings: ${missing.join(', ')}. Add them as GitHub repository variables.`)
    if (/localhost|127\.0\.0\.1/.test(env.VITE_API_BASE)) throw new Error('VITE_API_BASE points at localhost; set it to the deployed backend address.')
  }
  return { plugins: [react(), tailwindcss()] }
})
