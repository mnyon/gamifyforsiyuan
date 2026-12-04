/** Minimal binary min-heap with an explicit numeric priority. */
export interface MinHeapItem<T> {
  value: T;
  priority: number;
}

export class MinHeap<T> {
  private items: MinHeapItem<T>[] = [];

  get size(): number {
    return this.items.length;
  }

  push(value: T, priority: number): void {
    const item = { value, priority };
    this.items.push(item);
    this.up(this.items.length - 1);
  }

  pop(): T | undefined {
    if (this.items.length === 0) return undefined;
    const top = this.items[0];
    const last = this.items.pop()!;
    if (this.items.length > 0) {
      this.items[0] = last;
      this.down(0);
    }
    return top.value;
  }

  peek(): T | undefined {
    return this.items[0]?.value;
  }

  private up(index: number): void {
    const item = this.items[index];
    while (index > 0) {
      const parent = (index - 1) >> 1;
      if (this.items[parent].priority <= item.priority) break;
      this.items[index] = this.items[parent];
      index = parent;
    }
    this.items[index] = item;
  }

  private down(index: number): void {
    const item = this.items[index];
    const length = this.items.length;
    while (true) {
      let child = index * 2 + 1;
      if (child >= length) break;
      if (child + 1 < length && this.items[child + 1].priority < this.items[child].priority) {
        child++;
      }
      if (this.items[child].priority >= item.priority) break;
      this.items[index] = this.items[child];
      index = child;
    }
    this.items[index] = item;
  }
}
