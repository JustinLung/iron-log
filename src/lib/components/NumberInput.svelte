<script lang="ts">
	type Props = {
		value: number | null;
		label: string;
		min: number;
		max: number;
		integer?: boolean;
		required?: boolean;
		placeholder?: string;
		oncommit: (value: number | null) => void;
	};
	let { value, label, min, max, integer, required, placeholder, oncommit }: Props = $props();
	const id = $props.id();
	let invalid = $state(false);
	const message = $derived(`Enter ${integer ? 'a whole number from ' : ''}${min} to ${max}`);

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
		aria-invalid={invalid}
		aria-describedby={invalid ? id : undefined}
		{placeholder}
		value={value ?? ''}
		onchange={(e) => commit(e.currentTarget)}
	/>
	<!-- Always present, so that screen readers announce the text when it arrives. -->
	<span {id} class="block text-[0.8125rem] text-error" aria-live="polite">
		{invalid ? `Not saved. ${message}` : ''}
	</span>
</div>
