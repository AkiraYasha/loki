import { EngineFactory } from '#root/engine-factory.ts'
import { Engine, EngineError } from '#root/engine.ts'
import { Cache } from '#root/cache.ts'

let engine!: Engine
let cache!: Cache

export const init = async (options: { cache?: boolean } = {}) => {
  if (engine) {
    throw new Error('Engine has already been initialized.')
  }

  cache = new Cache(options.cache !== false)
  await cache.load()

  engine = await EngineFactory.create()
}

export const $ = async (template: TemplateStringsArray, ...substitutions: any[]): Promise<string[]> => {
  const input = parse_input(template, substitutions)
  const key = { input, bridge: false, raw: true }

  return await cache.get(key, async () => {
    await run(input)
    return (await wait_for_response()) as string[]
  })
}

const parse_input = (template: TemplateStringsArray, substitutions: any[]): string => {
  let result = ''
  for (let i = 0; i < template.raw.length; i++) {
    result += template.raw[i]

    let raw = (i == 0 && template.raw[i] === '') || result.endsWith('#s.')

    if (i < substitutions.length) {
      const substitution = substitutions[i]
      result += raw ? String(substitution) : JSON.stringify(substitution)
    }
  }
  return result
}

export const activate_hardline = async (): Promise<HardlineResult> => {
  if (!engine) throw new Error('Engine has not been initialized.')

  // Wait for kernel state
  if ((await engine.wait_for_kernel_state('gui', 'gui_hackmode')) === 'gui_hackmode') {
    return { state: 'active' }
  }

  // Send hardline command
  await run('kernel.hardline')

  // Process command result
  const response = await wait_for_hardline_response()
  if (response.state !== 'activating') return response

  // Wait for hardling animation
  await engine.wait_for_kernel_state('hardline')
  await engine.wait_for_hardline_state('patching')

  // Get hardline code
  const code = await engine.hardline_code()

  // Send hardline code
  await engine.send_text(code)

  // Wait for hardline animation to complete
  await engine.wait_for_kernel_state('gui_hackmode')
  return { state: 'active' }
}

export const deactivate_hardline = async (): Promise<void> => {
  if (!engine) throw new Error('Engine has not been initialized.')

  if ((await engine.wait_for_kernel_state('gui', 'gui_hackmode')) === 'gui') return

  await run('kernel.hardline {dc:true}')

  await engine.wait_for_kernel_state('gui')
}

const run = async (command: string): Promise<void> => {
  if (!engine) throw new Error('Engine has not been initialized.')

  // Ensure we are ready
  await engine.wait_for_ready()

  // Reset shell cursor
  await engine.reset_shell()

  // Send command to game window
  await engine.send_text(command)
}

const wait_for_response = async (): Promise<string[]> => {
  if (!engine) throw new Error('Engine has not been initialized.')

  // Wait for the loop back message
  await engine.wait_for_shell_message(async (it) => {
    if (it.startsWith(':::TRUST COMMUNICATION:::')) {
      const message = await engine!.read_shell_messages()
      throw new EngineError(message.join('\n'))
    }

    return it.startsWith('>>')
  })

  // Wait for ready state
  await engine.wait_for_ready()

  // Process shell images
  const response = await engine.read_shell_messages()
  return response.slice(1, -1)
}

const wait_for_hardline_response = async (): Promise<HardlineResult> => {
  if (!engine) throw new Error('Engine has not been initialized.')

  const response = await engine.wait_for_shell_message(
    async (it) => it === '-activating hardline-' || it.startsWith(':::TRUST COMMUNICATION:::')
  )

  for (const line of response) {
    if (line === '-activating hardline-') return { state: 'activating' }

    const match = /recalibrating\. (\d+)s remain/.exec(line)
    if (match) {
      const timeout = Number.parseInt(match[1]!)
      return { state: 'timeout', timeout }
    }
  }

  throw new EngineError('Unknown response')
}

export type JsonPrimitive = string | number | boolean | null
export type JsonArray = JsonValue[]
export type JsonObject = { [key: string]: JsonValue }
export type JsonValue = JsonPrimitive | JsonArray | JsonObject

export type HardlineActivating = { state: 'activating' }
export type HardlineActivated = { state: 'active' }
export type HardlineTimeout = { state: 'timeout'; timeout: number }
export type HardlineResult = HardlineActivating | HardlineActivated | HardlineTimeout

export class TimeoutEngineError extends EngineError {
  constructor(message: string) {
    super(message)
    this.name = 'TimeoutEngineError'
  }
}

export class BridgeEngineError extends EngineError {
  constructor(message: string) {
    super(message)
    this.name = 'BridgeEngineError'
  }
}
