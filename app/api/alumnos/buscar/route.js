// Sugerencias del buscador de alumnos de la barra superior. Solo para quien puede ver alumnos.
import { optionalUser } from '../../../../src/web/currentUser.js';
import { studentRoleOf, studentAcademyIds } from '../../../../src/web/studentAccess.js';
import { createStudentRepositoryFromEnv } from '../../../../src/integrations/studentRepository.js';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const user = await optionalUser();
  if (!user) return Response.json({ error: 'Sin sesión' }, { status: 401 });
  if (!studentRoleOf(user)) return Response.json({ error: 'Sin acceso a alumnos' }, { status: 403 });

  const term = String(new URL(request.url).searchParams.get('q') ?? '').trim();
  if (term.length < 3) return Response.json({ results: [] });

  const rows = await createStudentRepositoryFromEnv().searchStudents(term, studentAcademyIds());
  // Solo lo que muestra la lista: nada de datos de pago ni de Slack.
  const results = rows.slice(0, 8).map((s) => ({
    id: s.id,
    name: s.name || s.email,
    email: s.email,
    cohort: s.cohort?.slug ?? null,
  }));
  return Response.json({ results, more: rows.length > 8 });
}
