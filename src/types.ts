import { EngineConstants } from './constants.ts'
import { ManagedObject } from './mono/managed-object.ts'

export type EngineOptions = {
  resume_enabled: boolean
  resume_path: string
  display: string
}

export type EngineResumeData = {
  pid: number
  chat_address: number
  shell_address: number
  coordinator_address: number
  parser_address: number
  kernel_address: number
}

export type KernelFields = {
  [EngineConstants.kernel_field_state]: number
  [EngineConstants.kernel_field_coordinator]: CoordinatorManagedObject
  [EngineConstants.kernel_field_parser]: ParserManagedObject
}

export type ParserFields = {
  [EngineConstants.parser_field_is_processing]: boolean
}

export type CoordinatorFields = {
  [EngineConstants.coordinator_field_hardline_code]: string
  [EngineConstants.coordinator_field_hardline_state]: number
}

export type WindowFields = {
  [EngineConstants.window_field_kernel]: KernelManagedObject
  [EngineConstants.window_field_label_name]: string
  [EngineConstants.window_field_output]: WindowOutputManagedObject
}

export type WindowOutputFields = {
  [EngineConstants.window_output_field_queue]: QueueManagedObject
}

export type QueueFields = {
  [EngineConstants.queue_field_array]: Array<string | undefined>
  [EngineConstants.queue_field_head]: number
  [EngineConstants.queue_field_tail]: number
  [EngineConstants.queue_field_size]: number
}

export type KernelManagedObject = ManagedObject<KernelFields>
export type ParserManagedObject = ManagedObject<ParserFields>
export type CoordinatorManagedObject = ManagedObject<CoordinatorFields>
export type WindowManagedObject = ManagedObject<WindowFields>
export type WindowOutputManagedObject = ManagedObject<WindowOutputFields>
export type QueueManagedObject = ManagedObject<QueueFields>

export type ManagedObjects = {
  chat: WindowManagedObject
  shell: WindowManagedObject
  kernel: KernelManagedObject
  coordinator: CoordinatorManagedObject
  parser: ParserManagedObject
}
