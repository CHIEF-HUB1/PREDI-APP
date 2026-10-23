# Predi — European Football Predictor

Predi is a beginner-friendly Node.js + Express website. It uses football-data.org v4 for competition teams, fixtures/results, standings, and (when available in the API response) squad details. The backend keeps the API token private and caches API responses for 10 minutes.

## Requirements

- Node.js 18 or newer
- A football-data.org account and API token: https://www.football-data.org/client/register
- Internet access while loading live football data

## 1. Install Node.js

Download the current LTS version from https://nodejs.org/ and install it. Close and reopen your terminal after installation.

Check it in PowerShell or Terminal:

```powershell
node --version
npm --version
```

## 2. Open the Predi project

Extract the ZIP file. In VS Code choose **File → Open Folder** and select the `predi-upgrade` folder. Or open PowerShell in that folder.

## 3. Install the packages

```powershell
npm install
```

## 4. Add your API token

Copy `.env.example` to a new file named `.env` in the project root. Open `.env` and replace the placeholder with your own token:

```text
FOOTBALL_DATA_TOKEN=your_real_token_here
PORT=3000
```

Do not share the `.env` file or upload it to GitHub. `.gitignore` already excludes it. The website does not need the token in its browser code.

On Windows PowerShell, you can copy the example with:

```powershell
Copy-Item .env.example .env
```

## 5. Start Predi

```powershell
npm start
```

Open **http://localhost:3000** in your browser. Do not double-click `index.html`: the website needs the local Node server for API requests.

To stop the server, press `Ctrl + C` in the terminal.

## 6. First test

Run the built-in syntax check before starting or deploying changes:

```powershell
npm run check
```

This checks the server and browser JavaScript for syntax errors. It does not replace testing the live data provider and user flows.

1. Check the sidebar says **Live data connected**.
2. Select a competition from the competition dropdown.
3. Wait for the team list, fixtures and standings to load.
4. Select two different teams and press **Analyse match**.
5. Check the prediction percentages and most-likely score.
6. Try head-to-head, the club profile and manual match log.

## Competition coverage and API plan

The selector lists Premier League, La Liga, Bundesliga, Serie A, Ligue 1, Primeira Liga, Eredivisie, English Championship, Champions League, Europa League and Conference League. This is a requested catalogue, not a promise that every endpoint is included in every provider plan. If the API returns 403 or 404 for a competition, use one that your account supports or upgrade the provider plan.

## What the first model does

- Fetches completed matches in the selected competition from the previous 365 days (subject to API access and provider data limits).
- Uses up to each team's 10 most recent completed matches in that competition.
- Calculates average goals scored and conceded, then applies a simple venue multiplier.
- Uses a Poisson score model to estimate home-win, draw and away-win probabilities.

This is a baseline model, not a proven high-accuracy betting model. It does not yet include expected goals (xG), injuries, confirmed starting lineups, rest days, team-specific home/away histories, odds or model calibration. Probabilities should be evaluated against actual future results before making any claims about accuracy.

## Premium match analysis and team news

- Prediction results explain the inputs used by the model: recent results, goals scored and conceded, competition scoring baseline, venue adjustment, expected goals and Poisson outcome probabilities.
- The most likely scoreline is the single scoreline with the highest model probability; it is not the same thing as the most likely match outcome.
- Starting lineups are displayed only when the selected upcoming/live match record contains lineup data. Availability can vary by match and API plan.
- Verified injury and suspension reports are not currently connected. The interface marks them as unavailable rather than guessing. Injury data would require a compatible additional data provider/API plan and server-side integration.
- Current squad news does not change the model probabilities. The prediction model still excludes injuries, lineups, xG, rest/travel and market odds until those factors are integrated and validated.
- On phones, the main navigation moves to a fixed bottom bar and wide tables can scroll horizontally.

## Important implementation notes

- Local manually logged results are saved in your browser only; they do not update the API or the model in this version.
- The tracker is a personal browser-only record, not a shared online leaderboard. The interface no longer presents invented competitor scores.
- When a saved prediction is compared with a finished fixture, the score is aligned to the saved home/away team order before scoring.
- Squad information is shown only when the API includes it in the response. Player names/statistics are not fabricated when unavailable.
- API responses are cached in memory for 10 minutes to reduce calls. Restarting the server clears the cache.
- The current version does not have user accounts or a shared database. Each browser has its own local match log.

## Project files

```text
predi-upgrade/
├── .env.example
├── .gitignore
├── package.json
├── server.js
├── README.md
└── public/
    ├── index.html
    ├── styles.css
    └── app.js
```
