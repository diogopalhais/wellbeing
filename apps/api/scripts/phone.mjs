// For experiments: lets an iPhone on the same Wi-Fi send Apple Health data to the API on this Mac.
// It accepts only that one request, so the rest of the API stays private to the Mac. It also creates the Shortcut.
import { execFileSync } from 'node:child_process'
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { networkInterfaces } from 'node:os'
import { join } from 'node:path'

const PORT = 8790
const HOURS = 8
const API = process.env.API_URL ?? 'http://127.0.0.1:8788'
const folder = join(import.meta.dirname, '../.phone')
const healthToken = process.env.HEALTH_TOKEN ?? 'dev-health'

const host = Object.values(networkInterfaces()).flat().find((a) => a.family === 'IPv4' && !a.internal && /^(192\.168|10|172\.(1[6-9]|2\d|3[01]))\./.test(a.address))?.address
if (!host) throw new Error('This Mac has no address on a local network.')
const address = `http://${host}:${PORT}`

mkdirSync(folder, { recursive: true })
const config = join(folder, 'config.json')
const saved = existsSync(config) ? JSON.parse(readFileSync(config, 'utf8')) : {}
const token = saved.token ?? randomBytes(24).toString('base64url')
const shortcut = join(folder, 'Wellbeing Sync.shortcut')
execFileSync(process.execPath, [join(import.meta.dirname, 'shortcut.mjs'), shortcut, address, token], { stdio: ['ignore', 'inherit', 'ignore'] })
writeFileSync(config, JSON.stringify({ token }), { mode: 0o600 })

const allowed = (header = '') => {
  const [a, b] = [header, `Bearer ${token}`].map((t) => Buffer.from(t))
  return a.length === b.length && timingSafeEqual(a, b)
}

createServer(async (req, res) => {
  const answer = (status, body) => {
    console.log(new Date().toLocaleTimeString(), req.method, req.url, status)
    res.writeHead(status, { 'Content-Type': 'application/json' }).end(body)
  }
  try {
    if (req.method !== 'POST' || req.url !== '/api/health-samples') return answer(404, '{"error":"Not found"}')
    if (!allowed(req.headers.authorization)) return answer(401, '{"error":"Invalid or missing token"}')
    const chunks = []
    let size = 0
    for await (const chunk of req) {
      size += chunk.length
      if (size > 3_000_000) return answer(413, '{"error":"Too much data"}')
      chunks.push(chunk)
    }
    const reply = await fetch(`${API}/api/health-samples`, { method: 'POST', headers: { Authorization: `Bearer ${healthToken}` }, body: Buffer.concat(chunks) })
    answer(reply.status, await reply.text())
  } catch (e) {
    answer(502, JSON.stringify({ error: `The app on the Mac did not answer: ${e.message}` }))
  }
}).listen(PORT, host, () => console.log(`Ready at ${address} for ${HOURS} hours. Send "${shortcut}" to your iPhone with AirDrop.`))
setTimeout(() => process.exit(), HOURS * 3_600_000)
