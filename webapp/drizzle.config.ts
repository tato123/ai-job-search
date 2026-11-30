import { defineConfig } from 'drizzle-kit'

// Drizzle Kit config. The app itself opens/creates the DB and pushes the schema
// at startup/seed time (see src/server/db/db.ts), so `drizzle-kit push` here is a
// convenience for manual schema syncs during development.
export default defineConfig({
  dialect: 'sqlite',
  schema: './src/server/db/schema.ts',
  out: './drizzle',
  dbCredentials: {
    url: './data/app.db',
  },
})
