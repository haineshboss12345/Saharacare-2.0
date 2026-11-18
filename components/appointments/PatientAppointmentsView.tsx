"use client";

import { useEffect, useState } from "react";
import type { Appointment } from "@/types";
import { useApp } from "@/components/providers/AppProvider";
import { BookingGuidance } from "@/components/chat/BookingGuidance";
import { HospitalBookingFlow } from "@/components/appointments/HospitalBookingFlow";
import type { DirectoryMatch } from "@/lib/directory/contracts";

export function PatientAppointmentsView({ directoryMatches = [], directoryError = null, initialMatch, followup = false, patient }: { appointments: Appointment[]; doctors: Array<{ id: string; full_name: string }>; directoryMatches?: DirectoryMatch[]; directoryError?: string | null; initialMatch?: DirectoryMatch; followup?: boolean; patient?: { id: string; full_name: string } }) {
  const { t } = useApp();
  const [showHelper, setShowHelper] = useState(false);
  useEffect(() => {
    const openHelper = () => { if (window.location.hash === "#booking-helper") setShowHelper(true); };
    openHelper(); window.addEventListener("hashchange", openHelper);
    return () => window.removeEventListener("hashchange", openHelper);
  }, []);
  return (
    <div className="space-y-8">
      <header className="sr-only">
        <h1 className="patient-heading mt-2">{t("appointments")}</h1>
      </header>
      <HospitalBookingFlow key={initialMatch?.affiliation_id ?? "directory"} initialMatches={directoryMatches} directoryError={directoryError} initialMatch={initialMatch} initialReason={followup ? "Medicine review" : undefined} patient={patient} />
      <section id="booking-helper" className="scroll-mt-24 min-w-0" aria-label={t("guidanceTitle")}><details open={showHelper} onToggle={event => setShowHelper(event.currentTarget.open)} className="rounded-xl border p-4"><summary className="min-h-12 cursor-pointer py-2 text-lg font-bold">{t("bookingHelpChoose")}</summary>{showHelper ? <BookingGuidance patientId={null} disabled={false} patientName={patient?.full_name} /> : null}</details></section>

    </div>
  );
}
