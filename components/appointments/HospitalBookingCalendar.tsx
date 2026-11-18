"use client";
import { adToBS, formatDate, formatZone, formatNumber, formatWeekday } from "@/lib/i18n/format";
import { LocalizedDateInput } from "@/components/ui/LocalizedInputs";

import { useEffect, useMemo, useState } from "react";
import { CalendarDays, Check, ChevronLeft, ChevronRight, Clock3 } from "lucide-react";
import { getDirectoryBookingDatesAction, getDirectoryBookingSlotsAction } from "@/app/actions/appointments";
import { useApp } from "@/components/providers/AppProvider";
import { Button } from "@/components/ui/Button";
import { bookingDateWindow, bookingZone } from "@/lib/directory/hospital-booking";
import type { DirectoryBookingQuote, DirectoryBookingSelection } from "@/lib/directory/booking";
import { formatAppointmentTime, getKathmanduDateInputValue } from "@/lib/appointment-utils";
import type { AvailableAppointmentSlot } from "@/types";
import { cn } from "@/lib/utils";

type Day = { date: string; slots: AvailableAppointmentSlot[]; error: string | null };
export function HospitalBookingCalendar({ selection, patientId, date, selectedSlot, refreshKey, onDateChange, onSlotChange, onLoaded, onLoading }: {
  selection: DirectoryBookingSelection; patientId: string; date: string; selectedSlot: string; refreshKey?: number;
  onDateChange: (date: string) => void; onSlotChange: (start: string) => void;
  onLoaded: (quote: DirectoryBookingQuote | null, slots: AvailableAppointmentSlot[]) => void;
  onLoading: (busy: boolean) => void;
}) {
  const { t, language } = useApp();
  const [today] = useState(() => getKathmanduDateInputValue());
  const [week, setWeek] = useState(date || today);
  const [days, setDays] = useState<Day[]>([]);
  const [slots, setSlots] = useState<AvailableAppointmentSlot[]>([]);
  const [loading, setLoading] = useState(true);
  const [slotLoading, setSlotLoading] = useState(Boolean(date));
  const [error, setError] = useState(false);
  const [slotError, setSlotError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const { providerId, affiliationId, specialtyId } = selection;
  const stableSelection = useMemo(() => ({ providerId, affiliationId, specialtyId }), [providerId, affiliationId, specialtyId]);
  const lastDate = getKathmanduDateInputValue(new Date(Date.parse(`${today}T12:00:00+05:45`) + 180 * 86400000));

  useEffect(() => {
    let active = true;
    setLoading(true); setError(false); setDays([]);
    void getDirectoryBookingDatesAction(stableSelection, week, patientId).then(response => {
      if (!active) return;
      setDays(response.days); setError(Boolean(response.error)); setLoading(false);
    }).catch(() => { if (active) { setError(true); setLoading(false); } });
    return () => { active = false; };
  }, [stableSelection, week, patientId, refreshKey, attempt]);

  useEffect(() => {
    let active = true;
    setSlots([]); setSlotError(false);
    if (!date) { setSlotLoading(false); onLoading(false); return () => { active = false; }; }
    setSlotLoading(true); onLoading(true);
    void getDirectoryBookingSlotsAction(stableSelection, date, patientId).then(response => {
      if (!active) return;
      setSlots(response.slots); setSlotError(Boolean(response.error)); setSlotLoading(false);
      onLoaded(response.quote, response.slots);
      onLoading(false);
    }).catch(() => { if (active) { setSlotError(true); setSlotLoading(false); onLoaded(null, []); onLoading(false); } });
    return () => { active = false; };
  }, [stableSelection, date, patientId, refreshKey, attempt, onLoaded, onLoading]);

  const moveWeek = (offset: number) => {
    const next = getKathmanduDateInputValue(new Date(Date.parse(`${week}T12:00:00+05:45`) + offset * 86400000));
    setWeek(next < today ? today : next);
  };
  const retry = <Button variant="secondary" type="button" onClick={() => setAttempt(value => value + 1)}>{t("bookingRetry")}</Button>;

  return <div className="space-y-5">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <label className="min-w-0 flex-1 space-y-2 font-bold" htmlFor="hospital-booking-week"><span className="block">{t("hbWeekStarting")}</span>
        <LocalizedDateInput id="hospital-booking-week" className="field-control min-w-0 text-base" type="date" min={today} max={lastDate} value={week} onChange={event => { if (bookingDateWindow(event.target.value).length) setWeek(event.target.value); }} />
      </label>
      <div className="flex gap-2"><Button type="button" variant="secondary" size="icon" disabled={week <= today || loading} aria-label={t("hbPreviousWeek")} onClick={() => moveWeek(-7)}><ChevronLeft aria-hidden="true" /></Button><Button type="button" variant="secondary" size="icon" disabled={bookingDateWindow(week)[6] >= lastDate || loading} aria-label={t("hbNextWeek")} onClick={() => moveWeek(7)}><ChevronRight aria-hidden="true" /></Button></div>
    </div>
    <p className="flex items-center gap-2 text-[0.85em] text-muted"><Clock3 className="h-4 w-4 shrink-0" aria-hidden="true" />{t("bookingLocalTime", { zone: formatZone(bookingZone, language) })}</p>
    <div aria-live="polite" aria-busy={loading}>
      {loading ? <div className="space-y-3" role="status"><p>{t("loadingAvailableTimes")}</p>{[0, 1, 2].map(key => <div key={key} className="h-24 animate-pulse rounded-2xl bg-blue-50 motion-reduce:animate-none" />)}</div>
        : error ? <div role="alert" className="hb-notice space-y-3"><p>{t("availableTimesError")}</p>{retry}</div>
        : <fieldset className="space-y-3"><legend className="sr-only">{t("selectDate")}</legend>
          {days.map(day => {
            const instant = new Date(`${day.date}T12:00:00+05:45`);
            const locale = language === "ne" ? "ne-NP" : "en-GB";
            const disabled = Boolean(day.error) || day.slots.length === 0;
            return <button key={day.date} type="button" aria-pressed={date === day.date} disabled={disabled} onClick={() => onDateChange(day.date)}
              className={cn("hb-date-card", date === day.date && "hb-selected")}>
              <span className="hb-date-tile"><span className="text-[1.6em] font-extrabold leading-none">{language === "ne" ? formatNumber(adToBS(day.date)?.date ?? Number(day.date.slice(-2)), language) : new Intl.DateTimeFormat(locale, { timeZone: bookingZone, day: "2-digit" }).format(instant)}</span><span className="mt-1 text-[0.7em] font-bold uppercase">{formatWeekday(day.date, language, true)}</span></span>
              <span className="min-w-0 flex-1"><span className="block font-bold">{formatDate(day.date, language)}</span><span className={cn("mt-1 block text-[0.8em]", disabled ? "text-muted" : "font-semibold text-primary")}>
                {day.error ? t("hbDateUnavailable") : day.slots.length ? t("hbSlotsCount", { count: day.slots.length }) : t("hbNoSlots")}
              </span></span>{date === day.date ? <Check className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" /> : <ChevronRight className="h-5 w-5 shrink-0" aria-hidden="true" />}
            </button>;
          })}
          {days.some(day => day.error) ? <div className="hb-notice space-y-2"><p>{t("hbPartialDates")}</p>{retry}</div> : null}
          {days.length > 0 && days.every(day => !day.error && day.slots.length === 0) ? <p className="hb-notice">{t("hbNoDates")}</p> : null}
        </fieldset>}
    </div>
    {date ? <fieldset className="scroll-mt-24 rounded-2xl border bg-card p-4" aria-busy={slotLoading}>
      <legend className="flex items-center gap-2 px-2 font-bold"><CalendarDays className="h-5 w-5" aria-hidden="true" />{t("availableTimes")}</legend>
      <div aria-live="polite">{slotLoading ? <p role="status">{t("loadingAvailableTimes")}</p> : slotError ? <div role="alert" className="space-y-3"><p>{t("availableTimesError")}</p>{retry}</div> : !slots.length ? <p>{t("noAvailableTimes")}</p> : <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {slots.map(slot => <button type="button" key={slot.starts_at} aria-pressed={selectedSlot === slot.starts_at} onClick={() => onSlotChange(slot.starts_at)} className={cn("min-h-12 rounded-xl border-2 px-2 py-3 text-[0.9em] font-bold", selectedSlot === slot.starts_at ? "border-primary bg-blue-50 text-primary dark:bg-blue-950" : "border-border bg-card hover:border-primary/50")}>{formatAppointmentTime(slot.starts_at, language)}</button>)}
      </div>}</div>
    </fieldset> : null}
  </div>;
}
