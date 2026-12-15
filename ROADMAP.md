# Idaho Prep Index (`idprepindex.com`) — Preseason 2027 Roadmap

Target window: **Late July / Early August 2027** (ahead of the 2027–28 IHSAA football season).

## 1. Roll Over to the 2027–28 (`27-28`) Season
- [ ] Update default season from `'26-27'` to `'27-28'` (and `2026 SEASON` → `2027 SEASON`) in:
  - `src/App.jsx`
  - `.github/workflows/update-data.yml`
  - `.github/workflows/deploy-pages.yml`
  - `scripts/export-static.js`
- [ ] Run **Update Idaho Football Data** in GitHub Actions with `seasons: 27-28,26-27` to pull all `27-28` schedules, rankings, and any IHSAA reclassification moves into `public/data/27-28/`.
- [ ] *(Optional)* Add a **Season Switcher** (`2027` / `2026`) driven by `public/data/manifest.json` so visitors can still browse the completed 2026 archive.

## 2. Early-Season UX (Weeks 0–2)
- [ ] Add a subtle *"Early Season — Ratings Stabilizing"* banner on the **Rankings** tab during Weeks 0–2 while teams have 0–2 games played.
- [ ] Verify the automatic **Week 3 Lock Gate** on the **Movers** tab (`UNLOCKS AFTER WEEK 3`) displays cleanly once `27-28` 0-0 schedules load.

## 3. `@IDPrepIndex` X / Twitter Companion Workflow
Keep X lightweight (2–3 predictable posts/week during Aug–Nov) to drive traffic back to `https://idprepindex.com`:
- **Thursday Afternoon — Weekly Upset Watch**: Top 2–3 closest coin-flip matchups from **Weekly Slate · Upset Watch** (projected SRS spreads & Elo upset odds).
- **Saturday Morning — Friday Night Stock Up & Biggest Upset**: Biggest Elo jumper + biggest upset from Friday night's automated refresh.
- **Monday Morning — Updated Consensus Rankings**: Snapshot of any new `#1` teams or biggest class movers after Sunday night's MaxPreps refresh.

### Implementation Options (decide in Late July)
- [ ] **Option A — Automated GitHub Action**: Scheduled workflow (Thu afternoon, Sat morning, Mon morning) reading `public/data/27-28/` and posting to `@IDPrepIndex` via X's free API tier (keys stored in GitHub Repo Secrets).
- [ ] **Option B — Semi-Automated Draft Generator**: Local script or GitHub Action that generates ready-to-paste 280-character drafts for quick review before posting.
