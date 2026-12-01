// Descarga en CSV de las encuestas de NPS filtradas. Solo staff. No incluye comentarios de alumnos.
import { toCsv } from '../../../../src/domain/bookingReport.js';
import { isAnswered } from '../../../../src/domain/nps.js';
import { academyName } from '../../../../src/domain/academies.js';
import { staffScope } from '../../../../src/web/staffAccess.js';
import { readNpsFilters, loadNps } from '../../../../src/web/npsView.js';

export const dynamic = 'force-dynamic';

// Las marcas solo existen en las encuestas que vinieron de Notion.
const mark = (survey, value) => (survey.notion_page_id ? (value ? 'sí' : 'no') : '');

export async function GET(request) {
  const params = Object.fromEntries(new URL(request.url).searchParams);
  const scope = await staffScope(params.sede);
  if (!scope) return new Response('No autorizado', { status: 401 });

  const filters = readNpsFilters(params);
  const { surveys, people } = await loadNps({ filters, academyIds: scope.selected });
  const teacherOf = new Map(people.filter((p) => p.role === 'teacher').map((p) => [p.survey_id, p.name]));
  const tasOf = new Map();
  for (const p of people.filter((x) => x.role === 'ta')) tasOf.set(p.survey_id, [...(tasOf.get(p.survey_id) ?? []), `${p.name}: ${p.score}`]);

  const csv = toCsv(surveys, [
    { header: 'fecha', value: (s) => s.survey_date },
    { header: 'nps_id', value: (s) => s.nps_id },
    { header: 'cohorte', value: (s) => s.cohort_slug },
    { header: 'sede', value: (s) => (s.academy_id ? academyName(s.academy_id) : '') },
    { header: 'programa', value: (s) => s.program },
    { header: 'program_manager', value: (s) => s.program_manager },
    { header: 'mentor', value: (s) => teacherOf.get(s.id) },
    { header: 'puntaje_mentor', value: (s) => s.teacher_score },
    { header: 'tas', value: (s) => (tasOf.get(s.id) ?? []).join(' | ') },
    { header: 'puntaje_cohorte', value: (s) => s.cohort_score },
    { header: 'puntaje_academia', value: (s) => s.academy_score },
    { header: 'puntaje_plataforma', value: (s) => s.platform_score },
    { header: 'total', value: (s) => s.total_score },
    { header: 'participantes', value: (s) => s.participants },
    { header: 'participacion', value: (s) => s.participation },
    { header: 'respondida', value: (s) => (isAnswered(s) ? 'sí' : 'no') },
    { header: 'alumnos_nps_bajo_contactados', value: (s) => mark(s, s.contacted_low) },
    { header: 'bono_mentor', value: (s) => mark(s, s.mentor_bonus) },
    { header: 'bono_grupo', value: (s) => mark(s, s.group_bonus) },
  ]);

  // El BOM hace que Excel abra bien los acentos.
  return new Response(`﻿${csv}`, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="nps-${filters.from}-a-${filters.to}.csv"`,
    },
  });
}
