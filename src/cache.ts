import hasher, { Hasher } from 'node-object-hash'
import fs from 'node:fs/promises'

export class Cache {
  private readonly hasher: Hasher
  private readonly cache: Map<string, unknown>

  private enabled: boolean
  private cache_path: string

  constructor(enabled: boolean = true, cache_path: string = './cache.json') {
    this.hasher = hasher.hasher()
    this.cache = new Map()

    this.enabled = enabled
    this.cache_path = cache_path
  }

  async get<T>(key: object, fn: () => Promise<T>): Promise<T> {
    if (this.enabled) {
      const hash = this.hasher.hash(key)
      if (!this.cache.has(hash)) {
        this.cache.set(hash, await fn())
      }

      return this.cache.get(hash) as T
    }

    return await fn()
  }

  async clear(): Promise<void> {
    this.cache.clear()
  }

  async load(): Promise<void> {
    try {
      const data = await fs.readFile(this.cache_path, 'utf-8')
      const entries = JSON.parse(data) as [string, unknown][]

      for (const [key, value] of entries) {
        this.cache.set(key, value)
      }
    } catch {}
  }

  async save(): Promise<void> {
    const entries = [...this.cache.entries()]
    const data = JSON.stringify(entries, null, 2)
    await fs.writeFile(this.cache_path, data, 'utf-8')
  }
}
