<script lang="ts">
	import { formatClock } from '$lib/domain/date';

	let { endsAt = $bindable(), sound }: { endsAt: number; sound: boolean } = $props();
	let now = $state(Date.now());
	const left = $derived(Math.max(0, Math.ceil((endsAt - now) / 1000)));

	function beep() {
		const audio = new AudioContext();
		const tone = audio.createOscillator();
		tone.frequency.value = 880;
		tone.connect(audio.destination);
		tone.start();
		tone.stop(audio.currentTime + 0.25);
		tone.onended = () => audio.close();
	}

	$effect(() => {
		const end = endsAt;
		if (!end) return;
		now = Date.now();
		let rang = end <= now;
		const timer = setInterval(() => {
			now = Date.now();
			if (!rang && now >= end) {
				rang = true;
				if (sound) beep();
			}
		}, 250);
		return () => clearInterval(timer);
	});
</script>

{#if endsAt}
	<div
		class="sticky bottom-3 flex flex-wrap items-center justify-between gap-3 rounded-panel border border-line bg-raised p-3"
	>
		<p class="flex items-baseline gap-3">
			<span class="figure {left ? '' : 'text-accent'}" role="timer">
				{formatClock(left)}
			</span>
			<span class="text-soft" aria-live="polite">{left ? 'Rest' : 'Rest over, next set'}</span>
		</p>
		<div class="flex gap-2">
			<button
				type="button"
				class="btn"
				onclick={() => (endsAt = Math.max(endsAt, Date.now()) + 30_000)}
			>
				Add 30 s
			</button>
			<button type="button" class="btn" onclick={() => (endsAt = 0)}>
				{left ? 'Skip rest' : 'Dismiss'}
			</button>
		</div>
	</div>
{/if}
