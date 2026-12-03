export class NodeWatchConfigError extends Error {
  public readonly path?: string;

  constructor(message: string, path?: string) {
    super(path ? `[NodeWatch Config] Invalid value at "${path}": ${message}` : `[NodeWatch Config] ${message}`);
    this.name = "NodeWatchConfigError";
    this.path = path;
  }
}
