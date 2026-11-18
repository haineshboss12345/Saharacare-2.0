import type { BookingHospital } from "./hospital-booking";
export function hospitalArtwork(hospital?: BookingHospital) {
  if (hospital?.demo && hospital.doctors.some(row => /orthop|bone/.test(row.specialty_id))) return "/images/demo-orthopedic-reference.png";
  if (hospital?.demo && hospital.doctors.some(row => /derma|skin/.test(row.specialty_id))) return "/images/demo-skin-reference.png";
  return "/images/hospital-booking-placeholder.svg";
}
