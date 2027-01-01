import logging
import os

import firebase_admin
from firebase_admin import credentials, firestore

from app import config

_log = logging.getLogger("sahayak")

# Where the Firebase login comes from, in order:
# 1. FIREBASE_SERVICE_ACCOUNT_JSON setting (hosts such as Render)
# 2. the key file at FIREBASE_SERVICE_ACCOUNT_PATH (your computer)
# 3. the host's own Google credentials (Google Cloud hosts)
if config.FIREBASE_SERVICE_ACCOUNT_INFO:
    _cred = credentials.Certificate(config.FIREBASE_SERVICE_ACCOUNT_INFO)
elif os.path.exists(config.FIREBASE_SERVICE_ACCOUNT_PATH):
    _cred = credentials.Certificate(config.FIREBASE_SERVICE_ACCOUNT_PATH)
else:
    _cred = credentials.ApplicationDefault()
_app = firebase_admin.initialize_app(_cred, {"projectId": config.FIREBASE_PROJECT_ID} if config.FIREBASE_PROJECT_ID else None)
db = firestore.client(_app)

if config.ON_HOST and config.FILE_STORAGE == "local":
    _log.warning("FILE_STORAGE is 'local' on a hosted server: uploaded files will be lost on the next deploy. Set it to b2 or supabase.")
