"""Size limits for sheets. frontend/src/lib/sheet.ts mirrors the grid size."""

import re

SHEET_COLUMNS = 26
DEFAULT_SHEET_ROWS = 50
MAX_SHEET_ROWS = 500
MAX_CELL_LENGTH = 1_000
MAX_SHEET_CHARACTERS = 200_000

CELL_NAME = re.compile(r"[A-Z]([1-9][0-9]{0,2})")
