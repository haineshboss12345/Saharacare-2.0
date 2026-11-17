"use client";
import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { Button } from "@/components/ui/Button";
import { useApp } from "@/components/providers/AppProvider";
import { addDemoFile, deleteDemoFile, readDemoFiles, type DemoFile } from "@/lib/demo/files";

const Viewer = dynamic(() => import("@/components/medical-files/SecureDocumentViewer").then(module => module.SecureDocumentViewer), { ssr: false });
export function DemoDocuments({ workspace }: { workspace: string }) {
  const { t } = useApp();
  const [files, setFiles] = useState<DemoFile[]>([]);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState(false);
  const [selected, setSelected] = useState<DemoFile>();
  const [url, setUrl] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let cancelled = false; setBusy(true); setError(false);
    void readDemoFiles(workspace).then(result => { if (!cancelled) setFiles(result); }).catch(() => { if (!cancelled) setError(true); }).finally(() => { if (!cancelled) setBusy(false); });
    return () => { cancelled = true; };
  }, [workspace, retry]);
  useEffect(() => {
    if (!selected) { setUrl(""); return; }
    const next = URL.createObjectURL(selected.blob); setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [selected]);
  return <article className="space-y-3 rounded-xl border bg-card p-4">
    <h2 className="text-xl font-bold">{t("serviceDemoUpload")}</h2>
    <p>{t("serviceDemoUploadNotice")}</p>
    <label className="flex min-h-12 cursor-pointer items-start gap-3"><input type="checkbox" className="mt-1 h-5 w-5 shrink-0" checked={consent} onChange={event => setConsent(event.target.checked)} /><span>{t("serviceDemoUploadConsent")}</span></label>
    <label className="block space-y-2 font-semibold">{t("serviceDemoChooseFile")}<input type="file" accept="application/pdf,image/png,image/jpeg" disabled={!consent || busy || files.length >= 6} className="block min-h-12 w-full min-w-0 text-sm file:me-2 file:min-h-12 file:rounded-xl file:border file:bg-surface-mint file:px-3 file:font-bold file:text-primary" onChange={async event => {
      const input = event.currentTarget; const file = input.files?.[0]; if (!file) return;
      setBusy(true); setError(false);
      try { const record = await addDemoFile(workspace, file); setFiles(previous => [...previous, record]); setSelected(record); }
      catch { setError(true); }
      finally { setBusy(false); input.value = ""; }
    }} /></label>
    {busy ? <p role="status">{t("loading")}</p> : null}
    {error ? <div role="alert"><p>{t("serviceDemoFileError")}</p><Button variant="secondary" onClick={() => setRetry(value => value + 1)}>{t("tryAgain")}</Button></div> : null}
    <ul className="space-y-3">{files.map(file => <li key={file.key} className="space-y-2 rounded-lg border p-3"><p className="break-words font-semibold">{file.name}</p><div className="flex flex-wrap gap-2"><Button variant="secondary" onClick={() => setSelected(file)}>{t("serviceDemoViewFile")}</Button><Button variant="secondary" onClick={() => {
      const download = URL.createObjectURL(file.blob); const anchor = document.createElement("a"); anchor.href = download; anchor.download = `DEMO-${file.name}`; anchor.click(); window.setTimeout(() => URL.revokeObjectURL(download), 1000);
    }}>{t("serviceDemoDownload")}</Button><Button variant="ghost" disabled={busy} onClick={async () => { setBusy(true); try { await deleteDemoFile(file, workspace); setFiles(previous => previous.filter(item => item.key !== file.key)); if (selected?.key === file.key) setSelected(undefined); } catch { setError(true); } finally { setBusy(false); } }}>{t("serviceDemoRemove")}</Button></div></li>)}</ul>
    {selected && url ? <section aria-label={t("serviceDemoViewFile")} className="space-y-3"><p className="font-bold">{t("serviceDemoBadge")} · {selected.name}</p><Viewer key={url} url={url} mimeType={selected.type} label={selected.name} /><Button variant="secondary" onClick={() => setSelected(undefined)}>{t("close")}</Button></section> : null}
  </article>;
}
