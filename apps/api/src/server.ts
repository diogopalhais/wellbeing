import { serve } from '@hono/node-server'
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { cors } from 'hono/cors'
import { secureHeaders } from 'hono/secure-headers'
import { connect, LOCAL_URL, migrate } from './db.ts'
import { api, type Env } from './index.ts'

const { APP_TOKEN = '', HEALTH_TOKEN = '', CORS_ORIGINS = '', DATABASE_URL, NODE_ENV, PORT, HOST } = process.env
const origins = CORS_ORIGINS.split(',').map((o) => o.trim().replace(/\/$/, '')).filter(Boolean)

if (NODE_ENV === 'production') {
  const problems = [
    // Long random tokens cannot be guessed, so the API needs no limit on attempts.
    APP_TOKEN.length < 32 && 'APP_TOKEN must have at least 32 characters',
    HEALTH_TOKEN.length < 32 && 'HEALTH_TOKEN must have at least 32 characters',
    APP_TOKEN === HEALTH_TOKEN && 'APP_TOKEN and HEALTH_TOKEN must be different',
    !DATABASE_URL && 'DATABASE_URL must hold the address of the Postgres database',
    !origins.length && 'CORS_ORIGINS must hold the address of the web app',
  ].filter(Boolean)
  if (problems.length) {
    console.error(`The API cannot start:\n- ${problems.join('\n- ')}`)
    process.exit(1)
  }
}

const DB = connect(DATABASE_URL || LOCAL_URL)
await migrate(DB)
const app = new Hono<{ Bindings: Env }>()
app.use(secureHeaders())
app.use('/api/*', cors({ origin: origins, allowHeaders: ['Authorization', 'Content-Type'], allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'], maxAge: 86_400 }))
app.use('/api/*', bodyLimit({ maxSize: 5_000_000, onError: (c) => c.json({ error: 'Too much data' }, 413) }))
app.get('/health', async (c) => {
  await DB.query('SELECT 1')
  return c.json({ status: 'ok' })
})
app.route('/', api)

const server = serve({ fetch: (req) => app.fetch(req, { DB, APP_TOKEN, HEALTH_TOKEN }), port: Number(PORT) || 8788, hostname: HOST || '127.0.0.1' }, ({ address, port }) => console.log(`API ready at http://${address}:${port}`))
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    server.close(() => void DB.close().finally(() => process.exit()))
    // Open connections must not delay the stop.
    setTimeout(() => process.exit(), 3000).unref()
  })
}
