import type { StorageAdapter } from "../types/adapters.js";
import type { ResolvedNodeWatchConfig } from "../types/config.js";
import { SqliteStorageAdapter } from "./sqlite/adapter.js";

export function createStorageAdapter(config: ResolvedNodeWatchConfig): StorageAdapter {
  switch (config.storage.type) {
    case "sqlite":
      return new SqliteStorageAdapter(config);
    case "postgres":
    case "mysql":
    case "mongodb":
      throw new Error(
        `[NodeWatch Storage] External storage adapter "${config.storage.type}" schema definitions are included, ` +
          `and live Mode 2 external storage adapters are scheduled for V3 per the roadmap. ` +
          `Use default SQLite storage ("sqlite") in V1.`
      );
  }
}
