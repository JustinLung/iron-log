# Design rules

Tokens live in `src/lib/css/app.css` (`@theme`). Use them; do not hard-code colours or radii.

## Colour

- Dark only. `paper` background, `card` panels, `raised` controls.
- `accent` (lime) marks the current or primary thing. One primary button per view.
- `muted` is 3.8:1 on cards: icons, rules and disabled states only, never body text.
- One colour per lift, from `LIFT_TONE`.

## Type and layout

- Geist, tabular numbers. `figure` class for headline numbers.
- Weights 400 and 500; 600 is for the wordmark only. Tight letter spacing only on large text.
- Lucide icons are 16px: 18px for the app header's icon buttons, 12px beside 12px text.
- Content sits in `.panel`. Controls use `.btn`, `.input`, `.field`, `.table`.
- Must work from a phone width up; wide tables scroll inside their panel. A layout that cannot
  shrink gets a phone version instead (the calendar shows a week below `md`, a month above).
- On a phone the dashboard is a grid of tiles that fits one screen: the next workout, the key
  numbers and shortcuts. Charts and history stay on their own pages.
- On a phone the workout log shows one open set, and so one open exercise; the rest are one line
  each and open on tap. The set just finished stays open until the next one is, so that its video
  can still be added.
- Reuse `Modal`, `Confirm`, `Segmented`, `Empty` and `NumberInput` before writing another.

## Accessibility

- Every control has a name, a visible focus ring and a hit area of at least 2rem.
- Never carry meaning by colour alone.
- Edges that identify a control or a selected state need 3:1. Do not dim text with opacity, except on disabled controls.
- Anything that deletes or replaces data asks first.
- Form errors are visible text, tied to their control (`linkErrors` in `#lib/utils/forms.ts`).
- Charts offer their data as a table, and lines differ by dash pattern, not only colour.
