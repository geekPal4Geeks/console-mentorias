import Link from 'next/link';
import { formatDateTime } from '../../../src/web/currentUser.js';
import { requireStaff } from '../../../src/web/staffAccess.js';
import { payrollByPerson, payrollSummary, adjustmentsSummary, shiftMonth, MIN_PAID_MINUTES, LAST_MINUTE_CANCEL_MINUTES, ADJUSTMENT_KINDS, CURRENCIES } from '../../../src/domain/payroll.js';
import { academyName } from '../../../src/domain/academies.js';
import { readPayrollQuery, loadStaffPayroll, mentorPeople, PAY_STATUS_LABEL } from '../../../src/web/payrollView.js';
import { addAdjustment, removeAdjustment } from './actions.js';
import SedeNav from '../../ui/SedeNav.js';
import SubmitButton from '../../ui/SubmitButton.js';

export const dynamic = 'force-dynamic';

const DownloadIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 4v11M7 10l5 5 5-5M5 20h14" />
  </svg>
);

const STATUS_CLASS = { paid: 'status-ok', unheld_paid: 'status-ok', not_due: 'status-neutral', not_held: 'status-bad' };
const MESSAGES = { ajuste: 'Ajuste guardado.', borrado: 'Ajuste borrado.' };
const ERRORS = {
  mentor: 'Elige al mentor de la lista.',
  sede: 'Elige la sede que paga o descuenta el ajuste.',
  tipo: 'Elige si son horas extra o una ausencia.',
  fecha: 'Revisa la fecha.',
  cantidad: 'Revisa la cantidad: horas (hasta 200) o días (hasta 31), mayor que cero.',
  comentario: 'Escribe un comentario (hasta 500 caracteres).',
  valor: 'Revisa el valor de la hora.',
  ajuste: 'Ese ajuste no existe o es de otra sede.',
};
const formatDay = (date) => new Intl.DateTimeFormat('es-ES', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(`${date}T00:00:00Z`));
const monthName = (month) => new Intl.DateTimeFormat('es-ES', { timeZone: 'UTC', month: 'long', year: 'numeric' }).format(new Date(`${month}-01T00:00:00Z`));
const amounts = (map) => Object.entries(map).map(([currency, value]) => `${value} ${currency}`.trim()).join(' + ');
const number = (value) => Number(value).toLocaleString('es-ES', { maximumFractionDigits: 2 });

export default async function PayrollPage({ searchParams }) {
  const query = await searchParams;
  const scope = await requireStaff(query?.sede);
  const { zone, type, month, period } = readPayrollQuery(query);
  const { rows, adjustments, personOf, policy, allMentors } = await loadStaffPayroll({ period, zone, academyIds: scope.selected, allowedAcademyIds: scope.allowed });
  const people = payrollByPerson(rows, personOf, adjustments);
  const totals = payrollSummary(rows);
  const extra = adjustmentsSummary(adjustments);
  const manySedes = scope.selected.length > 1;
  const base = { tipo: type === 'monthly' ? 'mensual' : '', mes: month, sede: scope.value };
  const url = (next = {}) => {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries({ ...base, ...next })) if (value) params.set(key, value);
    return `?${params}`;
  };
  const selected = people.find((p) => p.key === query?.mentor) ?? null;
  const selectedRows = selected ? rows.filter((r) => personOf(r.mentorId).key === selected.key) : [];
  // Una opción por persona (aunque tenga perfil en dos sedes): la sede que paga se elige aparte.
  const choices = [...new Map(mentorPeople(allMentors).map((p) => [p.email, p])).values()];
  const today = new Date().toISOString().slice(0, 10);
  const defaultDate = today >= period.from && today <= period.to ? today : period.to;

  return (
    <>
      <header className="page-header">
        <div>
          <div className="eyebrow"><span className="num-badge">02</span>Mentorías</div>
          <h1 className="page-title">Liquidación.</h1>
          <p className="page-subtitle">
            Lo que se le paga a cada mentor · {type === 'monthly' ? 'mes calendario (quienes facturan)' : 'periodo académico (nómina)'} · del {formatDay(period.from)} al {formatDay(period.to)}.
          </p>
        </div>
        <div className="header-actions">
          <Link className="btn-secondary btn-inline" href="/liquidacion/reglas">Reglas de pago</Link>
          <a className="btn-primary btn-inline" href={`/liquidacion/excel${url()}`} download>
            <DownloadIcon /> Descargar Excel
          </a>
          <details className="more-downloads">
            <summary aria-label="Otros formatos de descarga">CSV ▾</summary>
            <div className="more-downloads-menu">
              <p className="text-muted small">El Excel ya trae las tres hojas. Los CSV son para importar en otro sistema.</p>
              <a href={`/liquidacion/csv${url({ archivo: 'resumen' })}`} download>Resumen por mentor (.csv)</a>
              <a href={`/liquidacion/csv${url({ archivo: 'detalle' })}`} download>Detalle de mentorías (.csv)</a>
              <a href={`/liquidacion/csv${url({ archivo: 'ajustes' })}`} download>Ajustes (.csv)</a>
            </div>
          </details>
        </div>
      </header>

      {!policy.ready && <div className="notice" role="alert">Falta aplicar la migración 0018 en Supabase: hasta entonces no hay reglas por persona ni ajustes.</div>}
      {query?.ok && MESSAGES[query.ok] && <div className="notice notice-success" role="status">{MESSAGES[query.ok]}</div>}
      {query?.error && ERRORS[query.error] && <div className="notice" role="alert">{ERRORS[query.error]}</div>}

      <section className="card filter-bar" aria-label="Periodo">
        {scope.allowed.length > 1 && (
          <div className="filter-group">
            <span className="filter-label">Sede</span>
            <SedeNav scope={scope} path="/liquidacion" params={{ tipo: base.tipo, mes: base.mes }} />
          </div>
        )}
        <div className="filter-group">
          <span className="filter-label">Corte</span>
          <nav className="segmented" aria-label="Tipo de corte">
            <Link href={url({ tipo: '', mes: '' })} aria-current={type === 'academic' ? 'true' : undefined}>Académico (nómina)</Link>
            <Link href={url({ tipo: 'mensual', mes: '' })} aria-current={type === 'monthly' ? 'true' : undefined}>Mes calendario (factura)</Link>
          </nav>
        </div>
        <div className="filter-group">
          <span className="filter-label">Mes</span>
          <nav className="month-stepper" aria-label="Mes">
            <Link href={url({ mes: shiftMonth(month, -1) })} aria-label="Mes anterior">‹</Link>
            <strong className="capitalize">{monthName(month)}</strong>
            <Link href={url({ mes: shiftMonth(month, 1) })} aria-label="Mes siguiente">›</Link>
          </nav>
        </div>
      </section>

      <section className="kpis" aria-label="Totales del periodo">
        <article className="kpi kpi-primary">
          <div className="kpi-label"><span className="dot dot-primary" />Total a pagar</div>
          <div className="kpi-value">{number(totals.total + extra.extraHours)}</div>
          <div className="kpi-note">horas · {people.filter((p) => p.totalHours > 0).length} mentores</div>
        </article>
        <article className="kpi">
          <div className="kpi-label"><span className="dot dot-success" />Mentorías realizadas</div>
          <div className="kpi-value">{totals.paid}</div>
          <div className="kpi-note">más de {MIN_PAID_MINUTES} minutos, con el alumno</div>
        </article>
        <article className="kpi">
          <div className="kpi-label"><span className="dot dot-warning" />No realizadas a pagar</div>
          <div className="kpi-value">{totals.unheldPaid}</div>
          <div className="kpi-note">el alumno no fue o canceló {LAST_MINUTE_CANCEL_MINUTES} min antes o menos</div>
        </article>
        <article className="kpi">
          <div className="kpi-label"><span className="dot dot-primary" />Horas extra</div>
          <div className="kpi-value">{number(extra.extraHours)}</div>
          <div className="kpi-note">{amounts(extra.extraAmounts) || 'cargadas a mano'}</div>
        </article>
        <article className={`kpi${extra.absenceDays ? ' kpi-danger' : ''}`}>
          <div className="kpi-label"><span className="dot dot-danger" />Ausencias de mentores</div>
          <div className="kpi-value">{number(extra.absenceDays)}</div>
          <div className="kpi-note">días a descontar</div>
        </article>
      </section>

      <section className="card" aria-labelledby="por-mentor">
        <h2 className="card-title" id="por-mentor">Por mentor <span className="count-badge">{people.length}</span></h2>
        <p className="card-subtitle">Cada mentoría a pagar vale 1 hora. {manySedes && 'Quien trabaja para dos sedes aparece una vez por sede. '}Haz clic en un nombre para ver su detalle.</p>
        {people.length === 0 ? (
          <p className="text-muted">No hay nada en este periodo. Las sesiones se guardan desde unos 60 días antes de la primera sincronización.</p>
        ) : (
          <div className="table-wrap table-scroll">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">Mentor</th>
                  {manySedes && <th scope="col">Sede</th>}
                  <th scope="col" className="num">Realizadas</th>
                  <th scope="col" className="num">No realizadas a pagar</th>
                  <th scope="col" className="num">Horas extra</th>
                  <th scope="col" className="num">Total horas</th>
                  <th scope="col" className="num">Ausencias (días)</th>
                  <th scope="col" className="num">No se pagan</th>
                </tr>
              </thead>
              <tbody>
                {people.map((p) => (
                  <tr key={p.key} className={selected?.key === p.key ? 'is-selected' : ''}>
                    <td>
                      <Link className="link" href={`${url({ mentor: p.key })}#detalle`}>{p.name}</Link>
                      {p.email && <div className="text-muted small">{p.email}</div>}
                    </td>
                    {manySedes && <td>{academyName(p.academyId)}</td>}
                    <td className="num">{p.paid}</td>
                    <td className="num">{p.unheldPaid}</td>
                    <td className="num">{p.extraHours ? number(p.extraHours) : '—'}</td>
                    <td className="num"><strong>{number(p.totalHours)}</strong></td>
                    <td className={`num${p.absenceDays ? ' text-danger' : ''}`}>{p.absenceDays ? number(p.absenceDays) : '—'}</td>
                    <td className="num">{p.notDue + p.notHeld}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {selected && (
        <section className="card" id="detalle" aria-labelledby="detalle-titulo">
          <h2 className="card-title" id="detalle-titulo">{selected.name}{manySedes ? ` · ${academyName(selected.academyId)}` : ''} <span className="count-badge">{selectedRows.length}</span></h2>
          <p className="card-subtitle">Lo mismo que ve el mentor en "Mis mentorías". Horas de España.</p>
          {selectedRows.length === 0 ? <p className="text-muted">Sin mentorías en este periodo; solo tiene ajustes.</p> : (
            <div className="table-wrap table-scroll">
              <table className="table">
                <thead>
                  <tr><th scope="col">Cuándo</th><th scope="col">Alumno</th><th scope="col">Tipo</th><th scope="col" className="num">Duración</th><th scope="col">Estado</th></tr>
                </thead>
                <tbody>
                  {selectedRows.map((row) => (
                    <tr key={row.key}>
                      <td className="capitalize">{formatDateTime(new Date(row.at).toISOString(), zone)}</td>
                      <td>{row.studentName}</td>
                      <td>{row.service?.name ?? 'Sin tipo'}</td>
                      <td className="num">{row.minutes === null ? '—' : `${row.minutes} min`}</td>
                      <td>
                        <span className={`status-badge ${STATUS_CLASS[row.status]}`}>{PAY_STATUS_LABEL[row.status]}</span>
                        {row.reason && <div className="text-muted small">{row.reason}</div>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      <section className="card" id="ajustes" aria-labelledby="ajustes-titulo">
        <h2 className="card-title" id="ajustes-titulo">Ajustes del periodo <span className="count-badge">{adjustments.length}</span></h2>
        <p className="card-subtitle">Horas extra que se pagan aparte (por ejemplo, corrección de proyectos) y ausencias de mentores para descontar. Cada ajuste dice qué sede lo paga o lo descuenta. El mentor los ve en su página.</p>
        {adjustments.length > 0 && (
          <div className="table-wrap table-scroll">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">Fecha</th><th scope="col">Mentor</th><th scope="col">Sede que paga</th><th scope="col">Tipo</th>
                  <th scope="col" className="num">Cantidad</th><th scope="col" className="num">Valor hora</th><th scope="col">Comentario</th><th scope="col"><span className="visually-hidden">Borrar</span></th>
                </tr>
              </thead>
              <tbody>
                {adjustments.map((adj) => (
                  <tr key={adj.id}>
                    <td>{formatDay(adj.occurred_on)}</td>
                    <td>{adj.mentor_name || adj.mentor_email}</td>
                    <td>{academyName(adj.academy_id)}</td>
                    <td><span className={`status-badge ${adj.kind === 'absence' ? 'status-bad' : 'status-ok'}`}>{ADJUSTMENT_KINDS[adj.kind]}</span></td>
                    <td className="num">{number(adj.quantity)} {adj.kind === 'absence' ? 'días' : 'h'}</td>
                    <td className="num">{adj.hourly_rate === null ? '—' : `${number(adj.hourly_rate)} ${adj.currency ?? ''}`}</td>
                    <td>{adj.comment}<div className="text-muted small">{adj.created_by_name || adj.created_by_email}</div></td>
                    <td className="num">
                      <form action={removeAdjustment}>
                        <input type="hidden" name="id" value={adj.id} />
                        <input type="hidden" name="tipo" value={base.tipo} /><input type="hidden" name="mes" value={base.mes} /><input type="hidden" name="sede" value={base.sede} />
                        <SubmitButton className="link-button link-danger" pendingLabel="Borrando…" aria-label={`Borrar el ajuste de ${adj.mentor_name || adj.mentor_email}`}>Borrar</SubmitButton>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {policy.ready && (
          <details className="edit-box" open={Boolean(query?.error)}>
            <summary className="btn-secondary">Cargar horas extra o una ausencia</summary>
            <form className="adjust-form" action={addAdjustment}>
              <input type="hidden" name="tipo" value={base.tipo} /><input type="hidden" name="mes" value={base.mes} /><input type="hidden" name="sede" value={base.sede} />
              <label className="field">
                <span className="field-label">Mentor</span>
                <select className="field-input" name="person" required defaultValue="">
                  <option value="" disabled>Elige al mentor</option>
                  {choices.map((p) => <option key={p.email} value={p.email}>{p.name}</option>)}
                </select>
              </label>
              <label className="field">
                <span className="field-label">Sede que lo paga</span>
                <select className="field-input" name="academyId" required defaultValue={scope.allowed.length === 1 ? String(scope.allowed[0]) : scope.value}>
                  {scope.allowed.length > 1 && <option value="" disabled>Elige la sede</option>}
                  {scope.allowed.map((id) => <option key={id} value={id}>{academyName(id)}</option>)}
                </select>
              </label>
              <label className="field">
                <span className="field-label">Tipo</span>
                <select className="field-input" name="kind" required defaultValue="extra_hours">
                  <option value="extra_hours">Horas extra (se pagan)</option>
                  <option value="absence">Ausencia (se descuenta)</option>
                </select>
              </label>
              <label className="field">
                <span className="field-label">Fecha</span>
                <input className="field-input" type="date" name="date" required defaultValue={defaultDate} />
              </label>
              <label className="field">
                <span className="field-label">Cantidad (horas, o días si es ausencia)</span>
                <input className="field-input" type="number" name="quantity" required min="0.25" step="0.25" max="200" />
              </label>
              <label className="field">
                <span className="field-label">Valor de la hora (solo horas extra)</span>
                <input className="field-input" type="number" name="hourlyRate" min="0" step="0.01" />
              </label>
              <label className="field">
                <span className="field-label">Moneda</span>
                <select className="field-input" name="currency" defaultValue={CURRENCIES[0]}>
                  {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>
              <label className="field field-wide">
                <span className="field-label">Comentario</span>
                <input className="field-input" name="comment" required maxLength={500} placeholder="Qué cubrió o qué día faltó" />
              </label>
              <div className="field-wide"><SubmitButton pendingLabel="Guardando…">Guardar ajuste</SubmitButton></div>
            </form>
          </details>
        )}
      </section>
    </>
  );
}
