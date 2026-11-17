import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireStaff } from '../../../../src/web/staffAccess.js';
import { createNpsRepositoryFromEnv } from '../../../../src/integrations/npsRepository.js';
import { isAnswered } from '../../../../src/domain/nps.js';
import { academyName } from '../../../../src/domain/academies.js';
import NpsScore from '../../../ui/NpsScore.js';

export const dynamic = 'force-dynamic';

const ROLE_LABEL = { teacher: 'Mentor', ta: 'TA' };
const formatDay = (date) => new Intl.DateTimeFormat('es-ES', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(`${date}T00:00:00Z`));

// Detalle de una encuesta para el staff: incluye el reporte con los comentarios de los alumnos, que los mentores no ven.
export default async function NpsSurveyPage({ params }) {
  const scope = await requireStaff();
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound();
  const repo = createNpsRepositoryFromEnv();
  const survey = await repo.getSurveyForStaff(Number(id));
  // Una encuesta de una sede donde el usuario no es staff no existe para él (las que no tienen sede las ve todo el staff).
  if (!survey || (survey.academy_id && !scope.allowed.includes(Number(survey.academy_id)))) notFound();
  const people = (await repo.listPeople([survey.id])).sort((a, b) => (a.role === b.role ? a.name.localeCompare(b.name, 'es') : a.role === 'teacher' ? -1 : 1));
  const answered = isAnswered(survey);

  return (
    <>
      <header className="page-header">
        <div>
          <div className="eyebrow"><Link className="link" href="/nps">← NPS</Link></div>
          <h1 className="page-title">{survey.cohort_slug ?? `Encuesta ${survey.nps_id ?? ''}`}</h1>
          <p className="page-subtitle">
            Encuesta del {formatDay(survey.survey_date)}{survey.program ? ` · ${survey.program}` : ''}{survey.academy_id ? ` · ${academyName(survey.academy_id)}` : ''}{survey.program_manager ? ` · PM: ${survey.program_manager}` : ''}
          </p>
        </div>
        <a className="chip" href={`https://www.notion.so/${survey.notion_page_id.replaceAll('-', '')}`} target="_blank" rel="noopener noreferrer">Abrir en Notion</a>
      </header>

      {!answered && <div className="notice" role="status">Esta encuesta no tuvo respuestas.</div>}

      <section className="kpis" aria-label="Puntajes">
        <article className="kpi kpi-primary"><div className="kpi-label">Total</div><div className="kpi-value">{answered ? <NpsScore value={survey.total_score} /> : '—'}</div></article>
        <article className="kpi"><div className="kpi-label">Mentor</div><div className="kpi-value">{answered ? <NpsScore value={survey.teacher_score} /> : '—'}</div></article>
        <article className="kpi"><div className="kpi-label">Cohorte</div><div className="kpi-value">{answered ? <NpsScore value={survey.cohort_score} /> : '—'}</div></article>
        <article className="kpi"><div className="kpi-label">Academia</div><div className="kpi-value">{answered ? <NpsScore value={survey.academy_score} /> : '—'}</div></article>
        <article className="kpi">
          <div className="kpi-label">Participación</div>
          <div className="kpi-value">{survey.participation === null ? '—' : `${Math.round(Number(survey.participation))} %`}</div>
          <div className="kpi-note">{survey.participants ? `${survey.participants} alumnos` : ''}</div>
        </article>
      </section>

      <section className="card" aria-labelledby="personas">
        <h2 className="card-title" id="personas">Mentor y TA</h2>
        {people.length === 0 ? <p className="text-muted">No se pudo saber quién era el mentor en esta encuesta.</p> : (
          <ul className="rule-list">
            {people.map((p) => (
              <li key={`${p.role}-${p.name}`}>
                <span><strong>{p.name}</strong> <span className="text-muted small">{ROLE_LABEL[p.role]}{p.email ? ` · ${p.email}` : ' · sin email: no la ve en su página'}</span></span>
                <NpsScore value={p.score} />
              </li>
            ))}
          </ul>
        )}
        <p className="small">
          <span className={`status-badge ${survey.contacted_low ? 'status-ok' : 'status-neutral'}`}>{survey.contacted_low ? 'Alumnos con NPS bajo contactados' : 'Alumnos con NPS bajo sin contactar'}</span>{' '}
          {survey.mentor_bonus && <span className="status-badge status-ok">Bono de mentor</span>}{' '}
          {survey.group_bonus && <span className="status-badge status-ok">Bono de grupo</span>}
        </p>
      </section>

      <section className="card" aria-labelledby="resumen">
        <h2 className="card-title" id="resumen">Resumen para el equipo</h2>
        <p className="card-subtitle">Es lo que ven el mentor y los TA en su página.</p>
        {survey.summary ? <p className="note-body">{survey.summary}</p> : <p className="text-muted">Todavía no hay resumen (es el comentario de la página en Notion).</p>}
      </section>

      <section className="card" aria-labelledby="reporte">
        <h2 className="card-title" id="reporte">Comentarios de los alumnos</h2>
        <p className="card-subtitle">Solo para el staff. Los mentores no ven esta parte.</p>
        {survey.report_data
          ? <pre className="code-block note-body">{survey.report_data}</pre>
          : <p className="text-muted">Esta encuesta no tiene el reporte guardado. El detalle por alumno está en la página de Notion.</p>}
      </section>
    </>
  );
}
