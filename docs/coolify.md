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
# Optional: require a setup key in the web UI to connect new repositories
QUILL_PROXY_SETUP_SECRET=<optional random secret>
```

- `QUILL_TEAM_ORIGIN` must match the **frontend** public HTTPS URL exactly, with no trailing slash.
- Generate `QUILL_PROJECT_KEY` once with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`, mark it as a secret, and back it up separately from SQLite.
- Set `QUILL_PROXY_SETUP_SECRET` if you want to restrict who can connect new repositories through the web UI; leave it unset to allow any repository with a valid token.

Deploy. `proxy` (Caddy) routes `/api/team/*` to `server:8080`, `/team-ws*` to `server:1234`, and `/health` to `200 OK`. Do not expose `server` ports publicly.

## 2. Cloudflare Tunnel (if Coolify is behind a Tunnel)

- Create one Public Hostname (`quill-proxy.example.org`) pointing to Coolify's proxy (`http://localhost:80` or Traefik).
- Ensure **WebSockets** are enabled in Cloudflare Dashboard -> Network.

## 3. Cloudflare Workers / Pages (Frontend)

Set this build environment variable in Cloudflare Pages / Workers and redeploy the frontend:

```dotenv
VITE_TEAM_PROXY_URL=https://quill-proxy.example.org
```

`pnpm build` embeds the proxy URL in team requests (`/api/team/*` and `/team-ws`) and automatically adds that exact origin to `connect-src` in `build/_headers` and `build/index.html`.

## 4. Connect Repositories (No CLI Needed)

Open `https://quillmd.example.org`, expand **Connect a repository for your team** under **Team projects**, and enter the repository URL, branch (`quill-md`), your admin email, and a scoped PAT (plus the setup key if `QUILL_PROXY_SETUP_SECRET` is configured).

Quill verifies the token against GitHub/GitLab, stores it encrypted in SQLite, signs you in as `admin`, and opens the project immediately. From the workspace toolbar (**Project access**), invite teammates (`reader`, `editor`, `admin`), revoke access, or rotate the token.

_(Optional CLI fallback inside the `server` container remains available via `node manage-project-token.js` for GitHub App credentials or custom `scope` directory restrictions.)_

## 5. Enable Administrator Email Recovery

Open the Quill.md application's production **Environment Variables** in Coolify and add these variables to the Compose backend at runtime.

| Variable                | Value                                                      |
| ----------------------- | ---------------------------------------------------------- |
| `QUILL_SMTP_HOST`       | SMTP hostname reachable from the `server` container        |
| `QUILL_SMTP_PORT`       | `587` for STARTTLS (default) or `465` for implicit TLS     |
| `QUILL_SMTP_USER`       | SMTP login, if required                                    |
| `QUILL_SMTP_PASSWORD`   | SMTP password stored as a runtime-only secret, if required |
| `QUILL_TEAM_EMAIL_FROM` | Sender address accepted by the SMTP server                 |

Deploy the backend in Coolify and the frontend in Cloudflare. Keep the existing SQLite volume and project encryption key.

1. Open the team project as an administrator. Select **Verify recovery email** and confirm the link in the same signed-in browser. Each administrator verifies their own email per project.
2. When the session expires, use **Sign back in** on the home page. Enter the repository URL and the verified administrator email. Open the email and select **Continue with email link**. The link is single-use and expires in 15 minutes.

Quill shows a warning during the last 24 hours of a team session. If every administrator session has expired before email verification, run `node manage-project-token.js invite-admin <repository-url> <admin-email>` inside the production `server` container. Open the private link and complete email verification while signed in.
