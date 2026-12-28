import { createSampleWorkspace } from '../../data/seed.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { athleteNews, coachNews, replyKey, replySignature, newsKey, signature } from './news.ts';
import { createSeed } from '../../data/seed.ts';

const comment = (author: 'coach' | 'athlete', createdAt: number) => ({
	id: `c${createdAt}`,
	videoId: 'v',
	author,
	text: 'x',
	createdAt
});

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

test('comments are news to the other side until opened, and deleting one is not', () => {
	const [{ id, log }] = createSampleWorkspace('2026-12-26').athletes;
	const session = log.sessions.toSorted((a, b) => b.date.localeCompare(a.date))[0];
	session.exercises[0].sets[0].video = { id: 'v', name: 'a.mp4', size: 1, addedAt: 0 };
	log.comments = [comment('coach', 1), comment('coach', 2)];
	const read = { [replyKey(id, session.id)]: replySignature(session, log.comments) };
	assert.equal(athleteNews(id, log, {}).length, 1);
	assert.equal(athleteNews(id, log, read).length, 0);
	log.comments.pop();
	assert.equal(athleteNews(id, log, read).length, 0);

	log.comments = [comment('athlete', 5), comment('athlete', 6)];
	const key = newsKey(id, session.id);
	const opened = { [key]: signature(session, log.comments) };
	assert.ok(coachNews([{ id, log }], {}, '2026-12-26').some((n) => n.sessionId === session.id));
	const about = (seen: Record<string, string>) =>
		coachNews([{ id, log }], seen, '2026-12-26').some((n) => n.sessionId === session.id);
	assert.equal(about(opened), false);
	log.comments.pop();
	assert.equal(about(opened), false);
	log.comments.push(comment('athlete', 9));
	assert.equal(about(opened), true);
});

test('marking everything as its news says clears it all', () => {
	const { athletes } = createSampleWorkspace('2026-12-26');
	const mark = (items: { key: string; signature: string }[]) =>
		Object.fromEntries(items.map((item) => [item.key, item.signature]));
	const news = coachNews(athletes, {}, '2026-12-26');
	assert.ok(news.length > 10);
	assert.deepEqual(coachNews(athletes, mark(news), '2026-12-26'), []);

	const [{ id, log }] = athletes;
	const session = log.sessions.at(-1)!;
	session.exercises[0].sets[0].video = { id: 'v', name: 'a.mp4', size: 1, addedAt: 0 };
	log.comments = [comment('coach', 5)];
	const replies = athleteNews(id, log, {});
	assert.equal(replies.length, 1);
	assert.deepEqual(athleteNews(id, log, mark(replies)), []);
});
