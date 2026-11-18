import test from "node:test";
import assert from "node:assert/strict";
import { createSecureStorage } from "../src/secure-storage.ts";

function setup() {
  const values = new Map<string, string>(); let sequence = 0, failed = "";
  const store = {
    async getItemAsync(key: string) { return values.get(key) ?? null; },
    async setItemAsync(key: string, value: string) { if (key.includes(failed) && failed) throw new Error("device-storage-unavailable"); values.set(key, value); },
    async deleteItemAsync(key: string) { values.delete(key); },
  };
  return { values, adapter: createSecureStorage(store, () => `generation-${++sequence}`), fail: (key: string) => { failed = key; } };
}
test("large bilingual sessions roundtrip in encrypted-storage-sized chunks", async () => {
  const h = setup(), value = JSON.stringify({ token: "x".repeat(9000), name: "काल्पनिक पात्र".repeat(300) });
  await h.adapter.setItem("session", value); assert.equal(await h.adapter.getItem("session"), value);
  for (const entry of h.values.values()) assert.ok(Buffer.byteLength(entry, "utf8") <= 2048);
  await h.adapter.removeItem("session"); assert.equal(await h.adapter.getItem("session"), null); assert.equal(h.values.size, 0);
});
test("refresh replaces chunks without leaving the previous stored token", async () => {
  const h = setup(); await h.adapter.setItem("session", "previous".repeat(1000)); await h.adapter.setItem("session", "replacement");
  assert.equal(await h.adapter.getItem("session"), "replacement"); assert.ok(![...h.values.keys()].some(key => key.includes("generation-1")));
});
test("failed refresh preserves the old complete session, not partial credentials", async () => {
  const h = setup(); await h.adapter.setItem("session", "old-token"); h.fail("generation-2.1");
  await assert.rejects(h.adapter.setItem("session", "new-token".repeat(300)));
  assert.equal(await h.adapter.getItem("session"), "old-token"); assert.ok(![...h.values.keys()].some(key => key.includes("generation-2")));
});
test("missing/corrupt/oversized sessions fail closed", async () => {
  const h = setup(); assert.equal(await h.adapter.getItem("session"), null);
  await assert.rejects(h.adapter.setItem("session", "x".repeat(72001)));
  await h.adapter.setItem("session", "token"); h.values.delete("saharacare.auth.v1.generation-1.0"); assert.equal(await h.adapter.getItem("session"), null);
  h.values.set("saharacare.auth.v1.session.index", '{"id":"../escape","count":999999}'); assert.equal(await h.adapter.getItem("session"), null);
});
