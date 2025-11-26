import { setTimeout } from 'node:timers/promises'

import { $ } from 'execa'

export class Window {
  static async wait_for_window(name: string, display: string, interval: number = 1000): Promise<Window> {
    process.env['DISPLAY'] = display

    while (true) {
      try {
        const { stdout } = await $`xdotool search --name ${name}`
        return new Window(stdout, display)
      } catch {
        await setTimeout(interval)
      }
    }
  }

  private readonly handle: string
  private readonly display: string

  private constructor(handle: string, display: string) {
    this.handle = handle
    this.display = display
  }

  async send_text(message: string): Promise<void> {
    process.env['DISPLAY'] = this.display

    await $`xdotool key --window ${this.handle} Escape`
    await $`xdotool type --window ${this.handle} ${message}`
    await $`xdotool key --window ${this.handle} Return`
  }
}
