import { test } from 'node:test';
import assert from 'node:assert/strict';
import { meetingUrl, googleCalendarUrl } from '../src/domain/calendarLinks.js';

test('arma el link del meet con el slug del mentor y el servicio', () => {
  assert.equal(meetingUrl('https://s.4geeks.com/mentor/meet/{slug}', { slug: 'ana-perez' }), 'https://s.4geeks.com/mentor/meet/ana-perez');
  assert.equal(
    meetingUrl('https://x.test/meet/{slug}/service/{service}', { slug: 'ana', serviceSlug: 'geekcare' }),
    'https://x.test/meet/ana/service/geekcare',
  );
});

test('arma el link de Google Calendar con fechas en UTC', () => {
  const url = new URL(googleCalendarUrl({
    title: 'Mentoría GeekCARE', startsAt: '2026-11-16T09:00:00Z', endsAt: '2026-11-16T09:15:00Z',
    details: 'Tema: repaso', location: 'https://4geeks.com/mentor/meet/ana',
  }));
  assert.equal(url.searchParams.get('action'), 'TEMPLATE');
  assert.equal(url.searchParams.get('dates'), '20261116T090000Z/20261116T091500Z');
  assert.equal(url.searchParams.get('location'), 'https://4geeks.com/mentor/meet/ana');
});

import { outlookCalendarUrl, icsContent } from '../src/domain/calendarLinks.js';

test('arma el link de Outlook personal y de Microsoft 365', () => {
  const event = { title: 'Mentoría', startsAt: '2026-11-16T09:00:00Z', endsAt: '2026-11-16T09:15:00Z' };
  const live = new URL(outlookCalendarUrl(event));
  assert.equal(live.host, 'outlook.live.com');
  assert.equal(live.searchParams.get('startdt'), '2026-11-16T09:00:00.000Z');
  assert.equal(new URL(outlookCalendarUrl({ ...event, kind: 'office' })).host, 'outlook.office.com');
});

test('el .ics trae el evento, escapa el texto y avisa 30 minutos antes', () => {
  const ics = icsContent({
    uid: 'b1', title: 'Mentoría, GeekCARE', startsAt: '2026-11-16T09:00:00Z', endsAt: '2026-11-16T09:15:00Z',
    details: 'Tema: una cosa; otra', location: 'https://s.4geeks.com/mentor/meet/ana', now: '2026-11-14T10:00:00Z',
  });
  assert.match(ics, /DTSTART:20261116T090000Z\r\n/);
  assert.match(ics, /SUMMARY:Mentoría\\, GeekCARE/);
  assert.match(ics, /DESCRIPTION:Tema: una cosa\\; otra/);
  assert.match(ics, /TRIGGER:-PT30M/);
});
