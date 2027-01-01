# Setup — things only you can do

These steps need your own accounts/browser login. I cannot do these for you.

## 1. Get a Gemini API key (free, AI Studio)
1. Go to Google AI Studio and sign in with your Google account.
2. Create an API key (no card required for the free tier).
3. Copy `backend/.env.example` to `backend/.env` and fill in the values it lists.
4. Paste your key into `backend/.env` as `GEMINI_API_KEY=...`.
5. Free tier note: only Flash models are free (Pro requires billing as of mid-2026). Free-tier daily request limits vary a lot by model — check "View your active rate limits" in AI Studio before picking one. We use `gemini-3.5-flash-lite` (500 requests/day, vs 20/day on the newest Flash model).

## 2. Create a Firebase project (Spark plan — free, no card)
1. Go to the Firebase console and create a new project. Skip Google Analytics.
2. Confirm the plan shown is **Spark (free)**.
3. Enable **Authentication → Sign-in method → Google**.
4. Enable **Firestore Database** — Standard edition, region close to India (e.g. `asia-south1`), start in production mode.
5. In Firestore's **Rules** tab, paste the contents of `firestore.rules` (project root) and publish. This allows a signed-in teacher to read/write only their own `teachers/{uid}` document.
6. Register a **Web app** (Project settings → Your apps → `</>`). Copy the `firebaseConfig` values.
7. Copy `frontend/.env.example` to `frontend/.env` and fill in the 6 `VITE_FIREBASE_...` values from that config (skip `measurementId`, we don't use Analytics).
8. Also add `FIREBASE_PROJECT_ID=<your-project-id>` to `backend/.env` — the backend needs it to verify login tokens.
9. **Search index for saved textbook pages.** Answers only use the signed-in teacher's own
   saved pages, which needs a Firestore vector index on `teacher_uid` + `embedding`. Create it
   once (the definitions are in `firestore.indexes.json`):
   ```
   gcloud firestore indexes composite create --project=<your-project-id> \
     --collection-group=curriculum --query-scope=COLLECTION \
     --field-config=order=ASCENDING,field-path=teacher_uid \
     --field-config=vector-config='{"dimension":"1536","flat": "{}"}',field-path=embedding
   ```
   or run `firebase deploy --only firestore:indexes` (see "Putting it online" below). Until it
   finishes building, answers still work: the backend falls back to a wider search and keeps
   only that teacher's pages.

## 3. System packages (needed before `pip install`)

PDF export (WeasyPrint) and SVG-to-PNG (CairoSVG) are Python wrappers around C
libraries. `pip install` does **not** install those libraries, so on a fresh machine
PDF download will fail with a confusing error unless you install them first.

Ubuntu / Debian:
```
sudo apt install libpango-1.0-0 libpangoft2-1.0-0 libglib2.0-0 \
                 libharfbuzz0b libfontconfig1 libcairo2 libgdk-pixbuf-2.0-0
```

(Verified against Ubuntu 22.04. On Fedora the equivalents are `pango`, `cairo`,
`gdk-pixbuf2`, `harfbuzz`, `fontconfig`, `glib2`.)

## Rebuilding the project from a fresh clone

```
git clone https://github.com/Anushwathi807/Sahayak_.git
cd Sahayak_

# backend
cd backend
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt       # versions are pinned, so this is reproducible
cd ..

# frontend
cd frontend
npm ci                                # uses package-lock.json for an exact match
cd ..
```

Then create `backend/.env` and `frontend/.env` from the two `.env.example` files
(steps 1 and 2 above). These are deliberately **not** in the repository because they
contain secret keys.

## Local run commands (once .env is filled in)

Backend:
```
cd backend
source venv/bin/activate
uvicorn app.main:app --reload --port 8000
```

Frontend:
```
cd frontend
npm run dev
```

Visit http://localhost:8000/health to confirm the backend is alive.
Visit http://localhost:5173 to see the frontend.

## Running the tests

The backend tests use an in-memory stand-in for Firestore, so they need no keys and never
touch real data:
```
cd backend
source venv/bin/activate
pip install -r requirements-dev.txt
pytest
```

## Putting it online

The frontend goes on Firebase Hosting (free) and the backend in a Docker container on
Google Cloud Run (free tier; needs a billing account to be linked, but stays at no cost
for light use). Both use the same Firebase project.

1. Install the tools once: `npm install -g firebase-tools`, the Google Cloud CLI (`gcloud`),
   then `firebase login` and `gcloud auth login`.
2. **Backend** (from the `backend` folder):
   ```
   gcloud run deploy sahayak-api --source . --region asia-south1 --project <your-project-id> \
     --allow-unauthenticated \
     --set-env-vars GEMINI_API_KEY=<key>,FIREBASE_PROJECT_ID=<your-project-id>,ALLOWED_ORIGINS=https://<your-project-id>.web.app
   ```
   No key file is uploaded: on Cloud Run the backend uses the project's own credentials.
   Note the service URL it prints (e.g. `https://sahayak-api-xxxx.a.run.app`).
3. **Frontend** (from the project root): set `VITE_API_BASE=<that service URL>` in
   `frontend/.env`, then
   ```
   cd frontend && npm run build && cd ..
   firebase use --add <your-project-id>
   firebase deploy --only hosting,firestore
   ```
   This publishes the site at `https://<your-project-id>.web.app`, along with the Firestore
   rules and indexes. Reloading any page (for example `/students`) works because
   `firebase.json` sends every address to the app.
4. In Firebase console → Authentication → Settings → Authorized domains, make sure
   `<your-project-id>.web.app` is listed (it is by default).

The backend image can also be tried locally: `docker build -t sahayak-api backend` then
`docker run -p 8080:8080 --env-file backend/.env -v $PWD/backend/firebase-service-account.json:/app/firebase-service-account.json sahayak-api`.
