import { SET_TYPE_LABEL, type Session } from './types.ts';

const HEADER = [
	'Date',
	'Session',
	'Week',
	'Session status',
	'Exercise',
	'Set',
	'Set type',
	'Target reps',
	'Target weight (kg)',
	'Target RPE',
	'Reps',
	'Weight (kg)',
	'RPE',
	'Set status',
	'Exercise notes',
	'Coach notes',
	'Session notes',
	'Bodyweight (kg)'
];

type Cell = string | number | null | undefined;

function cell(value: Cell) {
	let text = String(value ?? '');
	// Spreadsheets run text that starts like this as a formula. Where ";" is the list
	// separator, Excel also starts new cells after ";" and line breaks inside our
	// values, and drops quotes in front of the formula.
	if (typeof value === 'string') {
		text = text.replace(/^(?=\r)|(^|[;\r\n])(?="*[=+\-@\t])/g, "$1'");
	}
	return /[",;\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** The training log as a spreadsheet: one row per set, oldest session first. */
export function sessionsCsv(sessions: Session[], exerciseName: (id: string) => string) {
	const rows: Cell[][] = [HEADER];
	for (const s of sessions.toSorted((a, b) => a.date.localeCompare(b.date))) {
		// The session's own columns go around those of the set.
		const row = (...set: Cell[]) =>
			rows.push([s.date, s.name, s.week, s.status, ...set, s.notes, s.bodyweight]);
		for (const exercise of s.exercises) {
			for (const [i, set] of exercise.sets.entries()) {
				row(
					exerciseName(exercise.exerciseId),
					i + 1,
					SET_TYPE_LABEL[set.type],
					set.targetReps,
					set.targetWeight,
					set.targetRpe,
					set.reps,
					set.weight,
					set.rpe,
					set.status,
					exercise.notes,
					exercise.coachNotes
				);
			}
		}
		// A session without sets still gets its row.
		if (!s.exercises.some((e) => e.sets.length)) row(...Array<Cell>(HEADER.length - 6));
	}
	return rows.map((row) => row.map(cell).join(',')).join('\r\n');
}
