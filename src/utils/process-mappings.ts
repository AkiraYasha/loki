import assert from 'node:assert'
import fs from 'node:fs/promises'

export class MemoryMapping {
  static async open(pid: number): Promise<MemoryMapping> {
    const data = await fs.readFile(`/proc/${pid}/maps`, 'utf-8')

    const regions: MemoryRegion[] = []

    for (const line of data.split('\n')) {
      if (line.length === 0) continue

      const parts = line.split(/\s+/)
      assert(parts.length >= 6)

      const [address_range, perms, offset, dev, inode, ...path_parts] = parts
      const [start_address_hex, end_address_hex] = address_range!.split('-')
      const [major_id, minor_id] = dev!.split(':')
      const [readable, writable, executable, shared] = perms!.split('')
      const path_name = path_parts.join(' ')

      const start_address = parseInt(start_address_hex!, 16)
      const end_address = parseInt(end_address_hex!, 16)

      const region: MemoryRegion = {
        start_address,
        end_address,
        size: end_address - start_address,
        readable: readable === 'r',
        writable: writable === 'w',
        executable: executable === 'x',
        shared: shared === 's',
        private: shared === 'p',
        offset: parseInt(offset!, 16),
        device_major: parseInt(major_id!, 16),
        device_minor: parseInt(minor_id!, 16),
        inode: parseInt(inode!),
        path_name: path_name.length > 0 ? path_name : undefined,
      }

      regions.push(region)
    }

    return new MemoryMapping(regions)
  }

  readonly regions: MemoryRegion[]

  private constructor(regions: MemoryRegion[]) {
    this.regions = regions
  }

  find_module(predicate: (it: MemoryRegion) => boolean): ModuleInfo | undefined {
    const segments = this.regions.filter((it) => predicate(it))
    if (segments.length === 0) return

    const info = {
      start_address: Math.min(...segments.map((it) => it.start_address)),
      end_address: Math.max(...segments.map((it) => it.end_address)),
      size: 0,
    }

    info.size = info.end_address - info.start_address
    assert(info.size > 0)

    return info
  }
}

export type MemoryRegion = {
  readonly start_address: number
  readonly end_address: number
  readonly size: number
  readonly readable: boolean
  readonly writable: boolean
  readonly executable: boolean
  readonly shared: boolean
  readonly private: boolean
  readonly offset: number
  readonly device_major: number
  readonly device_minor: number
  readonly inode: number
  readonly path_name: string | undefined
}

export type ModuleInfo = {
  readonly start_address: number
  readonly end_address: number
  readonly size: number
}
