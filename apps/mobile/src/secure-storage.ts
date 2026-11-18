// Adapter is dependency-injected so session persistence can be tested without a device.
type Store = { getItemAsync(key: string): Promise<string | null>; setItemAsync(key: string, value: string): Promise<void>; deleteItemAsync(key: string): Promise<void> };
const prefix = "saharacare.auth.v1";
export function createSecureStorage(store: Store, randomId: () => string) {
  async function removeChunks(generation: string, count: number) {
    await Promise.all(Array.from({ length: count }, (_, index) => store.deleteItemAsync(`${prefix}.${generation}.${index}`)));
  }
  async function metadata(key: string) {
    const raw = await store.getItemAsync(`${prefix}.${key}.index`);
    if (!raw) return null;
    try {
      const entry = JSON.parse(raw);
      return typeof entry.id === "string" && /^[a-zA-Z0-9-]{1,64}$/.test(entry.id) && Number.isInteger(entry.count) && entry.count > 0 && entry.count <= 120 ? entry as { id: string; count: number } : null;
    } catch { return null; }
  }
  return {
    async getItem(key: string) {
      const entry = await metadata(key);
      if (!entry) return null;
      const chunks = await Promise.all(Array.from({ length: entry.count }, (_, index) => store.getItemAsync(`${prefix}.${entry.id}.${index}`)));
      return chunks.some(chunk => chunk === null) ? null : chunks.join("");
    },
    async setItem(key: string, value: string) {
      if (!value || value.length > 72000) throw new Error("session_storage_limit");
      const previous = await metadata(key), id = randomId();
      // <= 1800 UTF-8 bytes even for Devanagari (600 UTF-16 code units).
      const chunks = value.match(/[\s\S]{1,600}/g)!;
      try {
        for (let index = 0; index < chunks.length; index++) await store.setItemAsync(`${prefix}.${id}.${index}`, chunks[index]);
        // Commit pointer only after every encrypted chunk exists.
        await store.setItemAsync(`${prefix}.${key}.index`, JSON.stringify({ id, count: chunks.length }));
      } catch (error) { await removeChunks(id, chunks.length); throw error; }
      if (previous) await removeChunks(previous.id, previous.count);
    },
    async removeItem(key: string) {
      const entry = await metadata(key);
      await store.deleteItemAsync(`${prefix}.${key}.index`);
      if (entry) await removeChunks(entry.id, entry.count);
    },
  };
}
