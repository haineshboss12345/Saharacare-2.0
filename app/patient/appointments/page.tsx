import { PatientAppointmentsView } from "@/components/appointments/PatientAppointmentsView";
import { DataErrorState } from "@/components/ui/DataState";
import { getAppointments, getDoctors } from "@/lib/data/appointments";
import { getHospitalBookingDirectory } from "@/lib/data/directory";
import { requireProfile } from "@/lib/auth";

export default async function AppointmentsPage({ searchParams }: { searchParams: Promise<{ followup?: string }> }) {
  const [appointments, doctors, directory, profile] = await Promise.all([getAppointments(), getDoctors(), getHospitalBookingDirectory(), requireProfile()]);
  if (appointments.error || doctors.error) return <DataErrorState messageKey="appointmentsError" retry />;
  const sourceId = (await searchParams).followup;
  // Use only the actor's RLS-filtered saved appointments; URL IDs grant no access.
  const source = appointments.data.find(item => item.id === sourceId && item.status !== "cancelled");
  const initialMatch = source ? directory.data.find(match => match.doctor_profile_id === source.doctor_id && match.affiliation_id === source.directory_affiliation_id) : undefined;
  return <PatientAppointmentsView appointments={appointments.data} doctors={doctors.data} directoryMatches={directory.data} directoryError={directory.error} initialMatch={initialMatch} followup={Boolean(initialMatch)} patient={{ id: profile.id, full_name: profile.full_name }} />;
}
