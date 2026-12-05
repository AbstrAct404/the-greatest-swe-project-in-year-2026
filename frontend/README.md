# NYC Parks – Frontend

React + Vite app for the NYC Parks API.

## Run Locally

### Automated Startup
From the repository root, run `start.sh` to start Vite using the hosted API:
```bash
./start.sh
```
Open the frontend at http://127.0.0.1:5173. By default, API requests go to
`https://abstract404.pythonanywhere.com`. Set `VITE_API_URL` before running
`start.sh` to use a different API.

### Manual Startup
From the repository root, start MongoDB and Flask in the first terminal:
   ```bash
   # First run: create the MongoDB container. On later runs, use `docker start geodata-mongo`.
   docker run --name geodata-mongo -d -p 27017:27017 mongo
   export PYTHONPATH="$(pwd)" CLOUD_MONGO=0
   python3 -m parks.load
   python3 -m flask --app server.endpoints run --debug --host=127.0.0.1 --port=5050
   ```
In a second terminal, start the frontend:
   ```bash
   cd frontend
   npm install
   npm run dev
   ```

The API URL is set in `.env.development` (`VITE_API_URL`). To use the local
Flask API from the manual frontend startup, run Vite with
`VITE_API_URL=http://127.0.0.1:5050 npm run dev`.

## Checks (same as CI)
```bash
npm run lint
npm test
npm run build
npm run test:e2e
```

`npm run test:e2e` runs the end-to-end smoke tests in `e2e/` with Playwright:
it builds the app, serves it, and drives Google Chrome through the main flows
(list, search, borough filter, park details, nearby search, saved parks,
keyboard skip link, no sideways scrolling) at desktop and phone size. The API
is faked in `e2e/fakeApi.js`, so no Flask server or MongoDB is needed. It uses
the installed Google Chrome, so there's no `npx playwright install` step.
When a test fails, `npx playwright show-trace test-results/<test>/trace.zip`
replays it step by step.

## Structure
- `src/api.js` – all backend calls go through here
- `src/App.jsx` – main page
- `src/*.test.jsx` – tests (Vitest + React Testing Library)
- `src/accessibility.test.jsx` – automated accessibility checks (axe-core)
- `e2e/` – end-to-end browser tests (Playwright)
- `src/components/ParkCard.jsx` – displays a park's name, borough, type, and acres

## Parks list
The homepage loads parks independently of the backend health check.
`listParks({ borough, type, minAcres, page })` requests the real `/parks` endpoint.
It maps `type` to `park_type` and `minAcres` to `min_acres`, and returns the
backend's `{ parks, total, page, per_page }` response.
Borough filters use the backend codes: B, M, Q, R, X.
The initial request uses the backend's default first page (up to 50 parks).
Previous and Next controls navigate the list and show the current and total
pages. Navigation is disabled while loading and at the first/last page.
Changing the borough or search resets the list to page 1. Returning from park
details preserves the current page. Name search is filtered and paged on the
server too, so it has the same pagination controls.
The backend must be running, and its MongoDB `parks` collection must contain data
for cards to appear. An empty collection shows "No parks available yet."
An HTTP or connection failure shows the list's error message.
