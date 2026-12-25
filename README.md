# ACES8 Studio

Social content planner for Instagram, Facebook and YouTube.

## Deploy on Vercel

Import this repository with `main` as the production branch and the repository root (`./`) as the Root Directory. Leave build settings on their defaults. The included `vercel.json` serves `dist/` directly. The dashboard opens at `/`.

## Run locally

Run `python3 -m http.server 8080 --directory dist` from the project root and visit http://localhost:8080. Deploy the contents of `dist/` to a static host. No build step is required.

Posts, tasks, analytics and preferences are stored locally per browser and origin. Export a backup from Settings before clearing site data. Scheduling and publishing happen in Meta Business Suite and YouTube Studio. Use Take tour for the walkthrough.

The full static app lives in `dist/`, including the editor, calendar, analytics, tutorial, styles and images. There is no separate server or database. A new domain starts with its own browser storage. Restrict access at the hosting layer when deploying privately.
