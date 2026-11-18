"use client";
import { useEffect, useId, useRef, useState, type ChangeEvent, type InputHTMLAttributes } from "react";
import { useApp } from "@/components/providers/AppProvider";
import { adToBS, bsToAD, BS_MIN_YEAR, BS_MAX_YEAR, BS_MONTHS, formatDate, localizeDigits, normalizeDigits, validAD } from "@/lib/i18n/format";

type Props = InputHTMLAttributes<HTMLInputElement>;
export function LocalizedDateInput({ value, defaultValue, onChange, name, id, className, min, max, required, disabled, ...rest }: Props) {
  const { language, t } = useApp(), generatedId = useId();
  const [saved, setSaved] = useState(String(defaultValue ?? "")), [calendar, setCalendar] = useState<"bs" | "ad">("bs");
  const canonical = value === undefined ? saved : String(value), bs = adToBS(canonical);
  const [parts, setParts] = useState({ year: "", month: "", day: "" });
  const selected = bs ? { year: String(bs.year), month: String(bs.month), day: String(bs.date) } : parts;
  const dateControl = useRef<HTMLSelectElement>(null);
  const invalidRange = !canonical && !!selected.year && selected.month !== "" && !!selected.day;
  useEffect(() => { dateControl.current?.setCustomValidity(invalidRange ? t("dateInputInvalid") : ""); }, [invalidRange, t]);
  function update(next: string) { setSaved(next); onChange?.({ target: { value: next, name }, currentTarget: { value: next, name } } as ChangeEvent<HTMLInputElement>); }
  const useBS = language === "ne" && calendar === "bs" && (!canonical || !!bs);
  function choose(key: keyof typeof parts, next: string) {
    const draft = { ...selected, [key]: next }; setParts(draft);
    let date = draft.year && draft.month !== "" && draft.day ? bsToAD(Number(draft.year), Number(draft.month), Number(draft.day)) : null;
    if (!date && draft.year && draft.month !== "" && draft.day) { // A shorter month must not roll into the next month.
      for (let day = Number(draft.day) - 1; day > 0 && !date; day--) { date = bsToAD(Number(draft.year), Number(draft.month), day); if (date) setParts({ ...draft, day: String(day) }); }
    }
    update(date && (!min || date >= String(min)) && (!max || date <= String(max)) ? date : "");
  }
  return <span className="block w-full min-w-0 flex-1 space-y-2" data-localized-date>
    {language === "ne" ? <span className="flex flex-wrap gap-2 text-sm"><button type="button" disabled={disabled} aria-pressed={useBS} onClick={() => setCalendar("bs")} className="min-h-11 rounded-lg border px-3">{t("calendarBS")}</button><button type="button" disabled={disabled} aria-pressed={!useBS} onClick={() => setCalendar("ad")} className="min-h-11 rounded-lg border px-3">{t("calendarAD")}</button></span> : null}
    {useBS ? <span className="grid min-w-0 grid-cols-[1fr_1.3fr_1fr] gap-1" role="group" aria-label={t("selectDate")}>
      <input type="hidden" name={name} value={canonical} disabled={disabled} />
      <select ref={dateControl} aria-invalid={invalidRange} id={id ?? generatedId} aria-label={t("dateYear")} required={required} disabled={disabled} value={selected.year} onChange={event => choose("year", event.target.value)} className={`${className ?? "field-control"} min-w-0 px-1`}><option value="">{t("dateYear")}</option>{Array.from({ length: BS_MAX_YEAR - BS_MIN_YEAR + 1 }, (_, index) => BS_MIN_YEAR + index).map(year => <option key={year} value={year}>{localizeDigits(year, language)}</option>)}</select>
      <select aria-label={t("dateMonth")} required={required} disabled={disabled} value={selected.month} onChange={event => choose("month", event.target.value)} className={`${className ?? "field-control"} min-w-0 px-1`}><option value="">{t("dateMonth")}</option>{BS_MONTHS.map((month, index) => <option key={month} value={index}>{month}</option>)}</select>
      <select aria-label={t("dateDay")} required={required} disabled={disabled} value={selected.day} onChange={event => choose("day", event.target.value)} className={`${className ?? "field-control"} min-w-0 px-1`}><option value="">{t("dateDay")}</option>{Array.from({ length: 32 }, (_, index) => index + 1).map(day => { const date = bsToAD(Number(selected.year), Number(selected.month), day); return <option key={day} value={day} disabled={!date || !!min && date < String(min) || !!max && date > String(max)}>{localizeDigits(day, language)}</option>; })}</select>
    </span> : <>
      <input {...rest} id={id ?? generatedId} name={language === "en" ? name : undefined} type={language === "en" ? "date" : "text"} value={language === "en" ? canonical : localizeDigits(canonical, language)} placeholder={language === "ne" ? "२०२६-११-१८" : undefined} required={required} disabled={disabled} min={min} max={max} className={className ?? "field-control"} onChange={event => { const next = normalizeDigits(event.target.value); update(next); const valid = (!next && !required) || validAD(next) && (!min || next >= String(min)) && (!max || next <= String(max)); event.target.setCustomValidity(valid ? "" : t("dateInputInvalid")); }} />
      {language === "ne" ? <><input type="hidden" name={name} value={canonical} disabled={disabled} /><span className="block text-sm font-normal">{t("dateADHint")}</span></> : null}
    </>}
    {canonical && validAD(canonical) ? <span className="block text-sm font-normal text-muted">{formatDate(canonical, language)}</span> : null}
  </span>;
}

export function LocalizedTimeInput({ value, defaultValue, onChange, name, className, ...rest }: Props) {
  const { language, t } = useApp(); const [saved, setSaved] = useState(String(defaultValue ?? ""));
  const canonical = value === undefined ? saved : String(value);
  return <span className="block w-full min-w-0 flex-1"><input {...rest} type={language === "ne" ? "text" : "time"} name={language === "en" ? name : undefined} value={localizeDigits(canonical, language)} placeholder={language === "ne" ? "०८:००" : undefined} title={t("time24Hint")} className={className ?? "field-control"} onChange={event => { const next = normalizeDigits(event.target.value); setSaved(next); event.target.setCustomValidity(!next && !rest.required || /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(next) ? "" : t("timeInputInvalid")); onChange?.({ ...event, target: { ...event.target, value: next, name: name ?? "" }, currentTarget: { ...event.currentTarget, value: next, name: name ?? "" } } as ChangeEvent<HTMLInputElement>); }} />{language === "ne" ? <><input type="hidden" name={name} value={canonical} disabled={rest.disabled} /><span className="block text-sm font-normal">{t("time24Hint")}</span></> : null}</span>;
}

export function LocalizedDateTimeInput({ name, defaultValue, required, disabled, className }: Props) {
  const { language } = useApp(); const [value, setValue] = useState(String(defaultValue ?? ""));
  const [date = "", time = ""] = value.split("T");
  return language === "en" ? <input type="datetime-local" name={name} value={value} required={required} disabled={disabled} className={className} onChange={event => setValue(event.target.value)} /> : <span className="block space-y-2"><input type="hidden" name={name} value={value} disabled={disabled} /><LocalizedDateInput value={date} required={required} disabled={disabled} className={className} onChange={event => setValue(`${event.target.value}T${time}`)} /><LocalizedTimeInput value={time} required={required} disabled={disabled} className={className} onChange={event => setValue(`${date}T${event.target.value}`)} /></span>;
}
