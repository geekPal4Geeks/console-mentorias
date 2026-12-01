import Link from 'next/link';
import { requireStaff } from '../../../../src/web/staffAccess.js';
import { loadLowScores } from '../../../../src/web/npsView.js';
import { paginate } from '../../../../src/web/bookingFilters.js';
import { viewerTimezone } from '../../../../src/web/timezone.js';
import { filterLowScores, LOW_SCORE } from '../../../../src/domain/npsContacts.js';
import { createStudentRepositoryFromEnv } from '../../../../src/integrations/studentRepository.js';
import { slackTeamId, slackProfileUrl } from '../../../../src/integrations/slackLinks.js';
import { EducationalStatus } from '../../../(cuenta)/StudentBits.js';
import SedeNav from '../../../ui/SedeNav.js';
import SlackButton from '../../../ui/SlackButton.js';
import NpsScore from '../../../ui/NpsScore.js';
import ContactForm from '../ContactForm.js';
import { contactError } from '../contactError.js';
import { answerLabel, KIND_LABEL } from '../answerLabel.js';

export const dynamic = 'force-dynamic';

const PERIODS = [30, 90, 365];
const STATUSES = { pending: 'Por contactar', contacted: 'Contactados', all: 'Todos' };
const formatDay = (date) => new Intl.DateTimeFormat('es-ES', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(`${date}T00:00:00Z`));

// Alumnos que pusieron una nota baja en una encuesta, para que el staff los contacte. Los mentores no ven esta página.
export default async function ContactPage({ searchParams }) {
  const params = await searchParams;
  const scope = await requireStaff(params?.sede);
  const days = PERIODS.includes(Number(params?.dias)) ? Number(params.dias) : PERIODS[0];
  const status = Object.hasOwn(STATUSES, String(params?.estado)) ? String(params.estado) : 'pending';
  const kind = Object.hasOwn(KIND_LABEL, String(params?.pregunta)) ? String(params.pregunta) : '';
  const pm = String(params?.pm || '').slice(0, 100);
  const since = new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);

  const all = await loadLowScores({ since, academyIds: scope.selected });
  const pms = [...new Set(all.map((r) => r.survey.program_manager).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
  const list = paginate(filterLowScores(all, { status, kind, pm }), Math.max(1, Number(params?.pagina) || 1));
  const [records, team, tz] = await Promise.all([
    createStudentRepositoryFromEnv().listByUserIds(list.rows.map((r) => r.studentUserId)),
    slackTeamId(),
    viewerTimezone(),
  ]);
  // Si la persona tiene varias fichas, la de la cohorte de la encuesta; nunca la de una sede que el usuario no maneja.
  const recordOf = (row) => {
    const own = records.filter((s) => Number(s.user_id) === row.studentUserId && scope.allowed.includes(Number(s.academy_id)));
    return own.find((s) => s.cohort_id === row.survey.cohort_id) ?? own[0] ?? null;
  };
  const query = (extra = {}) => {
    const q = new URLSearchParams();
    for (const [key, value] of Object.entries({ sede: scope.value, dias: days, estado: status, pregunta: kind, pm, pagina: list.page, ...extra })) {
      if (value) q.set(key, String(value));
    }
    return q.toString();
  };
  const back = `/nps/contactar?${query()}`;

  return (
    <>
      <header>
        <div className="eyebrow"><Link className="link" href="/nps">← NPS</Link></div>
        <h1 className="page-title">Alumnos por contactar.</h1>
        <p className="page-subtitle">Pusieron {LOW_SCORE} o menos en alguna pregunta de su encuesta. Solo para el staff: los mentores no ven esta página.</p>
      </header>

      {params?.ok && <div className="notice notice-success" role="status">Seguimiento guardado.</div>}
      {params?.error && <div className="notice" role="alert">{contactError(params.error)}</div>}

      {scope.allowed.length > 1 && (
        <section className="card filters" aria-label="Sede">
          <SedeNav scope={scope} path="/nps/contactar" params={{ dias: String(days), estado: status, pregunta: kind, pm }} />
        </section>
      )}

      <form className="card filters" method="get" aria-label="Filtros">
        {scope.value && <input type="hidden" name="sede" value={scope.value} />}
        <label className="field">
          <span className="field-label">Estado</span>
          <select className="field-input" name="estado" defaultValue={status}>
            {Object.entries(STATUSES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
        <label className="field">
          <span className="field-label">Encuestas</span>
          <select className="field-input" name="dias" defaultValue={days}>
            {PERIODS.map((n) => <option key={n} value={n}>{`Últimos ${n} días`}</option>)}
          </select>
        </label>
        <label className="field">
          <span className="field-label">Nota baja en</span>
          <select className="field-input" name="pregunta" defaultValue={kind}>
            <option value="">Cualquier pregunta</option>
            {Object.entries(KIND_LABEL).filter(([key]) => key !== 'other').map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
        <label className="field">
          <span className="field-label">Program Manager</span>
          <select className="field-input" name="pm" defaultValue={pm}>
            <option value="">Todos</option>
            {pms.map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
        </label>
        <button type="submit" className="btn-primary btn-inline">Filtrar</button>
      </form>

      <section className="stack" aria-labelledby="lista">
        <h2 className="section-title" id="lista">{STATUSES[status]} <span className="count-badge">{list.total}</span></h2>
        {list.total === 0 && <div className="card text-muted">Ningún alumno con estos filtros.</div>}
        <ul className="nps-list">
          {list.rows.map((row) => {
            const student = recordOf(row);
            return (
              <li key={row.key} className="card nps-item">
                <div className="nps-item-head">
                  <div>
                    <h3 className="booking-item-title">{student ? <Link className="link" href={`/alumnos/${student.id}`}>{row.name}</Link> : row.name}</h3>
                    <p className="text-muted small">
                      <Link className="link" href={`/nps/${row.surveyId}`}>{row.survey.cohort_slug ?? 'Encuesta'}</Link> · {formatDay(row.survey.survey_date)}{row.survey.program_manager ? ` · PM: ${row.survey.program_manager}` : ''}
                    </p>
                    {student && (
                      <p className="student-head small">
                        <EducationalStatus status={student.educational_status} />
                        {student.email && <a className="link" href={`mailto:${student.email}`}>{student.email}</a>}
                        <SlackButton href={slackProfileUrl(team, student.slack_id)} name={row.name} />
                      </p>
                    )}
                  </div>
                  <div className="nps-item-main"><span className="text-muted small">Nota más baja</span><NpsScore value={row.lowest} /></div>
                </div>
                <ul className="rule-list">
                  {row.answers.map((a) => (
                    <li key={a.bc_answer_id}>
                      <span><strong>{answerLabel(a)}</strong>{a.comment && <span className="note-body"><br />{a.comment}</span>}</span>
                      <NpsScore value={a.score} />
                    </li>
                  ))}
                </ul>
                <ContactForm row={row} back={back} tz={tz} />
              </li>
            );
          })}
        </ul>
        {list.pages > 1 && (
          <nav className="pagination" aria-label="Páginas">
            {list.page > 1 ? <Link className="chip" href={`/nps/contactar?${query({ pagina: list.page - 1 })}`}>← Anterior</Link> : <span className="chip" aria-disabled="true">← Anterior</span>}
            <span className="text-muted">Página {list.page} de {list.pages}</span>
            {list.page < list.pages ? <Link className="chip" href={`/nps/contactar?${query({ pagina: list.page + 1 })}`}>Siguiente →</Link> : <span className="chip" aria-disabled="true">Siguiente →</span>}
          </nav>
        )}
      </section>
    </>
  );
}
