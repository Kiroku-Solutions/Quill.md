# Deploy with Coolify

Create an application from this Git repository using the Docker Compose build pack.
Select the desired branch, base directory `/` and Compose file `/docker-compose.yml`.
Assign `https://quill.example.org` to the `web` service on container port 80.
Point the domain's DNS at the Coolify server. Coolify terminates HTTPS.

Set these runtime environment variables before deploying:

```dotenv
QUILL_TEAM_ORIGIN=https://quill.example.org
QUILL_PROJECT_KEY=<64 hexadecimal characters>
```

The origin must match the public URL exactly, without a trailing slash. Generate the
key once using `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`.
Keep it stable across deployments and back it up separately from the database.
Mark it as a secret in Coolify. Build-time injection is unnecessary.

Deploy the application. `web` serves the frontend and routes `/api/team/*` and
`/team-ws` to `server` on the internal Compose network. Attach the public domain
to `web`. The backend ports are internal. `/health` checks the web container and
the backend has its own health check.

## Provision a repository

Open the Coolify terminal for the running `server` container. Its working directory
is `/app` and the CLI inherits the deployed environment. For a GitHub fine-grained
token, select the target repository and grant Contents read/write. The configured
branch must allow the credential to push. For GitLab, use a project token with
`write_repository` and the required project role.

Read the token interactively in the terminal, then store it:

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

Use the generated invitation privately. The recipient accepts it in Quill and can
initialize an empty project, manage members, rotate the credential and issue login
links. Invitations expire in 24 hours and sessions in seven days. Quill does not
send email or verify ownership of a mailbox. Roles apply to Quill project access.

The default issue branch is `quill-md`. Set a different branch and optional issue
directory from the same terminal:

```sh
node manage-project-token.js scope https://github.com/owner/repository all quill-md
node manage-project-token.js scope https://github.com/owner/repository .quill.md/envs/qa/issues team/planning
```

For GitHub App authentication, mount the app's private key read-only into `server`
using Coolify storage configuration. Set `QUILL_GITHUB_CLIENT_ID` and
`QUILL_GITHUB_PRIVATE_KEY_FILE` to that in-container path, redeploy, then store
`github-app:INSTALLATION_ID:REPOSITORY_ID` through the same token command.
The app installation needs Contents read/write for the target repository.

## Verify and operate

Open the public domain, redeem an invitation, edit an issue and confirm its commit
on the configured Git branch. Test a reader invitation and revocation from a second
browser session. In developer tools, `/team-ws` should upgrade to a WebSocket and
requests to `/api/team/projects` should use the public HTTPS origin.

The `server-data` named volume stores both SQLite databases in `/app/data` and
persists across redeployments. Back it up using a SQLite-consistent backup or while
the backend is stopped, and preserve the encryption key separately. Restore both
together. Keep one backend replica with this SQLite deployment. Existing standalone
production collaboration users must be enrolled through team invitations.

For a local Compose check, set the same variables and publish a temporary host port
for `web` using a local override. Team browser authentication requires the configured
HTTPS origin. Coolify supplies this HTTPS routing in production.
