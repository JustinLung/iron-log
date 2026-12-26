import { z } from 'zod';
import { dbSchema } from './types.ts';
import type { Athlete, Db, ExerciseDef, Unit } from './types.ts';
import { DEFAULT_STEP } from './units.ts';

export const roleSchema = z.enum(['coach', 'athlete']);

/** Everything stored in the browser: one training log per athlete. */
export const workspaceSchema = z.object({
	version: z.literal(2),
	/** Which side of the app is shown. A preview switch until there is a sign-in. */
	role: roleSchema,
	activeId: z.string(),
	athletes: z.array(z.object({ id: z.string().min(1), log: dbSchema })).min(1)
});

export type Role = z.infer<typeof roleSchema>;
export type Workspace = z.infer<typeof workspaceSchema>;

/** Reads saved data. A single log from before coaching becomes the first athlete. */
export function parseWorkspace(raw: unknown, newId: () => string): Workspace {
	const single = dbSchema.safeParse(raw);
	if (single.success) {
		const id = newId();
		return { version: 2, role: 'coach', activeId: id, athletes: [{ id, log: single.data }] };
	}
	const workspace = workspaceSchema.parse(raw);
	if (!workspace.athletes.some((a) => a.id === workspace.activeId)) {
		workspace.activeId = workspace.athletes[0].id;
	}
	return workspace;
}

export const startingSettings = (unit: Unit): Db['settings'] => ({
	roundTo: DEFAULT_STEP[unit],
	unit,
	restTimerSound: true
});

export const emptyLog = (athlete: Athlete, exercises: ExerciseDef[]): Db => ({
	version: 1,
	athlete,
	settings: startingSettings('kg'),
	velocityTracking: false,
	exercises: exercises.map((e) => ({ ...e })),
	programs: [],
	sessions: [],
	records: [],
	competitions: [],
	comments: []
});
