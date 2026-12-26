import os

import firebase_admin
from firebase_admin import credentials, firestore

from app.config import FIREBASE_PROJECT_ID, FIREBASE_SERVICE_ACCOUNT_PATH

# Locally a service-account key file is used. On a cloud host (e.g. Cloud Run) there is no key
# file; the host's own Google credentials are used instead.
if os.path.exists(FIREBASE_SERVICE_ACCOUNT_PATH):
    _app = firebase_admin.initialize_app(credentials.Certificate(FIREBASE_SERVICE_ACCOUNT_PATH))
else:
    _app = firebase_admin.initialize_app(
        credentials.ApplicationDefault(), {"projectId": FIREBASE_PROJECT_ID} if FIREBASE_PROJECT_ID else None
    )
db = firestore.client(_app)
