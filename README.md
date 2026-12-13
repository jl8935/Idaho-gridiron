# Idaho Gridiron — High School Football Dashboard

A fast, mobile-friendly Idaho High School Football dashboard covering all **133 Idaho teams** across **11-Man (`6A`, `5A`, `4A`, `3A`)** and **8-Man (`2A`, `1A`)**.

## Features
- **Multi-Model Rankings**: **Consensus**, **MaxPreps**, **Damped SRS**, **Colley Matrix**, and **Dynamic Elo**, with comparative rank columns, class-scoped averages, and an **"As of Week" Time Machine** to inspect mid-season snapshots.
- **Weekly Scoreboard**: Filter games by **Class** (`6A`–`1A`, `11-Man`, `8-Man`, `All Idaho`) and **Week of the Season** (`Wk 0` through `State Finals`), plus **Playoffs** and **Close Games (≤8 pts)** toggles.
- **Team Schedules**: Full team profile with record, PPG/PAPG, margin, Last 5 streak, Power Models strip, and per-game **Elo +/- swings**.
- **Head-to-Head Matchup Preview**: Side-by-side Tale of the Tape, **Elo Win Probability %**, **SRS Neutral-Field Spread**, direct meetings, and common opponents breakdown.
- **Works Both Live & Static**: Runs locally with a live Express backend (`npm start`) **or** deploys as a \$0/month static website on **Cloudflare Pages** or **GitHub Pages** with automated Friday-night GitHub Actions updates.

## Local Commands

```powershell
# Run local server (http://localhost:3001)
npm.cmd run build
npm.cmd start

# Refresh static JSON snapshots under public/data/
npm.cmd run export:static
```

## Deploying Free on Cloudflare Pages or GitHub Pages
1. Push this folder to a GitHub repository (branch `main`).
2. **Cloudflare Pages** (recommended for custom domains):
   - Connect your GitHub repo in **Cloudflare → Workers & Pages → Create → Pages**.
   - Build command: `npm run build`
   - Build output directory: `dist`
   - Environment variable: `VITE_STATIC_MODE=true`
3. **GitHub Pages**:
   - Go to **Repo Settings → Pages → Source: GitHub Actions** — the included `.github/workflows/deploy-pages.yml` builds and publishes automatically on every push to `main`.
4. **Automated Friday Night Refreshes**:
   - `.github/workflows/update-data.yml` automatically fetches the latest MaxPreps scores/rankings on Friday, Saturday, Sunday, and Wednesday nights during Aug–Nov (and can be triggered manually anytime from the **Actions** tab).
   - For the **2027–28** season, run the workflow with `seasons: 27-28,26-27` (or update the default in `update-data.yml`).
