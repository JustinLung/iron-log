import { z } from 'zod';

/**
 * Keeps fields this version does not know, so that saving here does not drop what a newer version
 * wrote. The type stays that of the known fields.
 */
const keeping = <T extends z.ZodObject>(schema: T) => schema.loose() as unknown as T;
const id = z.string().min(1);
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a date');
const kg = z.number('Enter a weight').min(0, 'Enter 0 to 1000 kg').max(1000, 'Enter 0 to 1000 kg');
const rpe = z.number().min(1).max(10);
/** In metres per second. */
export const VELOCITY_RANGE = { min: 0.05, max: 3 };
const velocity = z.number().min(VELOCITY_RANGE.min).max(VELOCITY_RANGE.max);
// Links are rendered as hrefs, so only web addresses: a bare z.url() accepts javascript: too.
const link = z.union(
	[z.url({ protocol: /^https?$/ }).regex(/^https?:\/\//i), z.literal('')],
	'Enter a full https:// link'
);

export const liftSchema = z.enum(['squat', 'bench', 'deadlift']);
export const categorySchema = z.enum(['squat', 'bench', 'deadlift', 'accessory']);
export const setTypeSchema = z.enum(['warmup', 'top', 'backoff', 'amrap', 'technique', 'working']);

/** What a log keeps about an uploaded video. The file itself is stored apart, under the id. */
export const videoSchema = keeping(
	z.object({
		id,
		name: z.string(),
		size: z.number().int().min(0),
		addedAt: z.number()
	})
);

export const exerciseDefSchema = keeping(
	z.object({
		id,
		name: z.string().trim().min(2, 'Name needs at least 2 characters'),
		category: categorySchema,
		pattern: z.string().min(1, 'Add a movement pattern'),
		equipment: z.string().min(1, 'Add the equipment'),
		muscles: z.string().min(1, 'Add the primary muscle group'),
		description: z.string().default(''),
		videoUrl: link.default(''),
		/** An uploaded file, apart from the link. */
		video: videoSchema.optional(),
		custom: z.boolean().default(false)
	})
);

export const prescribedSetSchema = keeping(
	z.object({
		id,
		type: setTypeSchema,
		sets: z.number().int().min(1).max(20),
		reps: z.number().int().min(1).max(100),
		weight: kg.nullable(),
		percent: z.number().min(0).max(120).nullable(),
		rpe: rpe.nullable(),
		/** Target for the best rep, in m/s. */
		velocity: velocity.nullable().optional()
	})
);

export const programExerciseSchema = keeping(
	z.object({
		id,
		exerciseId: id,
		tempo: z.string().default(''),
		restSec: z.number().int().min(0).max(900),
		notes: z.string().default(''),
		sets: z.array(prescribedSetSchema)
	})
);

export const daySchema = keeping(
	z.object({
		id,
		name: z.string().trim().min(1, 'Name the session'),
		weekday: z.number().int().min(0).max(6),
		durationMin: z.number().int().min(10).max(300),
		exercises: z.array(programExerciseSchema)
	})
);

export const weekSchema = keeping(z.object({ id, days: z.array(daySchema) }));

export const blockSchema = keeping(
	z.object({
		id,
		name: z.string().trim().min(1, 'Name the block'),
		startDate: isoDate,
		objective: z.string().default(''),
		status: z.enum(['planned', 'active', 'completed']),
		weeks: z.array(weekSchema).min(1)
	})
);

/**
 * Rows from before the app showed blocks alone named a block "Block 1" and kept what it was for on
 * the program. The block takes those over, once: from then on the row is marked and left alone.
 */
function adoptRowName<
	T extends {
		name: string;
		description: string;
		namesBlocks?: boolean;
		blocks: { name: string; objective: string }[];
	}
>(program: T): T {
	if (program.namesBlocks) return program;
	const several = program.blocks.length > 1;
	return {
		...program,
		namesBlocks: true,
		blocks: program.blocks.map((block) => ({
			...block,
			name: /^Block \d+$/.test(block.name)
				? several
					? `${program.name}, ${block.name.toLowerCase()}`
					: program.name
				: block.name,
			objective: block.objective || program.description
		}))
	};
}

const programRowSchema = keeping(
	z.object({
		id,
		name: z.string().trim().min(2, 'Name the program'),
		description: z.string().default(''),
		startDate: isoDate,
		archived: z.boolean(),
		/** Days planned before this still count as missed. Absent on programs archived earlier. */
		archivedAt: isoDate.optional(),
		/** The blocks carry their own names. Absent on rows that still need `adoptRowName`. */
		namesBlocks: z.boolean().optional(),
		blocks: z.array(blockSchema)
	})
);

export const programSchema = programRowSchema.transform(adoptRowName);

export const loggedSetSchema = keeping(
	z.object({
		id,
		type: setTypeSchema,
		targetReps: z.number().int(),
		targetWeight: kg.nullable(),
		targetRpe: rpe.nullable(),
		targetVelocity: velocity.nullable().optional(),
		weight: kg.nullable(),
		reps: z.number().int().min(0).max(100).nullable(),
		rpe: rpe.nullable(),
		// Mean concentric velocity of the best rep, in m/s. Absent unless the athlete entered one.
		velocity: velocity.nullable().optional(),
		// Added during the workout rather than planned, so it can be removed again.
		extra: z.boolean().optional(),
		lastVelocity: velocity.nullable().optional(),
		status: z.enum(['pending', 'done', 'skipped']),
		// Skipped because the athlete swapped the exercise, not the set.
		swapped: z.boolean().optional(),
		video: videoSchema.optional()
	})
);

export const loggedExerciseSchema = keeping(
	z.object({
		id,
		exerciseId: id,
		restSec: z.number().int(),
		tempo: z.string(),
		coachNotes: z.string(),
		notes: z.string(),
		// Added by the athlete during the workout, so it is not in the program.
		added: z.boolean().optional(),
		// The id of the logged exercise this one was swapped in for.
		replaces: id.optional(),
		sets: z.array(loggedSetSchema)
	})
);

export const FEELINGS = ['physical', 'mental', 'fuel', 'sleep'] as const;
const feelingSchema = z.enum(['bad', 'ok', 'good']);

export const sessionSchema = keeping(
	z.object({
		id,
		dayId: id.nullable(),
		name: z.string(),
		week: z.string(),
		date: isoDate,
		status: z.enum(['in_progress', 'completed', 'skipped']),
		startedAt: z.number().nullable(),
		durationMin: z.number().min(0),
		notes: z.string(),
		// The check-in before training. Optional, so that sessions saved without one still load.
		feeling: z.partialRecord(z.enum(FEELINGS), feelingSchema).optional(),
		bodyweight: z.number().min(30).max(250).nullable().optional(),
		exercises: z.array(loggedExerciseSchema)
	})
);

export const recordSchema = keeping(
	z.object({
		id,
		exerciseId: id,
		kind: z.enum(['competition', 'gym', 'rep', 'volume']),
		weight: kg.positive('Enter the weight'),
		reps: z
			.number()
			.int('Enter a whole number')
			.min(1, 'Enter 1 to 100 reps')
			.max(100, 'Enter 1 to 100 reps'),
		date: isoDate,
		videoUrl: link,
		video: videoSchema.optional()
	})
);

export const attemptSchema = keeping(
	z.object({
		weight: kg.nullable(),
		result: z.enum(['pending', 'good', 'missed'])
	})
);
const attempts = z.tuple([attemptSchema, attemptSchema, attemptSchema]);

export const competitionSchema = keeping(
	z.object({
		id,
		name: z.string().trim().min(2, 'Name the competition'),
		date: isoDate,
		federation: z.string().min(1, 'Add the federation'),
		weightClass: z.string().min(1, 'Choose the weight class'),
		bodyweight: z.number().min(30, 'Enter 30 to 250 kg').max(250, 'Enter 30 to 250 kg'),
		location: z.string().min(1, 'Add the location'),
		status: z.enum(['upcoming', 'completed', 'withdrawn']),
		attempts: z.object({ squat: attempts, bench: attempts, deadlift: attempts })
	})
);

/** What either side says about a set's video. */
export const commentSchema = keeping(
	z.object({
		id,
		videoId: id,
		author: z.enum(['coach', 'athlete']),
		text: z.string().trim().min(1, 'Write a comment').max(2000, 'Keep it under 2000 characters'),
		createdAt: z.number()
	})
);

export const athleteSchema = z.object({
	name: z.string().trim().min(2, 'Enter your name'),
	sex: z.enum(['male', 'female']),
	weightClass: z.string().min(1, 'Choose the weight class'),
	bodyweight: z.number().min(30, 'Enter 30 to 250 kg').max(250, 'Enter 30 to 250 kg'),
	trainingMax: z.object({ squat: kg, bench: kg, deadlift: kg })
});

export const settingsSchema = z.object({
	/** In the athlete's unit. */
	roundTo: z.number().min(0.5).max(5),
	/** What weights are shown and typed in. The log itself is always in kg. */
	unit: z.enum(['kg', 'lb']).default('kg'),
	restTimerSound: z.boolean()
});

export const dbSchema = z.object({
	version: z.literal(1),
	athlete: athleteSchema,
	settings: settingsSchema,
	/** Set by the coach: whether the athlete logs bar velocity. */
	velocityTracking: z.boolean().default(false),
	// A bad link in saved data is dropped, so it cannot make the whole log unreadable.
	exercises: z.array(exerciseDefSchema.extend({ videoUrl: link.catch('') })),
	programs: z.array(programSchema),
	sessions: z.array(sessionSchema),
	records: z.array(recordSchema.extend({ videoUrl: link.catch('') })),
	competitions: z.array(competitionSchema),
	// Absent from logs saved before there were comments.
	comments: z.array(commentSchema).default([])
});

export type Lift = z.infer<typeof liftSchema>;
export type Category = z.infer<typeof categorySchema>;
export type SetType = z.infer<typeof setTypeSchema>;
export type ExerciseDef = z.infer<typeof exerciseDefSchema>;
export type PrescribedSet = z.infer<typeof prescribedSetSchema>;
export type ProgramExercise = z.infer<typeof programExerciseSchema>;
export type Day = z.infer<typeof daySchema>;
export type Week = z.infer<typeof weekSchema>;
export type Block = z.infer<typeof blockSchema>;
export type Program = z.infer<typeof programSchema>;
export type SetVideo = z.infer<typeof videoSchema>;
export type LoggedSet = z.infer<typeof loggedSetSchema>;
export type LoggedExercise = z.infer<typeof loggedExerciseSchema>;
export type Session = z.infer<typeof sessionSchema>;
export type PersonalRecord = z.infer<typeof recordSchema>;
export type Attempt = z.infer<typeof attemptSchema>;
export type Competition = z.infer<typeof competitionSchema>;
export type VideoComment = z.infer<typeof commentSchema>;
export type Unit = z.infer<typeof settingsSchema>['unit'];
export type Athlete = z.infer<typeof athleteSchema>;
export type Db = z.infer<typeof dbSchema>;

export const LIFTS: Lift[] = ['squat', 'bench', 'deadlift'];
export const LIFT_LABEL: Record<Lift, string> = {
	squat: 'Squat',
	bench: 'Bench press',
	deadlift: 'Deadlift'
};
/** One colour per lift, shared by the charts and stat cards. */
export const LIFT_TONE = { squat: 'accent', bench: 'bench', deadlift: 'ink' } as const;
/** Only these variations count toward a lift's estimated 1RM. */
export const COMPETITION_ID: Record<Lift, string> = {
	squat: 'comp-squat',
	bench: 'comp-bench',
	deadlift: 'comp-deadlift'
};
export const SET_TYPE_LABEL: Record<SetType, string> = {
	warmup: 'Warm-up',
	top: 'Top set',
	backoff: 'Backoff',
	amrap: 'AMRAP',
	technique: 'Technique',
	working: 'Working'
};
export const WEEKDAYS = [
	'Monday',
	'Tuesday',
	'Wednesday',
	'Thursday',
	'Friday',
	'Saturday',
	'Sunday'
];
