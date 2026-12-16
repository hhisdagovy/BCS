from flask import Flask
from flask_cors import CORS
from app_state import state
app = state.app = Flask(__name__)
CORS(app, resources={r'/api/public/*': {'origins': '*'}}, send_wildcard=True)
from routes import public_snapshot

public_snapshot.start_warmer()
