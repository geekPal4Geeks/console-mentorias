// Acceso a Supabase para las encuestas de NPS. Solo servidor.
import { createSupabase } from './supabaseRepository.js';

function check(result, operation) {
  if (result.error) throw new Error(`[${operation}] ${result.error.message}`);
  return result.data;
}

const CHUNK = 300;
// Lo que ve cualquiera con acceso a la encuesta. `report_data` (comentarios de alumnos) se pide aparte, solo para staff.
const SURVEY_COLUMNS = 'id, notion_page_id, nps_id, academy_id, cohort_id, cohort_slug, program, program_manager, survey_date, teacher_score, cohort_score, academy_score, total_score, participants, participation, mentor_bonus, group_bonus, seen, contacted_low, summary';

export function createNpsRepositoryFromEnv() {
  return createNpsRepository(
    createSupabase({ url: process.env.NEXT_PUBLIC_SUPABASE_URL, secretKey: process.env.SUPABASE_SECRET_KEY }),
  );
}

export function createNpsRepository(supabase) {
  async function all(build, operation) {
    const rows = [];
    for (let from = 0; ; from += 1000) {
      const data = check(await build().range(from, from + 999), operation);
      rows.push(...data);
      if (data.length < 1000) return rows;
    }
  }

  return {
    // ---------- copia desde Notion
    async upsertSurveys(rows) {
      for (let i = 0; i < rows.length; i += CHUNK) {
        check(await supabase.from('nps_surveys').upsert(rows.slice(i, i + CHUNK), { onConflict: 'notion_page_id' }), 'upsertSurveys');
      }
    },
    /** Lo mínimo de cada encuesta guardada, para saber su id y si ya tiene resumen. */
    async listSurveyIndex() {
      return all(() => supabase.from('nps_surveys').select('id, notion_page_id, summary, survey_date').order('id'), 'listSurveyIndex');
    },
    async setSummary(id, summary) {
      check(await supabase.from('nps_surveys').update({ summary }).eq('id', id), 'setSummary');
    },
    /** Reemplaza las personas de esas encuestas (`rows` ya traen survey_id). */
    async replacePeople(surveyIds, rows) {
      for (let i = 0; i < surveyIds.length; i += CHUNK) {
        check(await supabase.from('nps_people').delete().in('survey_id', surveyIds.slice(i, i + CHUNK)), 'replacePeople.delete');
      }
      for (let i = 0; i < rows.length; i += CHUNK) {
        check(await supabase.from('nps_people').insert(rows.slice(i, i + CHUNK)), 'replacePeople.insert');
      }
    },
    /** Cohortes con lo necesario para completar cada encuesta. */
    async listCohortsForNps() {
      return all(() => supabase.from('cohorts').select('id, notion_page_id, bc_cohort_id, slug, program, program_manager, academy_id, mentors_text').order('id'), 'listCohortsForNps');
    },

    // ---------- copia desde 4Geeks
    /** Encuestas ya guardadas: su id en 4Geeks y los datos de su cohorte. */
    async listSurveyRefs() {
      return all(() => supabase.from('nps_surveys').select('id, nps_id, cohort_id, cohort_slug, program, program_manager, academy_id').order('id'), 'listSurveyRefs');
    },
    /** Guarda una encuesta por su id de 4Geeks y devuelve su id. Las columnas que no se envían quedan como estaban. */
    async saveSurvey(row) {
      return check(await supabase.from('nps_surveys').upsert(row, { onConflict: 'nps_id' }).select('id').single(), 'saveSurvey').id;
    },
    /** Deja en la encuesta exactamente esas respuestas. */
    async replaceAnswers(surveyId, answers) {
      check(await supabase.from('nps_answers').delete().eq('survey_id', surveyId), 'replaceAnswers.delete');
      const rows = answers.map((a) => ({ ...a, survey_id: surveyId }));
      for (let i = 0; i < rows.length; i += CHUNK) {
        check(await supabase.from('nps_answers').upsert(rows.slice(i, i + CHUNK), { onConflict: 'bc_answer_id' }), 'replaceAnswers.insert');
      }
    },

    // ---------- lectura
    /** Respuestas de una encuesta, con nombre y comentario. Solo para staff. Vacío si falta la migración 0029. */
    async listAnswersForStaff(surveyId) {
      const result = await supabase.from('nps_answers').select('*').eq('survey_id', surveyId).order('bc_answer_id');
      if (['42P01', 'PGRST205'].includes(result.error?.code)) return [];
      return check(result, 'listAnswersForStaff');
    },
    /** Encuestas entre dos fechas (incluidas), de la más nueva a la más vieja. Sin los comentarios de alumnos. */
    async listSurveys({ from = null, to = null } = {}) {
      return all(() => {
        let query = supabase.from('nps_surveys').select(SURVEY_COLUMNS).order('survey_date', { ascending: false }).order('id');
        if (from) query = query.gte('survey_date', from);
        if (to) query = query.lte('survey_date', to);
        return query;
      }, 'listSurveys');
    },
    async listSurveysByIds(ids) {
      const rows = [];
      for (let i = 0; i < ids.length; i += CHUNK) {
        rows.push(...check(await supabase.from('nps_surveys').select(SURVEY_COLUMNS).in('id', ids.slice(i, i + CHUNK)), 'listSurveysByIds'));
      }
      return rows;
    },
    /** Una encuesta completa, con el reporte de comentarios de alumnos. Solo para staff. */
    async getSurveyForStaff(id) {
      return check(await supabase.from('nps_surveys').select('*').eq('id', id).limit(1), 'getSurveyForStaff')[0] ?? null;
    },
    /** Personas evaluadas en esas encuestas. */
    async listPeople(surveyIds) {
      const rows = [];
      for (let i = 0; i < surveyIds.length; i += CHUNK) {
        rows.push(...check(await supabase.from('nps_people').select('survey_id, role, name, email, score').in('survey_id', surveyIds.slice(i, i + CHUNK)), 'listPeople'));
      }
      return rows;
    },
    /** Evaluaciones de una persona, por sus emails. */
    async listPeopleByEmails(emails) {
      if (!emails.length) return [];
      return all(() => supabase.from('nps_people').select('survey_id, role, name, email, score').in('email', emails).order('id'), 'listPeopleByEmails');
    },
    /** Fecha de la última copia, o null. */
    async lastSyncedAt() {
      const data = check(await supabase.from('nps_surveys').select('synced_at').order('synced_at', { ascending: false }).limit(1), 'lastSyncedAt');
      return data[0]?.synced_at ?? null;
    },
  };
}
