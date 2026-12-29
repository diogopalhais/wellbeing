import { PGlite } from '@electric-sql/pglite'
import { migrate, type Database } from '../src/db'

/** Postgres inside the test process, so the tests need no server. */
export async function memoryDatabase(): Promise<Database> {
  const pg = new PGlite()
  const db: Database = {
    query: async <T>(sql: string, values: unknown[] = []) => (await pg.query<T>(sql, values)).rows,
    batch: (statements) =>
      pg.transaction(async (tx) => {
        for (const [sql, values] of statements) await tx.query(sql, values)
      }),
    script: async (sql) => {
      await pg.exec(sql)
    },
    close: () => pg.close(),
  }
  await migrate(db)
  return db
}
