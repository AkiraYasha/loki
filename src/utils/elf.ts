export class ElfInfo {
  public readonly file_header: ElfFileHeader
  public readonly sections: ElfSection[]
  public readonly symbols: ElfSymbol[]

  constructor(buffer: Buffer) {
    const view = new MemoryView(buffer)
    this.file_header = this.read_file_header(view)
    this.sections = this.read_section_header(view)
    this.symbols = this.read_symbol_table(view)
  }

  private read_file_header(view: MemoryView): ElfFileHeader {
    const e_ident_class = view.read_uint8(0x04)
    const e_ident_data = view.read_uint8(0x05)

    view.bit = e_ident_class === 1 ? '32' : '64'
    view.endianness = e_ident_data === 1 ? 'little' : 'big'

    const e_shoff = view.read_var_uint(view.is_32_bit ? 0x20 : 0x28)
    const e_shentsize = view.read_uint16(view.is_32_bit ? 0x2e : 0x3a)
    const e_shnum = view.read_uint16(view.is_32_bit ? 0x30 : 0x3c)
    const e_shstrndx = view.read_uint16(view.is_32_bit ? 0x32 : 0x3e)

    return {
      e_ident_class,
      e_ident_data,
      e_shoff,
      e_shentsize,
      e_shnum,
      e_shstrndx,
    }
  }

  private read_section_header(view: MemoryView): ElfSection[] {
    const sections: ElfSection[] = []
    for (let i = 0; i < this.file_header.e_shnum; i++) {
      const offset = this.file_header.e_shoff + this.file_header.e_shentsize * i

      const sh_name = view.read_uint32(offset)
      const sh_type = view.read_uint32(offset + 0x04)
      const sh_offset = view.read_var_uint(offset + (view.is_32_bit ? 0x10 : 0x18))
      const sh_size = view.read_var_uint(offset + (view.is_32_bit ? 0x14 : 0x20))

      sections.push({ sh_name, sh_type, sh_offset, sh_size })
    }

    return sections
  }

  private read_symbol_table(view: MemoryView): ElfSymbol[] {
    const string_table = this.sections.find((i) => i.sh_type === 0x03)
    if (!string_table) throw new Error('Unable to locate string table')

    const symbol_table = this.sections.find((i) => i.sh_type === 0x0b)
    if (!symbol_table) throw new Error('Unable to locate dynamic symbol table')

    let offset = symbol_table.sh_offset

    const symbols: ElfSymbol[] = []
    while (offset < symbol_table.sh_offset + symbol_table.sh_size) {
      const st_name = view.read_uint32(offset)
      offset += 4
      const st_info = view.read_uint8(offset)
      offset += 1
      const st_other = view.read_uint8(offset)
      offset += 1
      const st_shndx = view.read_uint16(offset)
      offset += 2
      const st_value = view.read_uint64(offset)
      offset += 8
      const st_size = view.read_uint64(offset)
      offset += 8

      const name = view.read_string(string_table.sh_offset + st_name)

      symbols.push({ st_name, st_info, st_other, st_shndx, st_value, st_size, name })
    }

    return symbols
  }
}

type ElfFileHeader = {
  readonly e_ident_class: number
  readonly e_ident_data: number
  readonly e_shoff: number
  readonly e_shentsize: number
  readonly e_shnum: number
  readonly e_shstrndx: number
}

type ElfSection = {
  readonly sh_name: number
  readonly sh_type: number
  readonly sh_offset: number
  readonly sh_size: number
}

type ElfSymbol = {
  readonly st_name: number
  readonly st_info: number
  readonly st_other: number
  readonly st_shndx: number
  readonly st_value: number
  readonly st_size: number

  readonly name: string
}

class MemoryView {
  private readonly buffer: Buffer

  public bit: '32' | '64' = '32'
  public endianness: 'little' | 'big' = 'little'

  constructor(buffer: Buffer) {
    this.buffer = buffer

    this.bit = '32'
    this.endianness = 'little'
  }

  public get is_little_endian(): boolean {
    return this.endianness === 'little'
  }

  public get is_32_bit(): boolean {
    return this.bit === '32'
  }

  public read_uint8(offset: number): number {
    return this.buffer.readUInt8(offset)
  }

  public read_uint16(offset: number) {
    return this.is_little_endian ? this.buffer.readUInt16LE(offset) : this.buffer.readUInt32BE(offset)
  }

  public read_uint32(offset: number) {
    return this.is_little_endian ? this.buffer.readUInt32LE(offset) : this.buffer.readUInt32BE(offset)
  }

  public read_uint64(offset: number) {
    return Number(this.is_little_endian ? this.buffer.readBigUInt64LE(offset) : this.buffer.readBigUInt64BE(offset))
  }

  public read_var_uint(offset: number) {
    return this.is_32_bit ? this.read_uint32(offset) : this.read_uint64(offset)
  }

  public read_string(offset: number) {
    let str = ''

    while (true) {
      let char = this.buffer[offset++]
      if (!char) return str

      str += String.fromCharCode(char)
    }
  }
}
