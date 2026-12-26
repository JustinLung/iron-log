import { test } from 'node:test';
import assert from 'node:assert/strict';
import { coachNews, newsKey, signature } from './news.ts';
import { createSeed } from '../data/seed.ts';

test('a session is news until opened, and again when the athlete adds to it', () => {
	const log = createSeed('2026-12-26');
	const session = log.sessions.filter((s) => s.status === 'completed').at(-1)!;
	session.date = '2026-12-26';
	session.notes = '';
	for (const e of session.exercises) e.notes = '';
	log.sessions = [session];
	const athletes = [{ id: 'a', log }];
	const seen: Record<string, string> = {};
	const news = () => coachNews(athletes, seen, '2026-12-26');

	assert.equal(news().length, 1);
	assert.match(news()[0].text, new RegExp(`finished ${session.name}$`));
	seen[newsKey('a', session.id)] = signature(session);
	assert.deepEqual(news(), []);
	session.notes = 'Knee felt off';
	assert.match(news()[0].text, /with a note$/);
	assert.deepEqual(coachNews(athletes, {}, '2027-02-01'), []);
});
