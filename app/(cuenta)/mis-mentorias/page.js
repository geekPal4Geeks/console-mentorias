import Link from 'next/link';
import { requireUser, mentorProfilesFor, formatDateTime, displayTimezone } from '../../../src/web/currentUser.js';
import { requireViewer } from '../../../src/web/viewAs.js';
import ReadOnlyIf from '../../ui/ReadOnlyIf.js';
import { viewerTimezone } from '../../../src/web/timezone.js';
import { createBookingRepositoryFromEnv } from '../../../src/integrations/bookingRepository.js';
import { createStudentRepositoryFromEnv } from '../../../src/integrations/studentRepository.js';
import { localDate } from '../../../src/domain/availability.js';
import { payPeriods, payrollSummary, adjustmentsSummary, MIN_PAID_MINUTES, LAST_MINUTE_CANCEL_MINUTES, ADJUSTMENT_KINDS } from '../../../src/domain/payroll.js';
import { loadPayroll } from '../../../src/application/payroll.js';
import { createPayRepositoryFromEnv } from '../../../src/integrations/payRepository.js';
import { appAcademyIds } from '../../../src/web/staffAccess.js';
import { academyName } from '../../../src/domain/academies.js';

export const dynamic = 'force-dynamic';

const STATUS = {
  paid: { label: 'A pagar', className: 'status-ok' },
  unheld_paid: { label: 'No realizada, a pagar', className: 'status-ok' },
  not_due: { label: 'No corresponde', className: 'status-neutral' },
  not_held: { label: 'No realizada', className: 'status-bad' },
};

const formatDay = (date) => new Intl.DateTimeFormat('es-ES', { timeZone: 'UTC', day: 'numeric', month: 'short' }).format(new Date(`${date}T00:00:00Z`));

export default async function MyMentorshipsPage({ searchParams }) {
  const query = await searchParams;
  const { user, viewingAs } = await requireViewer('/mis-mentorias');
  const mentors = await mentorProfilesFor(user);

  if (mentors.length === 0) {
    return (
      <>
        <h1 className="page-title">Mis mentorías.</h1>
        <div className="card text-muted">Tu usuario ({user.email}) no figura como mentor en 4Geeks. Si deberías serlo, avisa a tu program manager.</div>
      </>
    );
  }

  const type = query?.tipo === 'mensual' ? 'monthly' : 'academic';
  const which = query?.periodo === 'anterior' ? 'previous' : 'current';
  // Los periodos se cuentan con la fecha de España, que es donde se liquida.
  const payZone = displayTimezone();
  const period = payPeriods(localDate(Date.now(), payZone), type)[which];
  const [{ rows, adjustments, policy }, tz] = await Promise.all([
    loadPayroll({
      bookingRepo: createBookingRepositoryFromEnv(), studentRepo: createStudentRepositoryFromEnv(), payRepo: createPayRepositoryFromEnv(),
      mentors, period, zone: payZone, adjustmentAcademyIds: appAcademyIds(),
    }),
    viewerTimezone(),
  ]);
  const summary = payrollSummary(rows);
  const extra = adjustmentsSummary(adjustments);
  const rule = policy.rules.get(String(user.email || '').toLowerCase()) ?? mentors.map((m) => policy.rules.get(String(m.email || '').toLowerCase())).find(Boolean) ?? null;
  const totalHours = Math.round((summary.total + extra.extraHours) * 100) / 100;
  const href = (next) => {
    const params = new URLSearchParams();
    const merged = { tipo: type === 'monthly' ? 'mensual' : '', periodo: which === 'previous' ? 'anterior' : '', ...next };
    for (const [key, value] of Object.entries(merged)) if (value) params.set(key, value);
    return `/mis-mentorias${params.size ? `?${params}` : ''}`;
  };

  return (
    <ReadOnlyIf on={viewingAs}>
    <>
      <header>
        <div className="eyebrow"><span className="num-badge">03</span>Como mentor</div>
        <h1 className="page-title">Mis mentorías.</h1>
        <p className="page-subtitle">
          Lo que hiciste en el periodo y lo que se paga: del {formatDay(period.from)} al {formatDay(period.to)}.
        </p>
      </header>

      <section className="card filters" aria-label="Periodo">
        <nav className="segmented" aria-label="Periodo">
          <Link href={href({ periodo: '' })} aria-current={which === 'current' ? 'true' : undefined}>Periodo actual</Link>
          <Link href={href({ periodo: 'anterior' })} aria-current={which === 'previous' ? 'true' : undefined}>Periodo anterior</Link>
        </nav>
        <nav className="segmented" aria-label="Tipo de periodo">
          <Link href={href({ tipo: '' })} aria-current={type === 'academic' ? 'true' : undefined}>Académico (nómina)</Link>
          <Link href={href({ tipo: 'mensual' })} aria-current={type === 'monthly' ? 'true' : undefined}>Mes calendario (factura)</Link>
        </nav>
      </section>

      <section className="kpis" aria-label="Resumen del periodo">
        <article className="kpi kpi-primary">
          <div className="kpi-label"><span className="dot dot-primary" />Total a pagar</div>
          <div className="kpi-value">{totalHours}</div>
          <div className="kpi-note">{totalHours === 1 ? '1 hora' : `${totalHours} horas`} · 1 hora por mentoría{extra.extraHours ? ` + ${extra.extraHours} h extra` : ''}</div>
        </article>
        <article className="kpi">
          <div className="kpi-label"><span className="dot dot-success" />Realizadas a pagar</div>
          <div className="kpi-value">{summary.paid}</div>
          <div className="kpi-note">más de {MIN_PAID_MINUTES} minutos, con el alumno</div>
        </article>
        <article className="kpi">
          <div className="kpi-label"><span className="dot dot-warning" />No realizadas a pagar</div>
          <div className="kpi-value">{summary.unheldPaid}</div>
          <div className="kpi-note">el alumno no fue o canceló a último momento</div>
        </article>
        <article className="kpi">
          <div className="kpi-label"><span className="dot" />No se pagan</div>
          <div className="kpi-value">{summary.notDue + summary.notHeld}</div>
          <div className="kpi-note">{summary.notDue} no corresponden · {summary.notHeld} no realizadas</div>
        </article>
      </section>

      {rule && (
        <div className="notice notice-info" role="status">
          {rule.mode === 'none' ? 'En tu caso las mentorías no se pagan aparte.' : `En tu caso se pagan solo estas mentorías: ${rule.services.join(', ')}.`}
          {' '}Si crees que es un error, avísale a tu Program Manager.
        </div>
      )}

      {adjustments.length > 0 && (
        <section className="card" aria-labelledby="ajustes">
          <h2 className="card-title" id="ajustes">Ajustes del periodo <span className="count-badge">{adjustments.length}</span></h2>
          <p className="card-subtitle">Horas extra que se pagan aparte y ausencias que se descuentan, cargadas por el equipo.{extra.absenceDays ? ` Ausencias: ${extra.absenceDays} ${extra.absenceDays === 1 ? 'día' : 'días'}.` : ''}</p>
          <ul className="history-list">
            {adjustments.map((adj) => (
              <li key={adj.id}>
                <span className="history-when">{formatDay(adj.occurred_on)}</span>
                <span className="history-what">{adj.comment} <span className="text-muted small">· la paga {academyName(adj.academy_id)}</span></span>
                <span className={`status-badge ${adj.kind === 'absence' ? 'status-bad' : 'status-ok'}`}>
                  {ADJUSTMENT_KINDS[adj.kind]}: {Number(adj.quantity)} {adj.kind === 'absence' ? (Number(adj.quantity) === 1 ? 'día' : 'días') : 'h'}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="card" aria-labelledby="detalle">
        <h2 className="card-title" id="detalle">Detalle <span className="count-badge">{rows.length}</span></h2>
        <p className="card-subtitle">Horas en tu zona. Si una mentoría no figura o crees que el estado está mal, avísale a tu Program Manager.</p>
        {rows.length === 0 ? (
          <p className="text-muted">No hay mentorías en este periodo.</p>
        ) : (
          <div className="table-wrap table-scroll">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">Cuándo</th>
                  <th scope="col">Alumno</th>
                  <th scope="col">Tipo</th>
                  <th scope="col" className="num">Duración</th>
                  <th scope="col">Estado</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.key}>
                    <td className="capitalize">{formatDateTime(new Date(row.at).toISOString(), tz)}</td>
                    <td>{row.studentName}</td>
                    <td>{row.service?.name ?? 'Sin tipo'}</td>
                    <td className="num">{row.minutes === null ? '—' : `${row.minutes} min`}</td>
                    <td>
                      <span className={`status-badge ${STATUS[row.status].className}`}>{STATUS[row.status].label}</span>
                      {row.reason && <div className="text-muted small">{row.reason}</div>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <details className="card collapsible">
        <summary className="collapsible-summary"><h2 className="card-title">Cómo se calcula</h2></summary>
        <ul className="plain-list">
          <li>Una mentoría se paga si estuvieron tú y el alumno, duró más de {MIN_PAID_MINUTES} minutos y es de un servicio pago. Vale 1 hora.</li>
          <li>La duración va desde que entraron los dos hasta que el alumno se fue o terminó la sesión.</li>
          <li>También se paga una mentoría reservada que no se hizo porque el alumno no se presentó, o porque canceló {LAST_MINUTE_CANCEL_MINUTES} minutos antes o menos.</li>
          <li>El periodo académico (nómina) termina el lunes anterior al último viernes de cada mes. El mes calendario es para quienes facturan.</li>
          <li>Servicios pagos: {policy.paidNames.join(', ')} y las mock interviews.</li>
          <li>Las horas extra (por ejemplo, corrección de proyectos) las carga el equipo y se suman al total. Las ausencias se descuentan aparte.</li>
        </ul>
      </details>
    </>
    </ReadOnlyIf>
  );
}
