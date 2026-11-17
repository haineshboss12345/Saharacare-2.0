"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, CalendarDays, FileText, Heart, Hospital, Pill, Video, Wallet } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useApp } from "@/components/providers/AppProvider";
import { DemoDocuments } from "./DemoDocuments";
import { DemoMedicines } from "./DemoMedicines";
import { deleteDemoFile, readDemoFiles } from "@/lib/demo/files";
import { DEMO_WORKSPACE_KEY, initialDemoWorkspace, readDemoWorkspace, type DemoMedicine, type DemoWorkspace } from "@/lib/demo/workspace";
import type { TranslationKey } from "@/lib/i18n";
import {
  bookDemo, changeDemoBooking, DEMO_DOCTORS, DEMO_HOSPITALS, DEMO_TIMES, DEMO_ZONE,
  createDemoId, demoDate, demoFollowupAvailable, demoQuote, initialDemoState, instantDemoSlot, payDemo,
  type DemoBooking, type DemoDraft, type DemoError, type DemoMethod,
} from "@/lib/demo/services";

type Screen = "home" | "book" | "records" | "payments" | "followup" | "medicine" | "call";
const shortcuts = [
  { screen: "book", mode: "video", key: "serviceDemoVideo", icon: Video },
  { screen: "book", mode: "hospital", key: "serviceDemoHospital", icon: Hospital },
  { screen: "records", key: "serviceDemoReportsShortcut", icon: FileText },
  { screen: "medicine", key: "serviceDemoMedicineShortcut", icon: Pill },
  { screen: "payments", key: "serviceDemoPayments", icon: Wallet },
  { screen: "followup", key: "serviceDemoFollowup", icon: CalendarDays },
] as const;
const statusKeys = { requested: "serviceDemoRequested", confirmed: "serviceDemoConfirmed", completed: "serviceDemoCompleted", cancelled: "serviceDemoCancelled" } as const;
const specialtyKeys = { general: "serviceDemoGeneral", bones: "serviceDemoBones", skin: "serviceDemoSkin", heart: "serviceDemoHeart", child: "serviceDemoChild", women: "serviceDemoWomen", ent: "serviceDemoEnt", eyes: "serviceDemoEyes", neuro: "serviceDemoNeuro", mental: "serviceDemoMental", dental: "serviceDemoDental", diabetes: "serviceDemoDiabetes", lungs: "serviceDemoLungs", digestive: "serviceDemoDigestive", urology: "serviceDemoUrology" } as const;
const methodKeys: Record<DemoMethod, TranslationKey | "eSewa" | "Khalti" | "IME Pay" | "ConnectIPS"> = {
  hospital: "serviceDemoPayHospital", esewa: "eSewa", khalti: "Khalti", ime: "IME Pay", connectips: "ConnectIPS", card: "serviceDemoCard", wallet: "serviceDemoWalletMethod",
};

export function ServiceDemo() {
  const { t, language, setLanguage } = useApp();
  const [screen, setScreen] = useState<Screen>("home");
  const [state, setState] = useState(initialDemoState);
  const [step, setStep] = useState(1);
  const [specialty, setSpecialty] = useState("all");
  const [area, setArea] = useState("all");
  const [draft, setDraft] = useState<DemoDraft>({ doctorId: "", day: "", time: "", person: "self", mode: "hospital" });
  const [editingId, setEditingId] = useState<string>();
  const requestId = useRef("");
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState<DemoError>();
  const [notice, setNotice] = useState<TranslationKey>();
  const [lab, setLab] = useState(0);
  const [pastRecord, setPastRecord] = useState(false);
  const [followups, setFollowups] = useState<string[]>([]);
  const [replies, setReplies] = useState<string[]>([]);
  const [medicines, setMedicines] = useState<DemoMedicine[]>([]);
  const [workspace, setWorkspace] = useState("");
  const [ready, setReady] = useState(false);
  const [storageWarning, setStorageWarning] = useState(false);
  const [resetFileError, setResetFileError] = useState(false);
  const [queueRunning, setQueueRunning] = useState<string[]>([]);
  const [labRunning, setLabRunning] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [query, setQuery] = useState("");
  const [paymentId, setPaymentId] = useState("");
  const [method, setMethod] = useState<DemoMethod>("hospital");
  const [voucher, setVoucher] = useState("");
  const [paymentReviewed, setPaymentReviewed] = useState(false);
  const [payLater, setPayLater] = useState<string[]>([]);
  const [callId, setCallId] = useState("");
  const [inCall, setInCall] = useState(false);
  const [camera, setCamera] = useState(false);
  const [mic, setMic] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const mounted = useRef(false);
  useEffect(() => {
    let saved: DemoWorkspace | null = null;
    try { const raw = sessionStorage.getItem(DEMO_WORKSPACE_KEY); saved = readDemoWorkspace(raw); if (raw && !saved) setNotice("serviceDemoRecovered"); } catch { setStorageWarning(true); }
    const value = saved ?? initialDemoWorkspace();
    setWorkspace(value.id); setState(value.state); setLab(value.lab); setPastRecord(value.pastRecord);
    setFollowups(value.followups); setReplies(value.replies); setPayLater(value.payLater); setMedicines(value.medicines); setReady(true);
  }, []);
  useEffect(() => {
    if (!ready) return;
    const value: DemoWorkspace = { version: 2, savedAt: Date.now(), id: workspace, state, lab, pastRecord, followups, replies, payLater, medicines };
    try { sessionStorage.setItem(DEMO_WORKSPACE_KEY, JSON.stringify(value)); } catch { setStorageWarning(true); }
  }, [ready, workspace, state, lab, pastRecord, followups, replies, payLater, medicines]);
  useEffect(() => {
    if (!queueRunning.length) return;
    const timer = window.setInterval(() => setState(previous => {
      const active = queueRunning.filter(id => previous.bookings.some(booking => booking.id === id && booking.status === "confirmed" && booking.queueAhead > 0));
      return active.length ? active.reduce((value, id) => changeDemoBooking(value, id, "advance"), previous) : previous;
    }), 5000);
    return () => window.clearInterval(timer);
  }, [queueRunning]);
  useEffect(() => {
    if (!labRunning || lab >= 2) return;
    const timer = window.setTimeout(() => setLab(value => Math.min(2, value + 1)), 3000);
    return () => window.clearTimeout(timer);
  }, [labRunning, lab]);
  useEffect(() => {
    if (!inCall) return;
    const started = Date.now(); setElapsed(0);
    const timer = window.setInterval(() => setElapsed(Math.floor((Date.now() - started) / 1000)), 1000);
    return () => window.clearInterval(timer);
  }, [inCall]);
  useEffect(() => {
    if (mounted.current) heading.current?.focus();
    mounted.current = true;
  }, [screen, step]);

  const doctor = DEMO_DOCTORS.find(item => item.id === draft.doctorId);
  const facility = DEMO_HOSPITALS.find(item => item.id === doctor?.hospital);
  const matchingDoctors = DEMO_DOCTORS.filter(item => (specialty === "all" || item.specialty === specialty) && (area === "all" || item.hospital === area)
    && `${item.name[language]} ${DEMO_HOSPITALS.find(hospital => hospital.id === item.hospital)?.name[language]}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  const paymentBooking = state.bookings.find(item => item.id === paymentId);
  const quote = paymentBooking ? demoQuote(paymentBooking.doctorId, method === "hospital" ? "" : voucher) : undefined;
  const paid = state.payments.find(payment => payment.bookingId === paymentId);
  const callBooking = state.bookings.find(item => item.id === callId);
  const callDoctor = DEMO_DOCTORS.find(item => item.id === callBooking?.doctorId);
  const money = (value: number) => new Intl.NumberFormat(language === "ne" ? "ne-NP" : "en-NP", { style: "currency", currency: "NPR", maximumFractionDigits: 0 }).format(value);
  const formatDay = (day: string) => new Intl.DateTimeFormat(language === "ne" ? "ne-NP" : "en-NP", { timeZone: DEMO_ZONE, month: "short", day: "numeric", year: "numeric" }).format(new Date(`${day}T12:00:00+05:45`));
  const title: TranslationKey = screen === "home" ? "serviceDemoTitle" : screen === "book" ? step === 1 ? "serviceDemoChooseDoctor" : step === 2 ? "serviceDemoChooseTime" : "serviceDemoReview"
    : screen === "records" ? "serviceDemoRecords" : screen === "payments" ? "serviceDemoPayments" : screen === "followup" ? "serviceDemoFollowup" : screen === "medicine" ? "serviceDemoMedicine" : inCall ? "serviceDemoCall" : "serviceDemoWaiting";

  function navigate(next: Screen) { setScreen(next); setNotice(undefined); setError(undefined); }
  function startBooking(mode: "video" | "hospital", previous?: DemoBooking, reschedule = false, instant = false) {
    const day = previous && [demoDate(1), demoDate(2), demoDate(3)].includes(previous.day) ? previous.day : demoDate(1);
    setDraft({ mode, doctorId: previous?.doctorId ?? "", day, time: previous && (DEMO_TIMES as readonly string[]).includes(previous.time) ? previous.time : "", person: previous?.person ?? "self", instant });
    setEditingId(reschedule ? previous?.id : undefined); setStep(previous ? 2 : 1);
    requestId.current = createDemoId(); setConsent(false); navigate("book");
  }
  function updateDraft(patch: Partial<DemoDraft>) { setDraft(previous => ({ ...previous, ...patch })); requestId.current = createDemoId(); setConsent(false); setError(undefined); }
  function submitBooking() {
    if (!consent) return;
    const result = bookDemo(state, draft, requestId.current, Date.now(), editingId);
    if (result.error) { setError(result.error); return; }
    if (draft.instant && result.id) {
      setState(changeDemoBooking(result.state, result.id, "confirm")); setCallId(result.id); setInCall(false); setCamera(false); setMic(false); navigate("call");
    } else { setState(result.state); navigate("home"); setNotice("serviceDemoRequested"); }
  }
  function selectPayment(id: string) { setPaymentId(id); setPaymentReviewed(false); setNotice(undefined); setError(undefined); }
  function downloadSample(kind: "report" | "prescription") {
    const blob = new Blob([`${t("serviceDemoBadge")}\nSaharaCare DEMO — NOT FOR CLINICAL USE\n\n${t("serviceDemoRecordNotice")}\n${kind === "prescription" ? t("serviceDemoPrescriptionBody") : t("serviceDemoLab")}\n\nNo real test values, medicines, signature or license number.\n`], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob); const anchor = document.createElement("a");
    anchor.href = url; anchor.download = `saharacare-DEMO-${kind}.txt`; anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return <div className="min-h-dvh pb-10 text-base leading-relaxed [overflow-wrap:anywhere]">
    <header className="border-b bg-card">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-4">
        <Link href="/" className="flex min-h-12 items-center gap-2 text-xl font-extrabold text-primary"><Heart aria-hidden="true" className="h-7 w-7" />SaharaCare</Link>
        <div className="flex flex-wrap gap-2" aria-label={t("language")}>
          <Button variant={language === "en" ? "primary" : "secondary"} aria-pressed={language === "en"} onClick={() => setLanguage("en")}>English</Button>
          <Button variant={language === "ne" ? "primary" : "secondary"} aria-pressed={language === "ne"} onClick={() => setLanguage("ne")}>{"नेपाली"}</Button>
        </div>
      </div>
    </header>
    <main id="main-content" data-demo-ready={ready} className="mx-auto max-w-5xl space-y-5 px-4 py-5">
      <section className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-950">
        <p className="text-sm font-bold">{t("serviceDemoBadge")}</p>
        <details className="mt-1"><summary className="min-h-11 cursor-pointer py-2 font-semibold">{t("serviceDemoAccount")}</summary><p>{t("serviceDemoNotice")}</p></details>
        <p className="text-sm">{t("serviceDemoCallNotice")}</p>
      </section>
      <div className="flex flex-wrap items-center justify-between gap-3">
        {screen !== "home" ? <Button variant="secondary" onClick={() => navigate("home")}><ArrowLeft aria-hidden="true" className="h-5 w-5" />{t("serviceDemoHome")}</Button> : <Link href="/patient" className="inline-flex min-h-12 items-center font-bold text-primary underline">{t("serviceDemoReturn")}</Link>}
        <Button variant="ghost" disabled={!ready} onClick={async () => {
          if (!window.confirm(t("serviceDemoResetConfirm"))) return;
          setResetFileError(false);
          try { const files = await readDemoFiles(workspace); await Promise.all(files.map(file => deleteDemoFile(file, workspace))); } catch { setResetFileError(true); }
          setState(initialDemoState()); setLab(0); setPastRecord(false); setFollowups([]); setPayLater([]);
          const fresh = initialDemoWorkspace(); setWorkspace(fresh.id); setMedicines(fresh.medicines); setReplies([]); setQueueRunning([]); setLabRunning(false);
          setPaymentId(""); setPaymentReviewed(false); setVoucher(""); setInCall(false); setCallId(""); navigate("home");
        }}>{t("serviceDemoReset")}</Button>
      </div>
      <div>{screen === "book" ? <p className="mb-1 font-semibold text-muted">{t(draft.instant ? "serviceDemoInstantStep" : "serviceDemoStep", { step: draft.instant ? step === 1 ? 1 : 2 : step })}</p> : null}<h1 ref={heading} tabIndex={-1} className="text-2xl font-extrabold tracking-tight sm:text-3xl">{t(title)}</h1></div>
      {notice ? <p role="status" className="rounded-xl border border-green-200 bg-green-50 p-4 text-green-950">{t(notice)}</p> : null}
      {storageWarning ? <p role="alert">{t("serviceDemoStorageWarning")}</p> : null}
      {resetFileError ? <p role="alert">{t("serviceDemoResetFileError")}</p> : null}
      {error ? <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-950">{t(error === "conflict" ? "serviceDemoConflict" : error === "voucher" ? "serviceDemoVoucherError" : error === "balance" ? "serviceDemoBalanceError" : "serviceDemoError")}</p> : null}

      {!ready ? <p role="status">{t("loading")}</p> : null}
      {ready && screen === "home" ? <>
        <Button className="w-full sm:w-auto" onClick={() => startBooking("video", undefined, false, true)}><Video aria-hidden="true" className="h-5 w-5" />{t("serviceDemoInstant")}</Button>
        <div className="grid grid-cols-3 gap-2 sm:gap-4">
          {shortcuts.map(shortcut => <button key={shortcut.key} onClick={() => shortcut.screen === "book" ? startBooking(shortcut.mode) : navigate(shortcut.screen)} className="flex min-h-[112px] min-w-0 flex-col items-center justify-center gap-2 rounded-xl border bg-card px-1 py-3 text-center font-semibold shadow-sm hover:border-primary focus-visible:ring-4 focus-visible:ring-primary/30">
            <span className="grid h-12 w-12 place-items-center rounded-xl bg-surface-mint text-primary"><shortcut.icon aria-hidden="true" className="h-6 w-6" /></span><span className="max-w-full break-words leading-tight">{t(shortcut.key)}</span>
          </button>)}
        </div>
        <section className="space-y-3"><h2 className="text-xl font-bold">{t("serviceDemoUpcoming")}</h2>
          {!state.bookings.length ? <p className="rounded-xl border bg-card p-4 text-muted">{t("serviceDemoNone")}</p> : null}
          {state.bookings.map(booking => {
            const bookedDoctor = DEMO_DOCTORS.find(item => item.id === booking.doctorId)!;
            const hospital = DEMO_HOSPITALS.find(item => item.id === bookedDoctor.hospital)!;
            const mutable = ["requested", "confirmed"].includes(booking.status);
            return <article key={booking.id} data-demo-booking={booking.id} className="space-y-3 rounded-xl border bg-card p-4">
              <p className="font-bold text-primary">{t(statusKeys[booking.status])}</p>
              <h3 className="text-lg font-bold">{bookedDoctor.name[language]}</h3>
              <p>{hospital.name[language]} · {t(booking.mode === "video" ? "serviceDemoVideo" : "serviceDemoHospital")}</p>
              <p>{formatDay(booking.day)} · {booking.time} · {DEMO_ZONE}</p>
              <p>{t(booking.person === "self" ? "serviceDemoSelf" : "serviceDemoFamily")} · {money(bookedDoctor.fee)}</p>
              {booking.status === "confirmed" && booking.mode === "hospital" ? <div className="rounded-lg bg-surface-mint p-3">
                <p className="font-bold">{t("serviceDemoToken", { token: booking.token ?? "" })}</p>
                <p aria-live="polite">{booking.queueAhead ? t("serviceDemoQueue", { count: booking.queueAhead }) : t("serviceDemoYourTurn")}</p>
                <p className="text-sm text-muted">{t("serviceDemoQueueNotice")}</p>
                <Button variant="secondary" className="mt-2" disabled={!booking.queueAhead} onClick={() => setState(previous => changeDemoBooking(previous, booking.id, "advance"))}>{t("serviceDemoAdvance")}</Button>
                <Button variant="secondary" className="mt-2" disabled={!booking.queueAhead} aria-pressed={queueRunning.includes(booking.id)} onClick={() => setQueueRunning(previous => previous.includes(booking.id) ? previous.filter(id => id !== booking.id) : [...previous, booking.id])}>{t(queueRunning.includes(booking.id) ? "serviceDemoPauseQueue" : "serviceDemoRunQueue")}</Button>
              </div> : null}
              <div className="flex flex-wrap gap-2">
                {booking.status === "requested" ? <Button onClick={() => setState(previous => changeDemoBooking(previous, booking.id, "confirm"))}>{t("serviceDemoConfirm")}</Button> : null}
                {booking.status === "confirmed" && booking.mode === "video" ? <Button onClick={() => { setCallId(booking.id); setInCall(false); setCamera(false); setMic(false); navigate("call"); }}>{t("serviceDemoJoin")}</Button> : null}
                {booking.status === "confirmed" && booking.mode === "hospital" ? <Button onClick={() => setState(previous => changeDemoBooking(previous, booking.id, "complete"))}>{t("serviceDemoComplete")}</Button> : null}
                {mutable ? <>
                  <Button variant="secondary" onClick={() => startBooking(booking.mode, booking, true)}>{t("serviceDemoReschedule")}</Button>
                  <Button variant="secondary" onClick={() => { selectPayment(booking.id); navigate("payments"); }}>{t("serviceDemoPayments")}</Button>
                  <Button variant="ghost" onClick={() => setState(previous => changeDemoBooking(previous, booking.id, "cancel"))}>{t("serviceDemoCancel")}</Button>
                </> : <Button variant="secondary" onClick={() => startBooking(booking.mode, booking)}>{t("serviceDemoRebook")}</Button>}
                {booking.status === "completed" ? <Button variant="secondary" onClick={() => { selectPayment(booking.id); navigate("payments"); }}>{t("serviceDemoPayments")}</Button> : null}
              </div>
            </article>;
          })}
        </section>
      </> : null}

      {screen === "book" ? <section className="space-y-5 rounded-xl border bg-card p-4 sm:p-6">
        {step === 1 ? <>
          <label className="block space-y-1 font-semibold">{t("serviceDemoSearch")}<input className="field-control" type="search" value={query} maxLength={80} onChange={event => { setQuery(event.target.value); updateDraft({ doctorId: "" }); }} /></label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1 font-semibold">{t("serviceDemoSpecialty")}<select className="field-control" value={specialty} onChange={event => { setSpecialty(event.target.value); updateDraft({ doctorId: "", time: "" }); }}><option value="all">{t("serviceDemoAll")}</option>{Object.entries(specialtyKeys).map(([value, key]) => <option key={value} value={value}>{t(key)}</option>)}</select></label>
            <label className="space-y-1 font-semibold">{t("serviceDemoArea")}<select className="field-control" value={area} onChange={event => { setArea(event.target.value); updateDraft({ doctorId: "", time: "" }); }}><option value="all">{t("serviceDemoAllAreas")}</option>{DEMO_HOSPITALS.map(item => <option key={item.id} value={item.id}>{item.area[language]}</option>)}</select></label>
          </div>
          <fieldset className="space-y-3"><legend className="sr-only">{t("serviceDemoChooseDoctor")}</legend>
            {!matchingDoctors.length ? <p role="status">{t("serviceDemoNoDoctors")}</p> : null}
            {matchingDoctors.map(item => <div key={item.id} className={`rounded-xl border-2 p-3 ${draft.doctorId === item.id ? "border-primary bg-surface-mint" : "border-border"}`}>
              <label className="flex min-h-14 cursor-pointer items-start gap-3"><input type="radio" name="demo-doctor" value={item.id} className="mt-2 h-5 w-5 shrink-0" checked={draft.doctorId === item.id} onChange={() => updateDraft({ doctorId: item.id, time: "" })} /><span className="min-w-0"><span className="block text-lg font-bold">{item.name[language]}</span><span className="block">{t(specialtyKeys[item.specialty])}</span><span className="block">{DEMO_HOSPITALS.find(hospital => hospital.id === item.hospital)!.name[language]}</span><span className="block font-semibold">{money(item.fee)}</span></span></label>
              <details className="mt-2"><summary className="min-h-11 cursor-pointer py-2 font-semibold text-primary">{t("serviceDemoDetails")}</summary><p className="text-muted">{t("serviceDemoDoctorNotice")}</p></details>
            </div>)}
          </fieldset>
          {draft.instant ? <label className="block font-semibold">{t("serviceDemoFor")}<select className="field-control" value={draft.person} onChange={event => updateDraft({ person: event.target.value as DemoDraft["person"] })}><option value="self">{t("serviceDemoSelf")}</option><option value="family">{t("serviceDemoFamily")}</option></select></label> : null}
          <Button className="w-full sm:w-auto" disabled={!doctor} onClick={() => { if (draft.instant) { updateDraft(instantDemoSlot()); setStep(3); } else setStep(2); }}>{t("serviceDemoNext")}</Button>
        </> : null}
        {step === 2 ? <>
          <p className="font-semibold">{doctor?.name[language]} · {facility?.name[language]}</p>
          <label className="block space-y-1 font-semibold">{t("serviceDemoFor")}<select disabled={!!editingId} className="field-control" value={draft.person} onChange={event => updateDraft({ person: event.target.value as DemoDraft["person"] })}><option value="self">{t("serviceDemoSelf")}</option><option value="family">{t("serviceDemoFamily")}</option></select></label>
          <label className="block space-y-1 font-semibold">{t("serviceDemoDate")}<select className="field-control" value={draft.day} onChange={event => updateDraft({ day: event.target.value, time: "" })}>{[1, 2, 3].map(offset => <option key={offset} value={demoDate(offset)}>{formatDay(demoDate(offset))}</option>)}</select></label>
          <p className="font-semibold">{DEMO_ZONE}</p>
          <fieldset><legend className="mb-2 font-semibold">{t("serviceDemoTime")}</legend><div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{DEMO_TIMES.map(time => { const occupied = state.bookings.some(booking => booking.id !== editingId && booking.status !== "cancelled" && booking.day === draft.day && booking.time === time && (booking.doctorId === draft.doctorId || booking.person === draft.person)); return <label key={time} className={`flex min-h-14 items-center justify-center gap-2 rounded-xl border-2 p-2 ${occupied ? "cursor-not-allowed opacity-50" : "cursor-pointer"} ${draft.time === time ? "border-primary bg-surface-mint" : "border-border"}`}><input type="radio" name="demo-time" value={time} disabled={occupied} checked={draft.time === time} onChange={() => updateDraft({ time })} /><span className="font-bold">{time}{occupied ? <span className="block text-sm">{t("serviceDemoSlotTaken")}</span> : null}</span></label>; })}</div></fieldset>
          <div className="flex flex-wrap gap-3"><Button variant="secondary" onClick={() => editingId ? navigate("home") : setStep(1)}>{t("serviceDemoBack")}</Button><Button disabled={!draft.time} onClick={() => { setConsent(false); setStep(3); }}>{t("serviceDemoNext")}</Button></div>
        </> : null}
        {step === 3 && doctor && facility ? <>
          <div className="space-y-2"><p className="text-xl font-bold">{doctor.name[language]}</p><p>{t(specialtyKeys[doctor.specialty])} · {facility.name[language]}</p><p>{formatDay(draft.day)} · {draft.time} · {DEMO_ZONE}</p><p>{t(draft.person === "self" ? "serviceDemoSelf" : "serviceDemoFamily")}</p><p>{t(draft.mode === "video" ? "serviceDemoVideo" : "serviceDemoHospital")}</p><p className="font-bold">{t("serviceDemoFee")}: {money(doctor.fee)}</p><p className="text-muted">{t("serviceDemoPurpose")}</p></div>
          <label className="flex min-h-14 cursor-pointer items-start gap-3 rounded-xl border p-3"><input type="checkbox" className="mt-1 h-6 w-6 shrink-0" checked={consent} onChange={event => setConsent(event.target.checked)} /><span>{t("serviceDemoConsent")}</span></label>
          <div className="flex flex-wrap gap-3"><Button variant="secondary" onClick={() => setStep(draft.instant ? 1 : 2)}>{t("serviceDemoBack")}</Button><Button disabled={!consent} onClick={submitBooking}>{t(editingId ? "serviceDemoReschedule" : "serviceDemoBook")}</Button></div>
        </> : null}
      </section> : null}

      {screen === "call" ? <section className="space-y-4 rounded-xl border bg-card p-4">
        <p className="text-lg font-bold">{callDoctor?.name[language]}</p>
        <div className="grid min-h-48 place-items-center rounded-xl bg-brand-950 p-6 text-center text-white"><div><Video className="mx-auto mb-3 h-12 w-12" aria-hidden="true" /><p className="text-xl font-bold">{t(inCall ? "serviceDemoCall" : "serviceDemoWaiting")}</p><p className="mt-2">{t("serviceDemoCallNotice")}</p></div></div>
        {inCall ? <div className="space-y-3"><p>{t("serviceDemoDuration")}: {String(Math.floor(elapsed / 60)).padStart(2, "0")}:{String(elapsed % 60).padStart(2, "0")}</p><div className="grid grid-cols-2 gap-3"><div className="grid min-h-24 place-items-center rounded-xl bg-surface-mint p-3 text-center"><span className="motion-safe:animate-pulse">{callDoctor?.name[language]} · {t("serviceDemoSyntheticVideo")}</span></div><div className="grid min-h-24 place-items-center rounded-xl border p-3 text-center">{camera ? t("serviceDemoAccount") : t("serviceDemoCamera", { state: t("serviceDemoOff") })}</div></div><p role="status">{t("serviceDemoMic", { state: t(mic ? "serviceDemoOn" : "serviceDemoOff") })}</p></div> : null}
        {inCall ? <div className="flex flex-wrap gap-3"><Button variant="secondary" aria-pressed={camera} onClick={() => setCamera(value => !value)}>{t("serviceDemoCamera", { state: t(camera ? "serviceDemoOn" : "serviceDemoOff") })}</Button><Button variant="secondary" aria-pressed={mic} onClick={() => setMic(value => !value)}>{t("serviceDemoMic", { state: t(mic ? "serviceDemoOn" : "serviceDemoOff") })}</Button><Button onClick={() => { setState(previous => changeDemoBooking(previous, callId, "complete")); setInCall(false); navigate("records"); }}>{t("serviceDemoFinish")}</Button></div> : <Button onClick={() => setInCall(true)}>{t("serviceDemoStartCall")}</Button>}
      </section> : null}

      {screen === "records" ? <section className="space-y-4">
        <p className="rounded-xl border bg-surface-mint p-4">{t("serviceDemoRecordNotice")}</p>
        <article className="space-y-3 rounded-xl border bg-card p-4"><h2 className="text-xl font-bold">{t("serviceDemoLab")}</h2><p role="status">{t((["serviceDemoLabOrdered", "serviceDemoLabProcessing", "serviceDemoLabReady"] as const)[lab])}</p>{lab < 2 ? <Button onClick={() => setLab(value => Math.min(2, value + 1))}>{t("serviceDemoLabAdvance")}</Button> : <Button onClick={() => downloadSample("report")}>{t("serviceDemoDownload")}</Button>}</article>
        {lab < 2 ? <Button variant="secondary" onClick={() => setLabRunning(value => !value)}>{t(labRunning ? "serviceDemoPauseLab" : "serviceDemoRunLab")}</Button> : null}
        {state.bookings.filter(booking => booking.status === "completed").map(booking => <article key={booking.id} className="space-y-3 rounded-xl border bg-card p-4"><h2 className="text-xl font-bold">{t("serviceDemoPrescription")}</h2><p>{DEMO_DOCTORS.find(item => item.id === booking.doctorId)!.name[language]}</p><p>{t("serviceDemoPrescriptionBody")}</p><Button variant="secondary" onClick={() => downloadSample("prescription")}>{t("serviceDemoDownload")}</Button><Button variant="secondary" onClick={() => navigate("followup")}>{t("serviceDemoFollowup")}</Button></article>)}
        {!state.bookings.some(booking => booking.status === "completed") ? <p>{t("serviceDemoNoPrescription")}</p> : null}
        <Button variant="secondary" disabled={pastRecord} onClick={() => setPastRecord(true)}>{t("serviceDemoAddRecord")}</Button>
        {pastRecord ? <article className="space-y-3 rounded-xl border bg-card p-4"><p role="status" className="font-bold">{t("serviceDemoPastRecord")}</p><p>{t("serviceDemoPrescriptionBody")}</p><Button variant="secondary" onClick={() => downloadSample("prescription")}>{t("serviceDemoDownload")}</Button></article> : null}
        {workspace ? <DemoDocuments workspace={workspace} /> : null}
      </section> : null}

      {screen === "followup" ? <section className="space-y-4"><p>{t("serviceDemoFollowupHelp")}</p>
        {!state.bookings.some(booking => booking.status === "completed") ? <p>{t("serviceDemoNoPrescription")}</p> : null}
        {state.bookings.filter(booking => booking.status === "completed").map(booking => <article key={booking.id} className="space-y-3 rounded-xl border bg-card p-4"><h2 className="text-xl font-bold">{DEMO_DOCTORS.find(item => item.id === booking.doctorId)!.name[language]}</h2><p>{t("serviceDemoFollowupUntil", { date: new Intl.DateTimeFormat(language === "ne" ? "ne-NP" : "en-NP", { timeZone: DEMO_ZONE, dateStyle: "medium", timeStyle: "short" }).format(new Date(booking.completedAt! + 7 * 86400000)) })} · {DEMO_ZONE}</p>{demoFollowupAvailable(booking) ? <Button disabled={followups.includes(booking.id)} onClick={() => { setFollowups(previous => [...previous, booking.id]); setNotice("serviceDemoFollowupSent"); }}>{t("serviceDemoFollowupRequest")}</Button> : <p>{t("serviceDemoFollowupExpired")}</p>}</article>)}
        {followups.map(id => <article key={id} className="space-y-3 rounded-xl border bg-card p-4"><p>{t("serviceDemoFollowupSent")}</p>{replies.includes(id) ? <p role="status">{t("serviceDemoFollowupReply")}</p> : <Button variant="secondary" onClick={() => setReplies(previous => [...previous, id])}>{t("serviceDemoReply")}</Button>}</article>)}
      </section> : null}

      {screen === "payments" ? <section className="space-y-4 rounded-xl border bg-card p-4 sm:p-6">
        <div className="rounded-xl bg-surface-mint p-4"><p>{t("serviceDemoWallet")}</p><p className="text-2xl font-bold">{money(state.wallet)}</p></div>
        <p className="text-muted">{t("serviceDemoPaymentNotice")}</p>
        <label className="block space-y-1 font-semibold">{t("serviceDemoSelectBooking")}<select className="field-control" value={paymentId} onChange={event => selectPayment(event.target.value)}><option value="">{t("serviceDemoSelectBooking")}</option>{state.bookings.filter(booking => ["requested", "confirmed", "completed"].includes(booking.status) || state.payments.some(payment => payment.bookingId === booking.id)).map(booking => <option key={booking.id} value={booking.id}>{DEMO_DOCTORS.find(item => item.id === booking.doctorId)!.name[language]} · {booking.day} {booking.time}</option>)}</select></label>
        {paid ? <div className="space-y-3"><p role="status" className="font-bold text-success">{t(paid.refunded ? "serviceDemoRefunded" : "serviceDemoPaid")} · {money(paid.amount)}</p><Button variant="secondary" onClick={() => {
          const receipt = new Blob([`SaharaCare HACKATHON DEMO — NOT A REAL PAYMENT\n${JSON.stringify(paid, null, 2)}`], { type: "text/plain" }); const url = URL.createObjectURL(receipt); const anchor = document.createElement("a"); anchor.href = url; anchor.download = `DEMO-receipt-${paid.bookingId}.txt`; anchor.click(); window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        }}>{t("serviceDemoReceipt")}</Button></div> : paymentBooking ? <>
          <label className="block space-y-1 font-semibold">{t("serviceDemoMethod")}<select className="field-control" value={method} onChange={event => { setMethod(event.target.value as DemoMethod); setPaymentReviewed(false); setError(undefined); setNotice(undefined); }}>{(Object.entries(methodKeys) as [DemoMethod, typeof methodKeys[DemoMethod]][]).map(([value, key]) => <option key={value} value={value}>{key.startsWith("serviceDemo") ? t(key as TranslationKey) : key}</option>)}</select></label>
          {method !== "hospital" ? <label className="block space-y-1 font-semibold">{t("serviceDemoVoucher")}<input className="field-control" maxLength={20} value={voucher} onChange={event => { setVoucher(event.target.value); setPaymentReviewed(false); setError(undefined); }} autoComplete="off" /></label> : null}
          {quote && !quote.error ? <dl className="space-y-2 rounded-xl border p-4"><div className="flex justify-between gap-2"><dt>{t("serviceDemoSubtotal")}</dt><dd>{money(quote.subtotal)}</dd></div><div className="flex justify-between gap-2"><dt>{t("serviceDemoDiscount")}</dt><dd>{money(quote.discount)}</dd></div><div className="flex justify-between gap-2 text-lg font-bold"><dt>{t("serviceDemoTotal")}</dt><dd>{money(quote.total)}</dd></div></dl> : null}
          {payLater.includes(paymentId) ? <p role="status">{t("serviceDemoPayLater")}</p> : null}
          {!paymentReviewed ? <Button onClick={() => { if (quote?.error) { setError(quote.error); return; } setPaymentReviewed(true); }}>{t("serviceDemoReviewPayment")}</Button> : <div className="space-y-3"><p className="font-bold">{t("serviceDemoConsent")}</p><div className="flex flex-wrap gap-3"><Button variant="secondary" onClick={() => setPaymentReviewed(false)}>{t("serviceDemoBack")}</Button><Button onClick={() => {
            const result = payDemo(state, paymentId, method, voucher);
            if (result.error) { setError(result.error); return; }
            setState(result.state); setPaymentReviewed(false); setError(undefined);
            if (method === "hospital") { setPayLater(previous => previous.includes(paymentId) ? previous : [...previous, paymentId]); setNotice("serviceDemoPayLater"); }
            else setNotice("serviceDemoPaid");
          }}>{t(method === "hospital" ? "serviceDemoSaveHospital" : "serviceDemoPay")}</Button></div></div>}
        </> : <p>{t("serviceDemoNone")}</p>}
      </section> : null}
      {screen === "medicine" ? <DemoMedicines medicines={medicines} onChange={setMedicines} /> : null}
    </main>
  </div>;
}
