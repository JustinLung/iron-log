import { addDays, weekStart } from '../domain/date.ts';
import { bestAttempt, e1rm, roundTo, weekLabel } from '../domain/training/calc.ts';
import { toLogged } from '../domain/training/log.ts';
import { COMPETITION_ID, LIFTS } from '../domain/types.ts';
import type { Workspace } from '../domain/workspace.ts';
import type {
	Attempt,
	Block,
	Competition,
	Db,
	Program,
	ProgramExercise,
	Session,
	SetType
} from '../domain/types.ts';
import { exerciseLibrary } from './exercises.ts';

/** Deterministic noise, so the sample athlete is the same on every load. */
function random(seed: number) {
	return () => {
		seed = (seed * 16807) % 2147483647;
		return seed / 2147483647;
	};
}

type SetSpec = [SetType, number, number, number, number | null]; // type, sets, reps, fraction of max, rpe
type ExSpec = [string, number, SetSpec[], string?];

/** Max the sample athlete trains from in week `progress` (0 = a year ago, 1 = now). */
const maxAt = (exerciseId: string, progress: number) => {
	const [from, to] = (
		{
			squat: [178, 200],
			bench: [131, 147],
			deadlift: [208, 233]
		} as const
	)[
		exerciseId.includes('squat') ? 'squat' : /bench|larsen/.test(exerciseId) ? 'bench' : 'deadlift'
	];
	return from + (to - from) * progress;
};

const ACCESSORY_LOAD: Record<string, number> = {
	ohp: 62.5,
	'barbell-row': 90,
	'lat-pulldown': 75,
	'leg-press': 180,
	'leg-curl': 55,
	'tricep-pushdown': 35,
	'db-curl': 16,
	plank: 20
};

/** Week-in-block wave: load climbs, the last week of a block deloads. */
function dayTemplates(week: number, weeks: number): [string, number, number, ExSpec[]][] {
	const deload = week === weeks - 1;
	const bump = deload ? -0.08 : week * 0.012;
	const main = (reps: number, fraction: number, rpe: number): SetSpec[] => [
		['warmup', 2, 3, fraction * 0.72 + bump, null],
		['top', 1, reps, fraction + bump, rpe],
		['backoff', 3, reps, fraction * 0.9 + bump, rpe - 1]
	];
	const volume = (sets: number, reps: number, fraction: number, rpe: number): SetSpec[] => [
		['working', sets, reps, fraction + bump, rpe]
	];
	const acc = (id: string, reps: number): ExSpec => [id, 90, [['working', 3, reps, 0, 8]]];

	return [
		[
			'Secondary squat and bench',
			0,
			80,
			[
				['pause-squat', 180, volume(3, 4, 0.72, 7)],
				['larsen-press', 180, volume(4, 6, 0.7, 7)],
				acc('lat-pulldown', 10),
				acc('tricep-pushdown', 12)
			]
		],
		[
			'Secondary deadlift and upper body',
			1,
			75,
			[
				['tempo-deadlift', 210, volume(3, 4, 0.7, 7), '3-1-0'],
				['close-grip-bench', 150, volume(3, 6, 0.72, 7.5)],
				acc('barbell-row', 8),
				acc('db-curl', 12)
			]
		],
		[
			'Primary squat and lower body',
			3,
			90,
			[
				['comp-squat', 240, main(deload ? 3 : 5, 0.8, 7.5), '3-0-1'],
				['rdl', 150, volume(3, 6, 0.55, 7)],
				acc('leg-press', 10),
				acc('leg-curl', 12)
			]
		],
		[
			'Primary deadlift and bench',
			5,
			105,
			[
				['comp-deadlift', 270, main(deload ? 2 : 3, 0.855, 8)],
				['comp-bench', 240, main(deload ? 3 : 4, 0.82, 8), '2-1-1'],
				acc('ohp', 6),
				acc('plank', 30)
			]
		]
	];
}

function buildBlock(
	id: string,
	name: string,
	objective: string,
	startDate: string,
	weeks: number,
	status: Block['status'],
	progress: (week: number) => number
): Block {
	return {
		id,
		name,
		objective,
		startDate,
		status,
		weeks: Array.from({ length: weeks }, (_, w) => ({
			id: `${id}-w${w}`,
			days: dayTemplates(w, weeks).map(([dayName, weekday, durationMin, specs], d) => ({
				id: `${id}-w${w}-d${d}`,
				name: dayName,
				weekday,
				durationMin,
				exercises: specs.map(([exerciseId, restSec, sets, tempo], x): ProgramExercise => ({
					id: `${id}-w${w}-d${d}-e${x}`,
					exerciseId,
					tempo: tempo ?? '',
					restSec,
					notes: exerciseId.startsWith('comp-') ? 'Hold every command as on the platform.' : '',
					sets: sets.map(([type, count, reps, fraction, rpe], s) => ({
						id: `${id}-w${w}-d${d}-e${x}-s${s}`,
						type,
						sets: count,
						reps,
						weight: fraction
							? roundTo(maxAt(exerciseId, progress(w)) * fraction, 2.5)
							: (ACCESSORY_LOAD[exerciseId] ?? 20),
						percent: null,
						rpe
					}))
				}))
			}))
		}))
	};
}

function logHistory(programs: Program[], todayIso: string): Session[] {
	const rand = random(42);
	const sessions: Session[] = [];
	for (const program of programs) {
		for (const block of program.blocks) {
			block.weeks.forEach((week, w) => {
				for (const day of week.days) {
					const date = addDays(block.startDate, w * 7 + day.weekday);
					if (date >= todayIso) continue;
					if (rand() < 0.055) continue; // a missed session
					const exercises = toLogged(day, (set) => set.weight);
					for (const ex of exercises) {
						for (const set of ex.sets) {
							set.status = 'done';
							set.weight = set.targetWeight;
							set.reps = set.targetReps;
							if (set.targetRpe !== null) {
								const drift = roundTo((rand() - 0.45) * 1.4, 0.5);
								set.rpe = Math.min(10, Math.max(5, set.targetRpe + drift));
							}
						}
					}
					sessions.push({
						id: `session-${day.id}`,
						dayId: day.id,
						name: day.name,
						week: weekLabel(block, w),
						date,
						status: 'completed',
						startedAt: null,
						durationMin: day.durationMin + Math.round((rand() - 0.5) * 16),
						notes: '',
						exercises
					});
				}
			});
		}
	}
	return sessions;
}

const attempt = (weight: number, result: Attempt['result'] = 'good'): Attempt => ({
	weight,
	result
});
const openAttempts = (a: number, b: number, c: number): [Attempt, Attempt, Attempt] => [
	attempt(a, 'pending'),
	attempt(b, 'pending'),
	attempt(c, 'pending')
];

function sampleCompetitions(todayIso: string): Competition[] {
	const meet = (
		id: string,
		name: string,
		offset: number,
		bodyweight: number,
		location: string,
		attempts: Competition['attempts'],
		status: Competition['status'] = 'completed'
	): Competition => ({
		id,
		name,
		date: addDays(todayIso, offset),
		federation: 'IPF',
		weightClass: '83 kg',
		bodyweight,
		location,
		status,
		attempts
	});
	return [
		meet('meet-1', 'Utrecht Open', -330, 81.4, 'Utrecht', {
			squat: [attempt(162.5), attempt(172.5), attempt(177.5, 'missed')],
			bench: [attempt(117.5), attempt(125), attempt(130)],
			deadlift: [attempt(195), attempt(207.5), attempt(212.5, 'missed')]
		}),
		meet('meet-2', 'Rotterdam Classic', -200, 82.1, 'Rotterdam', {
			squat: [attempt(170), attempt(180), attempt(185)],
			bench: [attempt(125), attempt(132.5), attempt(135)],
			deadlift: [attempt(202.5), attempt(212.5), attempt(217.5, 'missed')]
		}),
		meet('meet-3', 'Dutch Nationals', -88, 82.5, 'Eindhoven', {
			squat: [attempt(175), attempt(185), attempt(190)],
			bench: [attempt(130), attempt(137.5), attempt(140)],
			deadlift: [attempt(210), attempt(222.5), attempt(227.5, 'missed')]
		}),
		meet(
			'meet-4',
			'Amsterdam Spring Meet',
			84,
			82.5,
			'Amsterdam',
			{
				squat: openAttempts(180, 192.5, 197.5),
				bench: openAttempts(132.5, 142.5, 145),
				deadlift: openAttempts(215, 227.5, 232.5)
			},
			'upcoming'
		)
	];
}

export function createSeed(todayIso: string): Db {
	const monday = weekStart(todayIso);
	// The active block is in week 3 of 6; earlier blocks run back from it without gaps.
	const current = addDays(monday, -14);
	const span = 52;
	const progressAt = (blockStartWeeksAgo: number) => (w: number) =>
		Math.min(1, Math.max(0, (span - blockStartWeeksAgo + w) / span));

	const block = (
		id: string,
		name: string,
		objective: string,
		weeksBeforeCurrent: number,
		status: Block['status']
	) =>
		buildBlock(
			id,
			name,
			objective,
			addDays(current, -weeksBeforeCurrent * 7),
			6,
			status,
			progressAt(weeksBeforeCurrent + 2)
		);

	const programs: Program[] = [
		{
			id: 'prog-meet',
			name: 'Spring meet preparation',
			description: 'Four days a week, building to the Amsterdam Spring Meet.',
			startDate: addDays(current, -12 * 7),
			archived: false,
			namesBlocks: true,
			blocks: [
				block(
					'accum',
					'Accumulation',
					'Add work capacity and clean up technique.',
					12,
					'completed'
				),
				block(
					'strength',
					'Strength',
					'Heavier triples and fives on the competition lifts.',
					6,
					'completed'
				),
				block('intens', 'Intensification', 'Raise top set intensity, hold volume.', 0, 'active')
			]
		},
		{
			id: 'prog-base',
			name: 'Off-season base',
			description: 'Volume work between meets.',
			startDate: addDays(current, -48 * 7),
			archived: true,
			namesBlocks: true,
			blocks: [48, 42, 36, 30, 24, 18].map((ago, i) =>
				block(`base-${i}`, `Base ${i + 1}`, 'Hypertrophy and general strength.', ago, 'completed')
			)
		}
	];

	const sessions = logHistory(programs, todayIso);
	const competitions = sampleCompetitions(todayIso);

	const records: Db['records'] = [];
	for (const meet of competitions.filter((c) => c.status === 'completed')) {
		for (const lift of LIFTS) {
			records.push({
				id: `rec-${meet.id}-${lift}`,
				exerciseId: COMPETITION_ID[lift],
				kind: 'competition',
				weight: bestAttempt(meet, lift),
				reps: 1,
				date: meet.date,
				videoUrl: ''
			});
		}
	}
	// Gym, rep and volume records are read off the log, so they agree with it.
	for (const lift of LIFTS) {
		let heaviest = 0;
		let bestRep = 0;
		let bestVolume = 0;
		for (const session of sessions) {
			for (const ex of session.exercises.filter((e) => e.exerciseId === COMPETITION_ID[lift])) {
				for (const set of ex.sets) {
					const weight = set.weight ?? 0;
					const reps = set.reps ?? 0;
					const push = (kind: 'gym' | 'rep' | 'volume') =>
						records.push({
							id: `rec-${kind}-${set.id}`,
							exerciseId: ex.exerciseId,
							kind,
							weight,
							reps,
							date: session.date,
							videoUrl: ''
						});
					if (weight > heaviest) {
						heaviest = weight;
						push('gym');
					}
					if (reps >= 3 && e1rm(weight, reps) > bestRep + 4) {
						bestRep = e1rm(weight, reps);
						push('rep');
					}
					if (weight * reps > bestVolume * 1.04) {
						bestVolume = weight * reps;
						push('volume');
					}
				}
			}
		}
	}

	return {
		version: 1,
		athlete: {
			name: 'Sam de Vries',
			sex: 'male',
			weightClass: '83 kg',
			bodyweight: 82.5,
			trainingMax: { squat: 195, bench: 142.5, deadlift: 227.5 }
		},
		settings: { roundTo: 2.5, unit: 'kg', restTimerSound: true },
		velocityTracking: false,
		exercises: exerciseLibrary,
		programs,
		sessions,
		records,
		competitions,
		comments: []
	};
}

const LOADS = new Set(['weight', 'targetWeight', 'squat', 'bench', 'deadlift']);

/** A copy of the sample log with another lifter's details and lighter loads. */
function variant(
	todayIso: string,
	factor: number,
	athlete: Omit<Db['athlete'], 'trainingMax'>
): Db {
	const db: Db = JSON.parse(JSON.stringify(createSeed(todayIso)), (key, value) =>
		LOADS.has(key) && typeof value === 'number' ? roundTo(value * factor, 2.5) : value
	);
	db.athlete = { ...athlete, trainingMax: db.athlete.trainingMax };
	for (const meet of db.competitions) {
		meet.weightClass = athlete.weightClass;
		meet.bodyweight = athlete.bodyweight;
	}
	return db;
}

export function createSampleWorkspace(todayIso: string): Workspace {
	return {
		version: 2,
		role: 'coach',
		activeId: 'sam',
		athletes: [
			{ id: 'sam', log: createSeed(todayIso) },
			{
				id: 'noor',
				log: variant(todayIso, 0.62, {
					name: 'Noor Bakker',
					sex: 'female',
					weightClass: '63 kg',
					bodyweight: 62.1
				})
			},
			{
				id: 'daan',
				log: variant(todayIso, 1.12, {
					name: 'Daan Visser',
					sex: 'male',
					weightClass: '105 kg',
					bodyweight: 102.4
				})
			}
		]
	};
}
