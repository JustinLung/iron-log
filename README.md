# IRONLOG

Powerlifting training log for a coach and their athletes: programs, workout execution, analytics,
records and meets. With a Supabase project it has
sign-in and shares logs and videos between devices; without one it runs as a local prototype.

## Run

Needs Node 22.18 or newer (the tests and the import script run TypeScript directly) and pnpm.

```bash
pnpm install
pnpm dev
```

| Command       | Does                        |
| ------------- | --------------------------- |
| `pnpm check`  | Type and Svelte checks      |
| `pnpm lint`   | Prettier check and ESLint   |
| `pnpm format` | Rewrite files with Prettier |
| `pnpm test`   | Tests for `src/lib/domain`  |
| `pnpm build`  | Production build            |

Without a Supabase project the app starts in the coach view with three generated sample athletes.

## What it does

- **Programs:** blocks, weeks, training days and set prescriptions by weight, percentage of
  training max or RPE. Duplicate and archive. A block is planned, active or completed by its dates,
  and changing the program's start date moves its blocks.
- **Records from the log:** estimated 1RM counts RPE as reps in reserve and ignores sets of more
  than 12 reps to failure. Heaviest, rep and volume records are picked out of the competition lifts.
- **Coach notifications:** workouts, videos and notes the coach has not opened, per device.
- **Workouts:** log weight, reps and RPE set by set, with a rest timer. A set prescribed by RPE
  alone shows a suggested load, worked out from the last six weeks of that exercise.
- **Calendar:** planned, done, skipped and missed sessions; a month on wide screens, a week on phones.
- **Dashboard and analytics:** estimated 1RM, weekly volume, RPE against plan, consistency.
- **Velocity tracking:** off by default. The coach turns it on per athlete under **Athletes**; the
  athlete then types in the best and last rep of each set from their own device or app. The app works
  out the velocity loss, and the coach can set a target velocity per set row in the program.
- **Videos:** the athlete adds a video to any set (MP4, MOV or WebM, up to 200 MB); the coach
  watches it in the session.
- **Records and meets:** personal records, attempts, totals, DOTS and Wilks (original formula).
- **Exercise library:** for the coach: search, plus custom exercises.

## Coach and athlete

A coach writes programs and training maxes, and reads each athlete's progress. An athlete sees only
their own log and program, and logs their own workouts, records and meets. Signed in, the account decides which you
are. Locally a **Preview as** bar switches between the two. Neither is what enforces the rules: the
row level security in `supabase/migrations` does. Full table in
[`spec/rules.md`](spec/rules.md#coach-and-athlete).

## Your data

Signed in, the log is saved to Supabase as you go and videos go to a private bucket. After one visit
over HTTPS (or on localhost) the app also opens without a connection, showing what this device last
loaded; signing out removes that copy. Changes that have not reached Supabase are kept in this
browser and sent the next time it can; videos are not, so keep the page open while one uploads.
If the same item was also
changed elsewhere, the app asks which version to keep. The check is made just before the write, not
within it, so two writes in the same instant can still overwrite each other. Another person's changes
show when you return to the tab, change page or switch athlete.

Without a project, everything is in this browser: the log in `localStorage`, videos in IndexedDB.
**Settings** exports the selected athlete's log as JSON, without videos.

## Stack

SvelteKit 2, Svelte 5 (runes), TypeScript, Tailwind CSS 4, ECharts, GSAP, Lucide, Zod. Rendering is
client-only (`src/routes/+layout.ts`).

## Layout

| Path                               | Holds                                                   |
| ---------------------------------- | ------------------------------------------------------- |
| `src/lib/domain`                   | Zod schemas, types and all calculations (no UI imports) |
| `src/lib/data`                     | Exercise library and the generated sample athletes      |
| `src/lib/store`                    | The only place the training log is read or written      |
| `src/lib/components`, `src/routes` | UI                                                      |
| `supabase/migrations`              | Postgres schema and row level security                  |
| `scripts`                          | Exercise catalogue import                               |
| [`spec`](spec/README.md)           | Project, design and motion rules                        |

## Supabase setup

1. Create a project at [supabase.com](https://supabase.com/dashboard).
2. In the SQL editor, run each file in `supabase/migrations`, in order. On an existing project, run
   only the ones added since.
3. Copy `.env.example` to `.env` and fill in the project URL and **publishable** key. Never the
   secret key.
4. Email confirmation is on by default, and the built-in mail sender only reaches members of your
   Supabase organisation. Either set up custom SMTP, or, while trying it out, turn off "Confirm
   email" in the Auth providers settings.
5. For confirmation and password reset links, set the Site URL under Auth URL settings to where the
   app runs, and add that address followed by `/?reset` to the Redirect URLs.
6. Restart `pnpm dev`, create the coach's account, then run this in the SQL editor and reload:

```sql
update profiles set is_coach = true
where id = (select id from auth.users where email = 'coach@example.com');
```

7. Athletes create their own accounts, then send a request from **Profile** to the coach's email.
   The coach accepts it under **Athletes**.

Videos over 50 MB need a paid plan. On one, raise the global file size limit in Storage settings.

## Not built yet

- Video comments, and uploading videos offline.
- Importing a local prototype log into an account.
- Records and custom exercises can only link to a video elsewhere.
- Deleting an account leaves its video files in the bucket; remove that athlete's folder by hand.

## Exercise catalogue

The 18 core exercises live in `src/lib/data/exercises.ts`. Another 619 strength and powerlifting
exercises in `src/lib/data/catalog/` come from
[free-exercise-db](https://github.com/yuhonas/free-exercise-db), whose JSON data is released under
The Unlicense. Images are not imported. The entries are not reviewed by a coach.

Rebuild with `node scripts/import-exercises.mjs` (the source commit is pinned in the script).
The catalogue ships with the app and is not written to browser storage.
