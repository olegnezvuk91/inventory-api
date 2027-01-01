# Inventory API

Inventory API for a small shop. The project is currently a skeleton: it has a database connection, tests and a health check, but no business features yet.

Stack: Node.js, TypeScript, Express 5, Drizzle ORM and SQLite.

## Requirements

- Node.js 26 or later
- npm

## Install

```sh
npm ci
```

## Configure

The defaults work without any configuration. To override them, copy `.env.example` to `.env` and edit it.

| Variable        | Default               | Description                      |
| --------------- | --------------------- | -------------------------------- |
| `PORT`          | `3000`                | Port that the server listens on  |
| `DATABASE_PATH` | `./data/inventory.db` | Path to the SQLite database file |

## Run the server

```sh
npm run db:migrate # apply database migrations
npm start          # start the server
npm run dev        # start the server and restart it when files change
```

The server creates the database file and its folder if they do not exist. It does not apply migrations.

Check that the server is running:

```sh
curl -i http://localhost:3000/health
```

The response has the status `200` and the body `{"status":"ok"}`.

Press `Ctrl+C` to stop the server.

## Run the tests

```sh
npm test           # run all tests once
npm run test:watch # run tests again when files change
```

Tests use in-memory databases and temporary files. They do not touch the working database.

## Run the other checks

```sh
npm run lint         # ESLint
npm run format:check # Prettier, check only
npm run format       # Prettier, fix the files
npm run typecheck    # TypeScript
```

GitHub Actions runs the tests and all these checks on every push.

## Change the database schema

1. Edit `src/db/schema.ts`.
2. Run `npm run db:generate` to create a migration in `drizzle/`.
3. Review the migration and commit it.
4. Run `npm run db:migrate` to apply it.

## Project structure

- `src/app.ts` creates the Express application. `src/server.ts` starts it.
- Code is grouped by feature, for example `src/health/`. Tests are next to the code they test.
- `docs/adr/` contains architecture decisions.
