# Design rules

Tokens live in `src/lib/css/app.css` (`@theme`). Use them; do not hard-code colours or radii.

## Colour

- Dark only. `paper` background, `card` panels, `raised` controls.
- `accent` (lime) marks the current or primary thing. One primary button per view.
- `muted` is 3.8:1 on cards: icons, rules and disabled states only, never body text.
- One colour per lift, from `LIFT_TONE`.

## Type and layout

- Geist, tabular numbers. `figure` class for headline numbers.
- Content sits in `.panel`. Controls use `.btn`, `.input`, `.field`, `.table`.
- Must work from a phone width up; wide tables scroll inside their panel. A layout that cannot
  shrink gets a phone version instead (the calendar shows a week below `md`, a month above).
- Reuse `Modal`, `Confirm`, `Segmented`, `Empty` and `NumberInput` before writing another.

## Accessibility

- Every control has a name, a visible focus ring and a hit area of at least 2rem.
- Never carry meaning by colour alone.
- Edges that identify a control or a selected state need 3:1. Do not dim text with opacity, except on disabled controls.
- Anything that deletes or replaces data asks first.
- Form errors are visible text, tied to their control (`linkErrors` in `$lib/forms`).
- Charts offer their data as a table, and lines differ by dash pattern, not only colour.
