import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv, type Plugin } from 'vite'

/** Security headers for the static files. The browser may contact only the web app and the API. */
function headers(api: string): Plugin {
  const csp = ["default-src 'self'", `connect-src 'self'${api && ` ${new URL(api).origin}`}`, "img-src 'self' data:", "font-src 'self' data:", "object-src 'none'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'"].join('; ')
  const source = `/*
  Content-Security-Policy: ${csp}
  Strict-Transport-Security: max-age=31536000
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer
  X-Robots-Tag: noindex
/assets/*
  Cache-Control: public, max-age=31536000, immutable
`
  return {
    name: 'headers',
    apply: 'build',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: '_headers', source })
    },
  }
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), headers(loadEnv(mode, import.meta.dirname, 'VITE_').VITE_API_URL ?? '')],
  server: { port: 5174, proxy: { '/api': process.env.API_URL ?? 'http://127.0.0.1:8788' } },
}))
