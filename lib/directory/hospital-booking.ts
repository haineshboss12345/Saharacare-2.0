import type { DirectoryMatch } from "@/lib/directory/contracts";
import { APPOINTMENT_TIME_ZONE, getKathmanduDateInputValue } from "@/lib/appointment-utils";

export type BookingHospital = { id: string; name: string; address: string | null; demo: boolean; doctors: DirectoryMatch[] };
export type HospitalDepartment = { id: string; name_en: string; name_ne: string; count: number };
export type VisitType = "first" | "returning";

export function bookingHospitals(matches: DirectoryMatch[]): BookingHospital[] {
  const hospitals = new Map<string, BookingHospital>();
  for (const match of matches) {
    if (match.provider_type !== "doctor" || !match.doctor_profile_id || !match.affiliation_id || !match.facility_id || !match.facility_name) continue;
    const hospital = hospitals.get(match.facility_id) ?? { id: match.facility_id, name: match.facility_name, address: match.facility_address, demo: match.is_demo === true, doctors: [] };
    if (!hospital.doctors.some(row => row.affiliation_id === match.affiliation_id && row.specialty_id === match.specialty_id)) hospital.doctors.push(match);
    hospitals.set(hospital.id, hospital);
  }
  return [...hospitals.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export function hospitalDepartments(hospital: BookingHospital): HospitalDepartment[] {
  const departments = new Map<string, HospitalDepartment & { doctors: Set<string> }>();
  for (const doctor of hospital.doctors) {
    const department = departments.get(doctor.specialty_id) ?? { id: doctor.specialty_id, name_en: doctor.specialty_name_en, name_ne: doctor.specialty_name_ne, count: 0, doctors: new Set<string>() };
    department.doctors.add(doctor.provider_id);
    departments.set(department.id, department);
  }
  return [...departments.values()].map(({ doctors, ...department }) => ({ ...department, count: doctors.size }));
}

export function matchesBookingSearch(query: string, ...values: (string | null | undefined)[]) {
  const words = query.trim().normalize("NFKC").toLocaleLowerCase().split(/\s+/u).filter(Boolean);
  const text = values.filter(Boolean).join(" ").normalize("NFKC").toLocaleLowerCase();
  return words.every(word => text.includes(word));
}

export function bookingDateWindow(start = getKathmanduDateInputValue(), count = 7): string[] {
  const instant = new Date(`${start}T12:00:00+05:45`);
  if (!Number.isFinite(instant.getTime()) || getKathmanduDateInputValue(instant) !== start || !Number.isInteger(count) || count < 1 || count > 14) return [];
  return Array.from({ length: count }, (_, offset) => getKathmanduDateInputValue(new Date(instant.getTime() + offset * 86400000)));
}

export function visitNote(visit: VisitType, note: string): string {
  return [`Visit type: ${visit === "first" ? "First visit" : "Returning patient"} (self-reported).`, note.trim()].filter(Boolean).join("\n");
}

export const bookingZone = APPOINTMENT_TIME_ZONE;
