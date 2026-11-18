"use client";
import type { Appointment } from "@/types";
import { useApp } from "@/components/providers/AppProvider";
import { AppointmentCard } from "@/components/appointments/AppointmentCard";
export function PatientVisits({ appointments, unavailable }: { appointments: Appointment[]; unavailable: boolean }) {
  const { t, language } = useApp();
  const active = appointments.filter(row => ["requested", "confirmed"].includes(row.status) && Date.parse(row.ends_at) > Date.now()).sort((a,b) => Date.parse(a.starts_at)-Date.parse(b.starts_at));
  const previous = appointments.filter(row => !active.some(item => item.id === row.id));
  return <section id="appointments" className="scroll-mt-24 space-y-4">
    <h2 className="section-title">{t("upcomingAppointments")}</h2>
    {unavailable ? <p role="alert">{t("careDirectoryUnavailable")}</p> : active.length ? <div className="grid gap-4 xl:grid-cols-2">{active.map(row => <AppointmentCard key={row.id} appointment={row} />)}</div> : <p className="text-muted">{t("noUpcomingAppointment")}</p>}
    {previous.length ? <details><summary className="min-h-11 cursor-pointer py-3 font-bold">{language === "ne" ? "पुराना अपोइन्टमेन्ट" : "Past appointments"}</summary><div className="grid gap-4 xl:grid-cols-2">{previous.map(row => <AppointmentCard key={row.id} appointment={row} />)}</div></details> : null}
  </section>;
}
