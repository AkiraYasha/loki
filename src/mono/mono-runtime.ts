import assert from 'node:assert'

import { ManagedObject } from '#root/mono/managed-object.ts'
import { MonoAssembly, MonoClass, MonoClassField, MonoType, Offsets } from '#root/mono/types.ts'
import { ElfInfo } from '#root/utils/elf.ts'
import { ModuleInfo } from '#root/utils/process-mappings.ts'
import { Process } from '#root/utils/process.ts'

export class MonoRuntime {
  static async from_process(process: Process) {
    const rootDomainAddress = await this.find_root_domain_address(process)
    const assemblies = await this.read_assemblies(process, rootDomainAddress)

    return new MonoRuntime(process, assemblies)
  }

  private static async find_root_domain_address(process: Process): Promise<number> {
    const module_info = this.find_mono_module(process)

    const buffer = Buffer.alloc(module_info.size)
    await process.read(buffer, module_info.size, module_info.start_address)

    const elf_info = new ElfInfo(buffer)
    const mono_get_root_domain_symbol = elf_info.symbols.find((it) => it.name === 'mono_get_root_domain')
    assert(mono_get_root_domain_symbol, 'Unable to locate mono_get_root_domain')

    const root_domain_function_address = module_info.start_address + mono_get_root_domain_symbol.st_value
    const offset = (await process.read_uint32(root_domain_function_address + 3)) + 7

    return process.read_ptr(root_domain_function_address + offset)
  }

  private static find_mono_module(process: Process): ModuleInfo {
    const info = process.mapping.find_module((it) => !!it.path_name?.endsWith('libmonobdwgc-2.0.so'))
    assert(info, 'Unable to locate libmono in process')
    return info
  }

  private static async read_assemblies(process: Process, root_domain_address: number): Promise<MonoAssembly[]> {
    const domain_assemblies = await process.read_ptr(root_domain_address + Offsets.MonoDomain_assemblies)

    const assemblies: MonoAssembly[] = []
    for (let item = domain_assemblies; item != 0; item = await process.read_ptr(item + 8)) {
      const address = await process.read_ptr(item)
      const name = await process.read_string(await process.read_ptr(address + Offsets.MonoAssembly_name))

      assemblies.push({ address, name })
    }

    return assemblies
  }

  readonly process: Process
  readonly assemblies: MonoAssembly[]
  readonly classes: MonoClass[] = []

  constructor(process: Process, assemblies: MonoAssembly[]) {
    this.process = process
    this.assemblies = assemblies
  }

  async load_assembly_types(assembly_name: string): Promise<void> {
    const assembly = this.assemblies.find((it) => it.name === assembly_name)
    assert(assembly, `Unable to locate assembly with name [${assembly_name}]`)

    const image_address = await this.process.read_ptr(assembly.address + Offsets.MonoAssembly_image)
    const class_cache_offset = image_address + Offsets.MonoImage_class_cache

    const class_cache_size = await this.process.read_uint32(class_cache_offset + Offsets.MonoImage_class_cache_size)
    const class_cache_table_array = await this.process.read_uint32(
      class_cache_offset + Offsets.MonoImage_class_cache_array
    )

    for (let table_item = 0; table_item < class_cache_size * 8; table_item += 8) {
      for (
        let definition = await this.process.read_ptr(class_cache_table_array + table_item);
        definition !== 0;
        definition = await this.process.read_ptr(definition + Offsets.MonoImage_class_cache_offset)
      ) {
        this.classes.push(await this.read_class(definition))
      }
    }
  }

  get_class_by_full_name(full_name: string): MonoClass {
    const mono_class = this.classes.find((it) => `${it.namespace}.${it.name}` === full_name)
    assert(mono_class, `Unable to locate class [${full_name}]`)

    return mono_class
  }

  async get_class_by_address(address: number): Promise<MonoClass> {
    let class_type = this.classes.find((it) => it.address === address)

    if (!class_type) {
      class_type = await this.read_class(address)
      this.classes.push(class_type)
    }

    return class_type
  }

  async *scan_for_instances<T extends ManagedObject = ManagedObject>(class_type: MonoClass): AsyncGenerator<T> {
    for (const region of this.process.mapping.regions) {
      if (region.path_name) continue

      const buffer = Buffer.alloc(region.size)

      try {
        await this.process.read(buffer, region.size, region.start_address)
      } catch (error) {
        continue
      }

      for (let pos = 0; pos < buffer.length - 8; pos += 8) {
        const value = Number(buffer.readBigUint64LE(pos))

        if (value === class_type.vtable) {
          yield new ManagedObject(this, class_type, region.start_address + pos) as T
        }
      }
    }
  }

  private async read_class(address: number): Promise<MonoClass> {
    const name = await this.process.read_string(await this.process.read_ptr(address + Offsets.MonoClass_name))
    const namespace = await this.process.read_string(await this.process.read_ptr(address + Offsets.MonoClass_namespace))

    const bitfields = await this.process.read_uint32(address + Offsets.MonoClass_bitfields)
    const is_value_type = (bitfields & 0x4) == 0x4
    const is_enum = (bitfields & 0x8) == 0x8

    const parent = await this.process.read_ptr(address + Offsets.MonoClass_parent)

    const size = await this.process.read_int32(address + Offsets.MonoClass_size)
    const type = await this.read_type(address + 0xa0)

    const runtime_info = await this.process.read_ptr(address + 0xc8)
    let vtable = 0

    if (runtime_info) {
      vtable = await this.process.read_ptr(runtime_info + 0x8)
    }

    const fields_address = await this.process.read_ptr(address + Offsets.MonoClass_fields)
    const fields_count = await this.process.read_int32(address + Offsets.MonoClass_fields_count)

    const fields: MonoClassField[] = []
    for (let i = 0; i < fields_count; i++) {
      const field_address = fields_address + i * Offsets.MonoClass_fields_size
      if ((await this.process.read_ptr(field_address)) === 0) break

      const class_field = await this.read_class_field(field_address)
      fields.push(class_field)
    }

    return {
      address,
      fields,
      is_value_type,
      is_enum,
      name,
      namespace,
      size,
      type,
      parent,
      runtime_info,
      vtable,
    }
  }

  private async read_class_field(address: number): Promise<MonoClassField> {
    const type = await this.read_type(await this.process.read_ptr(address))
    const name = await this.process.read_string(await this.process.read_ptr(address + 0x8))
    const offset = await this.process.read_int32(address + 0x18)

    return { type, name, offset }
  }

  private async read_type(address: number): Promise<MonoType | undefined> {
    if (address === 0) return

    const data = await this.process.read_ptr(address)
    const attrs = await this.process.read_uint32(address + 0x8)

    const is_static = (attrs & 0x10) == 0x10
    const is_constant = (attrs & 0x40) == 0x40
    const type_code = 0xff & (attrs >> 16)

    return { data, attrs, is_constant, is_static, type_code }
  }
}
