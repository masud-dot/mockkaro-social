# MockKaro Social

A starter dashboard and scheduled Python worker for authorised prospect discovery.

## Status
- Static responsive Netlify dashboard; demo records are fictional and visibly labelled.
- Python 3.12 worker with safe dry-run default and tests.
- GitHub Actions schedule: daily 09:00 Asia/Kolkata (03:30 UTC), plus manual dispatch.
- Neon schema and connection adapter prepared; no database has been provisioned.
- Metricool and Meta are not connected. No API calls are made until credentials and authorised scopes are configured.

## Local use
```bash
python -m venv .venv
# Windows: .venv\\Scripts\\activate
pip install -r requirements.txt
python -m unittest discover -s tests -v
python -m worker.main --dry-run
python -m http.server 8000 --directory public
```

## Setup
1. Push this folder to a GitHub repository and enable Actions.
2. Provision a dedicated Neon database yourself; no paid resource is created by this project.
3. Apply `migrations/001_initial.sql` and add `DATABASE_URL` as a GitHub Actions secret.
4. Add Metricool credentials only after confirming API access with Metricool.
5. Configure a Meta Developer App for Pages and Instagram Professional accounts you administer. Keep tokens server-side.
6. Run the workflow manually with dry-run first.

Never connect this project to the existing MockKaro exam databases. Never commit credentials.

## Safety
No follower scraping, automated follow requests, or unsolicited bulk DMs. Use official authorised APIs, observe platform terms and rate limits, and require human review before outreach.
