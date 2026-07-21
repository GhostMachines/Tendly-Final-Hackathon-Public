# Tendly

**Complete your tasks. Care for your companion.**

## Overview

Tendly is a mobile-first productivity app that connects everyday task completion with caring for a virtual companion. Users choose and name a pet, set a realistic daily feeding goal, and complete tasks to keep that companion happy.

Traditional task apps can feel impersonal or easy to ignore. Tendly adds a gentle sense of responsibility and visible progress: completing the configured daily goal feeds the pet, supports its growth, and gives the user a reason to return tomorrow.

Progress is saved in the browser, so tasks, pet state, growth, settings, and collection progress remain available after a reload.

## How it works

1. Choose one of five pet eggs and give the pet a name.
2. Set a daily feeding goal from one to five tasks.
3. Hatch the egg and complete the short onboarding walkthrough.
4. Create tasks with an optional description and due date.
5. Complete tasks until the daily goal is reached. Each task can count only once toward care rewards.
6. Reaching the goal feeds the pet, changes its state to happy, continues the streak, and adds one Growth Day.
7. Continued daily progress moves the pet from Baby to Growing and then Grown.
8. A grown pet joins the collection, after which the user can choose another available egg and begin a new pet journey.

If a pet goes two days without care, it runs away. Completing two new tasks brings it home, and recovery progress remains saved across reloads.

## Main features

- Create, edit, complete, reopen, delete, and clear tasks.
- Add optional descriptions and local date-only due dates.
- Choose quick due-date options including Today, Tomorrow, Next week, Custom date, and No due date.
- Sort open tasks by urgency and review completed tasks separately.
- Set an adjustable daily feeding goal from one to five tasks.
- Choose from five selectable pets and name each companion.
- Progress through Baby, Growing, and Grown stages.
- Display distinct idle, hungry, happy, sleepy, blink, and celebration artwork.
- Collect grown pets and continue with another available egg.
- Save tasks, pet progress, settings, recovery state, and collection data in browser storage.
- Use a focused mobile-first interface with a phone-frame presentation on larger screens.
- Complete onboarding, egg hatching, and a short replayable walkthrough.
- Configure in-app due reminders, larger text, and reduced motion.
- Use local judging controls to preview growth stages, switch between pet previews, accelerate growth, replay hatching, and test runaway recovery.

Tendly does not include an in-app AI feature and does not call a live GPT API from the current interface.

## The five pets

The current pet names come from the central configuration in `src/core.js`:

- **Soli**
- **Maple**
- **Ripple**
- **Sprout**
- **Puff**

Each pet has its own egg, hatching sequence, visual identity, growth stages, and emotional artwork.

## How Codex and GPT-5.6 were used

Codex with GPT-5.6 was used as a development, inspection, and debugging tool—not as a runtime feature inside Tendly. The product concept, visual direction, pet designs, feature decisions, priorities, and final review decisions were made by the entrant.

During development, Codex helped translate those decisions into working code and assisted with:

- Implementing and updating the central five-pet configuration.
- Integrating replacement artwork and the two additional pets.
- Mapping each pet's egg, growth stages, and emotional states to runtime assets.
- Debugging task rewards, daily feeding thresholds, runaway recovery, and persistence across reloads.
- Replacing uncomfortable date controls with a simpler mobile date-only selector.
- Moving the daily feeding goal into onboarding and a cleaner settings slider.
- Simplifying the tutorial so it remained reliable during navigation and layout changes.
- Improving reduced-motion behavior and stabilizing menus for the final demo.
- Adding automated checks for feeding, growth, dates, migration, and recovery behavior.
- Preparing the production build, public-repository safeguards, and submission documentation.

Tendly does not require a paid AI API at runtime. GPT-5.6 was used through Codex during development to help build, inspect, debug, and refine the product.

## What I built and improved during the event

During the hackathon period, the project was created or significantly expanded in the following areas:

- Expanded the companion system to five pets.
- Reworked the original pet artwork and integrated final replacement assets.
- Added two new pets with eggs, emotions, and growth stages.
- Made the Baby, Growing, and Grown stages visually easier to distinguish.
- Built the daily task-goal and automatic feeding flow.
- Added persistent task rewards so unchecking and recompleting a task cannot repeat care rewards.
- Improved task creation and the due-date selection experience.
- Added and refined onboarding, hatching, tutorial, settings, and accessibility controls.
- Added collection progression and the ability to begin another pet journey after growth is complete.
- Fixed runaway recovery so the pet returns only after two newly completed tasks, including across reloads.
- Fixed final-demo bugs, reduced menu instability, and prepared a stable production build.
- Improved mobile polish, testing coverage, deployment readiness, and documentation.

## Technology stack

- **Framework:** None; Tendly is a vanilla web application.
- **Languages:** HTML, CSS, and JavaScript. Python and PowerShell are used only by optional asset-processing scripts.
- **Styling:** Custom responsive CSS with DM Sans and Manrope loaded from Google Fonts.
- **UI libraries:** None.
- **Server:** A small Node.js server built with the standard `node:http` module.
- **State and storage:** In-memory application state persisted to `localStorage` under `tendli-demo-v1`.
- **Package manager:** pnpm, with a committed `pnpm-lock.yaml`.
- **Testing:** Node.js's built-in `node:test` runner and `node:assert`.
- **Build:** A Node.js script copies the production-ready files from `src/` to `dist/`.
- **Deployment:** No provider-specific deployment configuration is currently committed.

## Project structure

```text
src/
  index.html          App shell and metadata
  app.js              UI, interactions, state, and persistence
  core.js             Shared pet, task-goal, date, and migration rules
  styles.css          Mobile-first visual system
  assets/             Pet, egg, brand, and reward artwork
scripts/
  build.mjs           Production build script
  process-*.py/.ps1   Optional asset-processing tools
tests/
  *.test.cjs          Domain and integration tests
server.mjs            Local and production static server
package.json          Project scripts and metadata
```

## Running locally

You need a recent version of Node.js and pnpm.

1. Clone the repository:

   ```bash
   git clone https://github.com/GhostMachines/Tendly-Final-Hackathon-Public.git
   cd Tendly-Final-Hackathon-Public
   ```

2. Install the project metadata and lockfile state:

   ```bash
   pnpm install
   ```

3. No environment variables are required for the current Tendly interface.

4. Start the local server:

   ```bash
   pnpm start
   ```

5. Open:

   ```text
   http://127.0.0.1:4173/
   ```

## Available scripts

| Command | Purpose |
| --- | --- |
| `pnpm start` | Start the local server from `src/` on port 4173. |
| `pnpm build` | Rebuild the production `dist/` directory. |
| `pnpm start:prod` | Serve the generated `dist/` directory. Run `pnpm build` first. |
| `pnpm typecheck` | Run JavaScript syntax checks for the core client and server files. |
| `pnpm test` | Run all domain and integration tests. |
| `pnpm check` | Run the syntax checks and automated tests together. |

There is no separate lint script currently defined.

## Demo instructions

1. Open the public demo.
2. Complete onboarding and choose and name a pet.
3. Set a daily feeding goal and hatch the egg.
4. Create enough tasks to meet that goal.
5. Complete the tasks and observe the feeding animation and happy pet state.
6. Open **Growth** to review the pet's current stage and collection.
7. Open **Profile → Judging settings** for the local demo controls.
8. Enable **Accelerated growth** to move through the stages more quickly, enable **Stage preview** to compare Baby, Growing, and Grown artwork, or enable **Pet switching** to show Switch buttons beside all five pets on Growth.
9. After the current pet is grown, choose another available egg to continue with a different pet.

The app does not implement a `?demo=true` URL mode. Demo tools are available inside **Profile → Judging settings** and affect only the current browser's saved state.

## Deployment

No hosting provider is configured in the repository. A production build can be generated with:

```bash
pnpm build
```

The resulting `dist/` directory contains the static application. It can also be served with:

```bash
pnpm start:prod
```

Public demo: [https://tendly-final-hackathon-public.vercel.app](https://tendly-final-hackathon-public.vercel.app)

## Known limitations

- Progress is stored only in the current browser and is lost if the site's local data is cleared.
- There are no user accounts, authentication, cloud sync, or cross-device persistence.
- The interface is designed primarily for mobile-sized screens, with a phone frame on larger displays.
- The accelerated growth and stage-preview controls are demonstration tools rather than normal progression behavior.
- There is no runtime GPT or other in-app AI feature in the submitted build.

## Privacy and data

Tendly stores task titles, optional task descriptions, due dates, pet names, pet selection, progression, settings, and collection state in the browser's `localStorage`. The current interface does not upload this information to an account or cloud database.

The app does not implement encryption, authentication, or server-side user storage. Google Fonts are loaded from Google's font service when the app opens.

## License

Tendly is available under the [MIT License](LICENSE). Copyright (c) 2026 Marc Sieberger.

## Developer note to the judges

Hi judges — Tendly is my first full app project and my first hackathon submission. I started with the idea of making productivity feel more personal by connecting small daily tasks to caring for a virtual pet. I designed the product direction, pet system, visual style, growth stages, and core experience, then used Codex with GPT-5.6 to help turn those ideas into a working app, solve bugs, and prepare the final build. I learned a huge amount during the process, especially about scoping, testing, state management, deployment, and working carefully with AI-generated code. Thank you for taking the time to try Tendly.
