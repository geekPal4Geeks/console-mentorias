// Sincronización completa: mentores, servicios y sesiones de cada academia, y cierre de reservas.
// La usan el script `npm run sync` y la ruta programada /api/cron/sync.
import { createStaffTokenProvider } from '../integrations/fourGeeks/auth.js';
import { createMentorshipClient } from '../integrations/fourGeeks/mentorship.js';
import { createSupabase, createMentorshipRepository } from '../integrations/supabaseRepository.js';
import { createBookingRepository } from '../integrations/bookingRepository.js';
import { syncAcademy } from './syncMentorship.js';
import { closeDueBookings } from './closeBookings.js';
import { sendDueReminders } from './sendReminders.js';
import { createSlackSenderFromEnv, noticeConfig, meetUrlForBooking } from './bookingNotices.js';

export async function runSync({ env = process.env, now = new Date(), log = () => {} } = {}) {
  const apiUrl = env.API_URL_4GEEKS || 'https://breathecode.herokuapp.com/v1';
  const academyIds = (env.ACADEMY_IDS || '6').split(',').map((id) => id.trim()).filter(Boolean);

  const tokenProvider = createStaffTokenProvider({
    apiUrl,
    email: env.FOURGEEKS_EMAIL,
    password: env.FOURGEEKS_PASSWORD,
    fixedToken: env.FOURGEEKS_STAFF_TOKEN || undefined,
  });
  const supabase = createSupabase({ url: env.NEXT_PUBLIC_SUPABASE_URL, secretKey: env.SUPABASE_SECRET_KEY });
  const repo = createMentorshipRepository(supabase);

  const academies = [];
  for (const academyId of academyIds) {
    // Si una sede falla (por ejemplo, la cuenta no tiene permiso en ella), se registra y se sigue con las demás.
    try {
      const client = createMentorshipClient({ apiUrl, tokenProvider, academyId });
      const result = await syncAcademy({
        client, repo, academyId, now, lookbackDays: Number(env.SYNC_LOOKBACK_DAYS || 60), log,
      });
      academies.push({ academyId, ok: true, ...result });
    } catch (error) {
      log(`Sede ${academyId}: no se pudo sincronizar (${error.message}).`);
      academies.push({ academyId, ok: false, error: error.message, failures: [] });
    }
  }

  // Con las sesiones al día, se cierran las reservas que ya empezaron.
  const bookingRepo = createBookingRepository(supabase);
  const bookings = await closeDueBookings({ repo: bookingRepo, now, log });

  // Recordatorio por Slack de las mentorías que están por empezar. Si falla, la sincronización no se cae.
  let reminders = { sent: 0 };
  try {
    const config = noticeConfig(env);
    reminders = await sendDueReminders({
      repo: bookingRepo,
      now,
      send: createSlackSenderFromEnv(env, log),
      secret: env.REMINDER_LINK_SECRET,
      appUrl: config.appUrl,
      appTimezone: config.appTimezone,
      meetUrlFor: (booking) => meetUrlForBooking(booking, config),
      hoursBefore: Number(env.REMINDER_HOURS_BEFORE) > 0 ? Number(env.REMINDER_HOURS_BEFORE) : undefined,
      mockHoursBefore: Number(env.REMINDER_HOURS_BEFORE_MOCK) > 0 ? Number(env.REMINDER_HOURS_BEFORE_MOCK) : undefined,
      log,
    });
  } catch (error) {
    log(`Recordatorios: no se pudieron mandar: ${error.message}`);
  }
  return { academies, bookings, reminders };
}
