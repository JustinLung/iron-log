<script lang="ts">
	import NumberInput from '#lib/components/ui/NumberInput.svelte';
	import { VELOCITY_RANGE, type LoggedSet } from '#lib/domain/types.ts';

	type Props = {
		set: LoggedSet;
		/** Which set this is, for the accessible names. */
		label: string;
		/** Shown when there is nothing to suggest. */
		empty: string;
		onedit: (change: (set: LoggedSet) => void) => void;
	};
	let { set, label, empty, onedit }: Props = $props();
</script>

<NumberInput
	label="{label} best rep velocity in metres per second"
	placeholder={set.targetVelocity == null ? empty : `${set.targetVelocity}`}
	value={set.velocity ?? null}
	{...VELOCITY_RANGE}
	oncommit={(v) => onedit((s) => (s.velocity = v))}
/>
<NumberInput
	label="{label} last rep velocity in metres per second"
	placeholder={empty}
	value={set.lastVelocity ?? null}
	{...VELOCITY_RANGE}
	oncommit={(v) => onedit((s) => (s.lastVelocity = v))}
/>
