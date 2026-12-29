import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import postgres from 'postgres'

export type Value = string | number | boolean | null
/** SQL and the values of $1, $2 and so on. */
export type Statement = [sql: string, values?: Value[]]

export interface Database {
  query<T>(sql: string, values?: Value[]): Promise<T[]>
  /** Runs all statements, or none if one fails. */
  batch(statements: Statement[]): Promise<void>
  /** Runs text with several statements and no values. All of them succeed, or none. */
  script(sql: string): Promise<void>
  close(): Promise<void>
}

/** The database of `pnpm dev`, from compose.dev.yaml. */
export const LOCAL_URL = 'postgres://postgres:dev@127.0.0.1:5436/wellbeing'

export function connect(url: string): Database {
  const sql = postgres(url, { max: 5, connect_timeout: 10, onnotice: () => {} })
  return {
    query: async <T>(text: string, values: Value[] = []) => [...(await sql.unsafe(text, values))] as T[],
    batch: async (statements) => {
      await sql.begin((tx) => statements.map(([text, values = []]) => tx.unsafe(text, values)))
    },
    script: async (text) => {
      await sql.unsafe(text).simple()
    },
    close: () => sql.end({ timeout: 2 }),
  }
}

/** Runs each file in `migrations` once, in order. */
export async function migrate(db: Database) {
  const folder = join(import.meta.dirname, '../migrations')
  await db.script('CREATE TABLE IF NOT EXISTS migrations (name TEXT PRIMARY KEY)')
  const done = new Set((await db.query<{ name: string }>('SELECT name FROM migrations')).map((m) => m.name))
  for (const name of (await readdir(folder)).filter((f) => f.endsWith('.sql')).sort()) {
    if (!done.has(name)) await db.script(`${await readFile(join(folder, name), 'utf8')};\nINSERT INTO migrations (name) VALUES ('${name}');`)
  }
}
