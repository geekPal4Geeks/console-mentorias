// Imagen adjunta a un comentario: comprueba el acceso a la ficha y redirige a un enlace firmado de corta duración.
import { NextResponse } from 'next/server';
import { getSession } from '../../../../../src/session.js';
import { requireStudentAccess, studentAcademyIds } from '../../../../../src/web/studentAccess.js';
import { createStudentRepositoryFromEnv } from '../../../../../src/integrations/studentRepository.js';

export const dynamic = 'force-dynamic';

export async function GET(request, { params }) {
  const { id } = await params;
  const url = new URL(request.url);
  const noteId = Number(url.searchParams.get('nota'));
  const index = Number(url.searchParams.get('i') ?? 0);
  if (!/^\d+$/.test(id) || !Number.isInteger(noteId) || !Number.isInteger(index) || index < 0) {
    return new NextResponse('No encontrado', { status: 404 });
  }
  // Sin sesión, al login con vuelta a la imagen (por ejemplo, desde el enlace del comentario en Notion).
  if (!(await getSession())) {
    return NextResponse.redirect(new URL(`/login?next=${encodeURIComponent(`${url.pathname}${url.search}`)}`, url));
  }
  await requireStudentAccess(`/alumnos/${id}`);

  const repo = createStudentRepositoryFromEnv();
  const [student, note] = await Promise.all([repo.getStudent(Number(id)), repo.getNote(noteId)]);
  const image = note?.images?.[index];
  if (!student || student.archived || !studentAcademyIds().includes(Number(student.academy_id)) || !note || note.student_id !== student.id || !image) {
    return new NextResponse('No encontrado', { status: 404 });
  }
  const signed = await repo.noteImageUrl(image.path, 120);
  return NextResponse.redirect(signed, { headers: { 'Cache-Control': 'private, no-store' } });
}
