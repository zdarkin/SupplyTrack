# SupplyTrack Team Setup Guide (GitHub + Antigravity)

Welcome to the SupplyTrack workspace. Follow these one-time steps on your laptop so your Antigravity AI shares the exact same rules, writing style, and project memory as the rest of the team.

## 1. One-Time Software Install
1. **Install Git for Windows:**
   Download and install from https://git-scm.com/download/win (click **Next** through the default options).
2. **Install Antigravity** and sign in with your account.

## 2. One-Time Repository Clone (Start on `dev`)
1. Open **PowerShell** (or **Git Bash**).
2. Move to the folder where you want to keep the project (for example, your Desktop):
   ```powershell
   cd Desktop
   ```
3. Copy the shared repository to your laptop and switch to the active `dev` branch:
   ```powershell
   git clone https://github.com/zdarkin/SupplyTrack.git
   cd SupplyTrack
   git checkout dev
   ```
4. Open the `SupplyTrack` folder in **Antigravity**.

*(Already cloned earlier? Run `git fetch origin` followed by `git checkout dev` once in your repo folder so your workstation tracks `dev` instead of `main`.)*

## 3. One-Time Plugin Setup in Antigravity
Install and sign in to the shared plugins from the Antigravity Plugins Manager so your agent can access the same tools:
- **Google Docs** and **Google Drive** (to read and edit our live native Google Doc manuscript `SupplyTrack - Paper`)
- **Figma** (to inspect and build UI screens from `SupplyTrack-Prototype`)
- **Vercel** and **Context7** (for Next.js 14 coding and deployment)
- **Modern Web Guidance** and **Chrome DevTools** (for UI quality checks)

## 4. Zero-Manual-Pull Workflow (Automatic Sync)
You do **not** need to run `git pull` manually every session.
- This repository includes `.agents/hooks.json`, which runs a throttled background sync (`git -C .. pull --ff-only --autostash`) automatically in both new and resumed Antigravity chats (at most once every 3 minutes so it never slows down your conversation).
- Whenever someone updates `AGENTS.md`, `.agents/rules/manuscript-conventions.md`, `.agents/rules/ui-design.md`, `.agents/skills/humanizer/`, or `DECISIONS.md`, your Antigravity agent gets the update automatically.
- If you are offline, the hook skips syncing quietly so you can keep working without errors.

## 5. Editing the Paper vs. Updating Shared Decisions
- **Editing the thesis manuscript:** Always ask Antigravity to inspect and edit the live native Google Doc (`SupplyTrack - Paper` in `CAPSTONE 1`) directly, or edit it manually in your browser. Never download `.docx` binaries and re-upload them over teammates' work.
- **Saving a new team decision:** Whenever you and your AI agree on a new system rule, terminology change, or chapter assignment, simply tell Antigravity:
  > *"Log this decision in DECISIONS.md and push it to GitHub."*
  Your agent will handle the commit and push for you so everyone else receives it on their next chat.

## 6. Branching & Vercel Preview Workflow (`dev` vs. `main`)
We separate active development from Production so unfinished work never goes live on the main site:
- **`dev` branch (Active Development / Vercel Preview):**
  - Everyone works on `dev` (or a short-lived feature branch like `feat/something` merged into `dev`).
  - Every push to `dev` automatically builds a Vercel **Preview** deployment at `https://supplytrack-git-dev-supply-track.vercel.app`.
  - Test all new features, UI updates, and bug fixes on the Preview URL first.
- **`main` branch (Production Only):**
  - Never commit or push directly to `main`.
  - Only merge `dev` into `main` via a GitHub **Pull Request** when the team approves a milestone release for Production (for example, pre-defense demo or final deployment).
- **Auto-Sync Hook Reminder:** Once your laptop is on `dev`, the `.agents/hooks.json` hook automatically pulls the latest `dev` commits for you.
