// Browser-local DEMO files only. No upload endpoint or live medical bucket.
import { createDemoId } from "./services";
import { DEMO_RETENTION_MS } from "./workspace";
export type DemoFile = { key: string; workspace: string; name: string; type: string; blob: Blob; expiresAt: number };
export async function validDemoFile(file: Blob) {
  if (!file.size || file.size > 5 * 1024 * 1024) return false;
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  if (file.type === "application/pdf") return String.fromCharCode(...bytes.slice(0, 5)) === "%PDF-";
  if (file.type === "image/png") return [137, 80, 78, 71, 13, 10, 26, 10].every((value, index) => bytes[index] === value);
  return file.type === "image/jpeg" && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
}
function openFiles(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("saharacare-services-demo-files-v1", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("files", { keyPath: "key" });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(Error("Demo file storage unavailable"));
    request.onblocked = () => reject(Error("Close other demo tabs and retry"));
  });
}
async function transaction<T>(mode: IDBTransactionMode, operation: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openFiles();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("files", mode); const request = operation(tx.objectStore("files"));
    tx.oncomplete = () => { db.close(); resolve(request.result); };
    tx.onabort = tx.onerror = () => { db.close(); reject(Error("Demo file storage failed")); };
  });
}
export async function readDemoFiles(workspace: string) {
  const all = await transaction("readonly", store => store.getAll()) as DemoFile[];
  const now = Date.now();
  // Delete only expired records from this dedicated demo store.
  await Promise.all(all.filter(file => file.expiresAt <= now).map(file => transaction("readwrite", store => store.delete(file.key))));
  return all.filter(file => file.workspace === workspace && file.expiresAt > now && file.blob instanceof Blob);
}
export async function addDemoFile(workspace: string, file: File): Promise<DemoFile> {
  if (!await validDemoFile(file)) throw Error("Invalid demo file");
  if ((await readDemoFiles(workspace)).length >= 6) throw Error("Demo file limit reached");
  const extension = file.type === "application/pdf" ? ".pdf" : file.type === "image/png" ? ".png" : ".jpg";
  const name = (file.name.replace(/[\x00-\x1f\x7f/\\]/g, "").replace(/\.[^.]*$/, "").slice(0, 80) || "DEMO-document") + extension;
  const record = { key: `${workspace}:${createDemoId()}`, workspace, name, type: file.type, blob: file.slice(0, file.size, file.type), expiresAt: Date.now() + DEMO_RETENTION_MS };
  await transaction("readwrite", store => store.put(record)); return record;
}
export async function deleteDemoFile(file: DemoFile, workspace: string) {
  if (file.workspace !== workspace || !file.key.startsWith(`${workspace}:`)) throw Error("Wrong demo workspace");
  await transaction("readwrite", store => store.delete(file.key));
}
