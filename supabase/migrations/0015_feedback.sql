-- Parte 3 de la unificación: feedback de cada mentoría (y resultado de la mock) cargado desde la reserva.
-- Se guarda como nota del alumno, unida a la reserva.

alter table student_notes add column result text;          -- solo mock: approved | repeat

-- Un alumno que todavía no está en la tabla students igual puede recibir feedback: queda unido a la reserva.
alter table student_notes alter column student_id drop not null;
alter table student_notes add constraint student_notes_target check (student_id is not null or booking_id is not null);

-- Un solo feedback por reserva.
create unique index student_notes_feedback_idx on student_notes (booking_id)
  where kind in ('mentorship_feedback', 'mock_result');
