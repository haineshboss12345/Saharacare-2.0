import type { AppNotification } from "@/types";
import { localizeDigits } from "@/lib/i18n/format";

/** Read the existing SQL-owned templates only; never translate user-authored text.
 * Unknown/historical shapes use the localized generic event, not a guessed name.
 */
export function medicationNotificationDetails(notification: AppNotification) {
  let patient = "", medicine = "", time = "";
  if (notification.type === "medication_taken") {
    const match = /^(.*?) took (.+) at (\d{1,2}:\d{2} (?:AM|PM))\.$/.exec(notification.message);
    if (!match) return null;
    [, patient, medicine, time] = match;
  } else if (notification.type === "medication_late" || notification.type === "medication_missed") {
    const suffix = notification.type === "medication_late" ? " is late" : " was missed";
    if (!notification.title.endsWith(suffix)) return null;
    medicine = notification.title.slice(0, -suffix.length);
    const delimiter = `'s ${medicine} dose scheduled for `, split = notification.message.lastIndexOf(delimiter);
    if (split < 1) return null;
    patient = notification.message.slice(0, split);
    const match = /^(\d{1,2}:\d{2} (?:AM|PM)) (?:is late|was missed)\.$/.exec(notification.message.slice(split + delimiter.length));
    if (!match) return null; time = match[1];
  } else return null;
  const match = /^(\d{1,2}):(\d{2}) (AM|PM)$/.exec(time);
  if (!match || Number(match[1]) < 1 || Number(match[1]) > 12 || Number(match[2]) > 59) return null;
  const hours = Number(match[1]) % 12 + (match[3] === "PM" ? 12 : 0);
  return { patient, medicine, time: localizeDigits(`${String(hours).padStart(2, "0")}:${match[2]}`, "ne") };
}
