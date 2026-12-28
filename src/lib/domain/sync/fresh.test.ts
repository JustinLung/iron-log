import { test } from 'node:test';
import assert from 'node:assert/strict';
import { answerOrKept } from './fresh.ts';

const kept = async () => 'kept';
const nothing = async () => undefined;
const after = (ms: number) => new Promise<string>((resolve) => setTimeout(resolve, ms, 'server'));
const unreachable = () => Promise.reject<string>(new Error('unreachable'));

test('a prompt answer is used, so that a new release shows', async () => {
	assert.equal(await answerOrKept(after(0), kept, 1000), 'server');
});

test('a slow or missing answer gives way to the kept copy', async () => {
	assert.equal(await answerOrKept(after(50), kept, 5), 'kept');
	assert.equal(await answerOrKept(unreachable(), kept, 1000), 'kept');
});

test('with nothing kept, a slow answer is waited for and a failure is passed on', async () => {
	assert.equal(await answerOrKept(after(20), nothing, 5), 'server');
	await assert.rejects(answerOrKept(unreachable(), nothing, 1000), /unreachable/);
});

test('an answer that fails after the kept copy was used is not left unhandled', async () => {
	const late = new Promise<string>((_, reject) => setTimeout(reject, 20, new Error('late')));
	assert.equal(await answerOrKept(late, kept, 5), 'kept');
	await new Promise((resolve) => setTimeout(resolve, 40));
});
