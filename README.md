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

| Command         | Does                                          |
| --------------- | --------------------------------------------- |
| `pnpm check`    | Type and Svelte checks                        |
| `pnpm lint`     | Prettier check and ESLint                     |
| `pnpm format`   | Rewrite files with Prettier                   |
| `pnpm test`     | Domain, store and database tests              |
| `pnpm test:e2e` | Signed-in screens in Chrome, on a fake server |
| `pnpm build`    | Production build                              |

Without a Supabase project the app starts in the coach view with three generated sample athletes.

## What it does

- **Programs:** blocks, weeks, training days and set prescriptions by weight, percentage of
  training max or RPE. Duplicate and archive. A block is planned, active or completed by its dates,
  and changing the program's start date moves its blocks.
- **Records from the log:** estimated 1RM counts RPE as reps in reserve and ignores sets of more
  than 12 reps to failure. Heaviest, rep and volume records are picked out of the competition lifts.
- **Coach notifications:** workouts, videos and notes the coach has not opened, per device.
- **Workouts:** log weight, reps and RPE (1 to 10) set by set; a set is done once all three are
  filled in, which starts the rest timer. A button fills the planned weight and reps, a set added
  during the workout can be removed, and the running rest survives a reload. A set prescribed by RPE
  alone shows a suggested load, worked out from the last six weeks of that exercise.
- **Swapping and adding exercises:** during a workout the athlete can replace the sets still to do with
  another exercise, or add one. The program is not changed; the coach sees what was swapped or added
  on the workout and in its notification.
- **Calendar:** planned, done, skipped and missed sessions; a month on wide screens, a week on phones.
- **Dashboard and analytics:** estimated 1RM, weekly volume, RPE against plan, consistency.
- **Velocity tracking:** off by default. The coach turns it on per athlete under **Athletes**; the
  athlete then types in the best and last rep of each set from their own device or app. The app works
  out the velocity loss, and the coach can set a target velocity per set row in the program.
- **Videos:** the athlete adds a video to any set or record, and the coach to a custom exercise
  (MP4, MOV or WebM, up to 200 MB). Signed in, an upload that cannot go now is kept on the device
  and carries on the next time the app is open. A file over 50 MB, the free plan's limit, can be
  shrunk to 720p in the browser first.
- **Video comments:** coach and athlete talk under a set's video; each is told of the other's.
- **Plates and warm-up:** plates per side and ramp-up sets for any barbell exercise.
- **Suggestions:** training maxes for the coach (**Profile**) and meet attempts, from the last six
  weeks of estimated 1RM. Nothing changes until someone uses one.
- **Kilograms or pounds:** per athlete, chosen at set-up or under **Settings**. The log is stored
  in kg; meet attempts typed in pounds also show their kg.
- **Home screen:** the app can be installed on a phone.
- **Exercise library:** for the coach: search, plus custom exercises.

## Coach and athlete

A coach writes programs and training maxes, and reads each athlete's progress. An athlete sees only
their own log and program, and logs their own workouts, records and meets. Signed in, the account decides which you
are. Locally a **Preview as** bar switches between the two. Neither is what enforces the rules: the
row level security in `supabase/migrations` does. Full table in
[`spec/rules.md`](spec/rules.md#coach-and-athlete).

## Your data

Signed in, the log is saved to Supabase as you go and videos go to a private bucket. After one visit
over HTTPS (or on localhost) the app also opens without a connection. It opens on what this device
last loaded and then reads what has changed; signing out removes that copy. Changes and videos that
have not reached Supabase are kept in this browser and sent the next time the app is open and can.
If the same item was also changed elsewhere, the two edits are combined; only when both changed the
same thing does the app ask which to keep. A write only lands on the version it was checked against.
Another person's changes show when you return to the tab, change page or switch athlete, and only
rows written since the last read are downloaded. Signed in, **Settings** can import a log from the
app's local mode, with the videos whose files are in this browser.

Without a project, everything is in this browser: the log in `localStorage`, videos in IndexedDB.
**Settings** exports the selected athlete's log as JSON (always kg), without videos.

## Stack

SvelteKit 2, Svelte 5 (runes), TypeScript, Tailwind CSS 4, ECharts, GSAP, Lucide, Zod. Rendering is
client-only (`src/routes/+layout.ts`).

## Layout

| Path                             | Holds                                                   |
| -------------------------------- | ------------------------------------------------------- |
| `src/lib/domain`                 | Zod schemas, types and all calculations (no UI imports) |
| `src/lib/data`                   | Exercise library and the generated sample athletes      |
| `src/lib/store`                  | The only place the training log is read or written      |
| `src/lib/components`             | UI pieces, in folders by feature (`ui` holds generic)   |
| `src/routes`                     | Pages                                                   |
| `src/lib/state`, `src/lib/utils` | Shared view state and small browser helpers             |
| `supabase/migrations`            | Postgres schema and row level security                  |
| `supabase/functions`             | Edge function that removes a deleted athlete's videos   |
| `scripts`                        | Exercise catalogue import                               |
| [`spec`](spec/README.md)         | Project, design and motion rules                        |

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

## Hosting

The app builds for Vercel. The project is connected to the GitHub repository, so **pushing to
`main` deploys to production automatically**. The deployment does not wait for CI, so run the checks
under "Before finishing a change" in [`spec/rules.md`](spec/rules.md) before pushing.

To set up a new Vercel project, link the folder, add `PUBLIC_SUPABASE_URL` and
`PUBLIC_SUPABASE_PUBLISHABLE_KEY` to the project's environment, and deploy by hand:

```bash
vercel link
vercel env add PUBLIC_SUPABASE_URL production
vercel env add PUBLIC_SUPABASE_PUBLISHABLE_KEY production
vercel deploy --prod
```

Then set the new address as the Site URL in Supabase, as in step 5 above. A public address lets
anyone create an athlete account; turn sign-ups off in the Auth settings if that is not wanted.

For a new project to deploy on push as well, connect it to the repository with `vercel git connect`.

## Removing a deleted account's videos

Deleting a user removes their rows but not their files. To remove those automatically:

1. Deploy the function: `supabase functions deploy remove-videos`.
2. In the dashboard under **Database → Webhooks**, add a webhook on the `athletes` table for
   **Delete** events, of type **Supabase Edge Function**, calling `remove-videos`, and add the
   **service key authorization header** there.

The function only empties the folder of an athlete who no longer exists.

## Not built yet

- Uploading while the app is closed: a queued video goes when the app is next open.
- Records and custom exercises have no video comments, and import leaves comments behind.

## Exercise catalogue

The 18 core exercises live in `src/lib/data/exercises.ts`. Another 619 strength and powerlifting
exercises in `src/lib/data/catalog/` come from
[free-exercise-db](https://github.com/yuhonas/free-exercise-db), whose JSON data is released under
The Unlicense. Images are not imported. The entries are not reviewed by a coach.

Rebuild with `node scripts/import-exercises.mjs` (the source commit is pinned in the script).
The catalogue ships with the app and is not written to browser storage.
