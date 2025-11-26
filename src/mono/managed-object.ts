import assert from 'node:assert'

import { MonoRuntime } from '#root/mono/mono-runtime.ts'
import { MonoClass, MonoType, TypeCode } from '#root/mono/types.ts'

type DefaultFieldMap = {
  [field: string]: unknown
}

type Key<T> = keyof T & string
type Value<T, K extends Key<T>> = T[K]

export class ManagedObject<T extends DefaultFieldMap = DefaultFieldMap> {
  readonly runtime: MonoRuntime
  readonly class_type: MonoClass
  readonly address: number

  constructor(runtime: MonoRuntime, class_type: MonoClass, address: number) {
    this.runtime = runtime
    this.class_type = class_type
    this.address = address
  }

  async get<K extends Key<T>>(field_name: K): Promise<Value<T, K>> {
    const field = this.class_type.fields.find((it) => it.name === field_name)
    assert(field, `[${this.class_type.namespace}.${this.class_type.name} does not contain the field [${field_name}].`)
    assert(field.type, `[${field_name}] is missing type information.`)

    const offset = this.class_type.is_value_type && field.type.is_static ? field.offset - 0x10 : field.offset
    const address = this.address + offset

    return (await this.read_managed(field.type, address)) as Value<T, K>
  }

  private async read_managed(type: MonoType, address: number): Promise<unknown> {
    switch (type.type_code) {
      case TypeCode.BOOLEAN:
        return (await this.runtime.process.read_uint8(address)) != 0

      case TypeCode.CHAR:
        return String.fromCharCode(await this.runtime.process.read_uint16(address))

      case TypeCode.I1:
        return await this.runtime.process.read_int8(address)

      case TypeCode.U1:
        return await this.runtime.process.read_uint8(address)

      case TypeCode.I2:
        return await this.runtime.process.read_int16(address)

      case TypeCode.U2:
        return await this.runtime.process.read_uint16(address)

      case TypeCode.I:
      case TypeCode.I4:
        return await this.runtime.process.read_int32(address)

      case TypeCode.U:
      case TypeCode.U4:
        return await this.runtime.process.read_uint32(address)

      case TypeCode.I8:
        return await this.runtime.process.read_int64(address)

      case TypeCode.U8:
        return await this.runtime.process.read_uint64(address)

      case TypeCode.STRING:
        return await this.read_managed_string(address)

      case TypeCode.SZARRAY:
        return await this.read_managed_array(address)

      case TypeCode.VALUETYPE:
        //        return this.readManagedStructInstance(type, address)
        return await this.runtime.process.read_int32(address)

      case TypeCode.CLASS:
        return await this.read_managed_class_instance(address)

      case TypeCode.GENERICINST:
        return await this.read_managed_generic_object(type, address)

      default:
        throw new Error(`Unsupported type code: ${type.type_code}`)
    }
  }

  private async read_managed_string(address: number): Promise<string | undefined> {
    const ptr = await this.runtime.process.read_ptr(address)
    if (ptr === 0) return

    const size = await this.runtime.process.read_int32(ptr + 0x10)

    const buffer = Buffer.alloc(size * 2)
    await this.runtime.process.read(buffer, size * 2, ptr + 0x14)

    return buffer.toString('utf16le')
  }

  private async read_managed_array(address: number): Promise<unknown[]> {
    const ptr = await this.runtime.process.read_ptr(address)
    if (ptr === 0) return []

    const vtable = await this.runtime.process.read_ptr(ptr)
    const array_definition_ptr = await this.runtime.process.read_ptr(vtable)

    const array_definition = await this.runtime.get_class_by_address(array_definition_ptr)!
    const element_definition = await this.runtime.get_class_by_address(
      await this.runtime.process.read_ptr(array_definition_ptr)
    )!

    const count = await this.runtime.process.read_int32(ptr + 8 * 3)
    const start = ptr + 8 * 4

    const result = new Array(count)
    for (var i = 0; i < count; i++) {
      result[i] = await this.read_managed(element_definition.type!, start + i * array_definition.size)
    }

    return result
  }

  private async read_managed_struct_instance(type: MonoType, address: number) {
    const class_type = await this.runtime.get_class_by_address(type.data)!
    const obj = new ManagedObject(this.runtime, class_type, address)

    return class_type.is_enum ? obj.get('value__') : obj
  }

  private async read_managed_class_instance(address: number): Promise<ManagedObject> {
    const object_address = await this.runtime.process.read_ptr(address)
    const vtable = await this.runtime.process.read_ptr(object_address)
    const definition_address = await this.runtime.process.read_ptr(vtable)

    const class_type = await this.runtime.get_class_by_address(definition_address)
    assert(class_type, `Unknown class address: ${definition_address.toString(16)}`)

    return new ManagedObject(this.runtime, class_type, object_address)
  }

  private async read_managed_generic_object(type: MonoType, address: number): Promise<ManagedObject> {
    const generic_type = await this.runtime.get_class_by_address(await this.runtime.process.read_ptr(type.data))!
    assert(!generic_type.is_value_type, 'Unsupported')

    return this.read_managed_class_instance(address)
  }
}
