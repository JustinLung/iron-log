import type { ExerciseDef } from '../types.ts';

/** Every typed word must appear somewhere in the name, pattern, equipment or muscle. */
export function searchExercises(list: ExerciseDef[], query: string): ExerciseDef[] {
	const words = query.toLowerCase().split(/\s+/).filter(Boolean);
	return list.filter((e) => {
		const text = `${e.name} ${e.pattern} ${e.equipment} ${e.muscles}`.toLowerCase();
		return words.every((word) => text.includes(word));
	});
}
