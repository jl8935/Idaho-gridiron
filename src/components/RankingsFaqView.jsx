import React from 'react';
import { ArrowLeft } from 'lucide-react';

const MODEL_SUMMARY = [
  {
    name: 'Consensus (Avg Rk)',
    inputs: 'Average of SRS, Colley, Elo & MaxPreps ranks',
    mov: 'Balanced',
    sos: 'High',
    bestFor: 'Overall state & class rankings with no single-model distortion',
  },
  {
    name: 'Damped SRS',
    inputs: 'Capped score margin + HFA + SOS',
    mov: 'Capped ±24 pts',
    sos: 'High',
    bestFor: 'Point-spread estimation (SRS A − SRS B = neutral spread)',
  },
  {
    name: 'Colley Matrix',
    inputs: 'Wins & Losses only + SOS',
    mov: 'None (W/L only)',
    sos: 'High',
    bestFor: 'Pure resume ranking — immune to running up the score',
  },
  {
    name: 'Dynamic Elo',
    inputs: 'Chronological results + MOV + playoffs',
    mov: 'Log-scaled (≤35)',
    sos: 'Sequential',
    bestFor: 'Neutral-field Win Probability % & week-to-week momentum',
  },
  {
    name: 'MaxPreps',
    inputs: 'MaxPreps proprietary computer poll',
    mov: 'Proprietary',
    sos: 'Interstate',
    bestFor: 'External benchmark incorporating national & multi-year context',
  },
];

export default function RankingsFaqView({ onBackToRankings }) {
  return (
    <div className="view-section faq-view">
      <div className="editorial-section-bar">
        <div>
          <h2 className="section-headline">RANKINGS METHODOLOGY &amp; FAQ</h2>
          <p className="section-deck">
            How every index on Idaho Gridiron is calculated from IHSAA 6A–1A game results, and how to read them side by side.
          </p>
        </div>
        <button type="button" className="ed-btn" onClick={onBackToRankings}>
          <ArrowLeft size={14} /> BACK TO RANKINGS
        </button>
      </div>

      {/* At-a-glance Comparison Table */}
      <div className="card table-card">
        <div className="card-rule-header">
          <h3>AT-A-GLANCE INDEX COMPARISON</h3>
        </div>
        <div className="table-scroll">
          <table className="rankings-table faq-table">
            <thead>
              <tr>
                <th>Index</th>
                <th>Inputs Used</th>
                <th>Margin of Victory</th>
                <th>Schedule Strength</th>
                <th>What It Does Best</th>
              </tr>
            </thead>
            <tbody>
              {MODEL_SUMMARY.map((m) => (
                <tr key={m.name}>
                  <td className="faq-model-name">{m.name}</td>
                  <td>{m.inputs}</td>
                  <td className="tabular">{m.mov}</td>
                  <td>{m.sos}</td>
                  <td>{m.bestFor}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Deep-Dive Index Cards */}
      <div className="faq-grid">
        <article className="card faq-card">
          <div className="faq-card-head">
            <h3>1. CONSENSUS (AVG RK)</h3>
            <span className="ed-tag tag-turf">DEFAULT VIEW</span>
          </div>
          <p>
            No single computer poll is perfect — margin-based systems can favor blowout teams, while win/loss systems treat a 1-point survival the same as a 40-point rout. <strong>Consensus</strong> takes the arithmetic mean of each team&apos;s class rank across all four indexes: <strong>Damped SRS</strong>, <strong>Colley Matrix</strong>, <strong>Dynamic Elo</strong>, and <strong>MaxPreps</strong>.
          </p>
          <div className="faq-formula">
            Avg Rk = (SRS Rank + Colley Rank + Elo Rank + MaxPreps Rank) / 4
          </div>
          <p className="faq-note">
            Every classification (<strong>6A</strong> through <strong>1A</strong>) is ranked strictly within its own division, and <strong>Avg Rk</strong> is computed directly from those class ranks so the four columns always average cleanly.
          </p>
        </article>

        <article className="card faq-card">
          <div className="faq-card-head">
            <h3>2. DAMPED SRS (SIMPLE RATING SYSTEM)</h3>
            <span className="ed-tag">POINT SPREAD MODEL</span>
          </div>
          <p>
            Adapted from Pro-Football-Reference&apos;s SRS, Damped SRS expresses every team&apos;s strength in <strong>points above or below the Idaho pool average on a neutral field</strong>. A rating of <strong>+17.1</strong> means that team is projected to beat an average Idaho team by ~17 points at a neutral site.
          </p>
          <div className="faq-formula">
            SRS_i = [ Σ(CappedMOV_ij − HFA_ij) + Σ(SRS_opp) ] / (Games_i + k)
          </div>
          <ul className="faq-list">
            <li><strong>±24-point MOV cap</strong>: Prevents running-clock or JV quarters from artificially inflating ratings.</li>
            <li><strong>2.0-point home-field adjustment</strong>: Road wins get +2.0 credit; neutral-site playoff games use 0.</li>
            <li><strong>Ridge damping (k = 2.5 Idaho, 4.5 out-of-state)</strong>: Keeps Weeks 1–4 mathematically solvable even before cross-region games connect the state.</li>
            <li><strong>Projected Spread</strong>: On the Matchups tab, <code>SRS A − SRS B</code> gives the neutral-field point spread.</li>
          </ul>
        </article>

        <article className="card faq-card">
          <div className="faq-card-head">
            <h3>3. COLLEY MATRIX</h3>
            <span className="ed-tag">PURE WIN/LOSS + SOS</span>
          </div>
          <p>
            Originally developed by astrophysicist Wesley Colley for the Bowl Championship Series (BCS), the Colley Matrix completely <strong>ignores margin of victory</strong>. It solves a coupled system of equations using only wins, losses, and who you beat.
          </p>
          <div className="faq-formula">
            (2 + Games_i) · r_i − Σ(r_opp) = 1 + (Wins_i − Losses_i) / 2
          </div>
          <ul className="faq-list">
            <li><strong>Built-in 0.500 Bayesian prior</strong>: Every team effectively starts with 1 virtual win and 1 virtual loss, preventing early-season blowups.</li>
            <li><strong>Why include it?</strong> Because it never rewards running up the score — it measures pure resume and schedule difficulty.</li>
          </ul>
        </article>

        <article className="card faq-card">
          <div className="faq-card-head">
            <h3>4. DYNAMIC ELO</h3>
            <span className="ed-tag tag-gold">WIN PROBABILITY &amp; SWINGS</span>
          </div>
          <p>
            Every team starts at <strong>1500</strong> and replays the entire season in chronological order. After each game, Elo transfers rating points from the loser to the winner based on how surprising the result and score margin were.
          </p>
          <div className="faq-formula">
            Win Prob A = 1 / (1 + 10^(-(Elo_A − Elo_B) / 400))
          </div>
          <ul className="faq-list">
            <li><strong>K-factor = 36</strong> with logarithmic margin scaling (capped at 35 pts) and autocorrelation dampening so beating heavy underdogs doesn&apos;t over-inflate ratings.</li>
            <li><strong>+45 Elo home-field edge</strong> (~2 pts) and a <strong>1.15× playoff multiplier</strong> for state tournament games.</li>
            <li><strong>Per-Game Swings</strong>: Every team&apos;s schedule shows the exact <code>+ / − Elo</code> shift from each game.</li>
          </ul>
        </article>
      </div>

      {/* Idaho-Specific Q&A */}
      <div className="card faq-qa-box">
        <div className="card-rule-header">
          <h3>IDAHO HIGH SCHOOL FOOTBALL Q&amp;A</h3>
        </div>
        <div className="faq-qa-list">
          <div className="faq-qa-item">
            <h4>Why are 11-Man (6A–3A) and 8-Man (2A–1A) calculated separately?</h4>
            <p>
              IHSAA 11-man and 8-man programs virtually never play each other, forming two disconnected competition graphs. Solving 11-Man (88 teams) and 8-Man (45 teams) independently prevents undefeated 1A/2A squads from distorting 6A–3A ratings and vice versa.
            </p>
          </div>
          <div className="faq-qa-item">
            <h4>How are out-of-state opponents (WA, OR, UT, MT, NV) handled?</h4>
            <p>
              Out-of-state schools appear as damped nodes in the graph (stronger ridge prior of <code>k = 4.5</code> in SRS and <code>0.75×</code> K-weight in Elo) so tough border matchups count fairly without a single 1-game visitor skewing Idaho schedule strength.
            </p>
          </div>
          <div className="faq-qa-item">
            <h4>Why do our three custom models sometimes disagree with MaxPreps?</h4>
            <p>
              Damped SRS, Colley Matrix, and Dynamic Elo only use the current season&apos;s recorded games with zero preseason or enrollment bias, whereas MaxPreps&apos;s proprietary rating incorporates multi-year history and national/interstate priors. Averaging all four in <strong>Consensus</strong> balances current-season resume with broader context.
            </p>
          </div>
          <div className="faq-qa-item">
            <h4>Why can a team&apos;s rating drop—or stay flat—after a win?</h4>
            <p>
              In opponent-adjusted margin and expectation models (Damped SRS, Dynamic Elo, and MaxPreps), beating a heavy underdog by less than the projected point spread—or facing a low-rated late-season opponent—can slightly lower a team&apos;s rating even after a victory.
            </p>
          </div>
          <div className="faq-qa-item">
            <h4>Where does the data come from and when does it update?</h4>
            <p>
              All game schedules, scores, and MaxPreps benchmark ratings are sourced from public MaxPreps Idaho football pages. During the August–November season, automated workflows refresh snapshots Friday, Saturday, Sunday, and Wednesday nights. All models rely strictly on verified final game scores rather than self-reported individual player stats so every school is evaluated on identical objective data.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
