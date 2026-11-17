import { readFile } from 'node:fs/promises';
import { createBookingFixture, uuid } from './directory-booking-db.mjs';

export const hospitalDemoIds = { PATIENT: uuid(41), ORTHOPEDIST: uuid(42), DERMATOLOGIST: uuid(43) };
export async function createHospitalBookingFixture(runtimePath) {
  const fixture = await createBookingFixture(runtimePath);
  const { db } = fixture;
  try {
    await db.exec(`insert into public.profiles(id,role,account_status,full_name) values
      ('${hospitalDemoIds.PATIENT}','patient','active','Sahara Demo Patient'),
      ('${hospitalDemoIds.ORTHOPEDIST}','doctor','active','Dr. Aarav Demo'),
      ('${hospitalDemoIds.DERMATOLOGIST}','doctor','active','Dr. Priya Demo');`);
    let seed = await readFile(new URL('../../supabase/demo/hospital-booking.sql', import.meta.url), 'utf8');
    for (const [key, id] of Object.entries(hospitalDemoIds)) seed = seed.replaceAll(`__${key}_ID__`, id);
    await db.exec(seed);
    return { ...fixture, seed, ids: hospitalDemoIds };
  } catch (error) { await db.close(); throw error; }
}
