import type { StorageAdapter } from "../types/adapters.js";
import type { ResolvedNodeWatchConfig } from "../types/config.js";
import { MongoStorageAdapter } from "./mongodb/adapter.js";
import { MysqlStorageAdapter } from "./mysql/adapter.js";
import { PostgresStorageAdapter } from "./postgres/adapter.js";
import { SqliteStorageAdapter } from "./sqlite/adapter.js";

export function createStorageAdapter(config: ResolvedNodeWatchConfig): StorageAdapter {
  switch (config.storage.type) {
    case "sqlite":
      return new SqliteStorageAdapter(config);
    case "postgres":
      return new PostgresStorageAdapter(config);
    case "mysql":
      return new MysqlStorageAdapter(config);
    case "mongodb":
      return new MongoStorageAdapter(config);
  }
}
