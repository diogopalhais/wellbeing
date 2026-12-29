import { mkdirSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

type Value = string | number | null

export class Statement {
  readonly #db: DatabaseSync
  readonly #sql: string
  readonly #values: Value[]
  constructor(db: DatabaseSync, sql: string, values: Value[] = []) {
    this.#db = db
    this.#sql = sql
    this.#values = values
  }
  bind(...values: Value[]) {
    return new Statement(this.#db, this.#sql, values)
  }
  all<T>(): T[] {
    return this.#db.prepare(this.#sql).all(...this.#values) as T[]
  }
  first<T>(): T | null {
    return this.all<T>()[0] ?? null
  }
  run() {
    this.#db.prepare(this.#sql).run(...this.#values)
  }
}

/** One SQLite file. One person writes to it, so a separate database server has no advantage. */
export class Database {
  readonly #db: DatabaseSync
  constructor(path: string) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true })
    this.#db = new DatabaseSync(path)
    this.#db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;')
    this.#migrate()
  }
  prepare(sql: string) {
    return new Statement(this.#db, sql)
  }
  exec(sql: string) {
    this.#db.exec(sql)
  }
  /** Runs all statements, or none if one fails. */
  batch(statements: Statement[]) {
    this.#transaction(() => {
      for (const s of statements) s.run()
    })
  }
  close() {
    this.#db.close()
  }
  #transaction(work: () => void) {
    this.#db.exec('BEGIN IMMEDIATE')
    try {
      work()
      this.#db.exec('COMMIT')
    } catch (e) {
      this.#db.exec('ROLLBACK')
      throw e
    }
  }
  /** Runs each file in `migrations` once, in order. SQLite keeps the number of the last one in the database file. */
  #migrate() {
    const folder = join(import.meta.dirname, '../migrations')
    const files = readdirSync(folder).filter((f) => f.endsWith('.sql')).sort()
    const { user_version: done } = this.#db.prepare('PRAGMA user_version').get() as { user_version: number }
    files.slice(done).forEach((file, i) =>
      this.#transaction(() => {
        this.#db.exec(readFileSync(join(folder, file), 'utf8'))
        this.#db.exec(`PRAGMA user_version = ${done + i + 1}`)
      }),
    )
  }
}
