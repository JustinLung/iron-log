<a name="top"></a>

![IRONLOG: the powerlifting training log for a coach and their athletes](docs/images/banner.png)

[![CI](https://github.com/JustinLung/iron-log/actions/workflows/ci.yml/badge.svg)](https://github.com/JustinLung/iron-log/actions/workflows/ci.yml)
![SvelteKit 2](https://img.shields.io/badge/SvelteKit-2-FF3E00?logo=svelte&logoColor=white)
![Svelte 5](https://img.shields.io/badge/Svelte-5-FF3E00?logo=svelte&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-6-3178C6?logo=typescript&logoColor=white)
![Tailwind CSS 4](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?logo=tailwindcss&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-optional-3FCF8E?logo=supabase&logoColor=white)
![Node 22.18 or newer](https://img.shields.io/badge/Node-%E2%89%A5_22.18-5FA04E?logo=nodedotjs&logoColor=white)

IRONLOG is a powerlifting training log for a coach and their athletes. The coach writes the
programs, the athlete logs each set, and both follow progress from the same data. With a Supabase
project it has sign-in and shares logs and videos between devices; without one it runs as a local
prototype with sample data.

![The coach's dashboard: competition total, estimated 1RM per lift and its trend over six months](docs/images/dashboard.png)

<p align="center">
  <img src="docs/images/phone-calendar.png" width="31%" alt="Phone: the training week with today's workout" />
  <img src="docs/images/phone-session.png" width="31%" alt="Phone: a completed workout with sets, duration and volume" />
  <img src="docs/images/phone-records.png" width="31%" alt="Phone: squat personal records" />
</p>

<sub>Coach dashboard on desktop; athlete calendar, workout and records on a phone. All sample data.</sub>

## 📑 Contents

- [Quickstart](#-quickstart)
- [Features](#-features)
- [Coach and athlete](#-coach-and-athlete)
- [Your data](#-your-data)
- [Supabase setup](#-supabase-setup)
- [Hosting](#-hosting)
- [Development](#-development)
- [Exercise catalogue](#-exercise-catalogue)
- [Not built yet](#-not-built-yet)

## ⚡ Quickstart

You need **Node 22.18 or newer** (the tests and the import script run TypeScript directly) and
**pnpm**.

```bash
git clone https://github.com/JustinLung/iron-log.git
cd iron-log
pnpm install
pnpm dev
```

No account or configuration is needed. Without a Supabase project the app starts in the coach view
with three generated sample athletes, and a **Preview as** bar switches between coach and athlete.

## 💪 Features

### Programming

- **Blocks:** weeks, training days and set prescriptions by weight, percentage of training max or
  RPE. Duplicate, archive and delete. A block is planned, active or completed by its dates.
- **Exercise library:** for the coach: search, plus custom exercises.
- **Suggestions:** training maxes for the coach (**Profile**) and meet attempts, from the last six
  weeks of estimated 1RM. Nothing changes until someone uses one.

### Training

- **Workouts:** log weight, reps and RPE (1 to 10) set by set; a set is done once all three are
  filled in, which starts the rest timer. A button fills the planned weight and reps, a set added
  during the workout can be removed, and the running rest survives a reload. A set prescribed by RPE
  alone shows a suggested load, worked out from the last six weeks of that exercise.
- **Swapping and adding exercises:** during a workout the athlete can replace the sets still to do
  with another exercise, or add one. The plan is not changed; the coach sees what was swapped or
  added on the workout and in its notification.
- **Plates and warm-up:** plates per side and ramp-up sets for any barbell exercise.
- **Calendar:** planned, done, skipped and missed sessions; a month on wide screens, a week on
  phones.
- **Velocity tracking:** off by default. The coach turns it on per athlete under **Athletes**; the
  athlete then types in the best and last rep of each set from their own device or app. The app
  works out the velocity loss, and the coach can set a target velocity per set row in the block.

### Progress

- **Dashboard and analytics:** estimated 1RM, weekly volume, RPE against plan, consistency.
- **Records from the log:** estimated 1RM counts RPE as reps in reserve and ignores sets of more than
  12 reps to failure. Heaviest, rep and volume records are picked out of the competition lifts.

### Coaching

- **Videos:** the athlete adds a video to any set or record, and the coach to a custom exercise
  (MP4, MOV or WebM, up to 200 MB). Signed in, an upload that cannot go now is kept on the device
  and carries on the next time the app is open. A file over 50 MB, the free plan's limit, can be
  shrunk to 720p in the browser first. Signed in, only athletes connected to a coach can add video,
  up to 500 MB each.
- **Video comments:** coach and athlete talk under a set's video; each is told of the other's.
- **Coach notifications:** workouts, videos and notes the coach has not opened, per device.

### Everywhere

- **Your account:** change your email or password, or delete the account with its log and videos,
  under **Settings**. The privacy notice is at `/privacy` and linked from sign-up.
- **Kilograms or pounds:** per athlete, chosen at set-up or under **Settings**. The log is stored in
  kg; meet attempts typed in pounds also show their kg.
- **Home screen:** the app can be installed on a phone.

## 🤝 Coach and athlete

|                                 | Coach   | Athlete                |
| ------------------------------- | ------- | ---------------------- |
| Blocks and training maxes       | writes  | reads                  |
| Coach connection                | removes | joins, disconnects     |
| Sessions, records, competitions | reads   | writes                 |
| Set and record videos           | watches | adds, watches, removes |
| Athlete profile and body weight | reads   | writes                 |

An athlete sees only their own log and program. Signed in, the account decides which you are.
Locally, the **Preview as** bar switches between the two. Neither is what enforces the rules: the row
level security in `supabase/migrations` does. The full table is in
[`spec/rules.md`](spec/rules.md#coach-and-athlete).

## 🔒 Your data

|                 | With Supabase               | Without                        |
| --------------- | --------------------------- | ------------------------------ |
| Training log    | Saved to Supabase as you go | `localStorage` in this browser |
| Videos          | A private bucket            | IndexedDB in this browser      |
| Between devices | Shared                      | Not shared                     |

**Offline.** After one visit over HTTPS (or on localhost) the app also opens without a connection. It
opens on what this device last loaded and then reads what has changed; signing out removes that copy.
Changes and videos that have not reached Supabase are kept in this browser and sent the next time the
app is open and can.

**Conflicts.** If the same item was also changed elsewhere, the two edits are combined; only when
both changed the same thing does the app ask which to keep. A write only lands on the version it was
checked against. Another person's changes show when you return to the tab, change page or switch
athlete, and only rows written since the last read are downloaded.

**Import and export.** Signed in, **Settings** can import a log from the app's local mode, with the
videos whose files are in this browser. Locally, **Settings** exports the selected athlete's log as
JSON (always kg), without videos.

## 🔧 Supabase setup

Only needed for sign-in and sharing between devices.

1. Create a project at [supabase.com](https://supabase.com/dashboard).
2. Apply the migrations. Copy the **Session pooler** connection string from the project's Connect
   dialog, fill in the database password (percent-encoded), and run:

   ```bash
   pnpm dlx supabase@3.8.0 db push --remote="<connection string>"
   ```

   It runs the files in `supabase/migrations` that the database has not had yet, and records them.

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

7. The coach copies their invite link under **Athletes** and sends it to each athlete. An athlete
   who opens it and creates an account or signs in is asked to connect, and can disconnect later under
   **Profile**. The link is reusable; **New link** replaces it, and athletes already connected stay
   connected.

8. Under the Auth settings, set the minimum password length to 8 (the app's own check is only in
   the browser), turn on leaked password protection where the plan has it, and decide whether
   sign-ups stay open. While they are, anyone can make accounts: they cannot store video without
   a coach, and each one's rows are capped, but the number of accounts is not. Keep the invite link
   private, and turn on CAPTCHA protection or turn sign-ups off if that matters. Set
   `PUBLIC_PRIVACY_CONTACT` to who answers for the data.

Videos over 50 MB need a paid plan. On one, raise the global file size limit in Storage settings.

<details>
<summary><b>Optional: remove a deleted account's videos automatically</b></summary>

<br>

Deleting an account from the app removes its files first. Deleting a user in the dashboard removes
their rows but not their files. To remove those automatically:

1. Deploy the function: `supabase functions deploy remove-videos`.
2. In the dashboard under **Database → Webhooks**, add a webhook on the `athletes` table for
   **Delete** events, of type **Supabase Edge Function**, calling `remove-videos`, and add the
   **service key authorization header** there.

The function only empties the folder of an athlete who no longer exists.

</details>

## 🚀 Hosting

The app builds for Vercel. The project is connected to the GitHub repository, so **pushing to `main`
deploys to production automatically**. Vercel builds straight away, but moves the production domains
to the new deployment only after the `check` job in [CI](.github/workflows/ci.yml) passes. This is a
Deployment Check in the Vercel project (**Settings → Build and Deployment → Deployment Checks**), and
it finds the job by name, so renaming the job means updating the check. **Force Promote** on a
deployment skips it.

### Database migrations

On a push to `main`, the `check` job applies new migrations before it passes, so they reach the
database before the new app reaches the production domains. If one fails, the job fails and
production stays as it was. The job needs the repository secret `SUPABASE_DB_URL`, the connection
string from step 2 of the [Supabase setup](#-supabase-setup) (**Settings → Secrets and variables →
Actions**, or `gh secret set SUPABASE_DB_URL`).

<details>
<summary><b>Once, for a database whose migrations were pasted into the SQL editor</b></summary>

<br>

Such a database has no record of what has run, so the first push would start again at `0001` and
fail. First see what it has, in the SQL editor:

```sql
select v.version, v.applied from (values
  ('0001', to_regclass('public.athletes') is not null),
  ('0002', exists (select 1 from information_schema.columns
    where table_name = 'athletes' and column_name = 'velocity_tracking')),
  ('0003', to_regclass('public.comments') is not null),
  ('0004', exists (select 1 from pg_policies where policyname = 'coach_exercise_video_upload')),
  ('0006', to_regclass('public.coach_invites') is not null),
  ('0009', exists (select 1 from pg_policies where tablename = 'profiles' and policyname = 'rename')),
  ('0010', to_regprocedure('public.delete_account()') is not null),
  ('0011', to_regprocedure('public.can_add_video(uuid)') is not null)
) as v(version, applied);
```

`0005` only grants a permission, which leaves nothing to look for; run it again if in doubt. Then
record the ones that have run, leaving out any that have not, and check what a push would still do:

```bash
pnpm dlx supabase@3.8.0 migration repair --status applied 0001 0002 0003 0004 0005 0006 0009 0010 0011 --remote="<connection string>"
pnpm dlx supabase@3.8.0 db push --dry-run --remote="<connection string>"
```

</details>

<details>
<summary><b>Set up a new Vercel project</b></summary>

<br>

Link the folder, add `PUBLIC_SUPABASE_URL` and `PUBLIC_SUPABASE_PUBLISHABLE_KEY` to the project's
environment, and deploy by hand:

```bash
vercel link
vercel env add PUBLIC_SUPABASE_URL production
vercel env add PUBLIC_SUPABASE_PUBLISHABLE_KEY production
vercel deploy --prod
```

Then set the new address as the Site URL in Supabase, as in step 5 of the Supabase setup. A public
address lets anyone create an athlete account; turn sign-ups off in the Auth settings if that is not
wanted.

For the new project to deploy on push as well, connect it to the repository with
`vercel git connect`.
Then add the `check` job under **Deployment Checks**, or a push goes live without waiting for CI.

</details>

## 💻 Development

| Command         | Does                                          |
| --------------- | --------------------------------------------- |
| `pnpm dev`      | Development server                            |
| `pnpm check`    | Type and Svelte checks                        |
| `pnpm lint`     | Prettier check and ESLint                     |
| `pnpm format`   | Rewrite files with Prettier                   |
| `pnpm test`     | Domain, store and database tests              |
| `pnpm test:e2e` | Signed-in screens in Chrome, on a fake server |
| `pnpm build`    | Production build                              |

**Stack:** SvelteKit 2, Svelte 5 (runes), TypeScript, Tailwind CSS 4, ECharts, GSAP, Lucide, Zod.
Rendering is client-only (`src/routes/+layout.ts`).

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

## 📚 Exercise catalogue

The 18 core exercises live in `src/lib/data/exercises.ts`. Another 619 strength and powerlifting
exercises in `src/lib/data/catalog/` come from
[free-exercise-db](https://github.com/yuhonas/free-exercise-db), whose JSON data is released under
The Unlicense. Images are not imported. The entries are not reviewed by a coach.

Rebuild with `node scripts/import-exercises.mjs` (the source commit is pinned in the script). The
catalogue ships with the app and is not written to browser storage.

## 🚧 Not built yet

- Uploading while the app is closed: a queued video goes when the app is next open.
- Records and custom exercises have no video comments, and import leaves comments behind.

---

[⬆ Back to top](#top)
