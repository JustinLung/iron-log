<script lang="ts" generics="T extends string">
	type Props = {
		label: string;
		value: T;
		options: readonly (readonly [T, string, ...unknown[]])[];
		onchange: (value: T) => void;
	};
	let { label, value, options, onchange }: Props = $props();

	let group: HTMLElement;
	// Where the accent bar sits, under the pressed button.
	let mark = $state.raw<{ x: number; y: number; width: number }>();

	function measure() {
		const button = group.querySelector<HTMLElement>('[aria-pressed="true"]');
		const inset = 10;
		mark = button
			? {
					x: button.offsetLeft + inset,
					y: button.offsetTop + button.offsetHeight - 2,
					width: button.offsetWidth - inset * 2
				}
			: undefined;
	}

	$effect(() => {
		void value;
		measure();
		reveal();
	});

	// Scrolls the row itself, so the page stays where it is.
	function reveal() {
		const button = group.querySelector<HTMLElement>('[aria-pressed="true"]');
		if (!button) return;
		const end = button.offsetLeft + button.offsetWidth;
		if (button.offsetLeft < group.scrollLeft) group.scrollLeft = button.offsetLeft;
		else if (end > group.scrollLeft + group.clientWidth) group.scrollLeft = end - group.clientWidth;
	}

	// Buttons move when the web font arrives.
	$effect(() => {
		const observer = new ResizeObserver(measure);
		for (const element of [group, ...group.querySelectorAll('button')]) observer.observe(element);
		return () => observer.disconnect();
	});
</script>

<div
	bind:this={group}
	role="group"
	aria-label={label}
	class="relative flex max-w-full gap-0.5 overflow-x-auto [scrollbar-width:none] rounded-control border border-line bg-paper p-0.5"
>
	{#each options as [key, text] (key)}
		<button
			type="button"
			aria-pressed={value === key}
			onclick={() => onchange(key)}
			class="min-h-8 shrink-0 cursor-pointer rounded-[0.25rem] px-2.5 text-[0.8125rem] whitespace-nowrap text-soft transition-colors hover:text-ink focus-visible:-outline-offset-2 aria-pressed:bg-raised aria-pressed:text-ink"
		>
			{text}
		</button>
	{/each}
	{#if mark}
		<span
			aria-hidden="true"
			class="pointer-events-none absolute top-0 left-0 h-0.5 w-px origin-left bg-accent transition-transform duration-200 ease-in-out"
			style:transform="translate({mark.x}px, {mark.y}px) scaleX({mark.width})"
		></span>
	{/if}
</div>
