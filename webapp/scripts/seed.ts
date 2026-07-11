/*
 * Seed script — `bun run seed`.
 *
 * PHASE 1 STUB: this currently just initializes the database (creates
 * webapp/data/app.db and applies the schema DDL) and writes default settings.
 * Phase 2D completes it: reset the DB, ingest the fixture portal (fixtures/
 * jobs/portal-fixture.json), and rank every job.
 */
import { getDb, ensureSchema, DB_PATH } from '../src/server/db/db'
import { settings } from '../src/server/db/schema'
import { sql } from 'drizzle-orm'

function seed() {
  ensureSchema()
  const db = getDb()

  // Default settings (upsert). Fixture provider is the local test path (SPEC §5).
  const defaults: Array<{ key: string; value: string }> = [
    { key: 'aiProvider', value: 'fixture' },
    { key: 'cronSchedule', value: 'off' },
  ]
  for (const row of defaults) {
    db.insert(settings)
      .values(row)
      .onConflictDoUpdate({ target: settings.key, set: { value: sql`excluded.value` } })
      .run()
  }

  console.log(`Database initialized at ${DB_PATH}`)
  console.log('Default settings written (aiProvider=fixture, cronSchedule=off).')
  console.log('Phase 1 stub complete — Phase 2D will add fixture ingest + ranking.')
}

seed()
