// Builds the web app and publishes it to Cloudflare. It needs the two addresses of your copy:
// VITE_API_URL=https://api.wellbeing.example.com WEB_DOMAIN=wellbeing.example.com pnpm deploy:web
import { execFileSync } from 'node:child_process'

const { VITE_API_URL, WEB_DOMAIN } = process.env
if (!/^https:\/\/[^/]+$/.test(VITE_API_URL ?? '')) throw new Error('Set VITE_API_URL to the address of the API, such as https://api.wellbeing.example.com')
if (!/^[a-z0-9.-]+\.[a-z]+$/.test(WEB_DOMAIN ?? '')) throw new Error('Set WEB_DOMAIN to the domain of the web app, such as wellbeing.example.com')
const run = (...args) => execFileSync('pnpm', ['--filter', '@wellbeing/web', ...args], { stdio: 'inherit' })
run('build')
run('exec', 'wrangler', 'deploy', '--domain', WEB_DOMAIN)
