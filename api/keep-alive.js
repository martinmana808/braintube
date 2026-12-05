// Vercel function run by the `supabase-keep-alive` schedule in vercel.json.
// It has the schedule/v1beta trigger, so it has no public URL: only Vercel's
// scheduler can call it. A thrown error shows as a failed run in the
// project's Schedules tab.
import { handleSchedule } from '@vercel/schedules';
import { pingSupabase } from '../server/handlers/keep-alive.js';

export const POST = handleSchedule(async () => {
  await pingSupabase();
});
