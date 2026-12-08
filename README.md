# Base44 Project

Use this repository to run and edit the app locally, then publish changes back through Base44.

Any change pushed to the repo will also be reflected in the Base44 Builder.

## Prerequisites

1. Clone the repository using the project's Git URL.
2. Navigate to the project directory.
3. Install dependencies: `npm install`.
4. Install the Base44 CLI: `npm install -g base44@latest`.

See the [Base44 CLI docs](https://docs.base44.com/developers/references/cli/get-started/overview) if you want to run Base44 commands directly.

## Run Locally

Run the full local development environment from the project root:

```bash
base44 dev
```

`base44 dev` starts the local Base44 development backend and, when this app is configured for it, also starts the frontend dev server for you. Use the frontend URL printed by the command.

For example, when the Base44 project config includes a `serveCommand`, `base44 dev` can launch the frontend too:

```json5
{
  "site": {
    "serveCommand": "npm run dev"
  }
}
```

In a Base44 project this lives in `base44/config.jsonc`.

## Run Only The Frontend

If you only want to work on the frontend against the hosted Base44 backend, run:

```bash
npm run dev
```

Open the local URL printed by Vite.

## Neon backend (migration path B)

With `VITE_USE_NEON_API=true`, the app uses a local Express API on Neon for:

- **Auth** — Better Auth (email/password; Google optional) stored in Neon
- **Data** — entity CRUD on Neon Postgres
- **Storage** — local `uploads/` or Neon/S3 Object Storage via `AWS_*` env
- **Realtime** — SSE + Postgres `NOTIFY` for `quote_requests`

1. Copy `.env.example` → `.env` (server) and `.env.local` (Vite if needed).
2. Set `DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL=http://localhost:5173`.
3. Apply migrations: `psql "$DATABASE_URL" -f server/migrations/001_better_auth_and_realtime.sql`
4. Set `VITE_USE_NEON_API=true`.
5. Run:

```bash
npm run dev:full
```

Health: `GET http://localhost:3001/api/health`

Create the first admin (after API is up) via SQL or the admin-access endpoint once one admin exists. Seed example:

```bash
# Use the admin UI after creating the first user with Better Auth sign-up,
# then promote in SQL:
# update "user" set role = 'admin' where email = 'seu@email.com';
# update profiles set role = 'admin' where lower(email) = 'seu@email.com';
```

Optional Supabase → Neon mirror sync (only while Neon is not the live write target):

```bash
SUPABASE_DATABASE_URL='...' DATABASE_URL='...' npm run sync:neon
```

## Use The Hosted Backend

For frontend-only development, create or update `.env.local` in the project root:

```bash
VITE_BASE44_APP_ID=your_app_id
VITE_BASE44_APP_BASE_URL=https://your-app.base44.app
```

`VITE_BASE44_APP_ID` identifies the Base44 app.

`VITE_BASE44_APP_BASE_URL` tells the Base44 Vite plugin where to send local `/api` requests. Point it at your deployed Base44 app URL when you want the local frontend to use the hosted backend.

When you use `base44 dev`, the command injects the local Base44 values for you, so `.env.local` is mainly needed for frontend-only workflows.

## Publish Your Changes

After pushing your changes to git, open the Base44 dashboard and publish the app:

```bash
base44 dashboard open
```

## Docs & Support

Documentation: [https://docs.base44.com/Integrations/Using-GitHub](https://docs.base44.com/Integrations/Using-GitHub)

Base44 CLI command reference: [https://docs.base44.com/developers/references/cli/commands/introduction](https://docs.base44.com/developers/references/cli/commands/introduction)

Support: [https://app.base44.com/support](https://app.base44.com/support)
