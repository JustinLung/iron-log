import type { Db, LoggedSet, Session } from '../types.ts';

/** The same limits as the training-videos bucket in supabase/migrations. */
export const VIDEO_TYPES = ['video/mp4', 'video/quicktime', 'video/webm'];
export const MAX_VIDEO_BYTES = 200 * 1024 * 1024;

/** The largest file Supabase takes on its free plan, whatever the bucket allows. */
export const FREE_PLAN_BYTES = 50 * 1024 * 1024;

const MAX_BITRATE = 2_500_000;
const MIN_BITRATE = 400_000;
/** Room left under the limit for sound and the container. */
const TARGET_BITS = 45 * 1024 * 1024 * 8;
const AUDIO_BITRATE = 128_000;

/** Bits a second for the picture, so that a clip of this length lands under the free plan's limit. */
export const shrunkBitrate = (seconds: number) =>
	Math.round(
		Math.min(MAX_BITRATE, Math.max(MIN_BITRATE, TARGET_BITS / Math.max(1, seconds) - AUDIO_BITRATE))
	);

/** Why a file cannot be uploaded, or an empty string when it can. */
export function videoProblem(file: { type: string; size: number }): string {
	if (!VIDEO_TYPES.includes(file.type)) return 'Choose an MP4, MOV or WebM video.';
	if (!file.size) return 'That file is empty.';
	if (file.size > MAX_VIDEO_BYTES) return 'That video is over 200 MB. Trim it or record at 1080p.';
	return '';
}

export const setVideoIds = (sets: LoggedSet[]): string[] =>
	sets.flatMap((s) => (s.video ? [s.video.id] : []));

export const sessionVideoIds = (session: Session): string[] =>
	session.exercises.flatMap((e) => setVideoIds(e.sets));

export const logVideoIds = (log: Db): string[] => [
	...log.sessions.flatMap(sessionVideoIds),
	...[...log.records, ...log.exercises].flatMap((item) => (item.video ? [item.video.id] : []))
];

/** ", 2 videos" to follow a session's other details, or nothing without videos. */
export function videoSuffix(session: Session | undefined): string {
	const count = session ? sessionVideoIds(session).length : 0;
	return count ? `, ${count} ${count === 1 ? 'video' : 'videos'}` : '';
}
