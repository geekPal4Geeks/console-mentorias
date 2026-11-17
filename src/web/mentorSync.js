// Trae a la base los perfiles de mentor de una sede (después de crear o activar uno en 4Geeks). Solo servidor.
import { apiUrl } from './currentUser.js';
import { createMentorshipClient } from '../integrations/fourGeeks/mentorship.js';
import { createStaffTokenProvider } from '../integrations/fourGeeks/auth.js';
import { createSupabase, createMentorshipRepository } from '../integrations/supabaseRepository.js';
import { syncMentorsOnly } from '../application/syncMentorship.js';

export async function syncAcademyMentors(academyId) {
  const env = process.env;
  const tokenProvider = createStaffTokenProvider({
    apiUrl: apiUrl(), email: env.FOURGEEKS_EMAIL, password: env.FOURGEEKS_PASSWORD, fixedToken: env.FOURGEEKS_STAFF_TOKEN || undefined,
  });
  await syncMentorsOnly({
    client: createMentorshipClient({ apiUrl: apiUrl(), tokenProvider, academyId: String(academyId) }),
    repo: createMentorshipRepository(createSupabase({ url: env.NEXT_PUBLIC_SUPABASE_URL, secretKey: env.SUPABASE_SECRET_KEY })),
    academyId: String(academyId),
    now: new Date(),
  });
}
