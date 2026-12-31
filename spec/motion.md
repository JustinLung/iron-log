# Motion rules

This is a log used between sets. Motion shows what arrived; it never makes the lifter wait.

## Tools

- GSAP for entrances and staggers, only through `src/lib/utils/motion.ts`. Do not import `gsap` elsewhere.
- CSS transitions for hover, press and open/close states.
- ECharts animates its own canvas; configure it in `Chart.svelte`.

## Easing

Expo only. No `linear`, `power*`, `back`, `bounce` or `elastic`.

| Use                  | GSAP         | CSS                              | ECharts            |
| -------------------- | ------------ | -------------------------------- | ------------------ |
| Entering, hovering   | `expo.out`   | `cubic-bezier(0.16, 1, 0.3, 1)`  | `exponentialOut`   |
| Leaving              | `expo.in`    | `cubic-bezier(0.7, 0, 0.84, 0)`  | `exponentialIn`    |
| Moving between spots | `expo.inOut` | `cubic-bezier(0.87, 0, 0.13, 1)` | `exponentialInOut` |

## Timing

- Entrance: 0.25 s, from 8 px below and transparent.
- Stagger: 0.025 s between items, 0.1 s at most from the first to the last.
- Hover and press: 140 ms. Drawer: 200 ms.

## When

- Stagger on arriving at a page and on opening the menu.
- Unfolding a week or a day staggers in what appears. Folding is instant; its arrow turns (200 ms).
- Do not replay the entrance on data changes, filters, tabs or saving a set.
- Switching a segmented control slides its accent bar to the new option (200 ms, `expo.inOut`).
  Lists it swaps fade back in from 6 px below (0.25 s, `expo.out`, `swapIn`), with no stagger.
- Pull to refresh: the spinner follows the finger, then settles or leaves in 200 ms.
- Charts are the exception: they redraw, staggered, whenever their data changes.
- Animate `transform` and `opacity` only, and clear inline styles afterwards so sticky
  elements keep working. One exception: the desktop sidebar transitions its width (200 ms,
  `expo.inOut`), because it pushes the page rather than covering it.

## Reduced motion

With `prefers-reduced-motion: reduce` there is no entrance, no stagger and no chart animation.
CSS overrides do not reach GSAP or canvas, so each handles the preference itself.

## Markup

The page's direct children stagger in order. Add `data-stagger` to a wrapper whose children
should arrive one by one instead (a grid of cards).
