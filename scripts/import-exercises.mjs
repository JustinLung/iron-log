// Rebuilds src/lib/data/catalog from free-exercise-db (public domain JSON data).
// Text only: the upstream images have unclear ownership and are not imported.
// Run: node scripts/import-exercises.mjs
import { writeFile } from 'node:fs/promises';
import { exerciseLibrary } from '../src/lib/data/exercises.ts';

const COMMIT = 'a304abf2afcf2d2e89db658431f2a1ae52b5ebf1';
const SOURCE = `https://raw.githubusercontent.com/yuhonas/free-exercise-db/${COMMIT}/dist/exercises.json`;

/** Barbell variations that count as a competition lift's volume and can use its training max. */
const LIFT = {
	squat: [
		'Box Squat',
		'Box Squat with Bands',
		'Box Squat with Chains',
		'Reverse Band Box Squat',
		'Reverse Band Power Squat',
		'Speed Box Squat',
		'Squat with Bands',
		'Squat with Chains'
	],
	bench: [
		'Bench Press - Powerlifting',
		'Bench Press with Chains',
		'Board Press',
		'Floor Press',
		'Floor Press with Chains',
		'Pin Presses',
		'Reverse Band Bench Press'
	],
	deadlift: [
		'Deadlift with Bands',
		'Deadlift with Chains',
		'Deficit Deadlift',
		'Rack Pull with Bands',
		'Rack Pulls',
		'Reverse Band Deadlift',
		'Reverse Band Sumo Deadlift',
		'Sumo Deadlift',
		'Sumo Deadlift with Bands',
		'Sumo Deadlift with Chains'
	]
};

// Match the muscle names the built-in exercises already use.
const MUSCLE = {
	abdominals: 'Core',
	lats: 'Back',
	'middle back': 'Back',
	quadriceps: 'Quads'
};

const sentence = (text) => text.charAt(0).toUpperCase() + text.slice(1);
const key = (name) => name.toLowerCase().replace(/[^a-z0-9]/g, '');

const response = await fetch(SOURCE);
if (!response.ok) throw new Error(`Download failed: ${response.status}`);
const own = new Set(exerciseLibrary.map((e) => key(e.name)));
const picked = (await response.json())
	.filter((e) => ['strength', 'powerlifting'].includes(e.category) && !own.has(key(e.name)))
	.sort((a, b) => a.name.localeCompare(b.name));

const missing = Object.values(LIFT)
	.flat()
	.filter((name) => !picked.some((e) => e.name === name));
if (missing.length) throw new Error(`Not in the source: ${missing.join(', ')}`);

const catalog = picked.map((e) => ({
	id: `fx-${e.id}`,
	name: e.name,
	category: Object.keys(LIFT).find((lift) => LIFT[lift].includes(e.name)) ?? 'accessory',
	pattern: sentence([e.mechanic, e.force].filter(Boolean).join(' ') || 'other'),
	equipment:
		e.equipment === 'body only' ? 'Bodyweight' : sentence(e.equipment ?? 'no equipment listed'),
	muscles: MUSCLE[e.primaryMuscles[0]] ?? sentence(e.primaryMuscles[0]),
	description: '',
	videoUrl: '',
	custom: false
}));
const instructions = Object.fromEntries(
	picked.filter((e) => e.instructions.length).map((e) => [`fx-${e.id}`, e.instructions.join(' ')])
);

const out = new URL('../src/lib/data/catalog/', import.meta.url);
await writeFile(new URL('exercises.json', out), JSON.stringify(catalog) + '\n');
await writeFile(new URL('instructions.json', out), JSON.stringify(instructions) + '\n');
console.log(`${catalog.length} exercises, ${Object.keys(instructions).length} with instructions`);
