"""PITWALL boxes: spend market coins (or open the free daily box) for a random map theme.

Map themes are cosmetic only: they recolour the 2D map (static/js/map2d.js) for the player who equips them. Nothing
here touches racing, and boxes never pay out coins, so they can't be farmed. A box rolls a rarity first, then an item
of that rarity the player doesn't own yet (a duplicate only once they own the whole rarity).

The colours live here, so the catalog has one source: /api/markets sends it to the browser.
"""
import random

DAILY = "daily"
PREMIUM = "premium"
PREMIUM_PRICE = 500.0          # coins for a premium box
RARITIES = ("common", "rare", "epic", "legendary")
ODDS = {                       # % chance of each rarity, per box
    DAILY: {"common": 70, "rare": 24, "epic": 5, "legendary": 1},
    PREMIUM: {"common": 35, "rare": 40, "epic": 20, "legendary": 5},
}

# Palette keys: bg (outside the walls), grass (two stripes), barrier, kerb (two), asphalt, line (track edges).
THEMES = [
    {"id": "autumn", "name": "Autumn", "rarity": "common",
     "bg": "#17110a", "grass": ["#6b4a1c", "#7a5520"], "barrier": "#d9c7a8", "kerb": ["#c2501b", "#f1e6cf"],
     "asphalt": "#3a3430", "line": "#f3ead8"},
    {"id": "desert", "name": "Desert", "rarity": "common",
     "bg": "#1c150b", "grass": ["#b08a4c", "#bd9758"], "barrier": "#e8d9b8", "kerb": ["#d0402b", "#f6efe0"],
     "asphalt": "#4a423a", "line": "#fff7e6"},
    {"id": "clay", "name": "Clay court", "rarity": "common",
     "bg": "#1a0d08", "grass": ["#a44a2a", "#b4552f"], "barrier": "#efe4da", "kerb": ["#ffffff", "#2b2b2b"],
     "asphalt": "#3b3535", "line": "#ffffff"},
    {"id": "slate", "name": "Slate", "rarity": "common",
     "bg": "#0d0f12", "grass": ["#3b4048", "#434951"], "barrier": "#aab2bd", "kerb": ["#8d96a3", "#e6e9ee"],
     "asphalt": "#24272c", "line": "#d5dae1"},
    {"id": "snow", "name": "Snowfield", "rarity": "rare",
     "bg": "#9fb2c4", "grass": ["#e9f0f6", "#dde7f0"], "barrier": "#5f7489", "kerb": ["#2f6fd6", "#ffffff"],
     "asphalt": "#4b5563", "line": "#ffffff"},
    {"id": "ocean", "name": "Night ocean", "rarity": "rare",
     "bg": "#03101f", "grass": ["#0a2a4a", "#0d3157"], "barrier": "#7fb6e6", "kerb": ["#16c6d9", "#e6fbff"],
     "asphalt": "#1b2533", "line": "#bfe9ff"},
    {"id": "sakura", "name": "Sakura", "rarity": "rare",
     "bg": "#1d0f16", "grass": ["#e7a6c0", "#f0b6cd"], "barrier": "#fff0f6", "kerb": ["#d94f86", "#ffffff"],
     "asphalt": "#3c3338", "line": "#fff4f8"},
    {"id": "neon", "name": "Neon grid", "rarity": "epic",
     "bg": "#05010d", "grass": ["#12062b", "#1a0a3a"], "barrier": "#ff2bd6", "kerb": ["#00f0ff", "#ff2bd6"],
     "asphalt": "#0e0b1a", "line": "#00f0ff"},
    {"id": "lava", "name": "Lava field", "rarity": "epic",
     "bg": "#120302", "grass": ["#2a0a05", "#3a0d06"], "barrier": "#ff7a1a", "kerb": ["#ff3d00", "#ffd000"],
     "asphalt": "#1d1715", "line": "#ffb15c"},
    {"id": "gold", "name": "Gold rush", "rarity": "legendary",
     "bg": "#0f0b02", "grass": ["#6e5410", "#7d6014"], "barrier": "#ffe08a", "kerb": ["#d4a514", "#fff3c4"],
     "asphalt": "#2a2416", "line": "#ffd54a"},
]
BY_ID = {t["id"]: t for t in THEMES}


def catalog():
    """What the browser needs: the boxes' price and odds, and every theme with its colours."""
    return {"price": PREMIUM_PRICE, "odds": ODDS, "themes": THEMES}


def roll(kind, owned=(), rng=random):
    """-> (theme, duplicate). A rarity by the box's odds, then a theme of that rarity not in `owned` if any is left."""
    odds = ODDS[kind]
    rarity = rng.choices(RARITIES, weights=[odds[r] for r in RARITIES])[0]
    pool = [t for t in THEMES if t["rarity"] == rarity]
    fresh = [t for t in pool if t["id"] not in owned]
    pick = rng.choice(fresh or pool)
    return pick, not fresh
