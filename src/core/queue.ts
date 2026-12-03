/**
 * Fixed-capacity circular buffer with O(1) push and batch drain.
 * Drops the oldest item when full to guarantee bounded memory usage.
 */
export class BoundedRingBuffer<T> {
  private readonly buffer: Array<T | undefined>;
  private head = 0;
  private tail = 0;
  private count = 0;
  private dropped = 0;
  private enqueued = 0;

  constructor(public readonly capacity: number) {
    if (!Number.isInteger(capacity) || capacity <= 0) {
      throw new Error(`BoundedRingBuffer capacity must be a positive integer, received ${capacity}`);
    }
    this.buffer = new Array<T | undefined>(capacity);
  }

  public push(item: T): boolean {
    let wasEvicted = false;
    if (this.count === this.capacity) {
      // Evict oldest item
      this.head = (this.head + 1) % this.capacity;
      this.count--;
      this.dropped++;
      wasEvicted = true;
    }

    this.buffer[this.tail] = item;
    this.tail = (this.tail + 1) % this.capacity;
    this.count++;
    this.enqueued++;
    return !wasEvicted;
  }

  public drain(maxItems: number): T[] {
    if (this.count === 0 || maxItems <= 0) return [];
    const take = Math.min(this.count, maxItems);
    const out = new Array<T>(take);
    for (let i = 0; i < take; i++) {
      const idx = (this.head + i) % this.capacity;
      out[i] = this.buffer[idx] as T;
      this.buffer[idx] = undefined;
    }
    this.head = (this.head + take) % this.capacity;
    this.count -= take;
    if (this.count === 0) {
      this.head = 0;
      this.tail = 0;
    }
    return out;
  }

  public drainAll(): T[] {
    return this.drain(this.count);
  }

  public get size(): number {
    return this.count;
  }

  public get droppedCount(): number {
    return this.dropped;
  }

  public get totalEnqueued(): number {
    return this.enqueued;
  }
}
