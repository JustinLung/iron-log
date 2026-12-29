<script lang="ts">
	import type { ECharts, EChartsCoreOption } from 'echarts/core';
	import Empty from '#lib/components/ui/Empty.svelte';

	type Series = {
		name: string;
		tone: 'accent' | 'ink' | 'soft' | 'bench' | 'muted';
		data: (number | null)[];
		type?: 'line' | 'bar';
		/** Canvas dash pattern, so that lines can be told apart without colour. */
		dash?: readonly number[];
		stack?: string;
	};
	type Props = {
		labels: string[];
		series: Series[];
		unit?: string;
		label: string;
		horizontal?: boolean;
		height?: string;
		/** Deload weeks: a vertical rule on line charts, an outlined bar on bar charts. */
		marked?: boolean[];
	};
	let {
		labels,
		series,
		unit = '',
		label,
		horizontal,
		height = 'h-72',
		marked = []
	}: Props = $props();

	let element = $state<HTMLDivElement>();
	let chart = $state.raw<ECharts>();

	$effect(() => {
		const target = element;
		if (!target) return;
		let cancelled = false;
		let cleanup: (() => void) | undefined;
		import('./echarts').then(({ init }) => {
			if (cancelled) return;
			const instance = init(target);
			const observer = new ResizeObserver(() => instance.resize());
			observer.observe(target);
			chart = instance;
			cleanup = () => {
				observer.disconnect();
				instance.dispose();
				chart = undefined;
			};
		});
		return () => {
			cancelled = true;
			cleanup?.();
		};
	});

	$effect(() => {
		if (!chart || !element) return;
		// Canvas needs literal values, so read the tokens off the element.
		const css = getComputedStyle(element);
		const color = (name: string) => css.getPropertyValue(`--color-${name}`).trim();
		const text = { color: color('soft'), fontFamily: css.fontFamily, fontSize: 12 };
		const category = {
			type: 'category',
			data: labels,
			axisLabel: text,
			axisTick: { show: false },
			axisLine: { lineStyle: { color: color('line') } },
			inverse: horizontal
		};
		const value = {
			type: 'value',
			scale: series.every((s) => s.type !== 'bar'),
			axisLabel: {
				...text,
				formatter: (v: number) => (v >= 1000 ? `${Math.round(v / 100) / 10}k` : `${v}`)
			},
			splitLine: { lineStyle: { color: color('line') } }
		};
		const option: EChartsCoreOption = {
			animation: !matchMedia('(prefers-reduced-motion: reduce)').matches,
			animationDuration: 600,
			animationEasing: 'exponentialOut',
			// Left to right (or top to bottom), at most 400 ms from first to last.
			animationDelay: (i: number) => i * Math.min(50, 400 / Math.max(labels.length - 1, 1)),
			grid: { left: 4, right: 8, top: 12, bottom: 4, containLabel: true },
			tooltip: {
				trigger: 'axis',
				backgroundColor: color('raised'),
				borderColor: color('line'),
				textStyle: { ...text, color: color('ink') },
				valueFormatter: (v: unknown) => (v == null ? 'No data' : `${v.toLocaleString()} ${unit}`)
			},
			xAxis: horizontal ? value : category,
			yAxis: horizontal ? category : value,
			series: series.map((s, n) => ({
				name: s.name,
				type: s.type ?? 'line',
				stack: s.stack,
				data:
					s.type === 'bar'
						? s.data.map((v, i) =>
								marked[i]
									? {
											value: v,
											itemStyle: {
												color: color('card'),
												borderColor: color(s.tone),
												borderWidth: 2,
												borderType: 'dashed'
											}
										}
									: v
							)
						: s.data,
				markLine:
					n === 0 && s.type !== 'bar'
						? {
								silent: true,
								symbol: 'none',
								label: { show: false },
								lineStyle: { color: color('muted'), type: 'dashed', width: 1 },
								data: marked.flatMap((m, i) => (m ? [{ xAxis: i }] : []))
							}
						: undefined,
				connectNulls: true,
				showSymbol: labels.length < 2,
				barMaxWidth: 22,
				itemStyle: { color: color(s.tone) },
				lineStyle: { color: color(s.tone), width: 2, type: s.dash ? [...s.dash] : 'solid' }
			}))
		};
		chart.setOption(option, { notMerge: true });
	});
</script>

{#if labels.length}
	<div class="min-w-0">
		<div bind:this={element} class="w-full {height}" role="img" aria-label={label}></div>
		<!-- The canvas is opaque to screen readers and keyboards; this holds the same values. -->
		<details class="text-[0.8125rem]">
			<summary class="min-h-8 cursor-pointer py-1.5 text-soft hover:text-ink">
				Show data as a table
			</summary>
			<!-- svelte-ignore a11y_no_noninteractive_tabindex (keyboard users must be able to scroll) -->
			<div class="max-h-64 overflow-auto" role="region" aria-label="{label}, data" tabindex="0">
				<table class="table">
					<thead>
						<tr>
							<th scope="col">{horizontal ? 'Name' : 'Date'}</th>
							{#each series as s (s.name)}
								<th scope="col">{s.name}{unit ? `, ${unit}` : ''}</th>
							{/each}
						</tr>
					</thead>
					<tbody>
						{#each labels as row, i (i)}
							<tr>
								<th scope="row">{row}{marked[i] ? ' (deload)' : ''}</th>
								{#each series as s (s.name)}
									<td>{s.data[i]?.toLocaleString() ?? 'No data'}</td>
								{/each}
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		</details>
	</div>
{:else}
	<Empty title="Nothing logged in this period. Pick a longer range." />
{/if}
