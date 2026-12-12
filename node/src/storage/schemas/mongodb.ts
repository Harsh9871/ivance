export interface MongoCollectionSpec {
  collection: string;
  indexes: Array<{
    keys: Record<string, 1 | -1>;
    unique?: boolean;
    expireAfterSeconds?: number;
  }>;
}

export function getMongoCollectionSpecs(prefix = "nw_"): MongoCollectionSpec[] {
  return [
    {
      collection: `${prefix}migrations`,
      indexes: [{ keys: { version: 1 }, unique: true }],
    },
    {
      collection: `${prefix}projects`,
      indexes: [{ keys: { name: 1, environment: 1 } }],
    },
    {
      collection: `${prefix}request_logs`,
      indexes: [
        { keys: { projectId: 1, timestamp: -1 } },
        { keys: { projectId: 1, statusCode: 1, timestamp: -1 } },
        { keys: { expiresAt: 1 }, expireAfterSeconds: 0 },
      ],
    },
    {
      collection: `${prefix}app_logs`,
      indexes: [
        { keys: { projectId: 1, timestamp: -1 } },
        { keys: { projectId: 1, level: 1, timestamp: -1 } },
        { keys: { expiresAt: 1 }, expireAfterSeconds: 0 },
      ],
    },
    {
      collection: `${prefix}error_groups`,
      indexes: [
        { keys: { projectId: 1, fingerprint: 1 }, unique: true },
        { keys: { projectId: 1, lastSeenAt: -1 } },
      ],
    },
    {
      collection: `${prefix}error_events`,
      indexes: [
        { keys: { groupId: 1, timestamp: -1 } },
        { keys: { expiresAt: 1 }, expireAfterSeconds: 0 },
      ],
    },
    {
      collection: `${prefix}db_metrics`,
      indexes: [
        { keys: { projectId: 1, connectionName: 1, timestamp: -1 } },
        { keys: { expiresAt: 1 }, expireAfterSeconds: 0 },
      ],
    },
    {
      collection: `${prefix}db_slow_queries`,
      indexes: [
        { keys: { projectId: 1, connectionName: 1, timestamp: -1 } },
        { keys: { projectId: 1, traceId: 1 } },
        { keys: { expiresAt: 1 }, expireAfterSeconds: 0 },
      ],
    },
    {
      collection: `${prefix}health_snapshots`,
      indexes: [
        { keys: { projectId: 1, timestamp: -1 } },
        { keys: { expiresAt: 1 }, expireAfterSeconds: 0 },
      ],
    },
    {
      collection: `${prefix}system_metrics`,
      indexes: [
        { keys: { projectId: 1, serverId: 1, timestamp: -1 } },
        { keys: { expiresAt: 1 }, expireAfterSeconds: 0 },
      ],
    },
    {
      collection: `${prefix}job_events`,
      indexes: [
        { keys: { projectId: 1, timestamp: -1 } },
        { keys: { projectId: 1, status: 1, timestamp: -1 } },
        { keys: { expiresAt: 1 }, expireAfterSeconds: 0 },
      ],
    },
    {
      collection: `${prefix}alerts`,
      indexes: [
        { keys: { projectId: 1, firedAt: -1 } },
        { keys: { projectId: 1, status: 1 } },
      ],
    },
    {
      collection: `${prefix}analytics_events`,
      indexes: [
        { keys: { projectId: 1, timestamp: -1 } },
        { keys: { projectId: 1, eventName: 1, timestamp: -1 } },
        { keys: { expiresAt: 1 }, expireAfterSeconds: 0 },
      ],
    },
    {
      collection: `${prefix}custom_metrics`,
      indexes: [
        { keys: { projectId: 1, name: 1, timestamp: -1 } },
        { keys: { expiresAt: 1 }, expireAfterSeconds: 0 },
      ],
    },
    {
      collection: `${prefix}security_events`,
      indexes: [
        { keys: { projectId: 1, timestamp: -1 } },
        { keys: { projectId: 1, eventType: 1, timestamp: -1 } },
        { keys: { expiresAt: 1 }, expireAfterSeconds: 0 },
      ],
    },
  ];
}
