const $ = (id) => document.getElementById(id);
const state = { competition: 'PL', competitions: [], teams: [], matches: [], standings: null, topScorers: [], filter: 'ALL', topPlayerFilter: 'ASSISTS', apiTokenConfigured: false, userPredictions: [], username: '' };

function esc(value) { return String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch])); }
function dateLabel(iso) { if (!iso) return 'TBD'; const d = new Date(iso); return Number.isNaN(d.getTime()) ? 'TBD' : d.toLocaleDateString(undefined, {month:'short',day:'numeric'}); }
function timeLabel(iso) { if (!iso) return ''; const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString(undefined,{hour:'2-digit',minute:'2-digit'}); }
function teamName(team) { return team?.shortName || team?.name || 'Unknown team'; }
function notice(message, type='') { const el = $('notice'); if (!el) return; el.textContent = message; el.className = `notice ${type}`; el.hidden = !message; }
function loadUsername() { try { return (localStorage.getItem('predi-username') || '').trim().slice(0, 24); } catch { return ''; } }
function saveUsername() { const input = $('predictionUsername'); const value = (input?.value || '').trim().slice(0, 24); if (!value) { notice('Enter a username first.', 'error'); return; } state.username = value; try { localStorage.setItem('predi-username', value); } catch {} renderUserPredictionTracker(); updateWelcomeGreeting(); const status = $('usernameSaveStatus'); if (status) status.textContent = 'Saved on this device'; notice(`Display name saved as ${value}.`, 'success'); }
function displayName() { return state.username || 'You'; }
function updateWelcomeGreeting() {
  const badge = document.querySelector('.hero-badge');
  if (!badge) return;
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const name = state.username ? `, ${state.username}` : '';
  badge.textContent = `${greeting}${name}`;
  badge.setAttribute('aria-label', `${greeting}${name}`);
}
function predictionDayLabel(iso) { const date = new Date(iso || Date.now()); return Number.isNaN(date.getTime()) ? 'Date unknown' : date.toLocaleDateString(undefined, {weekday:'long', year:'numeric', month:'long', day:'numeric'}); }
function loadUserPredictions() {
  try {
    const raw = localStorage.getItem('predi-user-predictions');
    return raw ? JSON.parse(raw) : [];
  } catch { return []; }
}
function saveUserPredictions() {
  try { localStorage.setItem('predi-user-predictions', JSON.stringify(state.userPredictions)); } catch {}
}
function renderLocalResults() {
  state.teams = []; state.matches = []; state.standings = null; state.topScorers = [];
  $('teamCount').textContent = '0';
  $('matchCount').textContent = '0';
  $('seasonLabel').textContent = 'Setup';
  $('homeTeam').innerHTML = '<option value="">API token required</option>';
  $('awayTeam').innerHTML = '<option value="">API token required</option>';
  $('fixturesList').innerHTML = '<div class="empty-state">Add your football-data.org token to unlock live fixtures and league data.</div>';
  $('standingsContent').innerHTML = '<div class="empty-state">Standings will appear after the API token is configured.</div>';
  const teamRatingsBox = $('teamRatings');
  if (teamRatingsBox) teamRatingsBox.innerHTML = '<div class="empty-state">Team ratings appear when match data is available.</div>';
  const playersBox = $('playersContent');
  if (playersBox) playersBox.innerHTML = '<p class="muted">Choose a club after the API is connected.</p>';
  $('h2hResult').innerHTML = '<p class="muted">Head-to-head data will appear after the API is available.</p>';
  $('predictionResult').hidden = true;
  $('evaluationMatrix').hidden = true;
  $('matrixBody').innerHTML = '<tr><td colspan="4">No analysis available yet.</td></tr>';
  const cells = document.querySelectorAll('.heat-cell');
  cells.forEach(cell => cell.classList.remove('warm', 'cool', 'neutral'));
  renderUserPredictionTracker();
}

function setActiveView(view) {
  const navLinks = document.querySelectorAll('.nav-link');
  navLinks.forEach(link => {
    const isActive = link.dataset.view === view;
    link.classList.toggle('active', isActive);
  });

  const panels = document.querySelectorAll('.view-panel');
  panels.forEach(panel => {
    const sameView = panel.classList.contains(view);
    panel.classList.toggle('is-visible', sameView);
  });

  const overviewBlocks = document.querySelectorAll('.top-hero-visual, .section-head, #overview, #notice');
  overviewBlocks.forEach(block => {
    const shouldShow = view === 'overview';
    block.classList.toggle('is-visible', shouldShow);
  });
}

async function api(path) {
  const response = await fetch(path);
  let data = {};
  try { data = await response.json(); } catch {}
  if (!response.ok) throw new Error(data.message || data.error || `Request failed (${response.status})`);
  return data;
}
function setApiStatus(ok, text, sub='') {
  const dot = $('apiDot');
  const status = $('apiStatus');
  const subStatus = $('apiSubStatus');
  if (dot) dot.className = `dot ${ok === true ? 'good' : ok === false ? 'bad' : ''}`;
  if (status) status.textContent = text;
  if (subStatus) subStatus.textContent = sub;
}
function bindInviteActions() {
  const inviteButton = $('copyInviteLink');
  if (inviteButton) inviteButton.addEventListener('click', copyInviteLink);
}
async function init() {
  state.userPredictions = loadUserPredictions();
  state.username = loadUsername();
  updateWelcomeGreeting();
  const usernameInput = $('predictionUsername'); if (usernameInput) usernameInput.value = state.username;
  const usernameButton = $('savePredictionUsername'); if (usernameButton) usernameButton.addEventListener('click', saveUsername);
  renderInviteLink();
  bindInviteActions();
  try {
    const data = await api('/api/competitions');
    state.competitions = data.competitions || [];
    state.apiTokenConfigured = data.apiTokenConfigured;
    $('competitionSelect').innerHTML = state.competitions.map(c => `<option value="${esc(c.code)}">${esc(c.name)}</option>`).join('');
    $('competitionSelect').value = state.competition;
    if (state.apiTokenConfigured) setApiStatus(null, 'API configured', 'Checking competition access');
    else {
      setApiStatus(false, 'API token needed', 'Finish the setup in .env');
      notice('Predi is running, but live data needs an API token. Follow README.md: copy .env.example to .env, add your football-data.org token, and restart the server.', 'error');
      $('fixturesList').innerHTML = '<div class="empty-state">Add your API token to load real fixtures and teams. Predi will not invent live match data.</div>';
      $('standingsContent').innerHTML = '<div class="empty-state">Standings will appear after the API token is configured.</div>';
    }
    await loadCompetition();
  } catch (err) {
    setApiStatus(false, 'Server unavailable', 'Start Predi with npm start');
    notice(`Could not connect to Predi's backend: ${err.message}. Make sure you started the server and opened http://localhost:3000.`, 'error');
  }
}
async function loadCompetition() {
  state.competition = $('competitionSelect').value;
  state.teams = []; state.matches = []; state.standings = null; state.topScorers = [];
  $('predictionResult').hidden = true;
  $('teamCount').textContent = '—'; $('matchCount').textContent = '—'; $('seasonLabel').textContent = '—';
  if (!state.apiTokenConfigured) { renderLocalResults(); return; }
  $('homeTeam').innerHTML = '<option>Loading teams…</option>';
  $('awayTeam').innerHTML = '<option>Loading teams…</option>';
  $('fixturesList').innerHTML = '<div class="skeleton">Loading competition matches…</div>';
  $('standingsContent').innerHTML = '<div class="skeleton">Loading standings…</div>';
  try {
    const [teamData, matchData, tableData, scorersData] = await Promise.all([
      api(`/api/competitions/${state.competition}/teams`),
      api(`/api/competitions/${state.competition}/matches${state.forceRefresh ? '?refresh=1' : ''}`),
      api(`/api/competitions/${state.competition}/standings`).catch(() => null),
      api(`/api/competitions/${state.competition}/scorers`).catch(() => ({ scorers: [] }))
    ]);
    state.teams = teamData.teams || [];
    state.matches = matchData.matches || [];
    state.standings = tableData;
    state.topScorers = scorersData.scorers || [];
    const comp = state.competitions.find(c => c.code === state.competition);
    $('teamCount').textContent = state.teams.length || '—';
    $('matchCount').textContent = state.matches.length;
    const season = teamData.season;
    $('seasonLabel').textContent = season?.startDate ? `${new Date(season.startDate).getFullYear()}/${String(new Date(season.endDate).getFullYear()).slice(-2)}` : 'Current';
    setApiStatus(true, 'Live data connected', comp?.name || 'football-data.org');
    notice('', '');
    fillTeamSelects(); renderFixtures(); renderStandings(); renderTopScorers(); renderTeamRatings(); renderPlayers(); renderUserPredictionTracker();
    if (!state.teams.length) notice('The API returned no teams for this competition. Your plan may not include this competition, or the current season data may not be available.', 'error');
  } catch (err) {
    setApiStatus(false, 'Data unavailable', 'Check token and plan');
    notice(`${err.message} If the token is valid, check whether your football-data.org plan includes ${state.competitions.find(c=>c.code===state.competition)?.name || state.competition}.`, 'error');
    $('homeTeam').innerHTML = '<option value="">Teams unavailable</option>';
    $('awayTeam').innerHTML = '<option value="">Teams unavailable</option>';
    $('fixturesList').innerHTML = '<div class="empty-state">No live fixtures loaded. Fix the API setup, then use Refresh.</div>';
    $('standingsContent').innerHTML = '<div class="empty-state">Standings are not available.</div>';
  }
}
function fillSelect(id, teams, selectedId) {
  const el = $(id); const old = selectedId || el.value;
  el.innerHTML = teams.map(t => `<option value="${esc(t.id)}">${esc(teamName(t))}</option>`).join('');
  if (teams.some(t => String(t.id) === String(old))) el.value = old;
}
function fillTeamSelects() {
  const old = {home:$('homeTeam').value, away:$('awayTeam').value, h2ha:$('h2hTeamA').value, h2hb:$('h2hTeamB').value, player:$('playerTeam') ? $('playerTeam').value : ''};
  const ids = ['homeTeam','awayTeam','h2hTeamA','h2hTeamB'];
  if ($('playerTeam')) ids.push('playerTeam');
  ids.forEach(id => fillSelect(id, state.teams, ({homeTeam:old.home,awayTeam:old.away,h2hTeamA:old.h2ha,h2hTeamB:old.h2hb,playerTeam:old.player})[id]));
  if (state.teams.length > 1) {
    if ($('homeTeam').value === $('awayTeam').value) $('awayTeam').selectedIndex = 1;
    if ($('h2hTeamA') && $('h2hTeamA').value === $('h2hTeamB').value) $('h2hTeamB').selectedIndex = 1;
  }
}
function crest(team, cls='team-crest') { return team?.crest ? `<img class="${cls}" src="${esc(team.crest)}" alt="" loading="lazy" onerror="this.style.display='none'">` : ''; }
function finalScore(match) {
  // football-data.org may provide a full-time score or, for some match states,
  // only a regular-time score. Return null unless both goals are numeric.
  const fullTime = match?.score?.fullTime;
  if (Number.isFinite(fullTime?.home) && Number.isFinite(fullTime?.away)) return fullTime;
  const regularTime = match?.score?.regularTime;
  if (Number.isFinite(regularTime?.home) && Number.isFinite(regularTime?.away)) return regularTime;
  return null;
}
function hasFinalScore(match) {
  return finalScore(match) !== null;
}
function isFinishedFixture(match) {
  if (!match) return false;
  if (match.status === 'FINISHED') return hasFinalScore(match);
  // Some feeds update the score before updating the status. Only infer full time
  // when a complete score exists, the kickoff was over four hours ago, and the
  // provider has not marked the match postponed/cancelled/abandoned.
  const terminalNoResult = ['POSTPONED','CANCELLED','CANCELED','ABANDONED','SUSPENDED'].includes(match.status);
  const kickoff = new Date(match.utcDate || 0).getTime();
  return !terminalNoResult && hasFinalScore(match) && Number.isFinite(kickoff) && Date.now() - kickoff > 4 * 60 * 60 * 1000;
}
function renderFixtures() {
  const now = Date.now();
  const cutoffPast = now - 14 * 24 * 60 * 60 * 1000;
  const cutoffFuture = now + 14 * 24 * 60 * 60 * 1000;
  const list = state.matches.filter(m => {
    const kickoff = new Date(m.utcDate || 0).getTime();
    const finished = isFinishedFixture(m);
    const status = String(m.status || '').toUpperCase();
    const terminal = ['POSTPONED','CANCELLED','CANCELED','ABANDONED','SUSPENDED'].includes(status);
    const stale = Number.isFinite(kickoff) && kickoff < now - 4 * 60 * 60 * 1000 && !finished && !terminal && !['IN_PLAY','PAUSED'].includes(status);
    if (state.filter === 'FINISHED') return finished;
    if (state.filter === 'SCHEDULED') return !finished && !stale && ['SCHEDULED','TIMED'].includes(status);
    return (finished && kickoff >= cutoffPast) || (!finished && !stale && kickoff <= cutoffFuture) || (stale && kickoff >= cutoffPast);
  });
  const sorted = [...list].sort((a,b) => {
    const af = isFinishedFixture(a), bf = isFinishedFixture(b);
    if (state.filter === 'ALL' && af !== bf) return af ? -1 : 1;
    return state.filter === 'FINISHED' ? new Date(b.utcDate)-new Date(a.utcDate) : new Date(a.utcDate)-new Date(b.utcDate);
  }).slice(0, 30);
  if (!sorted.length) { $('fixturesList').innerHTML = '<div class="empty-state">No recent matches found for this filter. Use Refresh to check for updates.</div>'; return; }
  $('fixturesList').innerHTML = sorted.map(m => {
    const result = finalScore(m);
    const finished = isFinishedFixture(m);
    const kickoff = new Date(m.utcDate || 0).getTime();
    const statusValue = String(m.status || '').toUpperCase();
    const terminal = ['POSTPONED','CANCELLED','CANCELED','ABANDONED','SUSPENDED'].includes(statusValue);
    const stale = Number.isFinite(kickoff) && Date.now() - kickoff > 4 * 60 * 60 * 1000 && !finished && !terminal && !['IN_PLAY','PAUSED'].includes(statusValue);
    const score = finished && result ? `${result.home} – ${result.away}` : ['IN_PLAY','PAUSED'].includes(statusValue) ? (result ? `${result.home} – ${result.away}` : 'LIVE') : stale ? 'Result pending' : terminal ? statusValue : timeLabel(m.utcDate);
    const status = finished ? 'FULL TIME' : ['IN_PLAY','PAUSED'].includes(statusValue) ? 'LIVE' : terminal ? statusValue : stale ? 'RESULT PENDING' : 'UPCOMING';
    return `<article class="fixture-card"><div class="fixture-date"><b>${esc(dateLabel(m.utcDate))}</b>${esc(m.matchday ? `Round ${m.matchday}` : '')}</div><div class="fixture-teams"><div class="fixture-team">${crest(m.homeTeam)}<span>${esc(teamName(m.homeTeam))}</span></div><div class="fixture-team">${crest(m.awayTeam)}<span>${esc(teamName(m.awayTeam))}</span></div></div><div class="fixture-score">${esc(score)}<small><span class="status-tag">${esc(status)}</span></small></div></article>`;
  }).join('');
}
function getRecentForm(teamId) {
  const recentMatches = state.matches
    .filter(m => finishedScore(m) && (String(m.homeTeam?.id) === String(teamId) || String(m.awayTeam?.id) === String(teamId)))
    .sort((a, b) => new Date(b.utcDate) - new Date(a.utcDate))
    .slice(0, 5);

  return recentMatches.map(match => {
    const isHome = String(match.homeTeam?.id) === String(teamId);
    const goalsFor = isHome ? match.score.fullTime.home : match.score.fullTime.away;
    const goalsAgainst = isHome ? match.score.fullTime.away : match.score.fullTime.home;

    if (goalsFor > goalsAgainst) return 'win';
    if (goalsFor < goalsAgainst) return 'loss';
    return 'draw';
  });
}

function renderStandings() {
  const standings = state.standings?.standings?.find(s => s.type === 'TOTAL') || state.standings?.standings?.[0];
  if (!standings?.table?.length) { $('standingsContent').innerHTML = '<div class="empty-state">Standings are not available for this competition or API plan.</div>'; return; }

  const leader = standings.table[0];
  const topGoalDiff = standings.table.reduce((best, team) => Math.max(best, Number(team.goalDifference || 0)), 0);
  const avgGoals = standings.table.reduce((sum, team) => sum + (Number(team.goalsFor || 0) + Number(team.goalsAgainst || 0)), 0) / Math.max(1, standings.table.length * 2);

  $('standingsContent').innerHTML = `
    <div class="standings-shell">
      <div class="standings-summary">
        <div class="summary-stat">
          <span>Leader</span>
          <strong>${esc(teamName(leader.team))}</strong>
        </div>
        <div class="summary-stat">
          <span>Best GD</span>
          <strong>${topGoalDiff > 0 ? '+' : ''}${topGoalDiff}</strong>
        </div>
        <div class="summary-stat">
          <span>Avg goals</span>
          <strong>${avgGoals.toFixed(1)}</strong>
        </div>
      </div>
      <div class="standings-table-wrap">
        <table class="standings-table">
          <thead>
            <tr>
              <th>#</th>
              <th>Club</th>
              <th>P</th>
              <th>GD</th>
              <th>Pts</th>
              <th>Form</th>
            </tr>
          </thead>
          <tbody>
            ${standings.table.slice(0,20).map(t => {
              const form = getRecentForm(t.team.id);
              const formMarkup = form.length ? form.map(result => `<span class="form-arrow ${result}" aria-label="${result}">${result === 'win' ? 'W' : result === 'loss' ? 'L' : 'D'}</span>`).join('') : '<span class="form-arrow draw" aria-label="no recent data">•</span>';
              return `
                <tr>
                  <td class="rank">${t.position}</td>
                  <td class="club-cell">${crest(t.team)}<span>${esc(teamName(t.team))}</span></td>
                  <td>${t.playedGames ?? 0}</td>
                  <td>${Number(t.goalDifference) > 0 ? '+' : ''}${t.goalDifference ?? 0}</td>
                  <td><b>${t.points ?? 0}</b></td>
                  <td><div class="recent-form">${formMarkup}</div></td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;
}
function renderTopScorers() {
  const el = $('topScorers');
  if (!el) return;

  const source = [...(state.topScorers || [])];
  if (!source.length) {
    el.innerHTML = '<div class="empty-state">Scoring data will appear when the API returns competition leaders.</div>';
    return;
  }

  const ranked = source.sort((a, b) => {
    const aGoals = Number(a.goals || 0);
    const bGoals = Number(b.goals || 0);
    const aAssists = Number(a.assists || 0);
    const bAssists = Number(b.assists || 0);
    if (state.topPlayerFilter === 'COMBINED') return (bGoals + bAssists) - (aGoals + aAssists) || bAssists - aAssists;
    return bAssists - aAssists || bGoals - aGoals;
  }).slice(0, 6);

  el.innerHTML = ranked.map((entry, index) => {
    const player = entry.player || {};
    const team = entry.team || {};
    const goals = Number(entry.goals || 0);
    const assists = Number(entry.assists || 0);
    const combined = goals + assists;
    let primaryLabel = '⚽';
    let primaryValue = goals;
    let secondaryLabel = '🎯';
    let secondaryValue = assists;

    if (state.topPlayerFilter === 'COMBINED') {
      primaryLabel = '⚽';
      primaryValue = combined;
      secondaryLabel = '🎯';
      secondaryValue = assists;
    } else {
      primaryLabel = '🎯';
      primaryValue = assists;
      secondaryLabel = '⚽';
      secondaryValue = goals;
    }

    return `
      <div class="top-player-row">
        <div class="player-rank">${index + 1}</div>
        <div class="player-meta">
          <strong>${esc(player.name || 'Unknown player')}</strong>
          <small>${esc(team.name || 'Unknown club')}</small>
        </div>
        <div class="player-metrics">
          <span>${primaryLabel} ${primaryValue}</span>
          <span>${secondaryLabel} ${secondaryValue}</span>
        </div>
      </div>
    `;
  }).join('');
}
function renderTeamRatings() {
  const ratingsBox = $('teamRatings');
  if (!ratingsBox) return; // Team ratings panel was removed from the interface.
  const finished = state.matches.filter(m => finishedScore(m));
  if (!finished.length || !state.teams.length) { $('teamRatings').innerHTML = '<div class="empty-state">No completed match data is available for ratings yet.</div>'; return; }
  const valid = finished.filter(m => Number.isFinite(m.score.fullTime.home) && Number.isFinite(m.score.fullTime.away));
  const allGoals = valid.reduce((sum,m)=>sum+m.score.fullTime.home+m.score.fullTime.away,0);
  const leagueGoalsPerTeam = valid.length ? allGoals/(valid.length*2) : 1;
  const rows = state.teams.map(team => {
    const games = valid.filter(m=>String(m.homeTeam?.id)===String(team.id)||String(m.awayTeam?.id)===String(team.id)).sort((a,b)=>new Date(b.utcDate)-new Date(a.utcDate)).slice(0,10);
    if (!games.length) return null;
    let gf=0,ga=0;
    games.forEach(m=>{const isHome=String(m.homeTeam.id)===String(team.id);gf+=isHome?m.score.fullTime.home:m.score.fullTime.away;ga+=isHome?m.score.fullTime.away:m.score.fullTime.home;});
    const attack=Math.round((gf/games.length/Math.max(.1,leagueGoalsPerTeam))*100);
    const defence=Math.round((ga/games.length/Math.max(.1,leagueGoalsPerTeam))*100);
    return {team,attack,defence,games:games.length};
  }).filter(Boolean).sort((a,b)=>b.attack-a.attack).slice(0,10);
  if (!rows.length) { $('teamRatings').innerHTML = '<div class="empty-state">No recent team ratings are available yet.</div>'; return; }
  $('teamRatings').innerHTML = `<table class="standings-table"><thead><tr><th>Club</th><th>Attack</th><th>Goals against</th></tr></thead><tbody>${rows.map(r=>`<tr><td>${crest(r.team)}${esc(teamName(r.team))}<small style="display:block;color:#8b978e;font-size:8px;margin-top:3px">Last ${r.games} games</small></td><td><b>${r.attack}</b></td><td>${r.defence}</td></tr>`).join('')}</tbody></table>`;
}
function initials(name) { return String(name || '?').split(/\s+/).slice(0,2).map(x=>x[0]||'').join('').toUpperCase(); }
function renderPlayers() {
  const playerSelect = $('playerTeam');
  const playersBox = $('playersContent');
  if (!playerSelect || !playersBox) return;
  const id = playerSelect.value; const team = state.teams.find(t => String(t.id) === String(id));
  if (!team) { playersBox.innerHTML = '<p class="muted">Choose a club to see squad information when supplied by the data provider.</p>'; return; }
  const squad = Array.isArray(team.squad) ? team.squad : [];
  if (!squad.length) {
    playersBox.innerHTML = `<div class="player-item"><span class="player-avatar">${esc(initials(teamName(team)))}</span><span><b>${esc(teamName(team))}</b><small>Squad details are not included in this competition response. This is an API data limitation, not a prediction input.</small></span></div>`;
    return;
  }
  playersBox.innerHTML = squad.slice(0,8).map(p=>`<div class="player-item"><span class="player-avatar">${esc(initials(p.name))}</span><span><b>${esc(p.name)}</b><small>${esc(p.position || 'Squad member')}${p.nationality ? ` · ${esc(p.nationality)}` : ''}</small></span></div>`).join('');
}
async function submitPrediction(event) {
  event.preventDefault();
  const homeId = $('homeTeam').value, awayId = $('awayTeam').value;
  if (!homeId || !awayId || homeId === awayId) { notice('Choose two different teams to make a prediction.', 'error'); return; }
  const btn = $('predictBtn'); btn.disabled = true; btn.setAttribute('aria-busy', 'true'); btn.textContent = 'Analysing recent form…';
  try {
    const params = new URLSearchParams({competition:state.competition,homeTeamId:homeId,awayTeamId:awayId,venue:$('venue').value});
    const result = await api(`/api/predict?${params}`);
    const homeTeam = state.teams.find(t=>String(t.id)===homeId), awayTeam = state.teams.find(t=>String(t.id)===awayId);
    renderPrediction(result, homeTeam, awayTeam);
    notice('Prediction generated from the available completed match data.', 'success');
  } catch (err) { notice(err.message, 'error'); }
  finally { btn.disabled = false; btn.removeAttribute('aria-busy'); btn.innerHTML = 'Analyse match <span>↗</span>'; }
}
function isPredictionLocked(prediction) {
  if (!prediction) return false;
  const lockedStatuses = ['IN_PLAY', 'PAUSED', 'FINISHED'];
  let match = prediction.matchId != null
    ? (state.matches || []).find(item => String(item.id) === String(prediction.matchId))
    : null;
  if (!match && prediction.homeTeamId != null && prediction.awayTeamId != null) {
    if (prediction.matchDate) {
      match = (state.matches || []).find(item =>
        String(item.homeTeam?.id) === String(prediction.homeTeamId) &&
        String(item.awayTeam?.id) === String(prediction.awayTeamId) &&
        Math.abs(new Date(item.utcDate || 0).getTime() - new Date(prediction.matchDate).getTime()) < 36 * 60 * 60 * 1000
      );
    }
    if (!match) {
      match = (state.matches || []).filter(item =>
        String(item.homeTeam?.id) === String(prediction.homeTeamId) &&
        String(item.awayTeam?.id) === String(prediction.awayTeamId) &&
        ['SCHEDULED', 'TIMED', 'IN_PLAY', 'PAUSED', 'FINISHED'].includes(item.status)
      ).sort((a, b) => new Date(a.utcDate || 0) - new Date(b.utcDate || 0))[0];
    }
  }
  if (match && lockedStatuses.includes(match.status)) return true;
  const kickoff = prediction.matchDate || match?.utcDate;
  return Boolean(kickoff && new Date(kickoff).getTime() <= Date.now());
}

document.addEventListener('click', event => {
  const button = event.target.closest('[data-delete-prediction]');
  if (!button) return;
  const id = button.getAttribute('data-delete-prediction');
  const prediction = state.userPredictions.find(item => String(item.id) === String(id));
  if (!prediction) return;
  if (isPredictionLocked(prediction) || evaluateUserPrediction(prediction).status === 'FINISHED') {
    notice('This prediction is locked because the match has started.', 'error');
    renderUserPredictionTracker();
    return;
  }
  state.userPredictions = state.userPredictions.filter(item => String(item.id) !== String(id));
  saveUserPredictions();
  renderUserPredictionTracker();
  notice('Prediction deleted.', 'success');
});

function saveUserPrediction() {
  const homeId = $('homeTeam').value;
  const awayId = $('awayTeam').value;
  const homeTeam = state.teams.find(t => String(t.id) === String(homeId));
  const awayTeam = state.teams.find(t => String(t.id) === String(awayId));
  if (!homeId || !awayId || homeId === awayId) {
    notice('Choose two different teams before saving your prediction.', 'error');
    return;
  }

  const outcome = $('userOutcome').value;
  const homeScoreInput = $('userHomeScore').value.trim();
  const awayScoreInput = $('userAwayScore').value.trim();
  const scorePredictionProvided = homeScoreInput !== '' && awayScoreInput !== '';
  if ((homeScoreInput !== '' || awayScoreInput !== '') && !scorePredictionProvided) {
    notice('For an optional exact score, enter goals for both teams or leave both fields blank.', 'error'); return;
  }
  const predHome = scorePredictionProvided ? Number(homeScoreInput) : null;
  const predAway = scorePredictionProvided ? Number(awayScoreInput) : null;
  if (scorePredictionProvided && (![predHome, predAway].every(Number.isInteger) || predHome < 0 || predAway < 0 || predHome > 9 || predAway > 9)) {
    notice('Enter a whole-number score between 0 and 9 for each team.', 'error'); return;
  }
  const savedAt = new Date().toISOString();
  const upcomingFixture = (state.matches || []).filter(match =>
    ['SCHEDULED','TIMED'].includes(match.status) &&
    String(match.homeTeam?.id) === String(homeId) &&
    String(match.awayTeam?.id) === String(awayId) &&
    (!match.utcDate || new Date(match.utcDate) >= new Date(savedAt))
  ).sort((a,b) => new Date(a.utcDate || 0) - new Date(b.utcDate || 0))[0];
  const startedFixture = (state.matches || []).find(match =>
    ['IN_PLAY', 'PAUSED'].includes(match.status) &&
    String(match.homeTeam?.id) === String(homeId) &&
    String(match.awayTeam?.id) === String(awayId)
  );
  if (startedFixture) {
    notice('This match has already started. Predictions are locked at kickoff.', 'error');
    return;
  }
  if (upcomingFixture && new Date(upcomingFixture.utcDate || 0).getTime() <= Date.now()) {
    notice('This match has already started. Predictions are locked at kickoff.', 'error');
    return;
  }
  const alreadySavedForMatch = upcomingFixture && state.userPredictions.some(item =>
    String(item.matchId) === String(upcomingFixture.id) && item.matchId != null
  );
  if (alreadySavedForMatch) {
    notice('You already have a saved prediction for this match. Delete it before kickoff if you want to replace it.', 'error');
    return;
  }
  const prediction = {
    id: `${Date.now()}-${homeId}-${awayId}`,
    matchId: upcomingFixture?.id ?? null,
    matchDate: upcomingFixture?.utcDate ?? null,
    competition: state.competition,
    homeTeamId: homeId,
    awayTeamId: awayId,
    homeTeamName: teamName(homeTeam),
    awayTeamName: teamName(awayTeam),
    venue: $('venue').value,
    confidence: $('predictionConfidence')?.value || 'MEDIUM',
    userOutcome: outcome,
    scorePredictionProvided,
    ...(scorePredictionProvided ? { predictedHomeScore: predHome, predictedAwayScore: predAway } : {}),
    savedAt
  };

  state.userPredictions = [prediction, ...state.userPredictions];
  saveUserPredictions();
  renderUserPredictionTracker();
  notice('Your prediction has been saved. The app will compare it with the final result once the match is finished.', 'success');
}
function valueToPremiumBar(percent) {
  const p = Math.max(0, Math.min(100, Number(percent) || 0));
  const low = '#d94f4f';
  const mid = '#f0b36d';
  const high = '#1e9d5c';
  if (p <= 35) return `linear-gradient(90deg, ${low} 0%, #ef7c62 42%, #f7c989 100%)`;
  if (p <= 65) return `linear-gradient(90deg, ${low} 0%, ${mid} 38%, #9ad9a2 72%, #63be7d 100%)`;
  return `linear-gradient(90deg, #d94f4f 0%, #d9a55a 22%, #7ad1a7 62%, ${high} 100%)`;
}

function getOutcomeLabel(scoreA, scoreB) {
  if (scoreA > scoreB) return 'HOME';
  if (scoreA < scoreB) return 'AWAY';
  return 'DRAW';
}
function evaluateUserPrediction(prediction) {
  // Prefer the exact scheduled fixture saved with the pick. Never score a future pick
  // against an older meeting between the same clubs.
  let actualMatch = prediction.matchId != null
    ? state.matches.find(match => String(match.id) === String(prediction.matchId) && isFinishedFixture(match))
    : null;

  // Legacy picks may be matched only when they saved an explicit fixture date.
  // Never attach a new pick with no fixture ID/date to a previous finished meeting.
  if (!actualMatch && !prediction.matchId && prediction.matchDate) {
    const savedFixtureDate = new Date(prediction.matchDate).getTime();
    actualMatch = state.matches.find(match =>
      match.status === 'FINISHED' &&
      String(match.homeTeam?.id) === String(prediction.homeTeamId) &&
      String(match.awayTeam?.id) === String(prediction.awayTeamId) &&
      Number.isFinite(savedFixtureDate) &&
      Math.abs(new Date(match.utcDate || 0).getTime() - savedFixtureDate) < 36 * 60 * 60 * 1000
    ) || null;
  }

  if (!actualMatch) {
    return {
      ...prediction,
      status: 'PENDING',
      outcome: 'Pending',
      points: 0,
      exactScore: false,
      correctOutcome: false,
      display: 'Pending · awaiting final score'
    };
  }

  const actualHome = Number(actualMatch.score?.fullTime?.home);
  const actualAway = Number(actualMatch.score?.fullTime?.away);
  if (!Number.isFinite(actualHome) || !Number.isFinite(actualAway)) {
    return {...prediction,status:'PENDING',outcome:'Pending',points:0,exactScore:false,correctOutcome:false,display:'Pending · final score unavailable'};
  }
  const actualOutcome = getOutcomeLabel(actualHome, actualAway);
  const predictedOutcome = prediction.userOutcome;
  const scorePredictionProvided = prediction.scorePredictionProvided === true &&
    Number.isInteger(Number(prediction.predictedHomeScore)) && Number.isInteger(Number(prediction.predictedAwayScore));
  const exactScore = scorePredictionProvided && actualHome === Number(prediction.predictedHomeScore) &&
    actualAway === Number(prediction.predictedAwayScore);
  const correctOutcome = actualOutcome === predictedOutcome;
  const points = correctOutcome ? 3 : 0;
  return {
    ...prediction, actualHome, actualAway, actualOutcome, status:'FINISHED',
    points, exactScore, correctOutcome,
    display: exactScore ? 'Exact score' : correctOutcome ? 'Correct outcome' : 'Incorrect outcome'
  };
}
function getCurrentStreak(predictions) {
  const finished = predictions.filter(item => item.status === 'FINISHED').slice().reverse();
  let streak = 0;
  for (const item of finished) {
    if (item.correctOutcome) streak += 1;
    else break;
  }
  return streak;
}
function getLeaderboardEntries(predictions) {
  const totalPoints = predictions.filter(item => item.status === 'FINISHED').reduce((sum, item) => sum + Number(item.points || 0), 0);
  const currentStreak = getCurrentStreak(predictions);
  // Keep this honest: predictions are stored locally, so there is no shared leaderboard.
  return [{ name: displayName(), points: totalPoints, streak: currentStreak, rank: '—' }];
}
function generateInviteLink() {
  const code = localStorage.getItem('predi-invite-code') || `predi-${Math.random().toString(36).slice(2, 8)}`;
  localStorage.setItem('predi-invite-code', code);
  const url = new URL(window.location.href);
  url.searchParams.set('challenge', code);
  return url.toString();
}
function renderInviteLink() {
  const inviteLink = $('inviteLink');
  if (!inviteLink) return;
  const link = generateInviteLink();
  inviteLink.href = link;
  inviteLink.textContent = link.replace(/^https?:\/\//, '').replace(/\?.*$/, '');
}
async function copyInviteLink() {
  const inviteLink = $('inviteLink');
  if (!inviteLink) return;
  const link = inviteLink.href || generateInviteLink();
  try {
    await navigator.clipboard.writeText(link);
    const button = $('copyInviteLink');
    if (button) {
      const label = button.textContent;
      button.textContent = 'Copied';
      setTimeout(() => { button.textContent = label; }, 1400);
    }
    notice('Challenge link copied. Share it with a friend to compare predictions.', 'success');
  } catch {
    notice('Copy failed in this browser. You can still share the challenge URL manually.', 'error');
  }
}
function renderUserPredictionTracker() {
  const body = $('userPerformanceBody');
  const leaderboard = $('userLeaderboard');
  const pickCount = $('userPickCount');
  const outcomeCount = $('userOutcomeCount');
  const accuracy = $('userAccuracy');
  const totalPointsEl = $('userTotalPoints');
  const streakEl = $('userStreak');
  const trackerTable = $('trackerLeaderboardTable');
  const trackerRankValue = $('trackerRankValue');
  const trackerBestStreakValue = $('trackerBestStreakValue');
  const trackerPointsValue = $('trackerPointsValue');
  const trackerSavedPicks = $('trackerSavedPicks');
  const trackerCorrectCount = $('trackerCorrectCount');
  const trackerAccuracyValue = $('trackerAccuracyValue');
  const trackerTrendValue = $('trackerTrendValue');
  const trackerPodium = $('trackerPodium');
  const trackerFriendsList = $('trackerFriendsList');

  if (!body || !leaderboard || !pickCount || !outcomeCount || !accuracy || !totalPointsEl || !streakEl) return;
  const nameLabel = $('predictionUsernameDisplay'); if (nameLabel) nameLabel.textContent = state.username || 'Your';

  if (!state.userPredictions.length) {
    body.innerHTML = '<div class="empty-state">Save a prediction to track your result once the final whistle blows.</div>';
    leaderboard.innerHTML = '<div class="tracker-empty">Leaderboard awaits your first match pick.</div>';
    if (trackerTable) trackerTable.innerHTML = '<tr><td colspan="4">No leaderboard data yet.</td></tr>';
    if (trackerPodium) trackerPodium.innerHTML = '<div class="podium-empty">Your top 3 will appear here after your first saved prediction.</div>';
    if (trackerFriendsList) trackerFriendsList.innerHTML = '<div class="friend-empty">Invite a friend to begin the head-to-head challenge.</div>';
    if (trackerRankValue) trackerRankValue.textContent = '—';
    if (trackerBestStreakValue) trackerBestStreakValue.textContent = '0';
    if (trackerPointsValue) trackerPointsValue.textContent = '0';
    if (trackerSavedPicks) trackerSavedPicks.textContent = '0';
    if (trackerCorrectCount) trackerCorrectCount.textContent = '0';
    if (trackerAccuracyValue) trackerAccuracyValue.textContent = '0%';
    if (trackerTrendValue) trackerTrendValue.textContent = 'steady';
    pickCount.textContent = '0';
    outcomeCount.textContent = '0';
    totalPointsEl.textContent = '0';
    streakEl.textContent = '0';
    accuracy.textContent = '0%';
    return;
  }

  const trackerFilter = $('trackerCompetitionFilter');
  if (trackerFilter) {
    const selected = trackerFilter.value || 'ALL';
    const options = [{code:'ALL', name:'All competitions'}, ...(state.competitions || []).map(c => ({code:c.code, name:c.name}))];
    trackerFilter.innerHTML = options.map(c => `<option value="${esc(c.code)}">${esc(c.name)}</option>`).join('');
    trackerFilter.value = options.some(c => c.code === selected) ? selected : 'ALL';
  }
  const allEvaluated = state.userPredictions.map(evaluateUserPrediction);
  const evaluated = trackerFilter && trackerFilter.value !== 'ALL'
    ? allEvaluated.filter(item => String(item.competition || '') === trackerFilter.value)
    : allEvaluated;
  const finished = evaluated.filter(item => item.status === 'FINISHED');
  const correctOutcome = finished.filter(item => item.correctOutcome).length;
  const exactScore = finished.filter(item => item.exactScore).length;
  const totalPoints = finished.reduce((sum, item) => sum + Number(item.points || 0), 0);
  const accuracyValue = finished.length ? Math.round((correctOutcome / finished.length) * 100) : 0;
  const currentStreak = getCurrentStreak(evaluated);
  const leaderboardEntries = getLeaderboardEntries(evaluated);
  const userRank = leaderboardEntries.some(entry => entry.name === displayName()) ? 'Local' : '—';
  const bestStreak = leaderboardEntries.reduce((best, entry) => Math.max(best, Number(entry.streak || 0)), 0);
  const trend = accuracyValue >= 70 ? 'hot' : accuracyValue >= 40 ? 'steady' : 'building';

  pickCount.textContent = String(evaluated.length);
  outcomeCount.textContent = `${correctOutcome} / ${finished.length || 0}`;
  totalPointsEl.textContent = String(totalPoints);
  streakEl.textContent = String(currentStreak);
  accuracy.textContent = `${accuracyValue}%`;

  if (trackerRankValue) trackerRankValue.textContent = userRank === 'Local' ? 'Local' : '—';
  if (trackerBestStreakValue) trackerBestStreakValue.textContent = String(bestStreak);
  if (trackerPointsValue) trackerPointsValue.textContent = String(totalPoints);
  if (trackerSavedPicks) trackerSavedPicks.textContent = String(evaluated.length);
  if (trackerCorrectCount) trackerCorrectCount.textContent = String(correctOutcome);
  if (trackerAccuracyValue) trackerAccuracyValue.textContent = `${accuracyValue}%`;
  if (trackerTrendValue) trackerTrendValue.textContent = trend;

  leaderboard.innerHTML = leaderboardEntries.map(entry => `
    <div class="leaderboard-item ${entry.name === displayName() ? 'you' : ''}">
      <span class="leaderboard-rank">#${entry.rank}</span>
      <span class="leaderboard-name">${esc(entry.name)}</span>
      <span class="leaderboard-streak">${entry.streak} streak</span>
      <span class="leaderboard-points">${entry.points} pts</span>
    </div>
  `).join('');

  if (trackerTable) {
    trackerTable.innerHTML = leaderboardEntries.map(entry => `
      <tr class="${entry.name === displayName() ? 'tracker-row-you' : ''}">
        <td>#${entry.rank}</td>
        <td>${esc(entry.name)}</td>
        <td>${entry.streak}</td>
        <td>${entry.points}</td>
      </tr>
    `).join('');
  }

  if (trackerPodium) {
    const podiumEntries = leaderboardEntries.slice(0, 3);
    const podiumOrder = [1, 0, 2];
    trackerPodium.innerHTML = podiumOrder.map(slot => {
      const entry = podiumEntries[slot];
      if (!entry) return '';
      const classes = ['podium-card'];
      if (entry.rank === 1) classes.push('gold');
      if (entry.rank === 2) classes.push('silver');
      if (entry.rank === 3) classes.push('bronze');
      if (entry.name === displayName()) classes.push('you');
      const heightClass = entry.rank === 1 ? 'large' : entry.rank === 2 ? 'medium' : 'small';
      return `
        <div class="${classes.join(' ')} ${heightClass}">
          <span class="podium-rank">#${entry.rank}</span>
          <strong>${esc(entry.name)}</strong>
          <small>${entry.points} pts</small>
        </div>
      `;
    }).join('');
  }

  if (trackerFriendsList) {
    const compareEntries = leaderboardEntries.slice(0, 4);
    const maxPoints = Math.max(...compareEntries.map(item => Number(item.points || 0)), 1);
    trackerFriendsList.innerHTML = compareEntries.map(entry => {
      const ratio = Math.max(10, (Number(entry.points || 0) / maxPoints) * 100);
      return `
        <div class="friend-row ${entry.name === displayName() ? 'me' : ''}">
          <div class="friend-meta">
            <span class="friend-name">${esc(entry.name)}</span>
            <span class="friend-points">${entry.points} pts</span>
          </div>
          <div class="friend-bar">
            <span style="width:${ratio}%"></span>
          </div>
        </div>
      `;
    }).join('');
  }

  const renderPredictionGroup = (items) => {
    if (!items.length) return '<div class="tracker-empty">No predictions in this section yet.</div>';
    const groups = new Map();
    items.forEach(item => {
      const key = new Date(item.savedAt || 0).toLocaleDateString();
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(item);
    });
    return Array.from(groups.entries()).map(([day, dayItems], dayIndex) => {
      const isCompletedGroup = dayItems.every(item => item.status === 'FINISHED');
      const groupContent = `
        ${dayItems.map(item => {
          const actualDisplay = item.actualHome !== undefined ? `${item.actualHome} – ${item.actualAway}` : 'Pending';
          const label = item.status === 'FINISHED' ? `${item.display} • ${item.points} pts` : 'Pending · awaiting final score';
          const locked = isPredictionLocked(item) || item.status === 'FINISHED';
          return `
            <div class="tracker-row">
              <div class="tracker-team"><strong>${esc(item.homeTeamName)}</strong><span>vs</span><strong>${esc(item.awayTeamName)}</strong></div>
              <div class="tracker-score"><span>Predicted outcome</span><b>${esc(({HOME:"Home win · 1",DRAW:"Draw · X",AWAY:"Away win · 2"})[item.userOutcome] || "Outcome not recorded")}</b>${item.scorePredictionProvided === true && Number.isInteger(Number(item.predictedHomeScore)) && Number.isInteger(Number(item.predictedAwayScore)) ? `<small>Exact score: ${item.predictedHomeScore} – ${item.predictedAwayScore}</small>` : ""}</div>
              <div class="tracker-score"><span>Actual</span><b>${actualDisplay}</b></div>
              <div class="tracker-result"><div class="tracker-badge ${item.status === 'FINISHED' ? (item.correctOutcome ? 'good' : 'bad') : ''}">${esc(label)}</div>${locked ? '<span class="prediction-locked">Locked</span>' : `<button type="button" class="delete-prediction" data-delete-prediction="${esc(item.id)}">Delete</button>`}</div>
            </div>
          `;
        }).join('')}
      `;
      const heading = esc(predictionDayLabel(dayItems[0].savedAt));
      return isCompletedGroup
        ? `<details class="prediction-day-group prediction-day-details" ${dayIndex === 0 ? '' : ''}><summary class="prediction-day-heading"><span>${heading}</span><span class="day-pick-count">${dayItems.length} prediction${dayItems.length === 1 ? '' : 's'}</span></summary><div class="prediction-day-content">${groupContent}</div></details>`
        : `<section class="prediction-day-group"><h4 class="prediction-day-heading">${heading}</h4>${groupContent}</section>`;
    }).join('');
  };
  const pendingPredictions = evaluated.filter(item => item.status !== 'FINISHED').sort((a,b) => new Date(b.savedAt || 0)-new Date(a.savedAt || 0));
  const completedPredictions = evaluated.filter(item => item.status === 'FINISHED').sort((a,b) => new Date(b.savedAt || 0)-new Date(a.savedAt || 0));
  body.innerHTML = `
    <section class="prediction-status-section"><h3>Pending matches <span>${pendingPredictions.length}</span></h3>${renderPredictionGroup(pendingPredictions)}</section>
    <section class="prediction-status-section"><h3>Completed matches <span>${completedPredictions.length}</span></h3>${renderPredictionGroup(completedPredictions)}</section>
  `;

  if (exactScore) {
    body.insertAdjacentHTML('beforeend', `<div class="tracker-highlight">Exact score hits: ${exactScore}</div>`);
  }
}
function renderPrediction(data, home, away) {
  const p = data.probabilities;
  const rows = [ ['Home win',p.homeWin,'home'],['Draw',p.draw,'draw'],['Away win',p.awayWin,'away'] ];
  const hf = data.form.home, af = data.form.away;
  const homeName = teamName(home), awayName = teamName(away);
  const lean = p.homeWin > p.awayWin ? homeName : p.awayWin > p.homeWin ? awayName : 'neither team';
  const scoringEdge = hf.goalsFor > af.goalsFor ? homeName : af.goalsFor > hf.goalsFor ? awayName : 'neither team';
  const defenceEdge = hf.goalsAgainst < af.goalsAgainst ? homeName : af.goalsAgainst < hf.goalsAgainst ? awayName : 'neither team';
  const homeRecord = `${hf.wins}W · ${hf.draws}D · ${hf.losses}L`;
  const awayRecord = `${af.wins}W · ${af.draws}D · ${af.losses}L`;
  const venueText = data.explanation?.venue === 'NEUTRAL' ? 'A neutral venue adjustment was applied.' :
    data.explanation?.venue === 'AWAY' ? `${awayName} receives the model's home-venue adjustment.` :
    `${homeName} receives the model's home-venue adjustment.`;
  const squad = data.squadNews || {status:'unavailable',message:'Verified injury reports are not available from the connected feed.'};
  const candidateMatches = (state.matches || []).filter(m => {
    const pairMatches = String(m.homeTeam?.id) === String(home?.id) && String(m.awayTeam?.id) === String(away?.id);
    const reverseMatches = String(m.homeTeam?.id) === String(away?.id) && String(m.awayTeam?.id) === String(home?.id);
    const notStartedOrLive = ['SCHEDULED','TIMED','IN_PLAY','PAUSED'].includes(m.status);
    return (pairMatches || reverseMatches) && notStartedOrLive;
  }).sort((a,b) => {
    const aUpcoming = ['SCHEDULED','TIMED'].includes(a.status) ? 1 : 0;
    const bUpcoming = ['SCHEDULED','TIMED'].includes(b.status) ? 1 : 0;
    return bUpcoming-aUpcoming || new Date(b.utcDate || 0)-new Date(a.utcDate || 0);
  });
  const h2hCutoff = new Date();
  h2hCutoff.setUTCFullYear(h2hCutoff.getUTCFullYear() - 2);
  h2hCutoff.setUTCMonth(6, 1); // Start of the season two years before the current calendar year.
  h2hCutoff.setUTCHours(0, 0, 0, 0);
  const h2hMeetings = (state.matches || []).filter(match =>
    finishedScore(match) && new Date(match.utcDate || 0) >= h2hCutoff &&
    ((String(match.homeTeam?.id) === String(home?.id) && String(match.awayTeam?.id) === String(away?.id)) ||
     (String(match.homeTeam?.id) === String(away?.id) && String(match.awayTeam?.id) === String(home?.id)))
  ).sort((a,b) => new Date(b.utcDate || 0) - new Date(a.utcDate || 0)).slice(0,10);
  let h2hHomeWins = 0, h2hAwayWins = 0, h2hDraws = 0, h2hHomeGoals = 0, h2hAwayGoals = 0;
  h2hMeetings.forEach(match => {
    const direct = String(match.homeTeam?.id) === String(home?.id);
    const hg = Number(direct ? match.score.fullTime.home : match.score.fullTime.away);
    const ag = Number(direct ? match.score.fullTime.away : match.score.fullTime.home);
    h2hHomeGoals += hg; h2hAwayGoals += ag;
    if (hg > ag) h2hHomeWins++; else if (hg < ag) h2hAwayWins++; else h2hDraws++;
  });
  const h2hLeader = h2hHomeWins > h2hAwayWins ? homeName : h2hAwayWins > h2hHomeWins ? awayName : 'neither side';
  const h2hReason = h2hMeetings.length
    ? (h2hHomeWins === h2hAwayWins
      ? `Recent available meetings are balanced: ${homeName} ${h2hHomeWins} win(s), ${h2hDraws} draw(s), ${awayName} ${h2hAwayWins} win(s).`
      : `${h2hLeader} leads the last ${h2hMeetings.length} available meeting(s), with ${h2hHomeWins} win(s) for ${homeName}, ${h2hDraws} draw(s), and ${h2hAwayWins} win(s) for ${awayName}.`)
    : 'No completed head-to-head meetings between these teams were found in the currently loaded competition data.';
  const h2hDecision = !h2hMeetings.length
    ? 'Head-to-head is not used as a deciding factor because there is not enough available evidence.'
    : h2hHomeWins === h2hAwayWins
      ? 'Head-to-head does not clearly separate the teams; give more weight to current form, attack/defence and venue.'
      : h2hLeader === lean
        ? 'Head-to-head supports the current model lean, but it is supporting context rather than a guarantee.'
        : 'Head-to-head points toward a different side than the current model lean; treat the matchup history as a caution and compare it with current form.';
  const lineupMatch = candidateMatches[0];
  const lineupAvailable = Boolean(lineupMatch && (lineupMatch.homeTeam?.lineup?.length || lineupMatch.awayTeam?.lineup?.length));
  const lineupsHtml = lineupAvailable ? [home,away].map(team => {
    const teamIsHome = String(lineupMatch.homeTeam?.id) === String(team?.id);
    const details = teamIsHome ? lineupMatch.homeTeam : lineupMatch.awayTeam;
    const players = Array.isArray(details?.lineup) ? details.lineup : [];
    const formation = details?.formation ? ` · ${esc(details.formation)}` : '';
    return `<div class="lineup-team"><h5>${esc(teamName(team))}<small>${formation}</small></h5>${players.length ? `<ol>${players.map(player => `<li>${esc(player.name || 'Player')}${player.position ? ` <small>${esc(player.position)}</small>` : ''}</li>`).join('')}</ol>` : '<p>Starting XI not supplied.</p>'}</div>`;
  }).join('') : '<p class="lineup-unavailable">Confirmed starting XIs are not available in the current match data yet. Check again closer to kick-off.</p>';
  const lineupStatus = lineupAvailable ? 'Lineup data available' : 'Not announced / unavailable';
  const excluded = (data.explanation?.excluded || ['Injuries and suspensions','Confirmed starting lineups','xG and market odds']).map(esc).join(' · ');
  $('predictionResult').innerHTML = `<div class="prediction-title"><h3>${esc(homeName)} <span style="color:#9aa69d">vs</span> ${esc(awayName)}</h3><span>${esc(data.sampleSize.home)} & ${esc(data.sampleSize.away)} recent games</span></div><div class="probability-list">${rows.map(([label,val,cls]) => {
    const percent = Math.max(0, Math.min(100, val * 100));
    return `<div class="prob-row"><span>${label}</span><div class="prob-track"><div class="prob-fill ${cls}" style="width:${percent}%; background:${valueToPremiumBar(percent)}"></div></div><b>${Math.round(val * 100)}%</b></div>`;
  }).join('')}</div><div class="prediction-meta"><div class="metric"><small>SCORELINE REFERENCE · LOWER CONFIDENCE</small><b>${data.mostLikelyScore.home} – ${data.mostLikelyScore.away}</b></div><div class="metric"><small>EXPECTED GOALS · ${esc(homeName)}</small><b>${data.expectedGoals.home}</b></div><div class="metric"><small>EXPECTED GOALS · ${esc(awayName)}</small><b>${data.expectedGoals.away}</b></div></div>
  <section class="explain-panel" aria-label="Prediction explanation"><div class="explain-heading"><span class="eyebrow">MODEL EXPLAINED</span><h4>Why Predi leans toward ${esc(lean)}</h4><p>These are the actual inputs used for this estimate—not a guarantee of the result.</p></div>
    <div class="explain-grid">
      <article class="explain-card"><span class="explain-icon">↗</span><h5>Recent form</h5><div class="explain-team-row"><span>${esc(homeName)}</span><strong>${esc(homeRecord)}</strong></div><div class="explain-team-row"><span>${esc(awayName)}</span><strong>${esc(awayRecord)}</strong></div><p>The model uses up to ${Number(data.explanation?.sampleWindow || 10)} completed matches per club.</p></article>
      <article class="explain-card"><span class="explain-icon">⚽</span><h5>Attack & defence</h5><p><strong>${esc(scoringEdge)}</strong> has the higher goals-scored average (${hf.goalsFor.toFixed(2)} vs ${af.goalsFor.toFixed(2)} per game). <strong>${esc(defenceEdge)}</strong> has conceded fewer goals per game (${hf.goalsAgainst.toFixed(2)} vs ${af.goalsAgainst.toFixed(2)}).</p></article>
      <article class="explain-card"><span class="explain-icon">⌂</span><h5>Venue factor</h5><p>${esc(venueText)} Expected goals are adjusted using attack strength, opponent goals conceded, and venue.</p><div class="explain-team-row"><span>Expected goals · ${esc(homeName)}</span><strong>${data.expectedGoals.home}</strong></div><div class="explain-team-row"><span>Expected goals · ${esc(awayName)}</span><strong>${data.expectedGoals.away}</strong></div></article>
    </div>
    <article class="explain-card h2h-explain-card"><span class="explain-icon">↔</span><h5>Head-to-head record</h5><p>${esc(h2hReason)}</p>${h2hMeetings.length ? `<div class="h2h-mini-stats"><span>${esc(homeName)} goals <strong>${h2hHomeGoals}</strong></span><span>${esc(awayName)} goals <strong>${h2hAwayGoals}</strong></span></div>` : ''}<p class="h2h-decision"><strong>Matchup decision:</strong> ${esc(h2hDecision)}</p><small>Uses up to 10 completed meetings since the start of the season two years ago, from matches available in this competition data; cup or cross-competition matches may be missing.</small></article>
    <details class="model-details"><summary>Model inputs, limitations & decision logic</summary><p>Predi estimates each team's expected goals from recent scoring, opponent goals conceded, the competition's average goals, and the selected venue. A Poisson score distribution is used to aggregate home-win, draw and away-win probabilities. The most likely score is the single scoreline with the highest model probability; it is not necessarily the most likely match outcome.</p><div class="excluded-list"><span class="excluded-title">Not included in this prediction</span><div>${excluded}</div></div><p class="model-caveat">A high win probability is not certainty. This baseline model is not yet calibrated against a large out-of-sample dataset.</p></details>
  </section>
  <section class="squad-panel" aria-label="Injuries and lineups"><div class="squad-heading"><div><span class="eyebrow">TEAM NEWS</span><h4>Injuries & lineups</h4></div><span class="data-status ${lineupAvailable ? 'available' : 'unavailable'}">${esc(lineupStatus)}</span></div><div class="squad-status-grid"><div><span>Injuries / suspensions</span><strong>Not supplied by feed</strong></div><div><span>Starting XI</span><strong>${lineupAvailable ? 'Available below' : 'Not available yet'}</strong></div></div><div class="lineups-grid">${lineupsHtml}</div><small>${esc(squad.message)} Lineup data is shown only when it exists in the connected match feed; it does not currently alter the calculated probabilities.</small></section>
  <p class="model-note">${esc(data.note)}</p>`;
  $('evaluationMatrix').hidden = false;
  renderEvaluationMatrix(data, home, away);
  $('predictionResult').hidden = false;
  $('predictionResult').scrollIntoView({behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'nearest'});
}
function renderEvaluationMatrix(data, home, away) {
  if (!data || !home || !away) {
    $('matrixBody').innerHTML = '<tr><td colspan="4">Select two clubs and run an analysis to build the matrix.</td></tr>';
    $('overallAdvantageValue').textContent = '—';
    $('riskSummaryValue').textContent = '—';
    $('momentumValue').textContent = '—';
    $('overallAdvantageValueSecondary').textContent = '—';
    $('riskSummaryValueSecondary').textContent = '—';
    $('momentumValueSecondary').textContent = '—';
    const cells = document.querySelectorAll('.heat-cell');
    cells.forEach(cell => cell.classList.remove('warm', 'cool', 'neutral'));
    return;
  }

  const venue = $('venue').value;
  const homeForm = Math.min(100, Math.max(0, ((data.form.home.wins * 3 + data.form.home.draws) / Math.max(1, data.form.home.wins + data.form.home.draws + data.form.home.losses)) * 100));
  const awayForm = Math.min(100, Math.max(0, ((data.form.away.wins * 3 + data.form.away.draws) / Math.max(1, data.form.away.wins + data.form.away.draws + data.form.away.losses)) * 100));
  const homeAttack = Math.min(95, Math.max(25, data.form.home.goalsFor * 20));
  const awayAttack = Math.min(95, Math.max(25, data.form.away.goalsFor * 20));
  const homeDefence = Math.min(95, Math.max(20, 100 - (data.form.home.goalsAgainst * 18)));
  const awayDefence = Math.min(95, Math.max(20, 100 - (data.form.away.goalsAgainst * 18)));
  const homeWinProb = Math.round(data.probabilities.homeWin * 100);
  const awayWinProb = Math.round(data.probabilities.awayWin * 100);
  const venueBoost = venue === 'HOME' ? 74 : venue === 'AWAY' ? 46 : 52;
  const venueAwayBoost = venue === 'AWAY' ? 74 : venue === 'HOME' ? 46 : 52;

  const overallAdvantage = Math.max(0, Math.min(100, Math.round(((homeWinProb - awayWinProb) * 1.4) + ((homeForm - awayForm) * 0.35) + ((homeAttack - awayAttack) * 0.25))));
  const riskSummary = overallAdvantage >= 65 ? 'Low risk' : overallAdvantage >= 48 ? 'Moderate' : 'High risk';
  const momentum = homeWinProb >= awayWinProb ? 'Home edge' : awayWinProb > homeWinProb ? 'Away edge' : 'Balanced';

  $('overallAdvantageValue').textContent = `${overallAdvantage}%`;
  $('riskSummaryValue').textContent = riskSummary;
  $('momentumValue').textContent = momentum;
  $('overallAdvantageValueSecondary').textContent = `${overallAdvantage}%`;
  $('riskSummaryValueSecondary').textContent = riskSummary;
  $('momentumValueSecondary').textContent = momentum;

  const entries = [
    { label: 'Form profile', home: homeForm, away: awayForm, unit: '%', edge: homeForm >= awayForm ? 'Home' : 'Away' },
    { label: 'Attack rating', home: homeAttack, away: awayAttack, unit: '%', edge: homeAttack >= awayAttack ? 'Home' : 'Away' },
    { label: 'Defensive rating', home: homeDefence, away: awayDefence, unit: '%', edge: homeDefence >= awayDefence ? 'Home' : 'Away' },
    { label: 'Venue impact', home: venueBoost, away: venueAwayBoost, unit: '%', edge: venue === 'HOME' ? 'Home' : venue === 'AWAY' ? 'Away' : 'Neutral' },
    { label: 'Win probability', home: homeWinProb, away: awayWinProb, unit: '%', edge: homeWinProb >= awayWinProb ? 'Home' : 'Away' }
  ];

  $('matrixBody').innerHTML = entries.map(({ label, home, away, edge, unit }) => {
    const homeTone = home >= away ? 'home' : 'neutral';
    const awayTone = away >= home ? 'away' : 'neutral';
    const edgeTone = edge === 'Home' ? 'home' : edge === 'Away' ? 'away' : 'neutral';
    return `
      <tr>
        <td>${esc(label)}</td>
        <td>
          <div class="matrix-cell">
            <span class="matrix-pill ${homeTone}">${Math.round(home)}${unit}</span>
            <div class="matrix-bar"><span class="matrix-fill ${homeTone}" style="width:${Math.min(100, Math.max(8, home))}%; background:${valueToPremiumBar(home)}"></span></div>
          </div>
        </td>
        <td>
          <div class="matrix-cell">
            <span class="matrix-pill ${awayTone}">${Math.round(away)}${unit}</span>
            <div class="matrix-bar"><span class="matrix-fill ${awayTone}" style="width:${Math.min(100, Math.max(8, away))}%; background:${valueToPremiumBar(away)}"></span></div>
          </div>
        </td>
        <td><span class="matrix-edge ${edgeTone}">${esc(edge)}</span></td>
      </tr>
    `;
  }).join('');

  const heatCells = document.querySelectorAll('.heat-cell');
  const heatValues = [homeForm, homeAttack, homeDefence, venueBoost, homeWinProb];
  heatCells.forEach((cell, index) => {
    const value = heatValues[index];
    cell.classList.remove('warm', 'cool', 'neutral');
    if (value >= 65) cell.classList.add('warm');
    else if (value <= 45) cell.classList.add('cool');
    else cell.classList.add('neutral');
  });
}
function finishedScore(m) { const h=m.score?.fullTime?.home,a=m.score?.fullTime?.away; return m.status==='FINISHED' && Number.isFinite(h) && Number.isFinite(a); }
function searchHeadToHead(event) {
  event.preventDefault();
  const aId=$('h2hTeamA').value,bId=$('h2hTeamB').value;
  if (!aId || !bId || aId===bId) { $('h2hResult').innerHTML='<p class="muted">Select two different clubs.</p>'; return; }
  const cutoff=new Date(); cutoff.setUTCFullYear(cutoff.getUTCFullYear()-2); cutoff.setUTCMonth(6,1); cutoff.setUTCHours(0,0,0,0);
  const meetings=state.matches.filter(m=>finishedScore(m) && new Date(m.utcDate || 0)>=cutoff && ((String(m.homeTeam?.id)===aId && String(m.awayTeam?.id)===bId)||(String(m.homeTeam?.id)===bId && String(m.awayTeam?.id)===aId))).sort((a,b)=>new Date(b.utcDate)-new Date(a.utcDate)).slice(0,10);
  if(!meetings.length){$('h2hResult').innerHTML='<p class="muted">No completed head-to-head matches found in the available recent competition data.</p>';return;}
  let aw=0,bw=0,draws=0;
  meetings.forEach(m=>{const direct=String(m.homeTeam.id)===aId;const ag=direct?m.score.fullTime.home:m.score.fullTime.away;const bg=direct?m.score.fullTime.away:m.score.fullTime.home;if(ag>bg)aw++;else if(bg>ag)bw++;else draws++;});
  $('h2hResult').innerHTML=`<div class="h2h-summary"><div><b>${aw}</b><span>${esc(teamName(state.teams.find(t=>String(t.id)===aId)))}</span></div><div class="middle"><b>${draws}</b><span>Draws</span></div><div><b>${bw}</b><span>${esc(teamName(state.teams.find(t=>String(t.id)===bId)))}</span></div></div><p class="model-note">Based on ${meetings.length} available meeting(s) since the season two years ago.</p>${meetings.slice(0,4).map(m=>`<div class="local-result"><span>${esc(teamName(m.homeTeam))} – ${esc(teamName(m.awayTeam))}</span><b>${m.score.fullTime.home} – ${m.score.fullTime.away}</b></div>`).join('')}`;
}
$('competitionSelect').addEventListener('change',loadCompetition);
$('predictionForm').addEventListener('submit',submitPrediction);
$('savePredictionBtn').addEventListener('click', saveUserPrediction);
$('h2hForm').addEventListener('submit',searchHeadToHead);
if ($('playerTeam')) $('playerTeam').addEventListener('change',renderPlayers);
if ($('trackerCompetitionFilter')) $('trackerCompetitionFilter').addEventListener('change',renderUserPredictionTracker);
$('refreshBtn').addEventListener('click',()=>{notice('Refreshing live match data…');state.forceRefresh = true;loadCompetition().finally(()=>{state.forceRefresh = false;});});
document.querySelectorAll('[data-match-filter]').forEach(btn=>btn.addEventListener('click',()=>{state.filter=btn.dataset.matchFilter;document.querySelectorAll('[data-match-filter]').forEach(b=>b.classList.toggle('active',b===btn));renderFixtures();}));
document.querySelectorAll('[data-top-player-filter]').forEach(btn=>btn.addEventListener('click',()=>{state.topPlayerFilter=btn.dataset.topPlayerFilter;document.querySelectorAll('[data-top-player-filter]').forEach(b=>b.classList.toggle('active',b===btn));renderTopScorers();}));
document.querySelectorAll('.nav-link').forEach(link => {
  link.addEventListener('click', (event) => {
    event.preventDefault();
    const view = link.dataset.view || 'overview';
    setActiveView(view);
    window.location.hash = `#${view}`;
  });
});
setActiveView('overview');
if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
init();
