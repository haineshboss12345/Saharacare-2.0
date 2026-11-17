"use client";

import { useEffect, useState } from "react";
import { getHospitalBookingDirectoryAction } from "@/app/actions/hospital-booking";
import { HospitalBookingFlow } from "./HospitalBookingFlow";
import type { DirectoryMatch } from "@/lib/directory/contracts";
import { CalendarPlus } from "lucide-react";
import { AppointmentCard } from "@/components/appointments/AppointmentCard";
import { AppointmentRequestForm } from "@/components/appointments/AppointmentRequestForm";
import { useApp } from "@/components/providers/AppProvider";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import type { Appointment } from "@/types";
import { BookingGuidance } from "@/components/chat/BookingGuidance";

export function CaregiverAppointmentsSection({
  patient,
  appointments,
  doctors,
  returnPath,
}: {
  patient: { id: string; full_name: string };
  appointments: Appointment[];
  doctors: Array<{ id: string; full_name: string }>;
  returnPath?: string;
}) {
  const { t } = useApp();
  const [showBooking, setShowBooking] = useState(false);
  const [directory, setDirectory] = useState<{ data: DirectoryMatch[]; error: string | null } | null>(null);
  useEffect(() => {
    let cancelled = false;
    void getHospitalBookingDirectoryAction().then(value => { if (!cancelled) setDirectory(value); }).catch(() => { if (!cancelled) setDirectory({ data: [], error: "Unavailable" }); });
    return () => { cancelled = true; };
  }, [patient.id]);

  return (
    <section className="space-y-5" aria-labelledby="caregiver-appointments-heading">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow">{t("caregiverAppointmentSupport")}</p>
          <h2 id="caregiver-appointments-heading" className="section-title mt-1">
            {t("patientAppointments", { name: patient.full_name })}
          </h2>
        </div>
        <Button
          type="button"
          variant="secondary"
          size="large"
          className="w-full sm:w-auto"
          aria-expanded={showBooking}
          onClick={() => setShowBooking((current) => !current)}
        >
          <CalendarPlus aria-hidden="true" />
          {t(showBooking ? "closeBookingForm" : "bookingOtherDoctor")}
        </Button>
      </div>

      <div hidden={showBooking}>{directory ? <HospitalBookingFlow key={patient.id} initialMatches={directory.data} directoryError={directory.error} mode="caregiver" patient={patient} returnPath={returnPath} active={!showBooking} /> : <p role="status">{t("loading")}</p>}</div>
      <details id="booking-helper" hidden={showBooking} className="scroll-mt-24 min-w-0"><summary className="min-h-12 cursor-pointer py-2 font-bold">{t("bookingHelpChoose")}</summary><BookingGuidance key={patient.id} patientId={patient.id} patientName={patient.full_name} disabled={false} /></details>
      {showBooking ? (
        <Card className="p-5 md:p-7">
          <AppointmentRequestForm doctors={doctors} mode="caregiver" patient={patient} />
        </Card>
      ) : null}

      {appointments.length > 0 ? (
        <div className="grid items-start gap-5 xl:grid-cols-2">
          {appointments.map((appointment) => (
            <AppointmentCard key={appointment.id} appointment={appointment} viewer="caregiver" />
          ))}
        </div>
      ) : (
        <Card className="border-dashed p-8 text-center text-muted">{t("noPatientAppointments")}</Card>
      )}
    </section>
  );
}
