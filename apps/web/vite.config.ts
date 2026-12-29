import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv, type Plugin } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

/**
 * Security headers for the static files. The browser may contact only the web app and the API.
 * There is no long cache time: it would also apply to errors, and the service worker already keeps the files.
 */
function headers(api: string): Plugin {
  const csp = ["default-src 'self'", `connect-src 'self'${api && ` ${new URL(api).origin}`}`, "img-src 'self' data:", "font-src 'self' data:", "object-src 'none'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'"].join('; ')
  const source = `/*
  Content-Security-Policy: ${csp}
  Strict-Transport-Security: max-age=31536000
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer
  X-Robots-Tag: noindex
`
  return {
    name: 'headers',
    apply: 'build',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: '_headers', source })
    },
  }
}

/** Makes the app installable, and keeps its files on the device so it opens without a connection. */
const pwa = VitePWA({
  // main.tsx starts a new version when the app opens, never while a person uses it.
  registerType: 'prompt',
  injectRegister: false,
  manifest: {
    id: '/',
    name: 'Wellbeing',
    short_name: 'Wellbeing',
    description: 'See how your days feel, together with your sleep and workouts.',
    lang: 'en',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#0d0d0c',
    theme_color: '#0d0d0c',
    categories: ['health', 'lifestyle'],
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icon-mask.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  },
  workbox: {
    globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2}'],
    // Files such as the Shortcut must reach the server, not the start page.
    navigateFallbackDenylist: [/^\/api\//, /\.\w+$/],
  },
})

export default defineConfig(({ mode }) => ({
  plugins: [react(), pwa, headers(loadEnv(mode, import.meta.dirname, 'VITE_').VITE_API_URL ?? '')],
  server: { port: 5174, proxy: { '/api': process.env.API_URL ?? 'http://127.0.0.1:8788' } },
}))
