// Acceso a Supabase para cohortes y alumnos. Solo servidor.
import { createSupabase } from './supabaseRepository.js';

const NOTE_BUCKET = 'student-notes';

export function createStudentRepositoryFromEnv() {
  return createStudentRepository(
    createSupabase({ url: process.env.NEXT_PUBLIC_SUPABASE_URL, secretKey: process.env.SUPABASE_SECRET_KEY }),
  );
}

const OPEN_COHORT_STATUSES = ['Prework', 'Active', 'Final Project'];
const STUDENT_LIST_COLUMNS = 'id, user_id, name, email, cohort_id, educational_status, prework_status, absences, projects_undelivered, projects_pending_mandatory, projects_pending_optional, projects_pending_at, late_payment, alerts, slack_id';

/** Lee alumnos con la columna absences_4geeks y, si todavía no existe (falta la migración 0028), sin ella. */
async function withAbsences(query) {
  const result = await query(', absences_4geeks');
  return result.error?.code === '42703' ? query('') : result;
}

function check(result, operation) {
  if (result.error) throw new Error(`[${operation}] ${result.error.message}`);
  return result.data;
}

const CHUNK = 500;

export function createStudentRepository(supabase) {
  async function upsert(table, rows, operation) {
    for (let i = 0; i < rows.length; i += CHUNK) {
      check(await supabase.from(table).upsert(rows.slice(i, i + CHUNK), { onConflict: 'notion_page_id' }), operation);
    }
  }

  return {
    async upsertCohorts(rows) {
      await upsert('cohorts', rows, 'upsertCohorts');
    },
    async upsertStudents(rows) {
      await upsert('students', rows, 'upsertStudents');
    },
    async upsertNotionMentors(rows) {
      await upsert('notion_mentors', rows, 'upsertNotionMentors');
    },
    /**
     * Cohortes abiertas donde la persona es mentor o TA según Notion (relaciones "Teacher" y "T.A."),
     * buscándola en la base de mentores por email. Para "ver como mentor".
     */
    async listOpenCohortsForMentorEmail(email, academyIds) {
      const clean = String(email || '').trim().toLowerCase();
      if (!clean) return [];
      const people = check(await supabase.from('notion_mentors').select('notion_page_id').eq('email', clean), 'listOpenCohortsForMentorEmail.mentor');
      const ids = people.map((p) => p.notion_page_id);
      if (!ids.length) return [];
      const list = `{${ids.map((id) => `"${id}"`).join(',')}}`;
      return check(
        await supabase.from('cohorts').select('*').in('academy_id', academyIds).in('status', OPEN_COHORT_STATUSES)
          .or(`teacher_notion_ids.ov.${list},ta_notion_ids.ov.${list}`)
          .order('content_start', { ascending: false }),
        'listOpenCohortsForMentorEmail',
      );
    },
    /** Toda la base de mentores de Notion (nombre, email, estado). `null` si todavía no se sincronizó. */
    async notionMentors() {
      const result = await supabase.from('notion_mentors').select('name, email, status');
      if (result.error || !result.data?.length) return null;
      return result.data;
    },
    /** Mentores y TA activos (🔋) en Notion. `null` si la tabla está vacía o no existe (todavía no se sincronizó). */
    async activeNotionMentors() {
      const result = await supabase.from('notion_mentors').select('name, email, status');
      if (result.error || !result.data?.length) return null;
      return result.data.filter((m) => m.status === '🔋');
    },
    /** Map: página de Notion de la cohorte → id de la cohorte en Supabase. */
    async cohortIdsByNotionPage() {
      const map = new Map();
      for (let from = 0; ; from += 1000) {
        const data = check(
          await supabase.from('cohorts').select('id, notion_page_id').order('id').range(from, from + 999),
          'cohortIdsByNotionPage',
        );
        for (const row of data) map.set(row.notion_page_id, row.id);
        if (data.length < 1000) return map;
      }
    },
    /** Cohortes por su id de 4Geeks (las del mentor logueado). */
    async listCohortsByBcIds(bcIds) {
      if (!bcIds.length) return [];
      return check(
        await supabase.from('cohorts').select('*').in('bc_cohort_id', bcIds).order('content_start', { ascending: false }),
        'listCohortsByBcIds',
      );
    },
    /** Cohortes en curso (prework, activas o en proyecto final) de las academias dadas. */
    async listOpenCohorts(academyIds) {
      return check(
        await supabase.from('cohorts').select('*').in('academy_id', academyIds).in('status', OPEN_COHORT_STATUSES)
          .order('content_start', { ascending: false }),
        'listOpenCohorts',
      );
    },
    async getCohort(id) {
      const data = check(await supabase.from('cohorts').select('*').eq('id', id).limit(1), 'getCohort');
      return data[0] ?? null;
    },
    /** Alumnos de una o varias cohortes (columnas de listado). */
    async listStudentsForCohorts(cohortIds) {
      if (!cohortIds.length) return [];
      const rows = [];
      for (let from = 0; ; from += 1000) {
        const data = check(
          await withAbsences((extra) => supabase.from('students').select(STUDENT_LIST_COLUMNS + extra).in('cohort_id', cohortIds).eq('archived', false)
            .order('id').range(from, from + 999)),
          'listStudentsForCohorts',
        );
        rows.push(...data);
        if (data.length < 1000) return rows;
      }
    },
    /** Lo mínimo de cada alumno para los resúmenes de las tarjetas de cohorte (más liviano que el listado). */
    async listStudentSummariesForCohorts(cohortIds) {
      if (!cohortIds.length) return [];
      const rows = [];
      for (let from = 0; ; from += 1000) {
        const data = check(
          await withAbsences((extra) => supabase.from('students')
            .select(`id, cohort_id, educational_status, late_payment, alerts, absences, projects_undelivered${extra}`)
            .in('cohort_id', cohortIds).eq('archived', false).order('id').range(from, from + 999)),
          'listStudentSummariesForCohorts',
        );
        rows.push(...data);
        if (data.length < 1000) return rows;
      }
    },
    /** Ficha completa de un alumno, con su cohorte. */
    async getStudent(id) {
      const data = check(
        await supabase.from('students')
          .select('*, cohort:cohorts(id, slug, program, status, current_project, program_manager, mentors_text, academy_id)')
          .eq('id', id).limit(1),
        'getStudent',
      );
      return data[0] ?? null;
    },
    /** Busca alumnos por nombre o email (hasta 25). */
    async searchStudents(term, academyIds) {
      const clean = String(term || '').replace(/[,()%]/g, '').trim();
      if (clean.length < 3) return [];
      return check(
        await supabase.from('students')
          .select(`${STUDENT_LIST_COLUMNS}, cohort:cohorts(id, slug)`)
          .in('academy_id', academyIds).eq('archived', false)
          .or(`email.ilike.%${clean}%,name.ilike.%${clean}%`)
          .order('name').limit(25),
        'searchStudents',
      );
    },
    /** Ficha del alumno de una reserva: por su id de 4Geeks o, si falta, por email. */
    async findStudentForBooking({ userId, email }) {
      const columns = 'id, name, email, slack_id, notion_page_id, geekforce_coach, academy_id';
      if (userId) {
        const byId = check(await supabase.from('students').select(columns).eq('user_id', Number(userId)).eq('archived', false).limit(1), 'findStudentForBooking');
        if (byId[0]) return byId[0];
      }
      const cleanEmail = String(email || '').trim().toLowerCase();
      if (!cleanEmail) return null;
      const byEmail = check(await supabase.from('students').select(columns).eq('email', cleanEmail).eq('archived', false).limit(1), 'findStudentForBooking');
      return byEmail[0] ?? null;
    },
    /** Fichas de alumnos por su id de 4Geeks (una persona puede tener más de una, en cohortes distintas). */
    async listByUserIds(userIds) {
      const ids = [...new Set(userIds.map(Number).filter(Boolean))];
      const rows = [];
      for (let i = 0; i < ids.length; i += 200) {
        rows.push(...check(
          await supabase.from('students').select('id, user_id, email, cohort_id, slack_id, educational_status, academy_id')
            .in('user_id', ids.slice(i, i + 200)).eq('archived', false).order('id'),
          'listByUserIds',
        ));
      }
      return rows;
    },
    /** Nombres de alumnos por su id de 4Geeks: Map userId → nombre. */
    async namesByUserIds(userIds) {
      const ids = [...new Set(userIds.map(Number).filter(Boolean))];
      const names = new Map();
      for (let i = 0; i < ids.length; i += 200) {
        const data = check(
          await supabase.from('students').select('user_id, name').in('user_id', ids.slice(i, i + 200)),
          'namesByUserIds',
        );
        for (const row of data) if (row.name) names.set(Number(row.user_id), row.name);
      }
      return names;
    },
    /** Guarda cuántos proyectos esperan corrección en una cohorte y cuándo se calculó. */
    async saveProjectsToReview(cohortId, total, atIso) {
      check(
        await supabase.from('cohorts').update({ projects_to_review: total, projects_to_review_at: atIso }).eq('id', cohortId),
        'saveProjectsToReview',
      );
    },
    /**
     * Proyectos sin entregar de cada alumno activo de una cohorte (obligatorios y opcionales), según 4Geeks.
     * `debts`: Map userId → { mandatory, optional }. Se actualiza la fila del alumno en esa cohorte.
     */
    async saveProjectDebts(cohortId, debts, atIso) {
      const rows = [...debts.entries()];
      for (let i = 0; i < rows.length; i += 10) {
        await Promise.all(rows.slice(i, i + 10).map(async ([userId, d]) => check(
          await supabase.from('students')
            .update({ projects_pending_mandatory: d.mandatory, projects_pending_optional: d.optional, projects_pending_at: atIso })
            .eq('cohort_id', cohortId).eq('user_id', userId),
          'saveProjectDebts',
        )));
      }
    },
    /**
     * Inasistencias según la asistencia de 4Geeks. `counts`: Map userId → cantidad; null vacía las de la cohorte
     * (se vuelven a mostrar las de Notion).
     */
    async saveAbsences(cohortId, counts, atIso) {
      if (!counts) {
        check(await supabase.from('students').update({ absences_4geeks: null, absences_4geeks_at: null }).eq('cohort_id', cohortId), 'saveAbsences');
        return;
      }
      const byCount = new Map();
      for (const [userId, count] of counts) byCount.set(count, [...(byCount.get(count) ?? []), userId]);
      for (const [count, userIds] of byCount) {
        check(
          await supabase.from('students').update({ absences_4geeks: count, absences_4geeks_at: atIso })
            .eq('cohort_id', cohortId).in('user_id', userIds),
          'saveAbsences',
        );
      }
    },
    /** Módulo y día de la cohorte según 4Geeks. */
    async saveCohortProgress(cohortId, { currentModule, currentDay, moduleName = null }) {
      check(await supabase.from('cohorts').update({ current_module: currentModule, current_day: currentDay, current_module_name: moduleName }).eq('id', cohortId), 'saveCohortProgress');
    },
    /** Cambia columnas de un alumno (faltas, skill review…). */
    async updateStudent(id, changes) {
      check(await supabase.from('students').update(changes).eq('id', id), 'updateStudent');
    },
    async addStudentEvent(row) {
      check(await supabase.from('student_events').insert(row), 'addStudentEvent');
    },
    /** Especialidades técnicas que ya usa algún alumno (las opciones de la lista de Notion que están en uso). */
    async listKnownSpecialties() {
      const found = new Set();
      for (let from = 0; ; from += 1000) {
        const data = check(
          await supabase.from('students').select('id, technical_specialties').neq('technical_specialties', '{}').order('id').range(from, from + 999),
          'listKnownSpecialties',
        );
        for (const row of data) for (const name of row.technical_specialties ?? []) found.add(name);
        if (data.length < 1000) return [...found].sort((a, b) => a.localeCompare(b, 'es'));
      }
    },
    /** Guarda una nota. Devuelve la fila, o null si esa reserva ya tenía feedback. */
    async addNote(row) {
      const result = await supabase.from('student_notes').insert(row).select();
      if (result.error?.code === '23505') return null;
      return check(result, 'addNote')[0];
    },
    /** Sube una imagen de un comentario al bucket privado. `bytes`: ArrayBuffer o Buffer. */
    async uploadNoteImage(path, bytes, contentType) {
      const result = await supabase.storage.from(NOTE_BUCKET).upload(path, bytes, { contentType, upsert: false });
      if (result.error) throw new Error(`[uploadNoteImage] ${result.error.message}`);
    },
    async removeNoteImages(paths) {
      if (paths.length) await supabase.storage.from(NOTE_BUCKET).remove(paths);
    },
    /** Enlace firmado a una imagen, válido `seconds` segundos. */
    async noteImageUrl(path, seconds = 120) {
      const result = await supabase.storage.from(NOTE_BUCKET).createSignedUrl(path, seconds);
      if (result.error) throw new Error(`[noteImageUrl] ${result.error.message}`);
      return result.data.signedUrl;
    },
    async getNote(id) {
      return check(await supabase.from('student_notes').select('*').eq('id', id).limit(1), 'getNote')[0] ?? null;
    },
    async setNoteNotionComment(id, notionCommentId) {
      check(await supabase.from('student_notes').update({ notion_comment_id: notionCommentId }).eq('id', id), 'setNoteNotionComment');
    },
    async updateStudentGeekforce(id, { sessions, stage }) {
      check(
        await supabase.from('students').update({ geekforce_sessions: sessions, geekforce_stage: stage }).eq('id', id),
        'updateStudentGeekforce',
      );
    },
    /** Feedback ya cargado para esas reservas (uno por reserva como mucho). */
    async listFeedbackForBookings(bookingIds) {
      if (!bookingIds.length) return [];
      return check(
        await supabase.from('student_notes').select('id, booking_id, student_id, kind, result, body, author_name, created_at')
          .in('booking_id', bookingIds).in('kind', ['mentorship_feedback', 'mock_result']),
        'listFeedbackForBookings',
      );
    },
    async listNotes(studentId) {
      return check(
        await supabase.from('student_notes').select('*').eq('student_id', studentId).order('created_at', { ascending: false }).limit(100),
        'listNotes',
      );
    },
    /**
     * Reservas de varios alumnos entre `since` y `until` (ISO), buscadas por id de 4Geeks y por email.
     * Devuelve filas { id, mentee_id, mentee_email, status, starts_at } sin repetir.
     */
    async listBookingsForStudentsBetween(students, since, until) {
      const ids = [...new Set(students.map((s) => Number(s.user_id)).filter(Boolean))];
      const emails = [...new Set(students.map((s) => String(s.email || '').toLowerCase()).filter(Boolean))];
      const columns = 'id, mentee_id, mentee_email, status, starts_at';
      const queries = [];
      if (ids.length) queries.push(supabase.from('bookings').select(columns).in('mentee_id', ids).gte('starts_at', since).lt('starts_at', until));
      if (emails.length) queries.push(supabase.from('bookings').select(columns).in('mentee_email', emails).gte('starts_at', since).lt('starts_at', until));
      const results = await Promise.all(queries);
      const byId = new Map();
      for (const result of results) for (const row of check(result, 'listBookingsForStudentsBetween')) byId.set(row.id, row);
      return [...byId.values()];
    },
    /** Estado (Prework, Active, Final Project…) de varias cohortes: Map id → status. */
    async cohortStatuses(ids) {
      const unique = [...new Set(ids.map(Number).filter(Boolean))];
      if (!unique.length) return new Map();
      const rows = check(await supabase.from('cohorts').select('id, status').in('id', unique), 'cohortStatuses');
      return new Map(rows.map((r) => [Number(r.id), r.status]));
    },
    /** Mentorías reservadas en esta app por el alumno (por su id de 4Geeks o, si falta, por email). */
    async listBookingsForStudent({ userId, email }) {
      const filters = [];
      if (userId) filters.push(`mentee_id.eq.${Number(userId)}`);
      const cleanEmail = String(email || '').replace(/[,()]/g, '');
      if (cleanEmail) filters.push(`mentee_email.eq.${cleanEmail}`);
      if (!filters.length) return [];
      return check(
        await supabase.from('bookings')
          .select('id, starts_at, status, topic, mentor:mentors(name, slug), booking_type:booking_types(name)')
          .or(filters.join(',')).order('starts_at', { ascending: false }).limit(30),
        'listBookingsForStudent',
      );
    },
    /** Última edición en Notion que ya se copió, o null si la tabla está vacía. */
    /**
     * Desde cuándo traer alumnos editados. Se mira cada sede por separado: si una sede
     * todavía no tiene alumnos copiados (p. ej. recién agregada), devuelve null y se copia todo.
     */
    async lastStudentEdit(academyIds = []) {
      const latest = async (academyId) => {
        let query = supabase.from('students').select('notion_last_edited').not('notion_last_edited', 'is', null);
        if (academyId != null) query = query.eq('academy_id', academyId);
        const data = check(await query.order('notion_last_edited', { ascending: false }).limit(1), 'lastStudentEdit');
        return data[0]?.notion_last_edited ?? null;
      };
      if (!academyIds.length) return latest(null);
      const dates = await Promise.all(academyIds.map(latest));
      if (dates.some((d) => !d)) return null;
      return dates.sort()[0];
    },
  };
}
