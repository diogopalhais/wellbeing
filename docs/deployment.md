# Deploy your own copy

The API and its Postgres database run in two containers, for example on [Coolify](https://coolify.io). The web app is static files on Cloudflare. You need a domain in your Cloudflare account. The examples use `wellbeing.example.com` for the web app and `api.wellbeing.example.com` for the API.

## API on Coolify

1. Create two different tokens and a database password with `openssl rand -hex 32`, three values in all.
2. Add a DNS record for `api.wellbeing.example.com` that points to your server. In Cloudflare, use “DNS only”, so Coolify can create the certificate.
3. In Coolify, create a Docker Compose application from your repository, with the branch `main` and the file `compose.yaml`.
4. Set the variables `APP_TOKEN`, `HEALTH_TOKEN`, `POSTGRES_PASSWORD` and `CORS_ORIGINS=https://wellbeing.example.com`. The API does not start when a token is missing or too short. Postgres takes the password only at its first start, so do not change it later.
5. Give the service `api` the domain `https://api.wellbeing.example.com:3000`. The port tells Coolify where the container listens. The public address has no port.
6. Deploy, and open `https://api.wellbeing.example.com/health`. It answers `{"status":"ok"}`.
7. Turn on automatic deployment, so each push to `main` updates the API.

The API creates and updates the tables when it starts. The database has no public address.

Any other host with Docker also works: copy `.env.example` to `.env` and run `docker compose up -d`. Then add your own HTTPS proxy in front of port 3000.

## Web app on Cloudflare

```bash
pnpm --filter @wellbeing/web exec wrangler login
VITE_API_URL=https://api.wellbeing.example.com WEB_DOMAIN=wellbeing.example.com pnpm deploy:web
```

Wrangler creates the DNS record and the certificate. If the domain already has a DNS record, delete that record first.

To publish on each push, set these in the GitHub repository:

- Secrets: `CLOUDFLARE_API_TOKEN` (Workers Scripts: Edit, Workers Routes: Edit, Zone: Read, DNS: Edit) and `CLOUDFLARE_ACCOUNT_ID`
- Variables: `VITE_API_URL` and `WEB_DOMAIN`

## Backups

All data is in Postgres, on the volume `postgres`. Make a copy on the server:

```bash
docker exec <db container> pg_dump -U postgres -Fc wellbeing > "wellbeing-$(date +%F).dump"
```

This puts a copy back and replaces what is there:

```bash
docker exec -i <db container> pg_restore -U postgres -d wellbeing --clean --if-exists < wellbeing-2026-12-29.dump
```

The copy holds your health data and routes, so keep it private. Try to restore it once, so you know that it works.
