import Link from "next/link";
import { getAppointments } from "@/lib/data/appointments";
import { DataErrorState } from "@/components/ui/DataState";
import { TranslatedText } from "@/components/ui/TranslatedText";

export default async function PatientReportsPage() {
  const result = await getAppointments();
  if (result.error) return <DataErrorState messageKey="appointmentsError" retry />;
  return <section className="space-y-5">
    <h1 className="patient-heading"><TranslatedText translationKey="integratedReports" /></h1>
    <p className="page-intro"><TranslatedText translationKey="integratedReportsHelp" /></p>
    <Link href="/patient/medical-information" className="inline-flex min-h-12 items-center font-bold text-primary underline"><TranslatedText translationKey="medicalInfo" /></Link>
    {result.data.map(appointment => <article key={appointment.id} className="space-y-2 rounded-xl border bg-card p-4"><h2 className="text-xl font-bold">{appointment.facility}</h2><p>{appointment.doctor_name}</p><Link href={`/patient/appointments/${appointment.id}`} className="inline-flex min-h-12 items-center font-bold text-primary underline"><TranslatedText translationKey="viewShareFiles" /></Link></article>)}
    {!result.data.length ? <Link href="/patient/appointments" className="inline-flex min-h-12 items-center font-bold text-primary underline"><TranslatedText translationKey="appointments" /></Link> : null}
  </section>;
}
