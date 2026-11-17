'use server';

import { refuseWhileViewingAs } from '../../../../src/web/viewAs.js';
import { redirect } from 'next/navigation';
import { after } from 'next/server';
import { requireUser } from '../../../../src/web/currentUser.js';
import { createBookingRepositoryFromEnv } from '../../../../src/integrations/bookingRepository.js';
import { createStudentRepositoryFromEnv } from '../../../../src/integrations/studentRepository.js';
import { createNotionClient } from '../../../../src/integrations/notion/notionClient.js';
import { createSlackClient } from '../../../../src/integrations/slackClient.js';
import { saveFeedback, afterFeedback, feedbackConfig } from '../../../../src/application/saveFeedback.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** El mentor guarda el feedback de una mentoría de su agenda (y, si es una mock, el resultado). */
export async function saveBookingFeedback(formData) {
  await refuseWhileViewingAs('/mi-agenda');
  const bookingId = String(formData.get('bookingId') || '');
  if (!UUID.test(bookingId)) redirect('/mi-agenda');
  const page = `/mi-agenda/feedback/${bookingId}`;
  const { user } = await requireUser(page);
  const bookingRepo = createBookingRepositoryFromEnv();
  const studentRepo = createStudentRepositoryFromEnv();
  const [mentors, booking] = await Promise.all([bookingRepo.listMentorsForUser(user), bookingRepo.getBooking(bookingId)]);

  const saved = await saveFeedback({
    studentRepo,
    booking,
    mentorIds: mentors.map((m) => m.id),
    author: { id: user.id, name: user.name, email: user.email },
    input: { body: formData.get('body'), result: formData.get('result') },
    now: new Date(),
  });
  if (!saved.ok) redirect(saved.error === 'permiso' ? '/mi-agenda' : `${page}?error=${saved.error}`);

  // Las copias a Notion y Slack van después de responder: el mentor no espera por ellas.
  after(() => afterFeedback({
    bookingRepo,
    studentRepo,
    notion: process.env.NOTION_API_TOKEN ? createNotionClient({ token: process.env.NOTION_API_TOKEN }) : null,
    slack: process.env.SLACK_BOT_TOKEN ? createSlackClient({ token: process.env.SLACK_BOT_TOKEN }) : null,
    config: feedbackConfig(),
    booking,
    note: saved.note,
    student: saved.student,
  }));
  redirect(`${page}?ok=guardado`);
}
