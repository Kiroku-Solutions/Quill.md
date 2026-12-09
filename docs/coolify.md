# Deploy Backend Proxy with Coolify

The root `docker-compose.yml` deploys **only the backend** (`proxy` + `server`), so the static frontend can stay on Cloudflare Workers / Pages.

## 1. Coolify (Backend Proxy)

Create an application from this Git repository using the **Docker Compose** build pack:

- Branch: `main`
- Base directory: `/`
- Compose file: `/docker-compose.yml`

Attach a subdomain under the **same registrable domain** as the frontend (for example, `https://quill-proxy.example.org` when the frontend runs at `https://quillmd.example.org`) to the **`proxy`** service on container port **`80`**. Using a sibling subdomain keeps `__Host-*` `SameSite=Strict` cookies same-site across browsers.

Set these runtime environment variables in Coolify before deploying:

```dotenv
QUILL_TEAM_ORIGIN=https://quillmd.example.org
QUILL_PROJECT_KEY=<64 hexadecimal characters>
```

- `QUILL_TEAM_ORIGIN` must match the **frontend** public HTTPS URL exactly, with no trailing slash.
- Generate `QUILL_PROJECT_KEY` once with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`, mark it as a secret, and back it up separately from SQLite.

Deploy. `proxy` (Caddy) routes `/api/team/*` to `server:8080`, `/team-ws*` to `server:1234`, and `/health` to `200 OK`. Do not expose `server` ports publicly.

## 2. Cloudflare Tunnel (if Coolify is behind a Tunnel)

- Create one Public Hostname (`quill-proxy.example.org`) pointing to Coolify's proxy (`http://localhost:80` or Traefik).
- Ensure **WebSockets** are enabled in Cloudflare Dashboard -> Network.

## 3. Cloudflare Workers (Frontend)

Set this build environment variable in Cloudflare Workers and redeploy the frontend:

```dotenv
VITE_TEAM_PROXY_URL=https://quill-proxy.example.org
```

`pnpm build` embeds the proxy URL in team requests (`/api/team/*` and `/team-ws`) and automatically adds that exact origin to `connect-src` in `build/_headers` and `build/index.html`.

## 4. Provision a Repository

Open the Coolify terminal for the running `server` container (`/app`):

```sh
printf 'Repository token: '
stty -echo
read -r TOKEN
stty echo
printf '\n'
printf '%s' "$TOKEN" | node manage-project-token.js set https://github.com/owner/repository
unset TOKEN
node manage-project-token.js invite-admin https://github.com/owner/repository admin@example.org
```

Set a custom branch or issue directory if needed:

```sh
node manage-project-token.js scope https://github.com/owner/repository all quill-md
node manage-project-token.js scope https://github.com/owner/repository .quill.md/envs/qa/issues team/planning
```

For GitHub App authentication, mount the `.pem` private key read-only into `server`, set `QUILL_GITHUB_CLIENT_ID` and `QUILL_GITHUB_PRIVATE_KEY_FILE`, redeploy, and store `github-app:INSTALLATION_ID:REPOSITORY_ID`.
