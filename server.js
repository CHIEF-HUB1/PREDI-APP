require('dotenv').config();
const express = require('express');
const path = require('path');

const app = express();
const PORT = Number(process.env.PORT) || 3000;

const API_BASE = 'https://api.football-data.org/v4';
const TOKEN = (process.env.FOOTBALL_DATA_TOKEN || '').trim();

// Lightweight security headers. Keep inline styles/scripts and the existing font provider working.
app.disable('x-powered-by');
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
});
app.use(express.json({ limit: '100kb' }));
app.use(express.static(path.join(__dirname, 'public')));

// Keep the list here so the app can display its European competition selector
// even before an API token is configured. Actual data availability is plan-dependent.
const COMPETITIONS = [
  { code: 'PL', name: 'Premier League', country: 'England', region: 'Domestic' },
  { code: 'PD', name: 'La Liga', country: 'Spain', region: 'Domestic' },
  { code: 'BL1', name: 'Bundesliga', country: 'Germany', region: 'Domestic' },
  { code: 'SA', name: 'Serie A', country: 'Italy', region: 'Domestic' },
  { code: 'FL1', name: 'Ligue 1', country: 'France', region: 'Domestic' },
  { code: 'PPL', name: 'Primeira Liga', country: 'Portugal', region: 'Domestic' },
  { code: 'DED', name: 'Eredivisie', country: 'Netherlands', region: 'Domestic' },
  { code: 'ELC', name: 'Championship', country: 'England', region: 'Domestic' },
  { code: 'CL', name: 'UEFA Champions League', country: 'Europe', region: 'UEFA' },
  { code: 'EL', name: 'UEFA Europa League', country: 'Europe', region: 'UEFA' },
  { code: 'ECL', name: 'UEFA Conference League', country: 'Europe', region: 'UEFA' }
];
const cache = new Map();
const CACHE_MS = 10 * 60 * 1000;

function cached(key) {
  const entry = cache.get(key);
  if (entry && Date.now() - entry.at < CACHE_MS) return entry.data;
  if (entry) cache.delete(key);
  return null;
}
function putCache(key, data) { cache.set(key, { at: Date.now(), data }); }
function requireToken(res) {
  if (!TOKEN || TOKEN === 'PASTE_YOUR_API_TOKEN_HERE') {
    res.status(503).json({ error: 'API token not configured', message: 'Copy .env.example to .env and add your football-data.org token to FOOTBALL_DATA_TOKEN, then restart Predi.' });
    return false;
  }
  return true;
}
async function apiGet(endpoint, cacheKey = endpoint, forceRefresh = false) {
  const hit = forceRefresh ? null : cached(cacheKey);
  if (hit) return hit;
  const response = await fetch(`${API_BASE}${endpoint}`, {
    headers: { 'X-Auth-Token': TOKEN, 'Accept': 'application/json' },
    signal: AbortSignal.timeout(15000)
  });
  const raw = await response.text();
  let data;
  try { data = raw ? JSON.parse(raw) : {}; } catch { data = { message: raw }; }
  if (!response.ok) {
    const err = new Error(data.message || data.error || `Football API returned HTTP ${response.status}`);
    err.status = response.status;
    if (response.status === 401 || response.status === 403) err.userMessage = 'The API token is invalid or your plan does not include this competition/data endpoint. Check your football-data.org account and token.';
    if (response.status === 429) err.userMessage = 'The football API rate limit was reached. Wait a little and try again.';
    throw err;
  }
  putCache(cacheKey, data);
  return data;
}
function sendApiError(res, err) {
  const status = err.status || 502;
  res.status(status).json({ error: 'Football data request failed', message: err.userMessage || err.message || 'Could not retrieve football data. Please try again.' });
}
function compExists(code) { return COMPETITIONS.some(c => c.code === String(code).toUpperCase()); }
function getComp(code) { return COMPETITIONS.find(c => c.code === String(code).toUpperCase()); }
function dateOnly(date) { return date.toISOString().slice(0, 10); }

app.get('/api/health', (_req, res) => res.json({ ok: true, apiTokenConfigured: Boolean(TOKEN && TOKEN !== 'PASTE_YOUR_API_TOKEN_HERE') }));
app.get('/api/competitions', (_req, res) => res.json({ competitions: COMPETITIONS, provider: 'football-data.org', apiTokenConfigured: Boolean(TOKEN && TOKEN !== 'PASTE_YOUR_API_TOKEN_HERE') }));

app.get('/api/competitions/:code/teams', async (req, res) => {
  const code = String(req.params.code).toUpperCase();
  if (!compExists(code)) return res.status(400).json({ message: 'Unsupported competition code.' });
  if (!requireToken(res)) return;
  try {
    const data = await apiGet(`/competitions/${code}/teams`, `teams:${code}`);
    res.json({ competition: data.competition || getComp(code), season: data.season || null, teams: data.teams || [] });
  } catch (err) { sendApiError(res, err); }
});

app.get('/api/competitions/:code/standings', async (req, res) => {
  const code = String(req.params.code).toUpperCase();
  if (!compExists(code)) return res.status(400).json({ message: 'Unsupported competition code.' });
  if (!requireToken(res)) return;
  try {
    const data = await apiGet(`/competitions/${code}/standings`, `standings:${code}`);
    res.json(data);
  } catch (err) { sendApiError(res, err); }
});

app.get('/api/competitions/:code/scorers', async (req, res) => {
  const code = String(req.params.code).toUpperCase();
  if (!compExists(code)) return res.status(400).json({ message: 'Unsupported competition code.' });
  if (!requireToken(res)) return;
  try {
    const data = await apiGet(`/competitions/${code}/scorers`, `scorers:${code}`);
    const scorers = (data.scorers || []).slice().sort((a, b) => {
      const goalsDiff = (b.goals || 0) - (a.goals || 0);
      if (goalsDiff !== 0) return goalsDiff;
      return (b.assists || 0) - (a.assists || 0);
    });
    res.json({ competition: getComp(code), scorers });
  } catch (err) { sendApiError(res, err); }
});

async function getCompetitionMatches(code, forceRefresh = false) {
  const to = new Date(); to.setDate(to.getDate() + 90);
  // Keep two seasons of results where the provider allows it. football-data.org
  // rejects any individual date range longer than 750 days, so fetch in 700-day
  // windows and combine the results.
  const from = new Date(Date.UTC(new Date().getUTCFullYear() - 2, 6, 1));
  const matchesById = new Map();
  let windowFrom = new Date(from);

  while (windowFrom <= to) {
    const windowTo = new Date(Math.min(
      windowFrom.getTime() + 700 * 24 * 60 * 60 * 1000,
      to.getTime()
    ));
    const endpoint = `/competitions/${code}/matches?dateFrom=${dateOnly(windowFrom)}&dateTo=${dateOnly(windowTo)}&limit=500`;
    const data = await apiGet(endpoint, `matches:${code}:${dateOnly(windowFrom)}:${dateOnly(windowTo)}`, forceRefresh);
    for (const match of data.matches || []) {
      if (match.id != null) matchesById.set(match.id, match);
    }
    windowFrom = new Date(windowTo);
    windowFrom.setUTCDate(windowFrom.getUTCDate() + 1);
  }

  return Array.from(matchesById.values());
}
app.get('/api/competitions/:code/matches', async (req, res) => {
  const code = String(req.params.code).toUpperCase();
  if (!compExists(code)) return res.status(400).json({ message: 'Unsupported competition code.' });
  if (!requireToken(res)) return;
  try {
    const matches = await getCompetitionMatches(code, req.query.refresh === '1');
    const status = String(req.query.status || 'ALL').toUpperCase();
    const filtered = status === 'FINISHED' ? matches.filter(m => {
      const fullTime = m.score?.fullTime, regularTime = m.score?.regularTime;
      const score = Number.isFinite(fullTime?.home) && Number.isFinite(fullTime?.away) ? fullTime : regularTime;
      const home = score?.home, away = score?.away;
      const hasScore = Number.isFinite(home) && Number.isFinite(away);
      const kickoff = new Date(m.utcDate || 0).getTime();
      const terminalNoResult = ['POSTPONED', 'CANCELLED', 'CANCELED', 'ABANDONED', 'SUSPENDED'].includes(m.status);
      return m.status === 'FINISHED' ? hasScore : !terminalNoResult && hasScore && Number.isFinite(kickoff) && Date.now() - kickoff > 4 * 60 * 60 * 1000;
    })
      : status === 'SCHEDULED' ? matches.filter(m => ['SCHEDULED', 'TIMED'].includes(m.status)) : matches;
    filtered.sort((a, b) => new Date(a.utcDate) - new Date(b.utcDate));
    res.json({ competition: getComp(code), count: filtered.length, matches: filtered });
  } catch (err) { sendApiError(res, err); }
});

app.get('/api/teams/:teamId', async (req, res) => {
  if (!/^\d+$/.test(req.params.teamId)) return res.status(400).json({ message: 'Team ID must be numeric.' });
  if (!requireToken(res)) return;
  try {
    const data = await apiGet(`/teams/${req.params.teamId}`, `team:${req.params.teamId}`);
    res.json(data);
  } catch (err) { sendApiError(res, err); }
});

function average(values) { return values.length ? values.reduce((s, n) => s + n, 0) / values.length : 1.25; }
function poisson(lambda, goals) {
  let result = Math.exp(-lambda);
  for (let i = 1; i <= goals; i++) result *= lambda / i;
  return result;
}
function teamForm(matches, teamId) {
  const games = matches.filter(m => m.status === 'FINISHED' && m.score && m.score.fullTime &&
    (String(m.homeTeam?.id) === String(teamId) || String(m.awayTeam?.id) === String(teamId)))
    .sort((a, b) => new Date(b.utcDate) - new Date(a.utcDate)).slice(0, 10);
  let gf = 0, ga = 0, wins = 0, draws = 0, losses = 0;
  for (const m of games) {
    const home = String(m.homeTeam.id) === String(teamId);
    const own = home ? m.score.fullTime.home : m.score.fullTime.away;
    const opp = home ? m.score.fullTime.away : m.score.fullTime.home;
    if (!Number.isFinite(own) || !Number.isFinite(opp)) continue;
    gf += own; ga += opp;
    if (own > opp) wins++; else if (own === opp) draws++; else losses++;
  }
  const n = games.length || 1;
  return { games: games.length, goalsFor: gf / n, goalsAgainst: ga / n, wins, draws, losses, points: wins * 3 + draws, recent: games };
}
app.get('/api/predict', async (req, res) => {
  const code = String(req.query.competition || '').toUpperCase();
  const homeId = String(req.query.homeTeamId || '');
  const awayId = String(req.query.awayTeamId || '');
  if (!compExists(code)) return res.status(400).json({ message: 'Choose a supported competition.' });
  if (!/^\d+$/.test(homeId) || !/^\d+$/.test(awayId) || homeId === awayId) return res.status(400).json({ message: 'Choose two different teams.' });
  if (!requireToken(res)) return;
  try {
    const matches = await getCompetitionMatches(code);
    const home = teamForm(matches, homeId), away = teamForm(matches, awayId);
    if (!home.games || !away.games) return res.status(422).json({ message: 'There are not enough completed matches in the API data to estimate both teams yet. Try again after matches have been played, or select another competition.' });
    const finished = matches.filter(m => m.status === 'FINISHED' && m.score?.fullTime && Number.isFinite(m.score.fullTime.home) && Number.isFinite(m.score.fullTime.away));
    const leagueGoals = finished.flatMap(m => [m.score.fullTime.home, m.score.fullTime.away]);
    const avgGoalPerTeam = average(leagueGoals);
    const leagueAvgFor = avgGoalPerTeam || 1.35;
    const homeAttack = home.goalsFor / leagueAvgFor;
    const awayAttack = away.goalsFor / leagueAvgFor;
    const homeDefence = home.goalsAgainst / leagueAvgFor;
    const awayDefence = away.goalsAgainst / leagueAvgFor;
    const venue = String(req.query.venue || 'HOME').toUpperCase();
    const homeBoost = venue === 'HOME' ? 1.12 : venue === 'NEUTRAL' ? 1 : 0.90;
    const awayBoost = venue === 'AWAY' ? 1.12 : venue === 'NEUTRAL' ? 1 : 0.90;
    const lambdaHome = Math.max(0.15, Math.min(4.5, leagueAvgFor * homeAttack * awayDefence * homeBoost));
    const lambdaAway = Math.max(0.15, Math.min(4.5, leagueAvgFor * awayAttack * homeDefence * awayBoost));
    const maxGoals = 10;
    let pHome = 0, pDraw = 0, pAway = 0, total = 0, best = { p: -1, home: 0, away: 0 };
    for (let h = 0; h <= maxGoals; h++) for (let a = 0; a <= maxGoals; a++) {
      const p = poisson(lambdaHome, h) * poisson(lambdaAway, a);
      total += p;
      if (h > a) pHome += p; else if (h === a) pDraw += p; else pAway += p;
      if (p > best.p) best = { p, home: h, away: a };
    }
    const homeFormSummary = { goalsFor: Number(home.goalsFor.toFixed(2)), goalsAgainst: Number(home.goalsAgainst.toFixed(2)), wins: home.wins, draws: home.draws, losses: home.losses };
    const awayFormSummary = { goalsFor: Number(away.goalsFor.toFixed(2)), goalsAgainst: Number(away.goalsAgainst.toFixed(2)), wins: away.wins, draws: away.draws, losses: away.losses };
    res.json({ competition: getComp(code), probabilities: { homeWin: pHome / total, draw: pDraw / total, awayWin: pAway / total },
      expectedGoals: { home: Number(lambdaHome.toFixed(2)), away: Number(lambdaAway.toFixed(2)) },
      mostLikelyScore: { home: best.home, away: best.away }, sampleSize: { home: home.games, away: away.games },
      form: { home: homeFormSummary, away: awayFormSummary },
      explanation: {
        leagueAverageGoals: Number(leagueAvgFor.toFixed(2)),
        venue: venue,
        venueMultipliers: { home: homeBoost, away: awayBoost },
        attackStrength: { home: Number(homeAttack.toFixed(2)), away: Number(awayAttack.toFixed(2)) },
        defensiveConcession: { home: Number(homeDefence.toFixed(2)), away: Number(awayDefence.toFixed(2)) },
        sampleWindow: 10,
        model: 'Independent Poisson goal model',
        included: ['Last up to 10 completed matches', 'Average goals scored and conceded', 'Competition scoring baseline', 'Selected venue adjustment'],
        excluded: ['Verified injuries and suspensions', 'Confirmed starting lineups', 'Expected goals (xG)', 'Rest days and travel', 'Betting-market odds']
      },
      squadNews: { status: 'unavailable', provider: 'football-data.org integration', injuries: null, lineups: null,
        message: 'The current connected data feed does not provide verified injury reports. Starting-lineup data may be available match by match when the provider supplies it. Squad news is not included in these probabilities.' },
      note: 'Estimates are based on up to 10 recent completed matches per team and a Poisson goal model. They are not guarantees.' });
  } catch (err) { sendApiError(res, err); }
});

app.get('*', (_req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));
app.listen(PORT, () => console.log(`Predi is running at http://localhost:${PORT}`));
