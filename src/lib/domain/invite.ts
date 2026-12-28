/** A coach's invite link: the app's address with the coach's secret token. */
import { z } from 'zod';

export const inviteLink = (origin: string, token: string) => `${origin}/?invite=${token}`;

/** The token of the invite link in a query string, as it arrived. */
export const inviteIn = (search: string) => new URLSearchParams(search).get('invite') || null;

/** A link that was cut off or changed on the way does not need asking the database about. */
export const isInvite = (token: string) => z.uuid().safeParse(token).success;
