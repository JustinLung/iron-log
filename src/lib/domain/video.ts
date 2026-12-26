import type { Db, Session } from './types.ts';

/** The same limits as the training-videos bucket in supabase/migrations. */
export const VIDEO_TYPES = ['video/mp4', 'video/quicktime', 'video/webm'];
export const MAX_VIDEO_BYTES = 200 * 1024 * 1024;

/** Why a file cannot be uploaded, or an empty string when it can. */
export function videoProblem(file: { type: string; size: number }): string {
	if (!VIDEO_TYPES.includes(file.type)) return 'Choose an MP4, MOV or WebM video.';
	if (!file.size) return 'That file is empty.';
	if (file.size > MAX_VIDEO_BYTES) return 'That video is over 200 MB. Trim it or record at 1080p.';
	return '';
}

export const sessionVideoIds = (session: Session): string[] =>
	session.exercises.flatMap((e) => e.sets.flatMap((s) => (s.video ? [s.video.id] : [])));

export const logVideoIds = (log: Db): string[] => log.sessions.flatMap(sessionVideoIds);
