# ChordSheet

## Overview

A Django web app for storing and viewing song lyrics with chords. Songs are saved in a local SQLite database.

- Add, edit, delete and search songs
- Find a song by name to fill in its lyrics and best-matching YouTube video
- Hindi and Punjabi lyrics from search are shown in English letters, with a toggle for the original script
- Paste chord sheets from the web, tidied automatically
- Transpose chords, with a choice of sharps or flats
- Simplify complex chords to basic major or minor
- Preview guitar chord diagrams and hear how chords sound
- Play a song's YouTube video alongside its chords
- Autoscroll at an adjustable speed, or in sync with the song's YouTube video
- Autoscroll that follows your own singing through the mic (experimental: English and Hindi, in desktop Chrome, which does the listening on your computer)
- Switch between light and dark themes

## Run Locally

**Prerequisites:** Python 3.8–3.12

From the project root (macOS/Linux):

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python manage.py migrate
python manage.py runserver
```

On Windows, activate with `.venv\Scripts\activate` instead.

Open http://localhost:8000/ (YouTube blocks many music videos at `127.0.0.1`). On a new database, `migrate` also adds starter songs.

**Optional**

- **Admin:** run `python manage.py createsuperuser`, then sign in at `/admin/`.
- **Settings:** create a `.env` file next to `manage.py` with any of these as `NAME=value` lines, then restart the server.
  - `YOUTUBE_API_KEY` shows YouTube results when you search for a song. In the [Google Cloud console](https://console.cloud.google.com/), create a project, enable **YouTube Data API v3**, then create an API key under **Credentials**. Lyrics search works without it.
  - `DJANGO_SECRET_KEY` keeps you signed in to the admin across restarts. Set it to any long random value.
- **Run tests:** `python manage.py test`
