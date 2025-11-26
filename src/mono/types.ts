export type MonoAssembly = {
  readonly address: number;
  readonly name: string;
};

export type MonoClass = {
  readonly address: number;
  readonly parent: number;
  readonly name: string;
  readonly namespace: string;
  readonly type: MonoType | undefined;
  readonly size: number;
  readonly fields: MonoClassField[];
  readonly is_value_type: boolean;
  readonly is_enum: boolean;
  readonly vtable: number;
  readonly runtime_info: number;
};

export type MonoClassField = {
  readonly name: string;
  readonly type: MonoType | undefined;
  readonly offset: number;
};

export type MonoType = {
  readonly data: number;
  readonly attrs: number;

  readonly is_static: boolean;
  readonly is_constant: boolean;
  readonly type_code: TypeCode;
};

export enum TypeCode {
  END = 0x00,
  VOID = 0x01,
  BOOLEAN = 0x02,
  CHAR = 0x03,
  I1 = 0x04,
  U1 = 0x05,
  I2 = 0x06,
  U2 = 0x07,
  I4 = 0x08,
  U4 = 0x09,
  I8 = 0x0a,
  U8 = 0x0b,
  R4 = 0x0c,
  R8 = 0x0d,
  STRING = 0x0e,
  PTR = 0x0f,
  BYREF = 0x10,
  VALUETYPE = 0x11,
  CLASS = 0x12,
  VAR = 0x13,
  ARRAY = 0x14,
  GENERICINST = 0x15,
  TYPEDBYREF = 0x16,
  I = 0x18,
  U = 0x19,
  FNPTR = 0x1b,
  OBJECT = 0x1c,
  SZARRAY = 0x1d,
  MVAR = 0x1e,
  CMOD_REQD = 0x1f,
  CMOD_OPT = 0x20,
  INTERNAL = 0x21,
  MODIFIER = 0x40,
  SENTINEL = 0x41,
  PINNED = 0x45,
  ENUM = 0x55,
}

export const Offsets = {
  PtrSize: 0,
  MonoDomain_name: 0,
  MonoDomain_assemblies: 0,
  MonoAssembly_name: 0,
  MonoAssembly_image: 0,
  MonoImage_class_cache: 0,
  MonoImage_class_cache_size: 0,
  MonoImage_class_cache_array: 0,
  MonoImage_class_cache_offset: 0,
  MonoClass_bitfields: 0,
  MonoClass_parent: 0,
  MonoClass_name: 0,
  MonoClass_namespace: 0,
  MonoClass_size: 0,
  MonoClass_type: 0,
  MonoClass_fields: 0,
  MonoClass_fields_count: 0,
  MonoClass_fields_size: 0,
} as const;
