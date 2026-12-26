import { goto } from '$app/navigation';
import { store } from '$lib/store/db.svelte';

/** Opens the day's session, starting it first if needed. */
export const startWorkout = (dayId: string) => goto(`/sessions/${store.startSession(dayId)}`);
