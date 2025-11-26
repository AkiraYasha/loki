import assert from 'node:assert'
import fs from 'node:fs/promises'

import { EngineConstants } from '#root/constants.ts'
import { Engine } from '#root/engine.ts'
import { ManagedObject } from '#root/mono/managed-object.ts'
import { MonoRuntime } from '#root/mono/mono-runtime.ts'
import {
  CoordinatorFields,
  EngineOptions,
  EngineResumeData,
  KernelFields,
  ManagedObjects,
  ParserFields,
  WindowFields,
  WindowManagedObject,
} from '#root/types.ts'
import { logger } from '#root/utils/logging.ts'
import { Process } from '#root/utils/process.ts'
import { Window } from '#root/utils/window.ts'
import { WindowMonitor } from '#root/window-monitor.ts'

export class EngineFactory {
  static async create(options: Partial<EngineOptions> = {}): Promise<Engine> {
    const resume_enabled = options.resume_enabled ?? true
    const resume_path = options.resume_path ?? './resume.json'
    const display = options.display ?? ':2'

    const process = await Process.wait_for_process(EngineConstants.game_process_name)
    const window = await Window.wait_for_window(EngineConstants.game_window_name, display)

    const runtime = await MonoRuntime.from_process(process)
    await runtime.load_assembly_types(EngineConstants.game_assembly)

    const resume = resume_enabled ? await this.load_resume_data(process.pid, resume_path) : undefined

    const { chat, shell, kernel, coordinator, parser } = await (resume
      ? this.from_resume_data(runtime, resume)
      : this.from_game_state(runtime))

    if (resume_enabled) {
      await this.save_resume_data(
        {
          pid: process.pid,
          chat_address: chat.address,
          shell_address: shell.address,
          kernel_address: kernel.address,
          coordinator_address: coordinator.address,
          parser_address: parser.address,
        },
        resume_path
      )
    }

    const chat_monitor = await WindowMonitor.create(chat)
    const shell_monitor = await WindowMonitor.create(shell)

    logger.info('Loki Ready')
    return new Engine({ window, kernel, coordinator, parser, chat_monitor, shell_monitor })
  }

  private static async from_game_state(runtime: MonoRuntime): Promise<ManagedObjects> {
    const window_type = runtime.get_class_by_full_name(EngineConstants.window_class_name)

    let chat: WindowManagedObject | undefined
    let shell: WindowManagedObject | undefined

    logger.info(`Searching for managed objects...`)
    for await (const window of runtime.scan_for_instances<WindowManagedObject>(window_type)) {
      try {
        const name = await window.get(EngineConstants.window_field_label_name)
        if (name === EngineConstants.window_label_chat) chat = window
        if (name === EngineConstants.window_label_shell) shell = window

        if (chat && window) break
      } catch {}
    }

    assert(chat, 'Unable to locate chat window')
    assert(shell, 'Unable to locate shell window')

    const kernel = await shell.get(EngineConstants.window_field_kernel)
    const coordinator = await kernel.get(EngineConstants.kernel_field_coordinator)
    const parser = await kernel.get(EngineConstants.kernel_field_parser)

    return { chat, shell, kernel, coordinator, parser }
  }

  private static async from_resume_data(runtime: MonoRuntime, resume: EngineResumeData): Promise<ManagedObjects> {
    logger.info(`Using resume data...`)

    const { chat_address, shell_address, kernel_address, coordinator_address, parser_address } = resume

    const window_type = runtime.get_class_by_full_name(EngineConstants.window_class_name)
    const kernel_type = runtime.get_class_by_full_name(EngineConstants.kernel_class_name)
    const coordinator_type = runtime.get_class_by_full_name(EngineConstants.coordinator_class_name)
    const parser_type = runtime.get_class_by_full_name(EngineConstants.parser_class_name)

    const chat = new ManagedObject<WindowFields>(runtime, window_type, chat_address)
    const shell = new ManagedObject<WindowFields>(runtime, window_type, shell_address)
    const kernel = new ManagedObject<KernelFields>(runtime, kernel_type, kernel_address)
    const coordinator = new ManagedObject<CoordinatorFields>(runtime, coordinator_type, coordinator_address)
    const parser = new ManagedObject<ParserFields>(runtime, parser_type, parser_address)

    return { chat, shell, kernel, coordinator, parser }
  }

  private static async load_resume_data(pid: number, resume_path: string): Promise<EngineResumeData | undefined> {
    try {
      const data = await fs.readFile(resume_path, 'utf-8')
      const resume = JSON.parse(data) as EngineResumeData
      return resume.pid === pid ? resume : undefined
    } catch {
      return
    }
  }

  private static async save_resume_data(resume: EngineResumeData, resume_path: string): Promise<void> {
    const data = JSON.stringify(resume, null, 2)
    fs.writeFile(resume_path, data, 'utf-8')
  }
}
