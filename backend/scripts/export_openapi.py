"""Write the OpenAPI schema to backend/openapi.json (used to generate frontend types)."""

import json
import sys
import tempfile
from pathlib import Path

from app.core.config import Settings
from app.main import create_app

out = Path(sys.argv[1] if len(sys.argv) > 1 else "openapi.json")
with tempfile.TemporaryDirectory() as d:
    schema = create_app(Settings(temp_dir=Path(d))).openapi()
out.write_text(json.dumps(schema, indent=2, sort_keys=True) + "\n", encoding="utf-8")
