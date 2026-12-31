import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSeed } from '../../data/seed.ts';
import type { Competition, Db, Session } from '../types.ts';
import { notices } from './notices.ts';

const TODAY = '2026-03-20';

const session = (id: string, date: string, status: Session['status']): Session => ({
	...createSeed(TODAY).sessions[0],
	id,
	dayId: id,
	name: `Day ${id}`,
	date,
	status
});

const meet = (id: string, date: string, status: Competition['status']): Competition => ({
	...createSeed(TODAY).competitions[0],
	id,
	name: `Meet ${id}`,
	date,
	status
});

/** A log with nothing planned or logged, so that only what a test adds is noticed. */
const log = (parts: Partial<Db> = {}): Db => ({
	...createSeed(TODAY),
	programs: [],
	sessions: [],
	competitions: [],
	...parts
});

const news = (n: number) =>
	Array.from({ length: n }, (_, i) => ({
		text: `Sam finished day ${i}`,
		date: '2026-03-19',
		sessionId: `s${i}`,
		athleteId: 'a'
	}));

test('nothing to say', () => {
	assert.deepEqual(notices([], log(), TODAY), []);
});

test('news is dated, links to its workout and is cut off at ten', () => {
	const list = notices(news(12), log(), TODAY);
	assert.equal(list.length, 10);
	assert.match(list[0].text, /^Sam finished day 0, .*19/);
	assert.equal(list[0].href, '/sessions/s0');
	assert.equal(list[0].athleteId, 'a');
});

test('reminds of an open workout, missed ones and meets to come, after the news', () => {
	const list = notices(
		news(1),
		log({
			sessions: [
				session('open', TODAY, 'in_progress'),
				session('gone', '2026-03-10', 'skipped'),
				session('old', '2026-03-01', 'skipped')
			],
			competitions: [
				meet('past', '2026-03-01', 'upcoming'),
				meet('next', '2026-04-01', 'upcoming'),
				meet('done', '2026-04-02', 'completed')
			]
		}),
		TODAY
	);
	assert.deepEqual(
		list.slice(1).map((n) => n.href),
		['/sessions/open', '/analytics#consistency', '/competitions/next']
	);
	assert.equal(list[1].text, 'Day open is still in progress');
	assert.equal(list[2].text, '1 missed in the last two weeks');
});
