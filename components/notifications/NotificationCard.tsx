"use client";

import { useActionState } from "react";
import { CalendarCheck2, CalendarClock, CalendarX2, CheckCheck, Clock3, Pill, TriangleAlert } from "lucide-react";
import { markNotificationReadAction } from "@/app/actions/notifications";
import { Button } from "@/components/ui/Button";
import { formatDoseTimestamp } from "@/lib/dose-config";
import { relativeDay } from "@/lib/i18n/format";
import { cn } from "@/lib/utils";
import type { AppNotification, NotificationActionState } from "@/types";
import { useApp } from "@/components/providers/AppProvider";
import { medicationNotificationDetails } from "@/lib/i18n/notifications";

const initialState: NotificationActionState = { status: "idle", message: "" };

const icons = {
  medication_taken: Pill,
  medication_late: Clock3,
  medication_missed: TriangleAlert,
  appointment_booked: CalendarCheck2,
  appointment_rescheduled: CalendarClock,
  appointment_cancelled: CalendarX2,
};

export function NotificationCard({ notification }: { notification: AppNotification }) {
  const { language, t } = useApp();
  const [state, action, pending] = useActionState(markNotificationReadAction, initialState);
  const Icon = icons[notification.type];
  const appointmentMessage = notification.type === "appointment_booked"
    ? t("appointmentBookedNotification")
    : notification.type === "appointment_rescheduled"
      ? t("appointmentRescheduledNotification")
      : notification.type === "appointment_cancelled"
        ? t("appointmentCancelledNotification")
        : null;
  const medicineTitle = notification.type === "medication_taken" ? "medicationTakenTitle" : notification.type === "medication_late" ? "medicationLateTitle" : "medicationMissedTitle";
  const medicineMessage = notification.type === "medication_taken" ? "medicationTakenMessage" : notification.type === "medication_late" ? "medicationLateMessage" : "medicationMissedMessage";
  const title = appointmentMessage ? t("appointmentNotificationTitle") : language === "ne" ? t(medicineTitle) : notification.title;
  const details = language === "ne" ? medicationNotificationDetails(notification) : null;
  const detailKey = notification.type === "medication_taken" ? "noticeDoseTakenDetails" : notification.type === "medication_late" ? "noticeDoseLateDetails" : "noticeDoseMissedDetails";
  const message = appointmentMessage ?? (language === "ne" ? details ? t(detailKey, details) : t(medicineMessage) : notification.message);

  return (
    <article className={cn(
      "flex gap-4 rounded-3xl border p-5",
      notification.read ? "bg-card" : "border-blue-200 bg-blue-50 dark:bg-blue-950/30",
    )}>
      <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-card text-primary shadow-sm">
        <Icon />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <h3 className="text-lg font-extrabold">{title}</h3>
          {!notification.read ? (
            <span className="rounded-full bg-primary px-3 py-1 text-xs font-bold text-white">{t("unread")}</span>
          ) : null}
        </div>
        <p className="mt-2 text-base leading-relaxed text-muted">{message}</p>
        <p className="mt-2 text-sm font-semibold text-muted">
          {relativeDay(notification.created_at, language)} · {formatDoseTimestamp(notification.created_at, language)}
        </p>
        {!notification.read ? (
          <form action={action} className="mt-3">
            <input type="hidden" name="notification_id" value={notification.id} />
            <Button type="submit" variant="ghost" disabled={pending}>
              <CheckCheck />{t(pending ? "saving" : "markRead")}
            </Button>
          </form>
        ) : null}
        {state.status === "error" ? (
          <p className="mt-2 text-sm font-bold text-danger" role="alert">{language === "ne" ? t("notificationUpdateError") : state.message}</p>
        ) : null}
      </div>
    </article>
  );
}
