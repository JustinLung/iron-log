import type { Category, ExerciseDef } from '../domain/types.ts';

type Row = [string, string, Category, string, string, string, string];

const rows: Row[] = [
	[
		'comp-squat',
		'Competition squat',
		'squat',
		'Squat',
		'Barbell',
		'Quads',
		'Low bar, to depth, in meet commands.'
	],
	[
		'pause-squat',
		'Pause squat',
		'squat',
		'Squat',
		'Barbell',
		'Quads',
		'Two second dead stop in the hole.'
	],
	[
		'tempo-squat',
		'Tempo squat',
		'squat',
		'Squat',
		'Barbell',
		'Quads',
		'Slow descent to groove the bar path.'
	],
	[
		'high-bar-squat',
		'High bar squat',
		'squat',
		'Squat',
		'Barbell',
		'Quads',
		'Upright torso, more knee travel.'
	],
	[
		'comp-bench',
		'Competition bench press',
		'bench',
		'Horizontal press',
		'Barbell',
		'Chest',
		'Paused on the chest, meet grip and setup.'
	],
	[
		'larsen-press',
		'Larsen press',
		'bench',
		'Horizontal press',
		'Barbell',
		'Chest',
		'Legs extended, no leg drive.'
	],
	[
		'close-grip-bench',
		'Close grip bench',
		'bench',
		'Horizontal press',
		'Barbell',
		'Triceps',
		'Grip just inside shoulder width.'
	],
	[
		'comp-deadlift',
		'Competition deadlift',
		'deadlift',
		'Hinge',
		'Barbell',
		'Posterior chain',
		'Meet stance, dead stop every rep.'
	],
	[
		'tempo-deadlift',
		'Tempo deadlift',
		'deadlift',
		'Hinge',
		'Barbell',
		'Posterior chain',
		'Three seconds up past the knee.'
	],
	[
		'rdl',
		'Romanian deadlift',
		'deadlift',
		'Hinge',
		'Barbell',
		'Hamstrings',
		'Soft knees, hips back to a hamstring stretch.'
	],
	[
		'ohp',
		'Overhead press',
		'accessory',
		'Vertical press',
		'Barbell',
		'Shoulders',
		'Strict press from the rack.'
	],
	[
		'barbell-row',
		'Barbell row',
		'accessory',
		'Horizontal pull',
		'Barbell',
		'Back',
		'Braced torso, bar to lower ribs.'
	],
	[
		'lat-pulldown',
		'Lat pulldown',
		'accessory',
		'Vertical pull',
		'Cable',
		'Back',
		'Full stretch, elbows to the ribs.'
	],
	[
		'leg-press',
		'Leg press',
		'accessory',
		'Squat',
		'Machine',
		'Quads',
		'Controlled depth without the hips lifting.'
	],
	[
		'leg-curl',
		'Leg curl',
		'accessory',
		'Knee flexion',
		'Machine',
		'Hamstrings',
		'Seated or lying.'
	],
	[
		'tricep-pushdown',
		'Triceps pushdown',
		'accessory',
		'Elbow extension',
		'Cable',
		'Triceps',
		'Lock out without moving the shoulders.'
	],
	[
		'db-curl',
		'Dumbbell curl',
		'accessory',
		'Elbow flexion',
		'Dumbbell',
		'Biceps',
		'Alternate or together.'
	],
	['plank', 'Weighted plank', 'accessory', 'Brace', 'Plate', 'Core', 'Log seconds as reps.']
];

export const exerciseLibrary: ExerciseDef[] = rows.map(
	([id, name, category, pattern, equipment, muscles, description]) => ({
		id,
		name,
		category,
		pattern,
		equipment,
		muscles,
		description,
		videoUrl: '',
		custom: false
	})
);
