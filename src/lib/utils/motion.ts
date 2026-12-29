/** The only place GSAP is used. Rules: spec/motion.md */
import { gsap } from 'gsap';

/** Staggered entrance. Returns a cleanup that restores the elements. */
export function staggerIn(elements: Element[]) {
	const media = gsap.matchMedia();
	media.add('(prefers-reduced-motion: no-preference)', () => {
		if (!elements.length) return;
		gsap.from(elements, {
			opacity: 0,
			y: 8,
			duration: 0.25,
			ease: 'expo.out',
			// 25 ms apart, squeezed so that long pages still finish quickly.
			stagger: { amount: Math.min(0.1, 0.025 * (elements.length - 1)) },
			clearProps: 'opacity,transform'
		});
	});
	return () => media.revert();
}

/**
 * Staggers in what has just been unfolded. Use as `{@attach unfold('section')}` on the element
 * that appears. Folding away is left instant: a height cannot be animated by transform alone.
 */
export const unfold = (selector: string) => (element: Element) =>
	staggerIn([...element.querySelectorAll(selector)]);

const shown = new WeakMap<Element, string>();

/**
 * Fades content back in when `key` changes, for tab and filter switches.
 * Use as `{@attach swapIn(tab)}`; the first run is left to the page entrance.
 */
export function swapIn(key: string) {
	return (element: Element) => {
		const previous = shown.get(element);
		shown.set(element, key);
		if (previous === undefined || previous === key) return;
		const media = gsap.matchMedia();
		media.add('(prefers-reduced-motion: no-preference)', () => {
			gsap.from(element, {
				opacity: 0,
				y: 6,
				duration: 0.25,
				ease: 'expo.out',
				clearProps: 'opacity,transform'
			});
		});
		return () => media.revert();
	};
}

/** A page's blocks in order, opening up wrappers marked `data-stagger`, nested ones too. */
export const pageItems = (root: Element): Element[] =>
	[...root.children].flatMap((child) => {
		if (child.matches('dialog')) return [];
		return child.matches('[data-stagger]') ? pageItems(child) : [child];
	});
