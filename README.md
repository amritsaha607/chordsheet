# ChordSheet

## Overview

A Django web app for storing and viewing song lyrics with chords. Songs are saved in a local SQLite database.

- Add, edit, delete and search songs
- Transpose chords, with a choice of sharps or flats
- Simplify complex chords to basic major or minor
- Preview guitar chord diagrams and hear how chords sound
- Play a song's YouTube video alongside its chords
- Autoscroll at an adjustable speed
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

Open http://127.0.0.1:8000/. On a new database, `migrate` also adds starter songs.

**Optional**

- **Admin:** run `python manage.py createsuperuser`, then sign in at `/admin/`.
- **Stay signed in across restarts:** set `DJANGO_SECRET_KEY` to a fixed value.
- **Run tests:** `python manage.py test`
