"use client";
import { formatDate, formatZone } from "@/lib/i18n/format";

import { useActionState, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { hospitalArtwork } from "@/lib/directory/hospital-artwork";
import { ConsultationEstimate } from "./ConsultationEstimate";
import { ArrowLeft, ArrowRight, Bone, Building2, CalendarDays, Check, CheckCircle2, ChevronRight, Clock3, Flower2, MapPin, Search, Stethoscope, UserRound } from "lucide-react";
import { bookAppointmentAction, type AppointmentActionState } from "@/app/actions/appointments";
import { getHospitalBookingDirectoryAction } from "@/app/actions/hospital-booking";
import { useApp } from "@/components/providers/AppProvider";
import { Button } from "@/components/ui/Button";
import { HospitalBookingCalendar } from "./HospitalBookingCalendar";
import { bookingHospitals, hospitalDepartments, matchesBookingSearch, visitNote, type VisitType } from "@/lib/directory/hospital-booking";
import { formatAppointmentDate, formatAppointmentTime, getAppointmentPurposeKey } from "@/lib/appointment-utils";
import type { DirectoryMatch } from "@/lib/directory/contracts";
import type { BookingReview, DirectoryBookingQuote } from "@/lib/directory/booking";
import type { TranslationKey } from "@/lib/i18n";
import type { AvailableAppointmentSlot } from "@/types";
import { cn } from "@/lib/utils";

type Step = "hospitals" | "departments" | "doctors" | "time" | "visit" | "review";
const steps: Step[] = ["hospitals", "departments", "doctors", "time", "visit", "review"];
const headings: Record<Step, TranslationKey> = { hospitals: "hbHospitals", departments: "hbDepartments", doctors: "hbDoctors", time: "hbDateTime", visit: "hbPatientType", review: "hbReview" };
const idle: AppointmentActionState = { status: "idle", message: "" };

function requestId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64; bytes[8] = (bytes[8] & 63) | 128;
  const hex = [...bytes].map(value => value.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
function DepartmentIcon({ specialty, className }: { specialty: string; className?: string }) {
  const Icon = /orthop|bone/.test(specialty) ? Bone : /derma|skin/.test(specialty) ? Flower2 : Stethoscope;
  return <Icon className={className} strokeWidth={1.6} aria-hidden="true" />;
}

export function HospitalBookingFlow({ initialMatches = [], directoryError = null, initialMatch, initialReason, returnPath, patient, mode = "patient", active = true, onBackToDoctor }: {
  initialMatches?: DirectoryMatch[]; directoryError?: string | null; initialMatch?: DirectoryMatch;
  patient?: { id: string; full_name: string }; mode?: "patient" | "caregiver"; active?: boolean; onBackToDoctor?: () => void;
  initialReason?: string;
  returnPath?: string;
}) {
  const { t, language } = useApp();
  const [matches, setMatches] = useState(initialMatch ? [initialMatch] : initialMatches);
  const [error, setError] = useState(Boolean(directoryError));
  const [reloading, setReloading] = useState(false);
  const hospitals = useMemo(() => bookingHospitals(matches), [matches]);
  const [step, setStep] = useState<Step>(initialMatch ? "time" : "hospitals");
  const [hospitalId, setHospitalId] = useState(initialMatch?.facility_id ?? "");
  const [specialtyId, setSpecialtyId] = useState(initialMatch?.specialty_id ?? "");
  const [doctor, setDoctor] = useState<DirectoryMatch | null>(initialMatch ?? null);
  const [searches, setSearches] = useState({ hospitals: "", departments: "", doctors: "" });
  const [date, setDate] = useState("");
  const [slot, setSlot] = useState("");
  const [quote, setQuote] = useState<DirectoryBookingQuote | null>(null);
  const [calendarBusy, setCalendarBusy] = useState(false);
  const [visit, setVisit] = useState<VisitType | null>(null);
  const [purpose, setPurpose] = useState(initialReason ?? "Regular checkup");
  const [note, setNote] = useState("");
  const [consent, setConsent] = useState(false);
  const [intent, setIntent] = useState<string | null>(null);
  const [state, action, pending] = useActionState(bookAppointmentAction, idle);
  const [dismissedError, setDismissedError] = useState<number | undefined>();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const previousStep = useRef(step);
  const submitLock = useRef(false);
  const hospital = hospitals.find(item => item.id === hospitalId);
  const departments = hospital ? hospitalDepartments(hospital) : [];
  const department = departments.find(item => item.id === specialtyId);
  const specialtyName = department ? language === "ne" ? department.name_ne : department.name_en : "";
  const patientName = patient?.full_name ?? t("hbYou");
  const subjectId = mode === "caregiver" ? patient?.id ?? "" : "";
  const selection = useMemo(() => doctor?.affiliation_id ? { providerId: doctor.provider_id, affiliationId: doctor.affiliation_id, specialtyId: doctor.specialty_id } : null, [doctor]);
  const position = steps.indexOf(step);
  const onLoaded = useCallback((nextQuote: DirectoryBookingQuote | null, slots: AvailableAppointmentSlot[]) => {
    setQuote(nextQuote); setSlot(current => slots.some(item => item.starts_at === current) ? current : "");
  }, []);
  const onDateChange = useCallback((next: string) => { setDate(next); setSlot(""); setQuote(null); setConsent(false); setIntent(null); }, []);
  const onSlotChange = useCallback((next: string) => { setSlot(next); setConsent(false); setIntent(null); }, []);
  useEffect(() => {
    if (!active) return;
    headingRef.current?.focus({ preventScroll: true });
    if (previousStep.current !== step) headingRef.current?.scrollIntoView({ block: "start", behavior: "instant" });
    previousStep.current = step;
  }, [step, active]);
  useEffect(() => {
    submitLock.current = false;
    if (state.status === "error") { setStep("time"); setConsent(false); setIntent(null); setSlot(""); setQuote(null); }
  }, [state]);

  const clearTime = () => { setDate(""); setSlot(""); setQuote(null); setVisit(null); setConsent(false); setIntent(null); };
  const goBack = () => {
    if (pending) return;
    setConsent(false);
    if (initialMatch && step === "time" && onBackToDoctor) { onBackToDoctor(); return; }
    setStep(steps[Math.max(0, position - 1)]);
  };
  const reload = async () => {
    setReloading(true);
    try { const response = await getHospitalBookingDirectoryAction(); setMatches(response.data); setError(Boolean(response.error)); }
    catch { setError(true); }
    finally { setReloading(false); }
  };
  const review: BookingReview | null = quote && consent && intent && step === "review" ? {
    requestId: intent, confirmed: true, providerId: quote.providerId, affiliationId: quote.affiliationId,
    specialtyId: quote.specialtyId, facilityId: quote.facilityId, providerName: quote.providerName,
    facilityName: quote.facilityName, feeAmount: quote.feeAmount, currency: quote.currency, timeZone: quote.timeZone,
  } : null;
  const ready = step === "hospitals" ? Boolean(hospital) : step === "departments" ? Boolean(department) : step === "doctors" ? Boolean(doctor) : step === "time" ? Boolean(slot && quote && !calendarBusy) : step === "visit" ? Boolean(visit) : Boolean(review);
  const next = () => {
    if (!ready) return;
    setConsent(false);
    if (step === "visit") setIntent(requestId());
    setStep(steps[position + 1]);
  };
  const fee = quote ? quote.feeAmount : doctor?.fee_amount;
  const currency = quote ? quote.currency : doctor?.currency;

  if (state.status === "success") return <section className="hospital-booking hb-result" aria-live="polite">
    <span className="mx-auto grid h-20 w-20 place-items-center rounded-full bg-blue-50 text-primary"><CheckCircle2 className="h-11 w-11" aria-hidden="true" /></span>
    <h2 tabIndex={-1} className="mt-5 text-[1.5em] font-extrabold">{t(state.appointmentStatus === "confirmed" ? "bookingConfirmedTitle" : state.appointmentStatus === "requested" ? "bookingRequestedTitle" : "bookingSaved")}</h2>
    {state.appointmentStatus === "completed" || state.appointmentStatus === "cancelled" ? <p className="mt-3 font-bold">{t(state.appointmentStatus === "completed" ? "statusCompleted" : "statusCancelled")}</p> : null}
    <p className="mt-3 text-muted">{t(state.appointmentStatus === "requested" ? "hbRequestSaved" : "bookingSavedStatusHelp")}</p>
    <dl className="hb-review mt-6 text-start"><div><dt>{t("bookingHospital")}</dt><dd>{quote?.facilityName ?? hospital?.name}</dd></div><div><dt>{t("selectDoctor")}</dt><dd>{quote?.providerName ?? doctor?.display_name}</dd></div><div><dt>{t("selectDate")}</dt><dd>{formatAppointmentDate(slot, language)} · {formatAppointmentTime(slot, language)}</dd></div></dl>
    {state.appointmentId ? <Button asChild className="mt-6 w-full"><Link href={mode === "caregiver" ? returnPath?.startsWith("/caregiver/patient/") ? returnPath : "/caregiver" : `/patient/appointments/${state.appointmentId}`}>{t("openAppointment")}<ArrowRight className="h-5 w-5" aria-hidden="true" /></Link></Button> : null}
  </section>;

  return <section className="hospital-booking" aria-label={t("hbBooking")}>
    <header className="hb-header">
      <div className="grid grid-cols-[3rem_minmax(0,1fr)_3rem] items-center gap-2">
        {step === "hospitals" ? <Link href={mode === "caregiver" ? "/caregiver" : "/patient"} aria-label={t("back")} className="hb-back"><ArrowLeft aria-hidden="true" /></Link> : <button type="button" onClick={goBack} disabled={pending} aria-label={t("back")} className="hb-back"><ArrowLeft aria-hidden="true" /></button>}
        <div className="min-w-0 text-center"><p className="mb-1 text-[0.65em] font-semibold tracking-wide">{t("hbProgress", { step: position + 1, total: steps.length })}</p><h2 ref={headingRef} tabIndex={-1} className="scroll-mt-28 text-[1.1em] font-extrabold leading-snug outline-none">{t(headings[step])}</h2></div>
      </div>
      {step === "hospitals" ? <p className="mt-3 text-center text-[0.85em]">{t("hbHospitalIntro")}</p> : null}
    </header>
    <form className="hb-body" action={action} onSubmit={event => { if (!review || !ready || pending || submitLock.current) event.preventDefault(); else submitLock.current = true; }}>
      {hospital && step !== "hospitals" && step !== "review" ? <div className="hb-context">
        <span className="hb-context-icon"><Building2 className="h-6 w-6" aria-hidden="true" /></span>
        <div className="min-w-0 flex-1"><p className="text-[0.85em] font-bold leading-snug">{quote?.facilityName ?? hospital.name}</p><p className="mt-1 text-[0.75em] text-muted">{specialtyName || t("hbDepartments")}{hospital.demo ? <span className="hb-demo ms-2">{t("hbDemo")}</span> : null}</p></div>
        {doctor && !["departments", "doctors"].includes(step) ? <div className="flex w-full items-center gap-3 border-t pt-3"><UserRound className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" /><p className="min-w-0 flex-1 text-[0.85em] font-semibold">{quote?.providerName ?? doctor.display_name}</p>{date ? <CalendarDays className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" /> : null}{date ? <span className="text-[0.7em]">{formatDate(date, language)}</span> : null}</div> : null}
      </div> : null}
      {step === "hospitals" || step === "departments" || step === "doctors" ? <>
        {step === "departments" ? <div className="hb-banner"><Image src={hospitalArtwork(hospital)} alt={language === "ne" ? "नमुना अस्पतालको सन्दर्भ तस्बिर" : "Hospital reference photo for demo"} width={800} height={300} priority className="h-full w-full object-cover" /><span className="hb-banner-label">{t("hbHospitalBanner")}</span></div> : null}
        <label className="hb-search"><Search className="h-5 w-5 shrink-0 text-muted" aria-hidden="true" /><span className="sr-only">{t(step === "hospitals" ? "hbSearchHospitals" : step === "departments" ? "hbSearchDepartments" : "hbSearchDoctors")}</span><input type="search" value={searches[step]} onChange={event => setSearches(current => ({ ...current, [step]: event.target.value }))} placeholder={t(step === "hospitals" ? "hbSearchHospitals" : step === "departments" ? "hbSearchDepartments" : "hbSearchDoctors")} /></label>
      </> : null}
      {hospital?.demo ? <p className="hb-notice text-[0.8em]">{t("integratedSampleNotice")}</p> : null}

      {step === "hospitals" ? <div className="hb-hospital-grid">
        {error ? <div role="alert" className="hb-notice col-span-full space-y-3"><p>{t("hbDirectoryError")}</p><Button type="button" variant="secondary" disabled={reloading} onClick={() => void reload()}>{t(reloading ? "loading" : "bookingRetry")}</Button></div> : null}
        {!error && hospitals.filter(item => matchesBookingSearch(searches.hospitals, item.name, item.address, ...item.doctors.map(row => language === "ne" ? row.specialty_name_ne : row.specialty_name_en))).map(item => <button key={item.id} type="button" aria-pressed={item.id === hospitalId} className={cn("hb-hospital-card", item.id === hospitalId && "hb-selected")} onClick={() => { if (hospitalId !== item.id) { setHospitalId(item.id); setSpecialtyId(""); setDoctor(null); setSearches(current => ({ ...current, departments: "", doctors: "" })); clearTime(); } }}>
          <div className="hb-hospital-image"><Image src={hospitalArtwork(item)} alt={language === "ne" ? "नमुना अस्पतालको सन्दर्भ तस्बिर" : "Hospital reference photo for demo"} width={800} height={300} className="h-full w-full object-cover" />{item.demo ? <span className="hb-demo absolute end-3 top-3">{t("hbDemo")} · {language === "ne" ? "सन्दर्भ तस्बिर" : "Reference photo"}</span> : null}{hospitalId === item.id ? <span className="absolute bottom-3 end-3 grid h-9 w-9 place-items-center rounded-full bg-primary text-white"><Check className="h-5 w-5" aria-hidden="true" /></span> : null}</div>
          <div className="p-4"><h3 className="text-[1.05em] font-extrabold leading-snug">{item.name}</h3>{item.address ? <p className="mt-2 flex gap-2 text-[0.8em] text-muted"><MapPin className="mt-1 h-4 w-4 shrink-0" aria-hidden="true" />{item.address}</p> : null}<p className="mt-3 flex items-center justify-between gap-2 text-[0.8em] font-bold text-primary">{t("hbViewDepartments")}<ChevronRight className="h-5 w-5 shrink-0" aria-hidden="true" /></p></div>
        </button>)}
        {!error && !hospitals.some(item => matchesBookingSearch(searches.hospitals, item.name, item.address, ...item.doctors.map(row => language === "ne" ? row.specialty_name_ne : row.specialty_name_en))) ? <p role="status" className="hb-notice col-span-full">{t(hospitals.length ? "hbNoSearch" : "hbNoHospitals")}</p> : null}
      </div> : null}

      {step === "departments" ? <div className="hb-department-grid">
        {departments.filter(item => matchesBookingSearch(searches.departments, item.name_en, item.name_ne)).map(item => <button type="button" key={item.id} aria-pressed={specialtyId === item.id} className={cn("hb-department", specialtyId === item.id && "hb-selected")} onClick={() => { if (specialtyId !== item.id) { setSpecialtyId(item.id); setDoctor(null); setSearches(current => ({ ...current, doctors: "" })); clearTime(); } }}>
          <span className="mx-auto mb-3 grid h-16 w-16 place-items-center rounded-2xl bg-blue-50 text-primary dark:bg-blue-950"><DepartmentIcon specialty={item.id} className="h-9 w-9" /></span><span className="block text-[0.85em] font-bold leading-snug">{language === "ne" ? item.name_ne : item.name_en}</span><span className="mt-2 block text-[0.7em] text-muted">{t(item.count === 1 ? "hbDoctorCountOne" : "hbDoctorCount", { count: item.count })}</span>
        </button>)}
        {!departments.some(item => matchesBookingSearch(searches.departments, item.name_en, item.name_ne)) ? <p role="status" className="hb-notice col-span-full">{t("hbNoSearch")}</p> : null}
      </div> : null}

      {step === "doctors" ? <div className="space-y-4">
        {hospital?.doctors.filter(item => item.specialty_id === specialtyId && matchesBookingSearch(searches.doctors, item.display_name, item.specialty_name_en, item.specialty_name_ne)).map(item => <button type="button" key={item.affiliation_id} aria-pressed={doctor?.affiliation_id === item.affiliation_id} className={cn("hb-doctor-card", doctor?.affiliation_id === item.affiliation_id && "hb-selected")} onClick={() => { if (doctor?.affiliation_id !== item.affiliation_id) { setDoctor(item); clearTime(); } }}>
          <div className="flex items-start gap-3"><span className="hb-avatar"><UserRound className="h-9 w-9" strokeWidth={1.5} aria-hidden="true" /></span><div className="min-w-0 flex-1"><h3 className="text-[1.05em] font-extrabold leading-snug">{item.display_name}</h3><p className="mt-1 text-[0.8em] text-muted">{specialtyName}</p><ConsultationEstimate fee={item.fee_amount} currency={item.currency} /><p className="mt-2 break-all text-sm">{language === "ne" ? "फोन" : "Phone"}: {item.public_phone ?? t("notProvided")}</p><p className="break-all text-sm">{language === "ne" ? "इमेल" : "Email"}: {item.public_email ?? t("notProvided")}</p></div>{item.is_demo ? <span className="hb-demo">{t("hbDemo")}</span> : null}</div>
          {item.is_sponsored ? <p className="mt-3 text-[0.75em] font-semibold">{language === "ne" ? item.sponsorship_label_ne : item.sponsorship_label_en}</p> : null}
          <span className="mt-4 flex min-h-11 items-center justify-between gap-2 border-t pt-3 text-[0.85em] font-bold text-primary">{t("hbChooseDate")}<ChevronRight className="h-5 w-5 shrink-0" aria-hidden="true" /></span>
        </button>)}
        {!hospital?.doctors.some(item => item.specialty_id === specialtyId && matchesBookingSearch(searches.doctors, item.display_name, item.specialty_name_en, item.specialty_name_ne)) ? <p role="status" className="hb-notice">{t("hbNoSearch")}</p> : null}
      </div> : null}

      {state.status === "error" && dismissedError !== state.nonce ? <div role="alert" className="hb-notice space-y-2 border-danger text-danger"><p>{t(state.errorCode === "conflict" ? "bookingConflict" : state.errorCode === "stale" ? "bookingStale" : "appointmentRequestError")}</p><Button type="button" variant="secondary" onClick={() => setDismissedError(state.nonce)}>{t("hbDismiss")}</Button></div> : null}
      {step === "time" && selection && active ? <HospitalBookingCalendar selection={selection} patientId={subjectId} date={date} selectedSlot={slot} refreshKey={state.nonce} onDateChange={onDateChange} onSlotChange={onSlotChange} onLoaded={onLoaded} onLoading={setCalendarBusy} /> : null}
      {step === "visit" ? <div className="space-y-4"><p className="text-[1.05em] font-bold">{t("hbVisitQuestion")}</p>{(["first", "returning"] as const).map(value => <button key={value} type="button" aria-pressed={visit === value} className={cn("hb-visit-card", visit === value && "hb-selected")} onClick={() => { setVisit(value); setConsent(false); setIntent(null); }}><span className="min-w-0 flex-1"><span className="block font-bold">{t(value === "first" ? "hbFirstVisit" : "hbReturning")}</span><span className="mt-2 block text-[0.8em] leading-relaxed text-muted">{t(value === "first" ? "hbFirstVisitHelp" : "hbReturningHelp")}</span></span>{visit === value ? <Check className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" /> : <ChevronRight className="h-5 w-5 shrink-0" aria-hidden="true" />}</button>)}<p className="hb-notice text-[0.8em]">{t("hbRegistrationNotice")}</p><div className="flex items-center gap-3 rounded-2xl border p-4"><UserRound className="h-7 w-7 shrink-0 text-primary" aria-hidden="true" /><div><p className="text-[0.75em] text-muted">{t("appointmentFor")}</p><p className="font-bold">{patientName}</p><p className="text-[0.75em] text-muted">{t(mode === "caregiver" ? "approvedPatient" : "hbSelf")}</p></div></div></div> : null}

        <input type="hidden" name="doctorId" value={quote?.doctorId ?? ""} /><input type="hidden" name="startsAt" value={slot} /><input type="hidden" name="facility" value={quote?.facilityName ?? ""} /><input type="hidden" name="patientId" value={subjectId} /><input type="hidden" name="purpose" value={purpose} /><input type="hidden" name="note" value={visit ? visitNote(visit, note) : ""} /><input type="hidden" name="bookingReview" value={review ? JSON.stringify(review) : ""} />
        {step === "review" && quote && visit ? <section aria-label={t("bookingReviewTitle")} className="space-y-5">
          <dl className="hb-review"><div><dt>{t("bookingHospital")}</dt><dd>{quote.facilityName}</dd></div><div><dt>{t("selectDoctor")}</dt><dd>{quote.providerName}<span className="mt-1 block text-[0.8em] font-normal text-muted">{specialtyName}</span></dd></div><div><dt>{t("selectDate")}</dt><dd>{formatAppointmentDate(slot, language)}<span className="mt-1 flex items-center gap-2"><Clock3 className="h-4 w-4 shrink-0" aria-hidden="true" />{formatAppointmentTime(slot, language)} · {formatZone(quote.timeZone, language)}</span></dd></div><div><dt>{t("appointmentFor")}</dt><dd>{patientName}<span className="mt-1 block text-[0.8em] font-normal text-muted">{t(visit === "first" ? "hbFirstVisit" : "hbReturning")}</span></dd></div><div><dt>{t("guidanceFee")}</dt><dd><ConsultationEstimate fee={fee} currency={currency} /></dd></div></dl>
          <details className="rounded-2xl border p-4"><summary className="min-h-11 cursor-pointer py-2 text-[0.9em] font-bold">{t("bookingEditVisit")}</summary><label className="mt-3 block space-y-2 text-[0.85em] font-semibold" htmlFor="hb-purpose"><span>{t("bookingVisitReason")}</span><select id="hb-purpose" value={purpose} onChange={event => { setPurpose(event.target.value); setConsent(false); setIntent(requestId()); }} className="field-control text-base">{["Regular checkup", "Medicine review", "Blood pressure check", "Diabetes check", "Feeling unwell", "Other"].map(value => <option key={value} value={value}>{t(getAppointmentPurposeKey(value) ?? "reasonOther")}</option>)}</select></label><label className="mt-3 block space-y-2 text-[0.85em] font-semibold" htmlFor="hb-note"><span>{t("optionalNote")}</span><textarea id="hb-note" value={note} maxLength={1800} onChange={event => { setNote(event.target.value); setConsent(false); setIntent(requestId()); }} rows={3} className="field-control py-3 text-base" /></label></details>
          <p className="hb-notice text-[0.8em]">{t("hbRequestNotice")} {t("integratedPaymentNotice")}</p>
          <p className="text-[0.8em] text-muted">{t("integratedVideoUnavailable")}</p>
          <label className="flex min-h-14 cursor-pointer items-start gap-3 rounded-xl py-2 text-[0.85em] font-bold"><input type="checkbox" required checked={consent} disabled={pending} onChange={event => setConsent(event.target.checked)} className="mt-1 h-6 w-6 shrink-0 accent-primary" />{t("bookingShortConsent")}</label>
        </section> : null}
        <footer className="hb-actions">
          {step === "review" ? <Button type="submit" disabled={!ready || pending} className="w-full min-h-14 text-[0.95em]"><CalendarDays className="h-5 w-5" aria-hidden="true" />{t(pending ? "bookingAppointment" : "bookAppointment")}</Button> : <Button type="button" disabled={!ready || pending || reloading} className="w-full min-h-14 text-[0.95em]" onClick={next}>{t(step === "doctors" ? "hbChooseDate" : step === "visit" ? "hbReview" : "continue")}<ArrowRight className="h-5 w-5 shrink-0" aria-hidden="true" /></Button>}
        </footer>
    </form>
  </section>;
}
