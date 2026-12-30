# Phase 5B — React Dashboard UI

## Completed

Replaced the Phase 5A starter pages with a responsive industrial IoT dashboard shell and seven React Router routes. The UI uses the existing Vite/Tailwind setup, Chart.js via `react-chartjs-2`, and Lucide React icons. Shared components include the sidebar, page header, panels, metric cards, status badges, information callouts, and empty Chart.js signal charts.

### Pages

- **Dashboard:** motor identification FF180-2386, Dataset Demonstration mode, current status and score shown as unavailable, the Stage I q95 recording threshold, 377 dataset recordings, and model/API readiness indicators.
- **Motor Monitoring:** vibration, current, voltage, RPM, and temperature chart panels. Each chart states that telemetry is not connected.
- **Anomaly Detection:** provisional recording-median q95 and q97.5 values, three warning descriptions, the q99 upper-tail marker, and score direction/interpretation notes.
- **Signal Analysis:** disabled recording selector, empty time-domain and frequency chart views, and an empty feature summary.
- **Historical Reports:** recording history table with date/time, recording ID, score, warning, and stage columns; no fabricated rows.
- **Model Information:** Isolation Forest, 1,000 trees, 23 features, 128 training recordings, 384 training windows, 33 holdout recordings, and Spearman correlation 0.9952.
- **Settings:** read-only local service endpoints and dataset mode.

The UI makes clear that the warnings are provisional and reference-relative, not physical fault diagnoses. Data views show no current measurements, scores, or recording history until Phase 5C integration supplies real records. The 377 value is the known dataset recording count, not a live processed-count claim.

## Responsive design

The desktop layout uses a fixed-width dark navy sidebar and flexible content area. At widths up to 780px the sidebar becomes a horizontally scrollable navigation strip. Metric grids, chart panels, model details, and warning rows reflow at tablet and mobile breakpoints (1100px, 780px, and 520px). Historical table content can scroll horizontally on narrow screens.

## Verification

- `npm.cmd run build` completed successfully with Vite 8.4.6.
- `npm.cmd run test:routes` rendered all seven routes using React server rendering and checked for the expected page heading and shared navigation. All seven passed.
- The route check also confirmed the tablet and mobile CSS breakpoint rules are present.
- A browser visual preview could not connect to `127.0.0.1:5173` from the preview environment (`ERR_CONNECTION_TIMED_OUT`). As a result, pixel-level visual inspection at desktop/tablet viewport sizes was unavailable here. The app build and route-level render checks passed.

## Files created or updated

- `frontend/src/App.jsx`
- `frontend/src/data/modelInfo.js`
- `frontend/src/components/AppLayout.jsx`
- `frontend/src/components/Sidebar.jsx`
- `frontend/src/components/PageHeader.jsx`
- `frontend/src/components/Panel.jsx`
- `frontend/src/components/StatusBadge.jsx`
- `frontend/src/components/EmptyChart.jsx`
- `frontend/src/components/InfoCallout.jsx`
- `frontend/src/pages/DashboardPage.jsx`
- `frontend/src/pages/MonitoringPage.jsx`
- `frontend/src/pages/AnomalyPage.jsx`
- `frontend/src/pages/SignalAnalysisPage.jsx`
- `frontend/src/pages/ReportsPage.jsx`
- `frontend/src/pages/ModelPage.jsx`
- `frontend/src/pages/SettingsPage.jsx`
- `frontend/src/index.css`
- `frontend/package.json` (added route smoke-test command)
- `frontend/scripts/smoke-routes.mjs`
- `reports/phase5b_dashboard_ui_report.md`
