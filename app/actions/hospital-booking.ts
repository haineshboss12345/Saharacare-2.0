"use server";

import { getHospitalBookingDirectory } from "@/lib/data/directory";

export async function getHospitalBookingDirectoryAction() {
  return getHospitalBookingDirectory();
}
