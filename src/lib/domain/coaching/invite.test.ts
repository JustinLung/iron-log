import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inviteIn, inviteLink, isInvite } from './invite.ts';

const TOKEN = '3f2b8c1e-9d4a-4e6f-8a2b-1c5d7e9f0a3b';

test('a link gives back its token', () => {
	const link = new URL(inviteLink('https://app.test', TOKEN));
	assert.equal(inviteIn(link.search), TOKEN);
	assert.equal(isInvite(TOKEN), true);
});

test('no link, and a damaged one', () => {
	assert.equal(inviteIn(''), null);
	assert.equal(inviteIn('?invite='), null);
	assert.equal(isInvite(TOKEN.slice(0, -4)), false);
});
