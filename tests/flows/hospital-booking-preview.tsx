import React from 'react';
import { createRoot } from 'react-dom/client';
import { AppProvider } from '@/components/providers/AppProvider';
import { CurrentUserProvider } from '@/components/providers/CurrentUserProvider';
import { AppShell } from '@/components/layout/AppShell';
import { PatientAppointmentsView } from '@/components/appointments/PatientAppointmentsView';
import { AppointmentCard } from '@/components/appointments/AppointmentCard';
import { HospitalBookingFlow } from '@/components/appointments/HospitalBookingFlow';
import type { Appointment, AuthProfile } from '@/types';
import type { DirectoryMatch } from '@/lib/directory/contracts';
const params = new URLSearchParams(location.search);
if (params.has('lang')) localStorage.setItem('saharacare-language', params.get('lang') === 'ne' ? 'ne' : 'en');
if (params.has('size')) localStorage.setItem('saharacare-text-size', params.get('size')!);
void fetch('/fixture-state').then(response => response.json()).then((data: { appointments: Appointment[]; matches: DirectoryMatch[]; profile: AuthProfile }) => {
  const detail = data.appointments.find(appointment => location.pathname.endsWith(appointment.id));
  createRoot(document.getElementById('root')!).render(<AppProvider><CurrentUserProvider profile={data.profile}><AppShell>
    <p className="mb-4 text-xs text-muted">Local demo preview · simulated sign-in · disposable SQL data</p>
    {detail ? <AppointmentCard appointment={detail} /> : params.get('entry') === 'provider' ? <HospitalBookingFlow initialMatch={data.matches[0]} patient={data.profile} /> : <PatientAppointmentsView appointments={data.appointments} doctors={data.matches.map(match => ({ id: match.doctor_profile_id!, full_name: match.display_name }))} directoryMatches={data.matches} patient={data.profile} />}
  </AppShell></CurrentUserProvider></AppProvider>);
});
