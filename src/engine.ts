import { setInterval } from 'node:timers/promises'

import { EngineConstants } from '#root/constants.ts'
import { CoordinatorManagedObject, KernelManagedObject, ParserManagedObject } from '#root/types.ts'
import { logger } from '#root/utils/logging.ts'
import { Window } from '#root/utils/window.ts'
import { WindowMonitor } from '#root/window-monitor.ts'

type EngineProps = {
  kernel: KernelManagedObject
  coordinator: CoordinatorManagedObject
  parser: ParserManagedObject
  chat_monitor: WindowMonitor
  shell_monitor: WindowMonitor
  window: Window
}

export class Engine {
  private readonly window: Window
  private readonly kernel: KernelManagedObject
  private readonly coordinator: CoordinatorManagedObject
  private readonly parser: ParserManagedObject
  readonly chat: WindowMonitor
  readonly shell: WindowMonitor

  constructor(props: EngineProps) {
    this.window = props.window
    this.kernel = props.kernel
    this.coordinator = props.coordinator
    this.parser = props.parser
    this.chat = props.chat_monitor
    this.shell = props.shell_monitor
  }

  async is_processing(): Promise<boolean> {
    return await this.parser.get(EngineConstants.parser_field_is_processing)
  }

  async kernel_state(): Promise<KernelState> {
    const state = await this.kernel.get(EngineConstants.kernel_field_state)

    const result = KernelState[state]
    if (!result) throw new EngineError(`Unexpected kernel state: [${state}]`)

    return result
  }

  async hardline_state(): Promise<HardlineState> {
    const state = await this.coordinator.get(EngineConstants.coordinator_field_hardline_state)

    const result = HardlineState[state]
    if (!result) throw new EngineError(`Unexpected coordinator state: [${state}]`)

    return result
  }

  async hardline_code(): Promise<string> {
    return await this.coordinator.get(EngineConstants.coordinator_field_hardline_code)
  }

  async send_text(message: string): Promise<void> {
    await this.window.send_text(message)
  }

  async read_shell_messages(): Promise<string[]> {
    return await this.shell.peek()
  }

  async reset_shell(): Promise<void> {
    await this.shell.reset()
  }

  async wait_for_ready(interval: number = 100): Promise<void> {
    if (!(await this.is_processing())) return

    logger.info('Waiting for ready state')

    for await (const _ of setInterval(interval)) {
      if (!(await this.is_processing())) return
    }
  }

  async wait_for_kernel_state(...target_state: KernelState[]): Promise<KernelState> {
    return await this.wait_for_state(target_state, () => this.kernel_state(), 'kernel')
  }

  async wait_for_hardline_state(...target_state: HardlineState[]): Promise<HardlineState> {
    return await this.wait_for_state(target_state, () => this.hardline_state(), 'hardline')
  }

  async wait_for_shell_message(
    predicate: (value: string) => Promise<boolean>,
    interval: number = 10
  ): Promise<string[]> {
    return await this.shell.wait_for(predicate, interval)
  }

  private async wait_for_state<T>(
    target: T[],
    provider: () => Promise<T>,
    name: string,
    interval: number = 100
  ): Promise<T> {
    let current = await provider()
    if (target.includes(current)) return current

    logger.info(`Waiting for ${name} state: ${current} -> ${target}`)

    let previous = current
    for await (const _ of setInterval(interval)) {
      current = await provider()
      if (current !== previous) {
        logger.info(`  ${previous} -> ${current}`)
        previous = current
      }

      if (target.includes(current)) {
        break
      }
    }

    return current
  }
}

export class EngineError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'EngineError'
  }
}

export const KernelState = [
  'preload',
  'startup_text',
  'startup_logo',
  'shutdown',
  'to_gui',
  'gui',
  'to_hardline',
  'hardline',
  'resume_gui_hackmode',
  'to_gui_hackmode',
  'gui_hackmode',
] as const

export const HardlineState = [
  'mapping',
  'mapped',
  'locating',
  'patching',
  'dial_tone',
  'dialing',
  'modem',
  'connecting',
] as const

export type KernelState = (typeof KernelState)[number]
export type HardlineState = (typeof HardlineState)[number]
