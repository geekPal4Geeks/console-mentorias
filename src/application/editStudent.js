// Cambios de un mentor en la ficha de un alumno.
// - Faltas y skill review: mientras las automatizaciones lean de Notion, Notion va primero. Si Notion no acepta
//   el cambio, no se guarda nada (así las dos bases no quedan distintas y la próxima copia no lo pisa).
// - Comentarios: se guardan aquí y después se copian a Notion ("mejor esfuerzo").
import { changedFields, notionPropertiesFor, signedComment, IMAGE_TYPES } from '../domain/studentEdit.js';
import { chunkText } from '../domain/feedback.js';

/**
 * Aplica `changes` ({ columna: valor }) al alumno. `notion` puede ser null (sin token): se guarda solo aquí.
 * Devuelve { ok: true, changed: [columnas] } o { ok: false, error: 'notion' }.
 */
export async function updateStudentFields({ studentRepo, notion, student, changes, author, eventType, log = console.error }) {
  const diff = changedFields(student, changes);
  const keys = Object.keys(diff);
  if (!keys.length) return { ok: true, changed: [] };
  const effective = Object.fromEntries(keys.map((key) => [key, diff[key][1]]));

  if (notion) {
    try {
      await notion.updatePage(student.notion_page_id, notionPropertiesFor(effective));
    } catch (error) {
      log(`[updateStudentFields] Notion no aceptó el cambio: ${error.message}`);
      return { ok: false, error: 'notion' };
    }
  }
  await studentRepo.updateStudent(student.id, effective);
  await studentRepo.addStudentEvent({
    student_id: student.id,
    event_type: eventType,
    detail: { changes: diff, notion: notion ? 'hecho' : 'sin token' },
    author_user_id: author.id,
    author_name: author.name,
    author_email: author.email,
  }).catch((error) => log(`[updateStudentFields] registro: ${error.message}`));
  return { ok: true, changed: keys };
}

/** Guarda un comentario del mentor en la ficha. Devuelve la nota. */
/**
 * Guarda el comentario y sus imágenes. Las imágenes se suben primero al bucket privado;
 * si algo falla, se borran las que ya se subieron y no se guarda el comentario.
 * `files`: [{ name, type, bytes }]. `newId` genera nombres de archivo únicos.
 */
export async function addStudentComment({ studentRepo, student, body, author, files = [], newId = () => crypto.randomUUID() }) {
  const images = [];
  try {
    for (const file of files) {
      const path = `${student.id}/${newId()}.${IMAGE_TYPES[file.type]}`;
      await studentRepo.uploadNoteImage(path, file.bytes, file.type);
      images.push({ path, name: String(file.name || 'imagen').slice(0, 120), type: file.type });
    }
    return await studentRepo.addNote({
      student_id: student.id,
      kind: 'note',
      body,
      images,
      author_user_id: author.id,
      author_name: author.name,
      author_email: author.email,
    });
  } catch (error) {
    await studentRepo.removeNoteImages(images.map((i) => i.path)).catch(() => {});
    throw error;
  }
}

/** Enlaces a las imágenes de una nota dentro de la app (piden iniciar sesión). */
export function noteImageLinks(appUrl, studentId, note) {
  return (note.images ?? []).map((_, index) => `${String(appUrl).replace(/\/$/, '')}/alumnos/${studentId}/imagen?nota=${note.id}&i=${index}`);
}

/** Copia el comentario a la ficha de Notion. Devuelve 'hecho', 'sin token' o 'error'. */
export async function copyCommentToNotion({ studentRepo, notion, student, note, appUrl = '', log = console.error }) {
  if (!notion) return 'sin token';
  try {
    // Notion no recibe archivos por la API de comentarios: van como enlaces a la app.
    const links = noteImageLinks(appUrl, student.id, note);
    const text = [note.body, links.length ? `Imágenes:\n${links.join('\n')}` : ''].filter(Boolean).join('\n\n');
    const created = await notion.createComment(student.notion_page_id, chunkText(signedComment(text, note.author_name)));
    if (created?.id) await studentRepo.setNoteNotionComment(note.id, created.id);
    return 'hecho';
  } catch (error) {
    log(`[copyCommentToNotion] ${error.message}`);
    return 'error';
  }
}
