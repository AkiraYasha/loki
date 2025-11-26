import { setInterval } from 'node:timers/promises'

import { EngineConstants } from '#root/constants.ts'
import { EngineError } from '#root/engine.ts'
import { QueueManagedObject, WindowManagedObject } from '#root/types.ts'

export class WindowMonitor {
  static async create(window: WindowManagedObject): Promise<WindowMonitor> {
    const output = await window.get(EngineConstants.window_field_output)
    const queue = await output.get(EngineConstants.window_output_field_queue)

    const monitor = new WindowMonitor(queue)
    await monitor.reset()

    return monitor
  }

  private readonly queue: QueueManagedObject
  private cursor: number

  private constructor(queue: QueueManagedObject) {
    this.queue = queue
    this.cursor = 0
  }

  async reset(): Promise<void> {
    const state = await this.state()
    this.cursor = state.tail
  }

  async peek(): Promise<string[]> {
    const state = await this.state()

    // Escape hatch if cursor has not moved.
    if (state.tail === this.cursor) return []

    // This might be incorrect when the array wraps around to the beginning.
    const result =
      this.cursor < state.tail
        ? state.array.slice(this.cursor, state.tail)
        : [...state.array.slice(this.cursor, 0), ...state.array.slice(0, state.tail)]

    return result.filter((it) => it !== undefined).map((it) => this.remove_color(it))
  }

  async wait_for(predicate: (value: string) => Promise<boolean>, interval: number = 10): Promise<string[]> {
    const result: string[] = []

    for await (const _ of setInterval(interval)) {
      for (const line of await this.peek()) {
        result.push(line)
        if (await predicate(line)) return result

        this.cursor++
      }
    }

    throw new EngineError('Unreachable code')
  }

  private remove_color(value: string): string {
    return value
      .replaceAll(/<color=#([0-9A-Fa-f]{8})>/g, '')
      .replaceAll('</color>', '')
      .replaceAll('È', '<')
      .replaceAll('É', '>')
  }

  private async state(): Promise<QueueState> {
    // The order in which values are fetched here is important to help protect
    // against corruption. This mirrors the order mono updates the queue
    // internally.
    const array = await this.queue.get(EngineConstants.queue_field_array)
    const head = await this.queue.get(EngineConstants.queue_field_head)
    const tail = await this.queue.get(EngineConstants.queue_field_tail)
    const size = await this.queue.get(EngineConstants.queue_field_size)

    return { array, head, tail, size }
  }
}

type QueueState = {
  array: Array<string | undefined>
  head: number
  tail: number
  size: number
}
