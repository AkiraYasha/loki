import assert from 'node:assert'
import { ReadPosition } from 'node:fs'
import fs, { FileHandle, FileReadResult } from 'node:fs/promises'
import { setTimeout } from 'node:timers/promises'

import { $ } from 'execa'

import { MemoryMapping } from '#root/utils/process-mappings.ts'

export type ProcessItem = {
  pid: number
  command: string
}

export class Process {
  static async open(pid: number): Promise<Process> {
    const mapping = await MemoryMapping.open(pid)
    const handle = await fs.open(`/proc/${pid}/mem`, 'r+')

    return new Process(pid, mapping, handle)
  }

  static async list(): Promise<ProcessItem[]> {
    const { stdout } = await $`ps -eo pid,comm --no-headers`

    const items: ProcessItem[] = []

    for (const line of stdout.split('\n')) {
      if (line.length === 0) continue

      const parts = line.trim().split(/\s+/)
      items.push({
        pid: parseInt(parts.shift()!),
        command: parts.join(' '),
      })
    }

    return items
  }

  static async wait_for_process(name: string, interval: number = 1000): Promise<Process> {
    let item: ProcessItem | undefined

    while (!item) {
      const processes = await this.list()
      item = processes.find((it) => it.command === name)

      if (!item) {
        await setTimeout(interval)
      }
    }

    return await this.open(item.pid)
  }

  private readonly handle: FileHandle
  private readonly buffer = Buffer.alloc(8)
  private disposed: boolean = false
  private position: bigint = 0n

  readonly pid: number
  readonly mapping: MemoryMapping

  private constructor(pid: number, mapping: MemoryMapping, handle: FileHandle) {
    this.pid = pid
    this.mapping = mapping
    this.handle = handle
  }

  seek(position: ReadPosition) {
    assert(position >= 0)
    this.position = BigInt(position)
  }

  async read<T extends NodeJS.ArrayBufferView>(
    buffer: T,
    length: number,
    position: ReadPosition = this.position
  ): Promise<FileReadResult<T>> {
    const result = await this.handle.read(buffer, 0, length, position)
    this.position = BigInt(position) + BigInt(result.bytesRead)

    return result
  }

  async read_int8(position: ReadPosition = this.position): Promise<number> {
    await this.read(this.buffer, 1, position)
    return this.buffer.readInt8()
  }

  async read_uint8(position: ReadPosition = this.position): Promise<number> {
    await this.read(this.buffer, 1, position)
    return this.buffer.readUint8()
  }

  async read_uint16(position: ReadPosition = this.position): Promise<number> {
    await this.read(this.buffer, 2, position)
    return this.buffer.readUInt16LE()
  }

  async read_int16(position: ReadPosition = this.position): Promise<number> {
    await this.read(this.buffer, 2, position)
    return this.buffer.readInt16LE()
  }

  async read_uint32(position: ReadPosition = this.position): Promise<number> {
    await this.read(this.buffer, 4, position)
    return this.buffer.readUInt32LE()
  }

  async read_int32(position: ReadPosition = this.position): Promise<number> {
    await this.read(this.buffer, 4, position)
    return this.buffer.readInt32LE()
  }

  async read_uint64(position: ReadPosition = this.position): Promise<bigint> {
    await this.read(this.buffer, 8, position)
    return this.buffer.readBigUInt64LE()
  }

  async read_int64(position: ReadPosition = this.position): Promise<bigint> {
    await this.read(this.buffer, 8, position)
    return this.buffer.readBigInt64LE()
  }

  async read_ptr(position: ReadPosition = this.position): Promise<number> {
    await this.read(this.buffer, 8, position)
    return Number(this.buffer.readBigUInt64LE())
  }

  async read_string(position: ReadPosition = this.position, max_bytes_to_read: number = 256): Promise<string> {
    const buffer_size = Math.min(max_bytes_to_read, 1024)

    let current_position = BigInt(position)
    let accumulated_bytes: Buffer[] = []
    let total_bytes_read = 0

    while (total_bytes_read < max_bytes_to_read) {
      const buffer = Buffer.alloc(buffer_size)
      const { bytesRead } = await this.handle.read(buffer, 0, buffer_size, current_position)
      if (bytesRead === 0) {
        break
      }

      const terminator_index = buffer.indexOf(0x00)
      if (terminator_index !== -1) {
        accumulated_bytes.push(buffer.subarray(0, terminator_index))
        total_bytes_read += terminator_index
        this.position += BigInt(total_bytes_read)
        return Buffer.concat(accumulated_bytes).toString('utf-8')
      } else {
        accumulated_bytes.push(buffer.subarray(0, bytesRead))
        current_position += BigInt(bytesRead)
        total_bytes_read += bytesRead
      }
    }

    throw new Error('Null terminator not found within allocated buffer size')
  }

  async [Symbol.asyncDispose]() {
    if (!this.disposed) {
      await this.handle.close()
      this.disposed = true
    }
  }
}
