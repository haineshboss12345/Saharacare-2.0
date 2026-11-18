"use client";
import { formatDate, localizeDigits, formatZone } from "@/lib/i18n/format";
import { LocalizedTimeInput } from "@/components/ui/LocalizedInputs";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { useApp } from "@/components/providers/AppProvider";
import { demoDate } from "@/lib/demo/services";
import { saveDemoMedicine, type DemoMedicine } from "@/lib/demo/workspace";
export function DemoMedicines({ medicines, onChange }: { medicines: DemoMedicine[]; onChange: (value: DemoMedicine[]) => void }) {
  const { t, language } = useApp();
  const [draft, setDraft] = useState({ name: "", dose: "", time: "08:00" });
  const [editingId, setEditingId] = useState<string>();
  const [error, setError] = useState(false);
  return <section className="space-y-4">
    <p>{t("serviceDemoMedicineNotice")}</p>
    <form className="space-y-3 rounded-xl border bg-card p-4" onSubmit={event => {
      event.preventDefault(); const result = saveDemoMedicine(medicines, draft, editingId);
      if (!result) { setError(true); return; }
      onChange(result); setDraft({ name: "", dose: "", time: "08:00" }); setEditingId(undefined); setError(false);
    }}>
      <label className="block font-semibold">{t("serviceDemoMedicineName")}<input className="field-control" value={draft.name} required maxLength={60} onChange={event => setDraft(previous => ({ ...previous, name: event.target.value }))} /></label>
      <label className="block font-semibold">{t("serviceDemoMedicineDose")}<input className="field-control" value={draft.dose} required maxLength={50} onChange={event => setDraft(previous => ({ ...previous, dose: event.target.value }))} /></label>
      <label className="block font-semibold">{t("serviceDemoTime")}<LocalizedTimeInput className="field-control" type="time" value={draft.time} required onChange={event => setDraft(previous => ({ ...previous, time: event.target.value }))} /></label>
      <p className="text-muted">{t("serviceDemoDate")}: {formatDate(demoDate(0), language)} · {formatZone("Asia/Kathmandu", language)}</p>
      {error ? <p role="alert">{t("serviceDemoError")}</p> : null}
      <div className="flex flex-wrap gap-2"><Button type="submit">{t(editingId ? "serviceDemoSaveMedicine" : "serviceDemoAddMedicine")}</Button>{editingId ? <Button type="button" variant="secondary" onClick={() => { setEditingId(undefined); setDraft({ name: "", dose: "", time: "08:00" }); }}>{t("serviceDemoBack")}</Button> : null}</div>
    </form>
    {medicines.map(medicine => <article key={medicine.id} data-demo-medicine className="space-y-3 rounded-xl border bg-card p-4"><h2 className="text-xl font-bold">{medicine.name}</h2><p>{medicine.dose} · {localizeDigits(medicine.time, language)} · {formatZone("Asia/Kathmandu", language)}</p><p role="status">{t(medicine.takenOn === demoDate(0) ? "serviceDemoDoseTaken" : "serviceDemoDoseDue")}</p><div className="flex flex-wrap gap-2"><Button onClick={() => onChange(medicines.map(item => item.id === medicine.id ? { ...item, takenOn: medicine.takenOn === demoDate(0) ? null : demoDate(0) } : item))}>{t(medicine.takenOn === demoDate(0) ? "serviceDemoUndoDose" : "serviceDemoTakeDose")}</Button><Button variant="secondary" onClick={() => { setEditingId(medicine.id); setDraft({ name: medicine.name, dose: medicine.dose, time: medicine.time }); }}>{t("serviceDemoEdit")}</Button><Button variant="ghost" onClick={() => { onChange(medicines.filter(item => item.id !== medicine.id)); if (editingId === medicine.id) { setEditingId(undefined); setDraft({ name: "", dose: "", time: "08:00" }); } }}>{t("serviceDemoRemove")}</Button></div></article>)}
  </section>;
}
