// Cuando el alumno cancela una mock interview, carreras tiene que enterarse: comentario en la ficha
// de Notion y aviso al canal con el coach en copia. "Mejor esfuerzo": si falla, la cancelación queda igual.
import { mockCancellationComment } from '../domain/cancellationReasons.js';
import { mockChannelMessage, chunkText } from '../domain/feedback.js';
import { feedbackConfig } from './saveFeedback.js';
import { createStudentRepositoryFromEnv } from '../integrations/studentRepository.js';
import { createNotionClient } from '../integrations/notion/notionClient.js';
import { createSlackClient } from '../integrations/slackClient.js';

export function mockCancellationDepsFromEnv(env = process.env) {
  return {
    studentRepo: createStudentRepositoryFromEnv(),
    notion: env.NOTION_API_TOKEN ? createNotionClient({ token: env.NOTION_API_TOKEN }) : null,
    slack: env.SLACK_BOT_TOKEN ? createSlackClient({ token: env.SLACK_BOT_TOKEN }) : null,
    config: feedbackConfig(env),
  };
}

export async function copyMockCancellation({ bookingRepo, studentRepo, notion, slack, config, booking, motive, late, log = console.error }) {
  const results = [];
  const step = async (name, run) => {
    try {
      await run();
      results.push({ step: name, status: 'hecho' });
    } catch (error) {
      log(`[copyMockCancellation] ${name}: ${error.message}`);
      results.push({ step: name, status: 'error', error: error.message });
    }
  };
  const comment = mockCancellationComment({ motive, late });
  const student = await studentRepo.findStudentForBooking({ userId: booking.mentee_id, email: booking.mentee_email }).catch(() => null);

  if (!student?.notion_page_id) results.push({ step: 'notion', status: 'sin ficha' });
  else if (!notion) results.push({ step: 'notion', status: 'sin token' });
  else await step('notion', () => notion.createComment(student.notion_page_id, chunkText(comment)));

  if (!slack || !config.careersChannel) results.push({ step: 'canal de carreras', status: 'sin configurar' });
  else {
    await step('canal de carreras', () => slack.postToChannel(config.careersChannel, mockChannelMessage({
      comment,
      studentSlackId: student?.slack_id,
      studentName: student?.name || booking.mentee_name || booking.mentee_email,
      coachSlackId: config.coachSlackIds[student?.geekforce_coach],
    })));
  }
  await bookingRepo.addEvent(booking.id, 'careers_notified', { reason: 'mock_cancelled', results })
    .catch((error) => log(`[copyMockCancellation] historial: ${error.message}`));
  return results;
}
