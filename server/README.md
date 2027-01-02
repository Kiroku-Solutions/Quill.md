# Hocuspocus Server

This is the standalone Hocuspocus WebSocket server for real-time collaboration support in `quill.md`.

## Project token storage

An administrator can store, rotate, or remove a repository token using the server CLI.
Set `QUILL_PROJECT_DB` to a private SQLite database outside the web root. Set
`QUILL_PROJECT_KEY` to a random 32-byte key encoded as 64 hexadecimal characters.
Keep this key in your deployment's secret store and back it up separately from the database.
Use the same database and key when rotating a token.

From the repository root, pipe the token from your secret manager into
`node server/manage-project-token.js set https://github.com/owner/repository`.
Run the same command to replace the token. To remove it, run
`node server/manage-project-token.js delete https://github.com/owner/repository`.
GitLab.com owner/repository URLs are also accepted. Each command uses the environment
of the server process. The CLI never prints the stored token.

## Team proxy

For the full frontend, API and WebSocket deployment through Docker Compose in Coolify,
follow [the Coolify deployment guide](../docs/coolify.md). Use the root Compose file.

Use Node 22+, Git, and the server dependencies (`pnpm --dir server install`). Build the web app with `pnpm build`.
Point the environment variables in `.env.example` at a durable database, a separate encryption key and the exact public HTTPS origin. Generate the key with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"` and keep it in your secrets manager. Run `node --env-file=server/.env server/server.js` from the repository root. With Compose, supply the same environment to the service, and mount any private key file read-only.

Serve `build/` and both proxy endpoints on that HTTPS origin. For example, a Caddy instance on the Docker host can use the following configuration. Replace the hostname and static directory with your own.

```caddyfile
quill.example.org {
	handle /api/team/* {
		reverse_proxy 127.0.0.1:8080
	}
	handle /team-ws {
		reverse_proxy 127.0.0.1:1234
	}
	handle {
		root * /srv/quill/build
		try_files {path} /index.html
		file_server
	}
}
```

1. A server operator provisions a GitHub.com or GitLab.com owner/repository using the token CLI above. For GitHub Apps, install the app on the repository with Contents read/write, configure `QUILL_GITHUB_CLIENT_ID` and `QUILL_GITHUB_PRIVATE_KEY_FILE`, and pipe `github-app:INSTALLATION_ID:REPOSITORY_ID` into the CLI. Quill obtains a repository-scoped token from GitHub per synchronization. For GitLab, supply a project token with `write_repository` and a role allowed to push the `quill-md` branch. This proxy uses Git over HTTPS.
2. Run `node --env-file=server/.env server/manage-project-token.js invite-admin https://github.com/owner/repository admin@example.org`. Deliver the printed single-use link privately to that person. Possession of the link authenticates its recipient. Email verification for recovery is a separate step.
3. Accept the invitation in Quill. An administrator can initialize an empty project, manage members, issue replacement login links and rotate a stored token. Invitation links expire after 24 hours. Opening a project renews its session for seven days. Activity in an open workspace renews it after the first day. Quill shows a warning during the last 24 hours if the session has not been renewed. Removing a member revokes their sessions and invitations.
4. Optionally limit the shared issues and branch using `node --env-file=server/.env server/manage-project-token.js scope https://github.com/owner/repository .quill.md/envs/qa/issues team/planning`. Use `all` for the full Quill subtree. A restricted project shares its issue directory plus configuration and templates for rendering. Only files inside that directory may be written. An operator controls the scope.
5. Readers can view the shared `.quill.md/` subtree. Editors can update issue Markdown. Administrators manage the whole shared subtree and its access list. Each project has its own session. The proxy writes to the configured branch (default `quill-md`) and records the actor, operation, result and successful commit SHA in `team_audit`. Team snapshots stay in page memory. Revocation blocks future server access and cannot retract downloaded content.

Existing standalone production relay deployments must provision a team project and invite members before upgrading. Production accepts only authenticated team rooms on the same origin. Local development without team configuration still supports the standalone development relay. GitHub/GitLab repository membership is managed by the repository owner independently.

To enable self-service recovery for administrators, configure `QUILL_SMTP_HOST`, `QUILL_SMTP_PORT` (defaults to 587) and `QUILL_TEAM_EMAIL_FROM` with a sender accepted by your SMTP server. Set both `QUILL_SMTP_USER` and `QUILL_SMTP_PASSWORD` if your server requires authentication. Quill uses implicit TLS on port 465 and requires STARTTLS on other ports. Administrators enroll from an active session by verifying the address registered to their project membership. Once enrolled, they can request a 15-minute, single-use sign-in link from the home page. The operator's `invite-admin` command remains available when an administrator needs a session to enroll.

## Local Installation and Execution

To run locally (requires Node 22+ and pnpm):

```bash
pnpm --dir server install --frozen-lockfile
node server/server.js
```

## Docker Compose

For a production deployment using Docker:

```bash
docker compose up -d
```

The server will listen on port 1234 and mount a `data` volume for SQLite persistence.

### Data Retention & Cleanup (Garbage Collection)

To prevent the SQLite database from growing infinitely in production, the server includes an automatic TTL-based garbage collector.

By default, any document that has not been modified in **7 days** will be automatically deleted from the database, and the disk space will be reclaimed. You can configure this duration using the `STALE_DAYS` environment variable in your `docker-compose.yml`:

```yaml
services:
  server:
    environment:
      # Number of days before an untouched document is purged
      - STALE_DAYS=7
```

**Note:** This is perfectly safe for `quill.md` because Git is the final source of truth. If a user reconnects to an old document after it has been purged from the server, the client will automatically re-upload the latest content from their local IndexedDB cache or the Git repository.

## Standalone development relay

Since it is based on WebSockets, to connect to the Hocuspocus server from your client (`quill.md` or any other using `y-websocket` or `@hocuspocus/provider`), you must use the corresponding URL with the `ws://` protocol (unsecure connection, typically for local development) or `wss://` (secure connection via TLS/SSL, for production).

### Connecting from quill.md

You configure this directly from the quill.md user interface. You don't need to write any code to connect!

1. Open the quill.md settings in the UI.
2. Look for the synchronization or collaboration server settings.
3. Enter your WebSocket URL.

Depending on your environment, the URL will look like this:

**Local Development:**
If the server is running on your local machine, the connection URL will be:

```
ws://localhost:1234
```

**TLS for development:**
For local TLS testing, point a reverse proxy at the development relay. Production clients use the team entry point and the same-origin `/team-ws` endpoint described above.

```
wss://quill.localhost
```

**Advanced: Custom Client Connection Example (JavaScript):**
If you are building a custom client, here is how you connect programmatically:

```javascript
import { HocuspocusProvider } from '@hocuspocus/provider';

const provider = new HocuspocusProvider({
	url: 'ws://localhost:1234', // Change this to your production URL (wss://...)
	name: 'document-name'
});
```
