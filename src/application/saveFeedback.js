// Guarda el feedback de una mentoría y, después, lo copia a donde hoy lo espera el resto del equipo:
// comentario en la ficha de Notion y, si es una mock, GeekFORCE y aviso al canal de carreras.
// Las copias son "mejor esfuerzo": si fallan, el feedback igual queda guardado y el fallo queda en el historial.
import {
  validateFeedback, canGiveFeedback, isMockType, feedbackComment, geekforceAfterMock, mockChannelMessage, chunkText,
} from '../domain/feedback.js';
import { signedComment } from '../domain/studentEdit.js';

export function feedbackConfig(env = process.env) {
  let coachSlackIds = {};
  try {
    coachSlackIds = JSON.parse(env.COACH_SLACK_IDS || '{}');
  } catch {
    coachSlackIds = {};
  }
  return { careersChannel: env.SLACK_CAREERS_CHANNEL_ID || null, coachSlackIds };
}

/**
 * Guarda el feedback. Devuelve { ok: true, note, student } o { ok: false, error } con error:
 * 'permiso' (la reserva no es de este mentor), 'momento' (todavía no empezó o fue cancelada),
 * 'texto' | 'largo' | 'resultado' (lo escrito) o 'repetido' (ya tenía feedback).
 */
export async function saveFeedback({ studentRepo, booking, mentorIds, author, input, now }) {
  if (!booking || !mentorIds.includes(booking.mentor_id)) return { ok: false, error: 'permiso' };
  if (!canGiveFeedback(booking, now)) return { ok: false, error: 'momento' };
  const checked = validateFeedback({ isMock: isMockType(booking.booking_type), result: input.result, body: input.body });
  if (!checked.ok) return checked;

  const student = await studentRepo.findStudentForBooking({ userId: booking.mentee_id, email: booking.mentee_email });
  const note = await studentRepo.addNote({
    student_id: student?.id ?? null,
    booking_id: booking.id,
    kind: checked.kind,
    result: checked.result,
    body: checked.body,
    author_user_id: author.id,
    author_name: author.name,
    author_email: author.email,
  });
  if (!note) return { ok: false, error: 'repetido' };
  return { ok: true, note, student };
}

/**
 * Copias después de guardar. `notion` y `slack` pueden ser null (sin token): ese paso se saltea.
 * Devuelve la lista de resultados, que también queda en el historial de la reserva.
 */
export async function afterFeedback({ bookingRepo, studentRepo, notion, slack, config, booking, note, student, log = console.error }) {
  const results = [];
  const step = async (name, run) => {
    try {
      results.push({ step: name, status: (await run()) ?? 'hecho' });
    } catch (error) {
      log(`[afterFeedback] ${name}: ${error.message}`);
      results.push({ step: name, status: 'error', error: error.message });
    }
  };
  const comment = feedbackComment(note);
  const signed = signedComment(comment, note.author_name);

  if (!student?.notion_page_id) {
    results.push({ step: 'notion', status: 'sin ficha' });
  } else if (!notion) {
    results.push({ step: 'notion', status: 'sin token' });
  } else {
    await step('notion', async () => {
      const created = await notion.createComment(student.notion_page_id, chunkText(signed));
      if (created?.id) await studentRepo.setNoteNotionComment(note.id, created.id);
    });
    if (note.kind === 'mock_result') {
      await step('geekforce', async () => {
        const current = await notion.getGeekforce(student.notion_page_id);
        const change = geekforceAfterMock({ result: note.result, sessions: current.sessions, stage: current.stage });
        if (!change.sessions && !change.stage) return 'sin cambios';
        await notion.updateGeekforce(student.notion_page_id, { ...change, stageType: current.stageType });
        await studentRepo.updateStudentGeekforce(student.id, {
          sessions: change.sessions ?? current.sessions,
          stage: change.stage ?? current.stage,
        });
        return change.stage ? `pasa a ${change.stage}` : 'sesión agregada';
      });
    }
  }

  if (note.kind === 'mock_result') {
    if (!slack || !config.careersChannel) {
      results.push({ step: 'canal de carreras', status: 'sin configurar' });
    } else {
      await step('canal de carreras', async () => {
        await slack.postToChannel(config.careersChannel, mockChannelMessage({
          comment,
          studentSlackId: student?.slack_id,
          studentName: student?.name || booking.mentee_name || booking.mentee_email,
          coachSlackId: config.coachSlackIds[student?.geekforce_coach],
        }));
      });
    }
  }

  await bookingRepo.addEvent(booking.id, 'feedback_saved', { by: note.author_email, kind: note.kind, result: note.result, results })
    .catch((error) => log(`[afterFeedback] historial: ${error.message}`));
  return results;
}
