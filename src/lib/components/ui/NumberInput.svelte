<script lang="ts">
	type Props = {
		value: number | null;
		label: string;
		min: number;
		max: number;
		integer?: boolean;
		required?: boolean;
		placeholder?: string;
		/** A problem found outside the field, shown until the parent clears it. */
		error?: string;
		oncommit: (value: number | null) => void;
	};
	let { value, label, min, max, integer, required, placeholder, error, oncommit }: Props = $props();
	const id = $props.id();
	let invalid = $state(false);
	const message = $derived(`Enter ${integer ? 'a whole number from ' : ''}${min} to ${max}`);
	const problem = $derived(invalid ? `Not saved. ${message}` : error);

	// A value set elsewhere replaces whatever was typed, so the old error no longer applies.
	$effect(() => {
		void value;
		invalid = false;
	});

	/** Only values the schema accepts reach the log; anything else is flagged and not stored. */
	function commit(input: HTMLInputElement) {
		const text = input.value.trim().replace(',', '.');
		const next = text === '' ? null : Number(text);
		invalid =
			next === null
				? !!required
				: !Number.isFinite(next) ||
					next < min ||
					next > max ||
					(!!integer && !Number.isInteger(next));
		if (!invalid) oncommit(next);
	}
</script>

<div class="min-w-0">
	<input
		class="input"
		type="text"
		inputmode={integer ? 'numeric' : 'decimal'}
		aria-label={label}
		aria-invalid={!!problem}
		aria-describedby={problem ? id : undefined}
		{placeholder}
		value={value ?? ''}
		onchange={(e) => commit(e.currentTarget)}
	/>
	<!-- Always present, so that screen readers announce the text when it arrives. -->
	<span {id} class="block text-[0.8125rem] text-error" aria-live="polite">
		{problem}
	</span>
</div>
