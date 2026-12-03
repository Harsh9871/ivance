import { createRequire } from "node:module";
import path from "node:path";

export interface SqliteStatement {
  run(...params: unknown[]): { changes: number | bigint };
  get(...params: unknown[]): Record<string, unknown> | undefined;
  all(...params: unknown[]): Array<Record<string, unknown>>;
}

export interface SqliteConnection {
  readonly driverName: "node:sqlite" | "better-sqlite3";
  exec(sql: string): void;
  prepare(sql: string): SqliteStatement;
  close(): void;
}

export function openSqliteConnection(dbPath: string, cwd: string): SqliteConnection {
  // Prefer Node.js built-in node:sqlite (Node >= 22.5 / 24+) for zero native dependencies
  try {
    const req = createRequire(path.join(cwd, "__nodewatch_sqlite__.js"));
    const nodeSqlite = req("node:sqlite") as {
      DatabaseSync: new (filePath: string) => {
        exec(sql: string): void;
        prepare(sql: string): SqliteStatement;
        close(): void;
      };
    };
    const db = new nodeSqlite.DatabaseSync(dbPath);
    return {
      driverName: "node:sqlite",
      exec: (sql) => db.exec(sql),
      prepare: (sql) => db.prepare(sql),
      close: () => db.close(),
    };
  } catch {
    // Fallback to optional better-sqlite3 on Node 20
    try {
      const req = createRequire(path.join(cwd, "__nodewatch_sqlite__.js"));
      const BetterSqlite3 = req("better-sqlite3") as new (filePath: string) => {
        exec(sql: string): void;
        prepare(sql: string): SqliteStatement;
        close(): void;
      };
      const db = new BetterSqlite3(dbPath);
      return {
        driverName: "better-sqlite3",
        exec: (sql) => db.exec(sql),
        prepare: (sql) => db.prepare(sql),
        close: () => db.close(),
      };
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      throw new Error(
        `[NodeWatch Storage] Unable to initialize SQLite. Built-in "node:sqlite" is unavailable on this Node.js version (${process.version}) and optional "better-sqlite3" is not installed. ` +
          `Upgrade to Node.js >= 22.5 or run "npm install better-sqlite3". (${reason})`
      );
    }
  }
}
