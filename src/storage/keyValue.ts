export interface KeyValueStore {
  get<T>(key: string): Promise<T | undefined>;
  set<T>(key: string, value: T): Promise<void>;
  delete(key: string): Promise<void>;
  queryByPrefix(prefix: string): Promise<Array<{ key: string; value: unknown }>>;
}

export function memoryStore(): KeyValueStore {
  const data = new Map<string, unknown>();
  return {
    async get<T>(key: string): Promise<T | undefined> {
      return data.has(key) ? structuredClone(data.get(key)) as T : undefined;
    },
    async set<T>(key: string, value: T): Promise<void> {
      data.set(key, structuredClone(value));
    },
    async delete(key: string): Promise<void> {
      data.delete(key);
    },
    async queryByPrefix(prefix: string): Promise<Array<{ key: string; value: unknown }>> {
      return [...data.entries()]
        .filter(([key]) => key.startsWith(prefix))
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, value]) => ({ key, value: structuredClone(value) }));
    },
  };
}
