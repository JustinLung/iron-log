# Project rules

## Architecture

- `src/lib/domain` holds Zod schemas, types and calculations. It imports no UI code.
  Both it and `src/lib/store` are grouped into folders by concern, with a module's test beside it.
- `src/lib/store` is the only place the training log is read or written. UI preferences, such as
  the collapsed sidebar, may use `localStorage` directly.
- `src/lib/data` holds the exercise library, the generated catalogue and the sample athletes.
- Rendering is client-only (`src/routes/+layout.ts`).
- With `PUBLIC_SUPABASE_URL` and `PUBLIC_SUPABASE_PUBLISHABLE_KEY` set, data lives in Supabase
  (`store/supabase/remote.ts`); without them, in `localStorage`. Both paths must keep working.
- The app shows blocks, not programs. A program is only the row a block is saved in: a new block
  gets its own, and older rows may hold several (`domain/training/program.ts`). A row without
  `namesBlocks` is from before: reading it moves the program's name and description onto its blocks
  (`domain/types.ts`).
- Supabase holds one JSON row per program, session, record, meet and custom exercise
  (`domain/sync/sync.ts`), so a new field needs no migration. A change to the schema or a policy is a new
  migration file once a project exists, with a case in `store/schema.test.ts`.
- CI applies migrations on a push to `main`, before the new app is live. So a migration must also
  work with the app that is running, its number must be higher than every one on `main`, and a
  merged file is not edited: it will not run again.
- Signed in, every row has a `revision`. A write names the one it was checked against, and a read
  downloads only rows whose revision moved, also after a reload: the rows are kept on the device and
  removed with the log's copy on signing out. Edits to different parts of one item are merged
  (`domain/sync/merge.ts`).
- Weights are stored in kg. Pounds are a display and input unit (`domain/units.ts`, `#lib/utils/units.ts`);
  meet attempts typed in pounds also show their kg.
- View state that should survive a reload (tabs, ranges, pages) goes in the URL through `#lib/utils/url.ts`.

## Coach and athlete

| Data                            | Coach                | Athlete                               |
| ------------------------------- | -------------------- | ------------------------------------- |
| Blocks and training maxes       | writes               | reads                                 |
| Coach connection                | invites, removes     | joins by invite link, disconnects     |
| Velocity tracking on or off     | writes               | reads                                 |
| Sessions, records, competitions | reads                | writes                                |
| Set videos                      | watches              | adds, watches, removes                |
| Record videos                   | watches              | adds, watches, removes                |
| Exercise videos                 | adds, removes        | adds, watches, removes                |
| Video comments                  | adds; removes own    | adds; removes any                     |
| Name, sex, weight, weight class | reads                | writes                                |
| Own account name (athletes see) | writes               | -                                     |
| Custom exercises                | adds, edits, deletes | adds, deletes; edits until programmed |

- Everyone can change their own email and password and delete their own account, after typing
  their password. Deleting removes the video files first: the database refuses while any are left.
  A coach's athletes keep what the coach added to their logs.
- Sign-up is open, so only an athlete with a coach can add video, up to 500 files and 500 MB each
  (checked before an upload, so the last one can go over). Rows have a largest size and number.
- The privacy notice (`/privacy`) says what is stored and who sees it. A change to either updates it.
- Neither role can delete a custom exercise that a program, session or record uses.
- A change to these permissions updates both the UI (`store.isCoach`) and the policies in
  `supabase/migrations`. The UI checks only shape the screen; the policies enforce.
- Exception while data is local: in Settings a coach can import a log over the selected athlete's,
  or restore the sample data. The database policies would refuse the first.
- The exercise library page is for the coach only. That is narrower than the policies, which still
  let an athlete write custom exercises.

## Data

- Locally, the browser stores one workspace (`ironlog:db`): the previewed role, the selected athlete and one
  log per athlete. Saves from older versions must keep loading (`parseWorkspace`), with a test.
- Data from outside (storage, an imported file) is parsed with the Zod schemas before use.
- Signed in, unsent changes are also queued in `localStorage` per account (`domain/sync/outbox.ts`), and
  applied on top of what is read until the database has them.
- Links that end up in an `href` accept only `http` and `https`.
- Video files live in IndexedDB (`store/video/videos.ts`); the log holds only their id, name and size.
  Whatever removes a set, record or exercise removes its file. Signed in, a video waits in
  IndexedDB (`store/video/queue.ts`) until it has arrived, and only then goes on its item.
- The catalogue is generated by `scripts/import-exercises.mjs`. Do not edit it by hand, and do not
  write it to storage.
- Deleting or editing a plan keeps what was logged. Copied days and programs get fresh ids.
- Dates are local calendar days (`YYYY-MM-DD`, through `domain/date`). Weeks start on Monday.
- A percentage prescription is of the training max for the exercise's category, so variations use
  it too (`resolveWeight`).
- Estimated 1RM uses Epley and counts only the competition variation of each lift. A logged RPE counts
  as reps in reserve, and sets over 12 reps to failure are left out (`estimate1rm`).

## Code

- Svelte 5 runes only, TypeScript everywhere.
- The store is tested against fakes (`store/db.test.ts`); add a case when sync behaviour changes.
- Validate input with the Zod schemas in `domain`, and show errors beside the field.
- New calculations go in `domain` with a test next to them.
- Tests run on `node --test` without a bundler: tested modules import each other by relative path
  with the `.ts` extension, not through `#lib`.
- Add a dependency only when the platform or an existing one cannot do the job.

## Before finishing a change

Run `pnpm check`, `pnpm lint`, `pnpm test` and `pnpm build`.
