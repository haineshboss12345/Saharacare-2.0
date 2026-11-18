import NepaliDate from "nepali-date-converter";
import type { Language } from "@/types";

export const NEPAL_TIME_ZONE = "Asia/Kathmandu";
export const BS_MONTHS = ["वैशाख", "जेठ", "असार", "साउन", "भदौ", "असोज", "कात्तिक", "मङ्सिर", "पुस", "माघ", "फागुन", "चैत"];
export const AD_MONTHS = ["जनवरी", "फेब्रुअरी", "मार्च", "अप्रिल", "मे", "जुन", "जुलाई", "अगस्ट", "सेप्टेम्बर", "अक्टोबर", "नोभेम्बर", "डिसेम्बर"];
export const NE_WEEKDAYS = ["आइतबार", "सोमबार", "मङ्गलबार", "बुधबार", "बिहीबार", "शुक्रबार", "शनिबार"];
export function formatWeekday(value: string | Date, language: Language, short = false) {
  const day = canonicalDay(value);
  if (!validAD(day)) return "";
  const date = new Date(`${day}T12:00:00Z`);
  return language === "ne" ? NE_WEEKDAYS[date.getUTCDay()] : new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: short ? "short" : "long" }).format(date);
}
export const BS_MIN_YEAR = 2000;
export const BS_MAX_YEAR = 2090;
export function normalizeDigits(value: string) { return value.replace(/[०-९]/g, digit => String("०१२३४५६७८९".indexOf(digit))); }
export function localizeDigits(value: string | number, language: Language) { return language === "ne" ? String(value).replace(/\d/g, digit => "०१२३४५६७८९"[Number(digit)]) : String(value); }
export function formatNumber(value: number, language: Language, options: Intl.NumberFormatOptions = {}) {
  return new Intl.NumberFormat(language === "ne" ? "ne-NP-u-nu-deva" : "en-US", options).format(value);
}
export function formatMoney(value: number, currency: string | null | undefined, language: Language) {
  return `${language === "ne" && currency === "NPR" ? "रु." : currency ?? ""} ${formatNumber(value, language, { maximumFractionDigits: 2 })}`.trim();
}
export function formatZone(zone: string | null | undefined, language: Language) {
  return (!zone || zone === NEPAL_TIME_ZONE) && language === "ne" ? "नेपाल समय" : zone ?? NEPAL_TIME_ZONE;
}
export function canonicalDay(value: string | Date) {
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  if (!Number.isFinite(new Date(value).getTime())) return "";
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: NEPAL_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(value));
  return ["year", "month", "day"].map(key => parts.find(part => part.type === key)?.value).join("-");
}
export function validAD(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T12:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
/** Library consumes local calendar parts, not instants. Resolve Kathmandu day first. */
export function adToBS(value: string) {
  if (!validAD(value)) return null;
  try { const [year, month, day] = value.split("-").map(Number); return new NepaliDate(new Date(year, month - 1, day, 12)).getBS(); } catch { return null; }
}
export function bsToAD(year: number, month: number, day: number) {
  if (![year, month, day].every(Number.isInteger) || year < BS_MIN_YEAR || year > BS_MAX_YEAR || month < 0 || month > 11 || day < 1 || day > 32) return null;
  try {
    const converted = new NepaliDate(year, month, day), bs = converted.getBS(), ad = converted.getAD();
    if (bs.year !== year || bs.month !== month || bs.date !== day) return null; // Never accept library rollover.
    return `${ad.year}-${String(ad.month + 1).padStart(2, "0")}-${String(ad.date).padStart(2, "0")}`;
  } catch { return null; }
}
export function formatDate(value: string | Date, language: Language, includeWeekday = false) {
  const day = canonicalDay(value);
  if (!validAD(day)) return language === "ne" ? "मिति उपलब्ध छैन" : "Date unavailable";
  const instant = new Date(`${day}T12:00:00+05:45`);
  const weekday = includeWeekday ? formatWeekday(day, language) + ", " : "";
  if (language === "ne") {
    const bs = adToBS(day);
    if (bs) return `${weekday}${localizeDigits(bs.date, language)} ${BS_MONTHS[bs.month]} ${localizeDigits(bs.year, language)} वि.सं.`;
    const [year, month, date] = day.split("-").map(Number);
    return `${weekday}${localizeDigits(date, language)} ${AD_MONTHS[month - 1]} ${localizeDigits(year, language)} ई.सं.`;
  }
  return weekday + new Intl.DateTimeFormat("en-US", { timeZone: NEPAL_TIME_ZONE, dateStyle: "long" }).format(instant);
}
export function formatTime(value: string | Date, language: Language, zone = NEPAL_TIME_ZONE) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return language === "ne" ? "समय उपलब्ध छैन" : "Time unavailable";
  if (language === "en") return new Intl.DateTimeFormat("en-US", { timeZone: zone, hour: "numeric", minute: "2-digit" }).format(date);
  const time = new Intl.DateTimeFormat("en-GB", { timeZone: zone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(date);
  return localizeDigits(time, language); // Clear 24-hour Nepal time, never an English AM/PM suffix.
}
export function formatDateTime(value: string | Date, language: Language) { return `${formatDate(value, language)} · ${formatTime(value, language)}`; }
export function relativeDay(value: string, language: Language, now = new Date()) {
  const delta = Math.round((Date.parse(canonicalDay(value)) - Date.parse(canonicalDay(now))) / 86400000);
  return delta === 0 ? language === "ne" ? "आज" : "Today" : delta === 1 ? language === "ne" ? "भोलि" : "Tomorrow" : delta === -1 ? language === "ne" ? "हिजो" : "Yesterday" : formatDate(value, language);
}
