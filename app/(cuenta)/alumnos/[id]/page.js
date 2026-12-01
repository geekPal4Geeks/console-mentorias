import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireStudentAccess, studentAcademyIds } from '../../../../src/web/studentAccess.js';
import { formatDateTime } from '../../../../src/web/currentUser.js';
import { viewerTimezone } from '../../../../src/web/timezone.js';
import { createStudentRepositoryFromEnv } from '../../../../src/integrations/studentRepository.js';
import { skillReview, bookingStatusView, cohortStatusLabel, hasDebtSplit } from '../../../../src/domain/studentView.js';
import { absencesOf, hasAttendance } from '../../../../src/domain/attendance.js';
import { surveysOfStudent } from '../../../../src/domain/npsContacts.js';
import { createNpsRepositoryFromEnv } from '../../../../src/integrations/npsRepository.js';
import { staffAcademies } from '../../../../src/web/staffAccess.js';
import { answerLabel } from '../../../(panel)/nps/answerLabel.js';
import NpsScore from '../../../ui/NpsScore.js';
import { EducationalStatus } from '../../StudentBits.js';
import { mockResultLabel } from '../../../../src/domain/feedback.js';
import { SKILLS } from '../../../../src/domain/studentView.js';
import { COMMENT_MAX_LENGTH, MAX_ABSENCES, IMAGE_MAX_COUNT } from '../../../../src/domain/studentEdit.js';
import { addComment, saveAbsences, saveSkillReview } from '../actions.js';
import SubmitButton from '../../../ui/SubmitButton.js';
import ImageInput from '../../../ui/ImageInput.js';
import ReadOnlyIf from '../../../ui/ReadOnlyIf.js';
import { viewAsTarget } from '../../../../src/web/viewAs.js';
import SlackButton from '../../../ui/SlackButton.js';
import GithubButton from '../../../ui/GithubButton.js';
import { slackTeamId, slackProfileUrl } from '../../../../src/integrations/slackLinks.js';

const MESSAGES = {
  comentario: 'Comentario guardado.',
  faltas: 'Inasistencias actualizadas.',
  skills: 'Skill review guardado.',
};
const ERRORS = {
  'comentario-texto': 'Escribe el comentario antes de guardar.',
  'comentario-largo': `El comentario es muy largo: el máximo son ${COMMENT_MAX_LENGTH} caracteres.`,
  'comentario-imagenes-muchas': `Puedes adjuntar hasta ${IMAGE_MAX_COUNT} imágenes por comentario.`,
  'comentario-imagenes-tipo': 'Las imágenes tienen que ser PNG, JPG, WebP o GIF.',
  'comentario-imagenes-peso': 'Cada imagen puede pesar hasta 5 MB.',
  'comentario-imagenes-total': 'Las imágenes pesan demasiado entre todas (máximo 4 MB). Adjunta menos o más livianas.',
  'comentario-guardar': 'No se pudo guardar el comentario. Inténtalo de nuevo; si sigue, avísale a tu Program Manager.',
  faltas: `Las inasistencias tienen que ser un número entre 0 y ${MAX_ABSENCES}.`,
  skills: 'Revisa el skill review: cada puntaje va de 0 a 5.',
  prework: 'Las inasistencias solo se registran aquí mientras la cohorte está en prework.',
  notion: 'No se guardó: Notion no aceptó el cambio. Prueba de nuevo en un minuto; si sigue, avísale a tu Program Manager.',
};

export const dynamic = 'force-dynamic';

const NOTE_KIND = { note: 'Nota', mentorship_feedback: 'Feedback de mentoría', mock_result: 'Resultado de mock', cancellation: 'Cancelación' };
const TONE_CLASS = { ok: 'status-ok', bad: 'status-bad', neutral: 'status-neutral' };

const formatSurveyDay = (date) => new Intl.DateTimeFormat('es-ES', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(`${date}T00:00:00Z`));

// Puntaje actual como texto ('' si no tiene). Si ya viene con decimal (3.5), se ofrece tal cual para no cambiarlo sin querer.
const scoreValue = (value) => (value === null || value === undefined ? '' : String(Number(value)));
const scoreOptions = (value) => [...new Set(['0', '1', '2', '3', '4', '5', scoreValue(value)].filter(Boolean))].sort((a, b) => Number(a) - Number(b));

// Solo links http(s): el dato viene de Notion y lo escribió una persona.
const safeUrl = (value) => (/^https?:\/\//i.test(String(value || '')) ? value : null);

export default async function StudentPage({ params, searchParams }) {
  const { id } = await params;
  const query = await searchParams;
  if (!/^\d+$/.test(id)) notFound();
  const { isStaff: staffAccess } = await requireStudentAccess(`/alumnos/${id}`);
  // Viendo como mentor se muestra lo que vería el mentor (sin career support ni links de staff).
  const viewingAs = staffAccess ? Boolean(await viewAsTarget()) : false;
  const isStaff = staffAccess && !viewingAs;
  const repo = createStudentRepositoryFromEnv();
  const student = await repo.getStudent(Number(id));
  if (!student || student.archived || !studentAcademyIds().includes(Number(student.academy_id))) notFound();

  const [notes, bookings, tz, knownSpecialties, team] = await Promise.all([
    repo.listNotes(student.id),
    repo.listBookingsForStudent({ userId: student.user_id, email: student.email }),
    viewerTimezone(),
    repo.listKnownSpecialties(),
    slackTeamId(),
  ]);
  // Sus respuestas de NPS, solo para el staff de la sede de cada encuesta: los mentores nunca las ven.
  let npsSurveys = [];
  if (isStaff && student.user_id) {
    const allowed = await staffAcademies();
    if (allowed.length) {
      const answers = await createNpsRepositoryFromEnv().listAnswersOfStudentForStaff(Number(student.user_id));
      npsSurveys = surveysOfStudent(answers.filter((a) => allowed.includes(Number(a.survey?.academy_id))));
    }
  }
  const displayName = student.name || student.email || 'Alumno sin nombre';
  const specialtyOptions = [...new Set([...knownSpecialties, ...(student.technical_specialties ?? [])])];
  const { scores, average } = skillReview(student);
  const alerts = student.alerts ?? [];
  const github = safeUrl(student.github_url);
  const enrollment = [
    ['¿Por qué hace este curso?', student.why_course],
    ['Área de estudios', student.studies_area],
    ['Experiencia o conocimientos en programación', student.programming_experience],
    ['Para tener en cuenta', student.dashboard_info],
  ].filter(([, value]) => value);

  return (
    <ReadOnlyIf on={viewingAs}>
    <>
      <header>
        <div className="eyebrow">
          {student.cohort
            ? <Link className="link" href={`/cohortes/${student.cohort.id}`}>← {student.cohort.slug}</Link>
            : <Link className="link" href="/cohortes">← Cohortes</Link>}
        </div>
        <h1 className="page-title">{displayName}</h1>
        <p className="page-subtitle student-head">
          <EducationalStatus status={student.educational_status} />
          {student.email && <a className="link" href={`mailto:${student.email}`}>{student.email}</a>}
          <GithubButton href={github} name={displayName} />
          <SlackButton href={slackProfileUrl(team, student.slack_id)} name={displayName} />
        </p>
      </header>

      {(student.late_payment || alerts.length > 0) && (
        <div className="notice" role="status">
          <strong>Para tener presente:</strong>{' '}
          {[student.late_payment ? 'tiene un pago atrasado' : null, ...alerts].filter(Boolean).join(' · ')}.
        </div>
      )}

      {query?.ok && MESSAGES[query.ok] && <div className="notice notice-success" role="status">{MESSAGES[query.ok]}</div>}
      {query?.error && ERRORS[query.error] && <div className="notice" role="alert">{ERRORS[query.error]}</div>}

      <section className="kpis" aria-label="Indicadores del alumno">
        <article className="kpi">
          <div className="kpi-label"><span className="dot dot-warning" />Inasistencias</div>
          <div className="kpi-value">{absencesOf(student) ?? '—'}</div>
          <div className="kpi-note">{hasAttendance(student) ? 'según la asistencia de 4Geeks' : 'según Notion'}</div>
        </article>
        <article className="kpi">
          <div className="kpi-label"><span className="dot dot-danger" />{hasDebtSplit(student) ? 'Obligatorios sin entregar' : 'Proyectos sin entregar'}</div>
          <div className="kpi-value">{hasDebtSplit(student) ? student.projects_pending_mandatory : (student.projects_undelivered ?? '—')}</div>
          {hasDebtSplit(student) && <div className="kpi-note">y {student.projects_pending_optional} opcionales sin entregar</div>}
          <div className="kpi-note">{student.cohort?.current_project ? `proyecto actual: ${student.cohort.current_project}` : 'según el último cierre'}</div>
        </article>
      </section>

      <div className="student-columns">
        <section className="card" aria-labelledby="cohorte">
          <h2 className="card-title" id="cohorte">Cohorte</h2>
          {student.cohort ? (
            <dl className="summary">
              <div><dt>Cohorte</dt><dd><Link className="link" href={`/cohortes/${student.cohort.id}`}>{student.cohort.slug}</Link></dd></div>
              <div><dt>Programa</dt><dd>{student.cohort.program || '—'}</dd></div>
              <div><dt>Etapa</dt><dd>{cohortStatusLabel(student.cohort.status)}</dd></div>
              <div><dt>Program Manager</dt><dd>{student.cohort.program_manager || '—'}</dd></div>
              <div><dt>Prework</dt><dd>{student.prework_status || '—'}</dd></div>
            </dl>
          ) : <p className="text-muted">No tiene una cohorte asignada.</p>}
          {student.cohort?.status === 'Prework' && (
          <form className="inline-form" action={saveAbsences}>
            <input type="hidden" name="studentId" value={student.id} />
            <label className="field">
              <span className="field-label">Inasistencias</span>
              <input className="field-input field-number" type="number" name="absences" min="0" max={MAX_ABSENCES} step="1" required defaultValue={student.absences ?? 0} />
            </label>
            <SubmitButton className="btn-secondary" pendingLabel="Guardando…">Guardar inasistencias</SubmitButton>
          </form>
          )}
        </section>

        <section className="card" aria-labelledby="skills">
          <h2 className="card-title" id="skills">
            Skill review
            {average !== null && <span className="count-badge" title="Promedio sobre 5">{average} / 5</span>}
          </h2>
          {scores.length === 0 ? (
            <p className="text-muted">Todavía no tiene puntajes cargados.</p>
          ) : (
            <ul className="skill-list">
              {scores.map((s) => (
                <li key={s.key}>
                  <span>{s.label}</span>
                  <span className="rate">
                    <progress className={`rate-bar${s.value < 2.5 ? ' rate-danger' : ''}`} max="5" value={s.value} aria-hidden="true" />
                    {s.value}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {(student.technical_specialties ?? []).length > 0 && (
            <p className="small"><span className="text-muted">Se destaca en:</span> {student.technical_specialties.join(', ')}</p>
          )}
          {student.recommended_for_ta && <p><span className="status-badge status-ok">Recomendado para TA</span></p>}
          <details className="edit-box" open={query?.error === 'skills'}>
            <summary className="btn-secondary"><span className="when-closed">Editar skill review</span><span className="when-open">Cerrar sin guardar</span></summary>
            <form className="stack" action={saveSkillReview}>
              <input type="hidden" name="studentId" value={student.id} />
              <div className="skill-form">
                {SKILLS.map((s) => (
                  <label key={s.key} className="field">
                    <span className="field-label">{s.label}</span>
                    <select className="field-input" name={s.key} defaultValue={scoreValue(student[s.key])}>
                      <option value="">Sin puntaje</option>
                      {scoreOptions(student[s.key]).map((n) => <option key={n} value={n}>{n}</option>)}
                    </select>
                  </label>
                ))}
              </div>
              {specialtyOptions.length > 0 && (
                <fieldset className="choice-group">
                  <legend className="field-label">Se destaca en</legend>
                  {specialtyOptions.map((name) => (
                    <label key={name} className="choice">
                      <input type="checkbox" name="specialties" value={name} defaultChecked={(student.technical_specialties ?? []).includes(name)} />
                      <span>{name}</span>
                    </label>
                  ))}
                </fieldset>
              )}
              <label className="checkbox">
                <input type="checkbox" name="recommendedForTa" defaultChecked={Boolean(student.recommended_for_ta)} />
                <span>Lo recomiendo para TA</span>
              </label>
              <div><SubmitButton pendingLabel="Guardando…">Guardar skill review</SubmitButton></div>
            </form>
          </details>
        </section>
      </div>

      {enrollment.length > 0 && (
        <section className="card" aria-labelledby="inscripcion">
          <h2 className="card-title" id="inscripcion">Información adicional del alumno</h2>
          <p className="card-subtitle">Lo que respondió en la encuesta antes de ingresar.</p>
          <dl className="prose-list">
            {enrollment.map(([label, value]) => (
              <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
            ))}
          </dl>
        </section>
      )}

      <section className="card" aria-labelledby="mentorias">
        <h2 className="card-title" id="mentorias">Mentorías reservadas en esta plataforma <span className="count-badge">{bookings.length}</span></h2>
        {bookings.length === 0 ? (
          <p className="text-muted">Todavía no reservó mentorías en esta plataforma.</p>
        ) : (
          <ul className="history-list">
            {bookings.map((b) => {
              const status = bookingStatusView(b.status);
              return (
                <li key={b.id}>
                  <span className="history-when">{formatDateTime(b.starts_at, tz)}</span>
                  <span className="history-what">
                    {isStaff
                      ? <Link className="link" href={`/reservas/${b.id}`}>{b.booking_type?.name ?? 'Mentoría'}</Link>
                      : (b.booking_type?.name ?? 'Mentoría')}
                    {' '}con {b.mentor?.name ?? 'un mentor'}
                    {b.topic && <span className="text-muted"> · {b.topic}</span>}
                  </span>
                  <span className={`status-badge ${TONE_CLASS[status.tone]}`}>{status.label}</span>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {npsSurveys.length > 0 && (
        <section className="card" aria-labelledby="nps">
          <h2 className="card-title" id="nps">NPS <span className="count-badge">{npsSurveys.length}</span></h2>
          <p className="card-subtitle">Sus respuestas en las encuestas. Solo para el staff: los mentores no ven esta parte.</p>
          {npsSurveys.map(({ survey, answers, answered, lowest }) => (answered ? (
            <details key={survey.id} className="nps-summary">
              <summary className="link">{formatSurveyDay(survey.survey_date)} · {survey.cohort_slug ?? 'sin cohorte'} · nota más baja: <NpsScore value={lowest} /></summary>
              <ul className="rule-list">
                {answers.map((a) => (
                  <li key={a.bc_answer_id}>
                    <span><strong>{answerLabel(a)}</strong>{a.comment && <span className="note-body"><br />{a.comment}</span>}</span>
                    <NpsScore value={a.score} />
                  </li>
                ))}
              </ul>
              <p className="small"><Link className="link" href={`/nps/${survey.id}`}>Ver la encuesta de la cohorte</Link></p>
            </details>
          ) : <p key={survey.id} className="text-muted small">{formatSurveyDay(survey.survey_date)} · {survey.cohort_slug ?? 'sin cohorte'} · no respondió</p>))}
        </section>
      )}

      {isStaff && (student.geekforce_stage || student.geekforce_coach || (student.geekforce_sessions ?? []).length > 0) && (
        <section className="card" aria-labelledby="geekforce">
          <h2 className="card-title" id="geekforce">Career support (GeekFORCE)</h2>
          <dl className="summary">
            <div><dt>Etapa</dt><dd>{student.geekforce_stage || '—'}</dd></div>
            <div><dt>Coach</dt><dd>{student.geekforce_coach || '—'}</dd></div>
            <div><dt>Sesiones</dt><dd>{(student.geekforce_sessions ?? []).join(', ') || '—'}</dd></div>
          </dl>
        </section>
      )}



      <section className="card" aria-labelledby="notas">
        <h2 className="card-title" id="notas">Notas <span className="count-badge">{notes.length}</span></h2>
        <form className="stack note-form" action={addComment}>
          <input type="hidden" name="studentId" value={student.id} />
          <label className="field">
            <span className="field-label">Nuevo comentario</span>
            <textarea className="field-input" name="body" rows={3} maxLength={COMMENT_MAX_LENGTH} placeholder="Algo que el resto del equipo debería saber de este alumno." />
          </label>
          <label className="field">
            <span className="field-label">Imágenes (opcional)</span>
            <ImageInput
              name="images"
              accept="image/png,image/jpeg,image/webp,image/gif"
              maxCount={IMAGE_MAX_COUNT}
              hint={`Hasta ${IMAGE_MAX_COUNT} imágenes (PNG, JPG, WebP o GIF). Por ejemplo, una captura del error o del proyecto.`}
            />
          </label>
          <div className="notice-row">
            <span className="text-muted small">Lo ven los mentores y el equipo. También queda en la ficha de Notion, con tu nombre y un enlace a cada imagen.</span>
            <SubmitButton className="btn-secondary" pendingLabel="Guardando…">Guardar comentario</SubmitButton>
          </div>
        </form>
        {notes.length === 0 ? (
          <p className="text-muted">Todavía no hay notas en esta plataforma. Aquí aparecerá el feedback de cada mentoría; los comentarios anteriores siguen en la ficha de Notion.</p>
        ) : (
          <ul className="timeline">
            {notes.map((note) => (
              <li key={note.id}>
                <span className="timeline-when">
                  {formatDateTime(note.created_at, tz)} · {NOTE_KIND[note.kind] ?? note.kind}{note.kind === 'mock_result' && mockResultLabel(note.result) ? `: ${mockResultLabel(note.result)}` : ''}
                </span>
                {note.body && <span className="note-body">{note.body}</span>}
                {note.images?.length > 0 && (
                  <span className="note-images">
                    {note.images.map((image, index) => {
                      const src = `/alumnos/${student.id}/imagen?nota=${note.id}&i=${index}`;
                      return (
                        <a key={image.path} href={src} target="_blank" rel="noopener noreferrer" className="note-image">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={src} alt={image.name ? `Imagen adjunta: ${image.name}` : 'Imagen adjunta'} loading="lazy" />
                        </a>
                      );
                    })}
                  </span>
                )}
                {note.author_name && <span className="text-muted small">{note.author_name}</span>}
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
    </ReadOnlyIf>
  );
}
