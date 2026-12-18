from collections import defaultdict, deque
from contextlib import closing
from datetime import datetime, timedelta, timezone
from functools import wraps
from flask import Flask, Response, jsonify, redirect, render_template, request, send_from_directory, session
from groq import AuthenticationError, Groq
from dotenv import load_dotenv
from werkzeug.security import check_password_hash, generate_password_hash
import hashlib
import hmac
import json
import os
import re
import secrets
import sqlite3
import tempfile
import time
import requests

load_dotenv()

app = Flask(__name__)

# --- CONFIGURATION ---
def _clean_env_key(name: str) -> str:
    """Normalize an API key from env vars, stripping quotes/whitespace or accidental VAR= prefixes."""
    val = (os.environ.get(name) or "").strip()
    if val.startswith(f"{name}="):
        val = val[len(name) + 1 :].strip()
    if len(val) >= 2 and val[0] == val[-1] and val[0] in ('"', "'"):
        val = val[1:-1].strip()
    if val.lower().startswith("bearer "):
        val = val[7:].strip()
    return val


def _log_ai_auth_error(route_name: str, err: Exception) -> None:
    """Log non-secret AI key diagnostics server-side without exposing secrets to clients."""
    print(
        f"{route_name} AI Auth Error (key_present={bool(GROQ_API_KEY)}, "
        f"key_len={len(GROQ_API_KEY)}, valid_prefix={GROQ_API_KEY.startswith('gsk_')}): {err}"
    )


WEATHER_API_KEY = _clean_env_key("WEATHER_API_KEY")
GROQ_API_KEY = _clean_env_key("GROQ_API_KEY")


def _resolve_asset_version() -> str:
    """Derive a per-deploy asset token to prevent HTML/CSS/JS skew across deployments."""
    env_ver = (os.environ.get("VERCEL_GIT_COMMIT_SHA") or os.environ.get("VERCEL_DEPLOYMENT_ID") or "").strip()
    if env_ver:
        return env_ver[:12]
    try:
        css_mtime = int(os.path.getmtime(os.path.join(app.root_path, "static", "css", "style.css")))
        js_mtime = int(os.path.getmtime(os.path.join(app.root_path, "static", "js", "script.js")))
        fib_mtime = int(os.path.getmtime(os.path.join(app.root_path, "static", "js", "fibres.js")))
        return f"{css_mtime}-{js_mtime}-{fib_mtime}"
    except OSError:
        return "20261218"


ASSET_VERSION = _resolve_asset_version()
GA_MEASUREMENT_ID = os.environ.get("GA_MEASUREMENT_ID", "").strip()
FORCE_HTTPS = os.environ.get("FORCE_HTTPS", "true").lower() == "true"
ANALYTICS_FILE = os.path.join(app.root_path, "analytics_data.json")


def _resolve_secret_key() -> str:
    """Resolve a persistent server-side secret key for signing HttpOnly session cookies."""
    for env_name in ("FLASK_SECRET_KEY", "SECRET_KEY"):
        configured = (os.environ.get(env_name) or "").strip()
        if configured:
            return configured

    secret_file = os.path.join(app.root_path, ".secret_key")
    try:
        if os.path.exists(secret_file):
            with open(secret_file, "r", encoding="utf-8") as f:
                existing = f.read().strip()
                if existing:
                    return existing
        if not os.environ.get("VERCEL"):
            generated = secrets.token_hex(32)
            with open(secret_file, "w", encoding="utf-8") as f:
                f.write(generated)
            return generated
    except OSError:
        pass

    # Serverless fallback derived deterministically from server-side secrets (never exposed)
    seed = f"{GROQ_API_KEY}|{WEATHER_API_KEY}|atmosvision-session-v1".encode("utf-8")
    return hmac.new(b"atmosvision-hmac-key", seed, hashlib.sha256).hexdigest()


def _resolve_db_path():
    """Use project-local SQLite when writable, falling back to temp storage on serverless."""
    local_db = os.path.join(app.root_path, "atmosvision.db")
    if not os.environ.get("VERCEL"):
        try:
            with open(local_db, "a", encoding="utf-8"):
                pass
            return local_db, False
        except OSError:
            pass
    return os.path.join(tempfile.gettempdir(), "atmosvision.db"), True


DB_PATH, DB_IS_EPHEMERAL = _resolve_db_path()

app.secret_key = _resolve_secret_key()
app.config.update(
    SESSION_COOKIE_NAME="atmosvision_session",
    SESSION_COOKIE_HTTPONLY=True,
    SESSION_COOKIE_SAMESITE="Lax",
    SESSION_COOKIE_SECURE=FORCE_HTTPS and (
        bool(os.environ.get("VERCEL"))
        or os.environ.get("SESSION_COOKIE_SECURE", "false").lower() == "true"
    ),
    PERMANENT_SESSION_LIFETIME=timedelta(days=7),
)

client = Groq(api_key=GROQ_API_KEY) if GROQ_API_KEY else None

# --- IN-MEMORY RATE LIMITER & ANALYTICS ---
RATE_WINDOW_SECONDS = 60
RATE_LIMITS = {
    "weather": 40,
    "chat": 30,
    "map_chat": 30,
    "analytics": 60,
    "auth": 20,
    "sos": 20,
}
_rate_buckets = defaultdict(deque)
_analytics_store = {"total_pageviews": 0, "paths": {}, "events": {}}


def _load_analytics_store():
    if os.path.exists(ANALYTICS_FILE):
        try:
            with open(ANALYTICS_FILE, "r", encoding="utf-8") as f:
                data = json.load(f)
                if isinstance(data, dict):
                    _analytics_store["total_pageviews"] = int(data.get("total_pageviews", 0))
                    _analytics_store["paths"] = dict(data.get("paths", {}))
                    _analytics_store["events"] = dict(data.get("events", {}))
        except (OSError, ValueError, TypeError):
            pass


def _save_analytics_store():
    try:
        with open(ANALYTICS_FILE, "w", encoding="utf-8") as f:
            json.dump(_analytics_store, f, indent=2)
    except OSError:
        # Ignore write errors on read-only serverless filesystems
        pass


_load_analytics_store()


def _client_ip() -> str:
    forwarded = request.headers.get("X-Forwarded-For", "")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.remote_addr or "unknown"


def _is_rate_limited(bucket: str) -> bool:
    limit = RATE_LIMITS.get(bucket, 40)
    now = time.monotonic()
    dq = _rate_buckets[(bucket, _client_ip())]
    while dq and now - dq[0] > RATE_WINDOW_SECONDS:
        dq.popleft()
    if len(dq) >= limit:
        return True
    dq.append(now)
    return False


def _is_honeypot_triggered(val) -> bool:
    return bool(val and str(val).strip())


# --- USER DATABASE & SESSION HELPERS ---
EMAIL_PATTERN = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")
PHONE_PATTERN = re.compile(r"^[+\d\s\-()]{7,20}$")


def _get_db():
    conn = sqlite3.connect(DB_PATH, timeout=10)
    conn.row_factory = sqlite3.Row
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            email TEXT UNIQUE NOT NULL,
            phone TEXT NOT NULL,
            password_hash TEXT NOT NULL,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        )
        """
    )
    conn.commit()
    return conn


def _init_db():
    with closing(_get_db()):
        pass


_init_db()


def _valid_email(raw_email: str) -> str:
    email = (raw_email or "").strip().lower()
    if not email or len(email) > 120 or not EMAIL_PATTERN.match(email):
        return ""
    return email


def _valid_phone(raw_phone: str) -> str:
    phone = (raw_phone or "").strip()
    if not phone or not PHONE_PATTERN.match(phone):
        return ""
    if sum(1 for ch in phone if ch.isdigit()) < 7:
        return ""
    return phone


def _current_session_user():
    """Return the authenticated user isolated to the current request's session cookie."""
    user_id = session.get("user_id")
    email = session.get("email")
    session_id = session.get("session_id")
    if not user_id or not email or not session_id:
        return None

    with closing(_get_db()) as conn:
        row = conn.execute(
            "SELECT id, email, phone FROM users WHERE id = ? AND email = ?",
            (user_id, email),
        ).fetchone()

    if row is not None:
        return {"id": row["id"], "email": row["email"], "phone": row["phone"]}

    if DB_IS_EPHEMERAL and session.get("phone"):
        return {"id": user_id, "email": email, "phone": session.get("phone")}

    session.clear()
    return None


def _start_user_session(user_id: int, email: str, phone: str) -> None:
    session.clear()
    session.permanent = True
    session["user_id"] = int(user_id)
    session["email"] = email
    session["phone"] = phone
    session["session_id"] = secrets.token_hex(16)


def login_required(view_fn):
    @wraps(view_fn)
    def wrapper(*args, **kwargs):
        user = _current_session_user()
        if not user:
            return jsonify({"error": "Authentication required. Please sign in on this device."}), 401
        return view_fn(user, *args, **kwargs)

    return wrapper


# ----------------------------------------------------
# 1. SECURITY HEADERS, HTTPS REDIRECT & TEMPLATE CONTEXT
# ----------------------------------------------------
@app.before_request
def enforce_https():
    if not FORCE_HTTPS:
        return None
    host = (request.host or "").split(":")[0].lower()
    if host in ("localhost", "127.0.0.1", "::1", ""):
        return None
    proto = request.headers.get("X-Forwarded-Proto", "").lower()
    if proto == "http" or (not request.is_secure and proto != "https"):
        return redirect(request.url.replace("http://", "https://", 1), code=301)
    return None


@app.after_request
def add_security_headers(response):
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "SAMEORIGIN")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    proto = request.headers.get("X-Forwarded-Proto", "").lower()
    if request.is_secure or proto == "https":
        response.headers.setdefault("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
    if request.path == "/sw.js":
        response.headers["Cache-Control"] = "no-cache, no-store, must-revalidate"
    elif request.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, private"
        response.headers["Pragma"] = "no-cache"
    elif request.path.startswith("/static/"):
        if request.args.get("v"):
            response.headers["Cache-Control"] = "public, max-age=31536000, immutable"
        else:
            response.headers.setdefault("Cache-Control", "public, max-age=86400")
    elif response.mimetype == "text/html":
        response.headers.setdefault("Cache-Control", "no-cache, must-revalidate")
    return response


@app.context_processor
def inject_globals():
    return {
        "ga_measurement_id": GA_MEASUREMENT_ID,
        "asset_version": ASSET_VERSION,
    }


# ----------------------------------------------------
# 2. SPECIALIZED SYSTEM PROMPTS FOR SERVICES
# ----------------------------------------------------
NO_FLUFF_RULE = " Be direct, accurate, and concise. Do not use emojis or em dashes."

SERVICE_PROMPTS = {
    "general": (
        "You are AtmosVision, a meteorological assistant. "
        "Provide concise, accurate weather and climate insights. Use bolding for emphasis."
        + NO_FLUFF_RULE
    ),
    "srv-trip": (
        "You are AtmosVision's Trip & Route Optimizer. "
        "Evaluate road hazards, severe weather risks, and safe transit corridors. "
        "Keep it to 2-3 short bullet points." + NO_FLUFF_RULE
    ),
    "srv-agri": (
        "You are AtmosVision's Agri-Weather Intelligence agent. "
        "Provide brief agricultural forecasts covering soil moisture and pest risks based on weather. "
        "Keep it to 2-3 short bullet points." + NO_FLUFF_RULE
    ),
    "srv-event": (
        "You are AtmosVision's Event Risk Management agent. "
        "Assess rain probabilities and wind gust risks for outdoor events. "
        "Keep it to 2-3 short bullet points." + NO_FLUFF_RULE
    ),
    "srv-aero": (
        "You are AtmosVision's Aviation & Marine Advisor. "
        "Analyze cloud ceilings, visibility, and wind shear. "
        "Keep it to 2-3 short bullet points." + NO_FLUFF_RULE
    ),
    "srv-disaster": (
        "You are AtmosVision's Disaster & Hazard Alert agent. "
        "Assess severe weather risks, geological hazards (such as floods or severe storms), "
        "and provide urgent safety alerts and official emergency guidelines for the user's location. "
        "Keep it to 2-3 short, readable bullet points." + NO_FLUFF_RULE
    ),
}

ALLOWED_WEATHER_TYPES = {"sunny", "rainy", "cloudy", "snowy", "windy", "thunderstorm"}
COORD_PATTERN = re.compile(r"Latitude\s+(-?\d+(?:\.\d+)?)\s*,\s*Longitude\s+(-?\d+(?:\.\d+)?)", re.IGNORECASE)
MY_LOCATION_PATTERN = re.compile(r"\b(my location|current location|my area|my city|where i am|around me|here)\b", re.IGNORECASE)
CITY_PATTERN = re.compile(r"^[A-Za-z0-9\s,.\-'()]{1,100}$")


def _parse_coords(raw_lat, raw_lon):
    if raw_lat is None or raw_lon is None:
        return None, None
    try:
        lat = float(raw_lat)
        lon = float(raw_lon)
        if -90.0 <= lat <= 90.0 and -180.0 <= lon <= 180.0:
            return lat, lon
    except (TypeError, ValueError):
        pass
    return None, None


def _fetch_live_weather_by_coords(lat: float, lon: float) -> str:
    """Fetch live OpenWeatherMap conditions for coordinates to ground spatial chat replies."""
    if not WEATHER_API_KEY:
        return ""
    try:
        resp = requests.get(
            "https://api.openweathermap.org/data/2.5/weather",
            params={"lat": lat, "lon": lon, "appid": WEATHER_API_KEY, "units": "metric"},
            timeout=6,
        )
        if resp.status_code != 200:
            return ""
        d = resp.json()
        name = d.get("name") or "Open Ocean / Unincorporated Area"
        country = (d.get("sys") or {}).get("country", "")
        loc_label = f"{name}, {country}".strip(", ")
        main = d.get("main") or {}
        wind = d.get("wind") or {}
        clouds = d.get("clouds") or {}
        weather_desc = ((d.get("weather") or [{}])[0]).get("description", "Unknown").title()
        return (
            f"\nLive OpenWeatherMap telemetry for ({lat:.4f}, {lon:.4f}): "
            f"Place={loc_label}; Temp={main.get('temp')}C; "
            f"FeelsLike={main.get('feels_like')}C; Condition={weather_desc}; "
            f"Humidity={main.get('humidity')}%; Pressure={main.get('pressure')} hPa; "
            f"Wind={wind.get('speed')} m/s; Clouds={clouds.get('all')}%."
        )
    except requests.RequestException:
        return ""


# ----------------------------------------------------
# 3. PAGE, SEO & STATIC ROUTES
# ----------------------------------------------------
@app.route("/")
def home():
    return render_template("index.html")


@app.route("/privacy")
def privacy():
    return render_template("privacy.html")


@app.route("/terms")
def terms():
    return render_template("terms.html")


@app.route("/robots.txt")
def robots_txt():
    base_url = request.url_root.rstrip("/")
    content = (
        "User-agent: *\n"
        "Allow: /\n"
        "Allow: /privacy\n"
        "Allow: /terms\n"
        "Disallow: /chat\n"
        "Disallow: /map_chat\n"
        "Disallow: /get_weather\n"
        "Disallow: /radar_tile/\n"
        "Disallow: /analytics\n"
        f"Sitemap: {base_url}/sitemap.xml\n"
    )
    return Response(content, mimetype="text/plain")


@app.route("/sitemap.xml")
def sitemap_xml():
    base_url = request.url_root.rstrip("/")
    lastmod = "2026-12-17"
    pages = [
        (f"{base_url}/", "daily", "1.0"),
        (f"{base_url}/privacy", "monthly", "0.4"),
        (f"{base_url}/terms", "monthly", "0.4"),
    ]
    urls_xml = "\n".join(
        f"  <url>\n"
        f"    <loc>{loc}</loc>\n"
        f"    <lastmod>{lastmod}</lastmod>\n"
        f"    <changefreq>{freq}</changefreq>\n"
        f"    <priority>{prio}</priority>\n"
        f"  </url>"
        for loc, freq, prio in pages
    )
    xml = (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        f"{urls_xml}\n"
        "</urlset>\n"
    )
    return Response(xml, mimetype="application/xml")


@app.route("/favicon.ico")
def favicon():
    return send_from_directory(
        os.path.join(app.root_path, "static", "images"),
        "favicon.ico",
        mimetype="image/vnd.microsoft.icon",
    )


@app.route("/manifest.json")
def manifest():
    return send_from_directory("static", "manifest.json")


@app.route("/sw.js")
def service_worker():
    return send_from_directory("static", "sw.js")


@app.route("/health")
def health_check():
    return jsonify({"status": "ok"}), 200


@app.errorhandler(404)
def page_not_found(_err):
    return render_template("404.html"), 404


# ----------------------------------------------------
# 4. WEATHER, RADAR, ANALYTICS & CHAT API ROUTES
# ----------------------------------------------------
@app.route("/get_weather", methods=["POST"])
def get_weather():
    if _is_rate_limited("weather"):
        return jsonify({"error": "Too many weather requests. Please wait a minute."}), 429
    if _is_honeypot_triggered(request.form.get("website")):
        return jsonify({"error": "Invalid request."}), 400

    city = (request.form.get("city") or "").strip()
    if not city:
        return jsonify({"error": "City is required."}), 400
    if len(city) > 100 or not CITY_PATTERN.match(city):
        return jsonify({"error": "Enter a valid city name (letters, spaces, commas, or hyphens)."}), 400
    if not WEATHER_API_KEY:
        return jsonify({"error": "Live weather lookup is temporarily unavailable. Please try again later."}), 503

    try:
        response = requests.get(
            "https://api.openweathermap.org/data/2.5/weather",
            params={"q": city, "appid": WEATHER_API_KEY, "units": "metric"},
            timeout=10,
        )
    except requests.RequestException:
        return jsonify({"error": "Unable to reach the weather service right now. Please try again later."}), 502

    if response.status_code == 200:
        data = response.json()
        return jsonify({
            "city": data["name"],
            "country": data.get("sys", {}).get("country", ""),
            "temperature": data["main"]["temp"],
            "description": data["weather"][0]["description"].title(),
            "humidity": data["main"]["humidity"],
            "wind_speed": data["wind"]["speed"],
        })

    if response.status_code == 404:
        return jsonify({"error": "City not found. Check the spelling and try again."}), 404
    return jsonify({"error": "Unable to retrieve weather data right now. Please try again later."}), 502


@app.route("/radar_tile/<int:z>/<int:x>/<int:y>.png")
def radar_tile(z, x, y):
    if z < 0 or z > 18:
        return jsonify({"error": "Invalid zoom level."}), 400
    max_coord = 1 << z
    if x < 0 or x >= max_coord or y < 0 or y >= max_coord:
        return jsonify({"error": "Invalid tile coordinates."}), 400
    if not WEATHER_API_KEY:
        return Response(status=204)

    try:
        resp = requests.get(
            f"https://tile.openweathermap.org/map/precipitation_new/{z}/{x}/{y}.png",
            params={"appid": WEATHER_API_KEY},
            timeout=10,
        )
        if resp.status_code == 200:
            return Response(
                resp.content,
                status=200,
                mimetype="image/png",
                headers={"Cache-Control": "public, max-age=300"},
            )
        return Response(status=resp.status_code)
    except requests.RequestException:
        return Response(status=502)


@app.route("/chat", methods=["POST"])
def chat():
    if _is_rate_limited("chat"):
        return jsonify({"error": "Too many messages sent. Please wait a minute."}), 429

    payload = request.get_json(silent=True) or {}
    if _is_honeypot_triggered(payload.get("website")):
        return jsonify({"error": "Invalid request."}), 400

    user_message = (payload.get("message") or "").strip()
    service_type = payload.get("service", "general")
    raw_history = payload.get("history", [])
    client_datetime = str(payload.get("client_datetime") or "").strip()[:100]
    u_lat, u_lon = _parse_coords(payload.get("user_lat"), payload.get("user_lon"))

    if not user_message:
        return jsonify({"error": "Message is required."}), 400
    if len(user_message) > 1500:
        return jsonify({"error": "Message is too long (maximum 1500 characters)."}), 400
    if not client:
        return jsonify({"error": "Weather assistant is temporarily unavailable. Please try again later."}), 503

    now_label = client_datetime or datetime.now().strftime("%A, %B %d, %Y %H:%M")
    context_note = f"\n\n[Context: Current local date/time is {now_label}."
    if u_lat is not None and u_lon is not None:
        context_note += f" User's browser coordinates: Latitude {u_lat:.4f}, Longitude {u_lon:.4f}."
        if MY_LOCATION_PATTERN.search(user_message):
            context_note += _fetch_live_weather_by_coords(u_lat, u_lon)
    elif MY_LOCATION_PATTERN.search(user_message):
        context_note += " User has not granted browser location access yet; ask them to allow location access or specify a city."
    context_note += "]"

    system_prompt = SERVICE_PROMPTS.get(service_type, SERVICE_PROMPTS["general"])
    messages = [{"role": "system", "content": system_prompt}]

    if isinstance(raw_history, list):
        for msg in raw_history[-20:]:
            if (
                isinstance(msg, dict)
                and msg.get("role") in ("user", "assistant")
                and isinstance(msg.get("content"), str)
                and msg["content"].strip()
            ):
                messages.append({"role": msg["role"], "content": msg["content"][:1500]})

    messages.append({"role": "user", "content": f"{user_message}{context_note}"})

    try:
        response = client.chat.completions.create(
            model="openai/gpt-oss-120b",
            messages=messages,
        )
        reply = response.choices[0].message.content or ""
        return jsonify({"reply": reply})
    except AuthenticationError as e:
        _log_ai_auth_error("Chat", e)
        return jsonify({"error": "Weather assistant is temporarily unavailable. Please try again later."}), 503
    except Exception as e:
        print(f"Chat AI Error: {e}")
        return jsonify({"error": "Weather assistant is temporarily unavailable. Please try again later."}), 500


@app.route("/map_chat", methods=["POST"])
def map_chat():
    if _is_rate_limited("map_chat"):
        return jsonify({"error": "Too many map queries. Please wait a minute."}), 429

    payload = request.get_json(silent=True) or {}
    if _is_honeypot_triggered(payload.get("website")):
        return jsonify({"error": "Invalid request."}), 400

    user_message = (payload.get("message") or "").strip()
    client_datetime = str(payload.get("client_datetime") or "").strip()[:100]
    u_lat, u_lon = _parse_coords(payload.get("user_lat"), payload.get("user_lon"))

    if not user_message:
        return jsonify({"error": "Message is required."}), 400
    if len(user_message) > 1000:
        return jsonify({"error": "Query is too long (maximum 1000 characters)."}), 400
    if not client:
        return jsonify({"error": "Map intelligence is temporarily unavailable. Please try again later."}), 503

    now_label = client_datetime or datetime.now().strftime("%A, %B %d, %Y %H:%M")
    context_notes = [f"Current local date/time: {now_label}."]
    telemetry_note = ""

    coord_match = COORD_PATTERN.search(user_message)
    if coord_match:
        lat, lon = _parse_coords(coord_match.group(1), coord_match.group(2))
        if lat is not None and lon is not None:
            telemetry_note = _fetch_live_weather_by_coords(lat, lon)
    elif u_lat is not None and u_lon is not None:
        context_notes.append(f"User's active GPS coordinates: Latitude {u_lat:.4f}, Longitude {u_lon:.4f}.")
        if MY_LOCATION_PATTERN.search(user_message):
            telemetry_note = _fetch_live_weather_by_coords(u_lat, u_lon)
    elif MY_LOCATION_PATTERN.search(user_message):
        context_notes.append(
            "User asked about their current location, but browser geolocation is unavailable or denied. "
            "Set update_map to false and tell them to enable browser location permissions, click the locate button on the map, or enter a city name."
        )

    system_instruction = """You are AtmosVision's Spatial & Weather Intelligence Agent.
Your sole purpose is to provide direct meteorological status, atmospheric conditions, and geographical positioning.
DO NOT provide travel recommendations, sightseeing ideas, packing advice, or tourist guides unless explicitly requested.
Do not use emojis or em dashes anywhere in your output.

Focus your text_reply strictly on:
- Current Date/Time when requested, plus Current Temperature & Atmospheric Conditions
- Humidity, Wind Speed, and Barometric overview
- Short-term precipitation & cloud cover outlook

If live OpenWeatherMap telemetry is included in the prompt, base your location_name, temperature, humidity, wind, and condition summary on those exact measurements, and set update_map to true with the corresponding coordinates.
If the prompt includes the user's current local date/time, use it accurately whenever asked for today's date, day, or time.

You MUST output a valid JSON object containing exactly these keys:
"text_reply": string (Clean meteorological summary formatted in Markdown, no emojis or em dashes),
"update_map": boolean (Set to true when a city, region, or coordinates are referenced or resolved),
"target_lat": float (Accurate latitude of the requested location, or null if unknown),
"target_lon": float (Accurate longitude of the requested location, or null if unknown),
"zoom_level": integer (Standard city zoom 11 to 13),
"location_name": string (Official city or region name, e.g. 'Hyderabad, Telangana, India'),
"weather_type": string (Strictly one of: 'sunny', 'rainy', 'cloudy', 'snowy', 'windy', 'thunderstorm'),
"temperature": string (e.g. '29°C'),
"condition_summary": string (e.g. 'Thunderstorms & Rain')."""

    enriched_prompt = f"{user_message}\n\n[Context: {' '.join(context_notes)}{telemetry_note}]"

    try:
        response = client.chat.completions.create(
            model="openai/gpt-oss-120b",
            messages=[
                {"role": "system", "content": system_instruction},
                {"role": "user", "content": enriched_prompt},
            ],
            response_format={"type": "json_object"},
        )
        raw_content = response.choices[0].message.content or "{}"
        parsed = json.loads(raw_content)

        weather_type = str(parsed.get("weather_type", "cloudy")).lower().strip()
        if weather_type not in ALLOWED_WEATHER_TYPES:
            weather_type = "cloudy"

        try:
            target_lat = float(parsed["target_lat"]) if parsed.get("target_lat") is not None else None
            target_lon = float(parsed["target_lon"]) if parsed.get("target_lon") is not None else None
        except (TypeError, ValueError):
            target_lat, target_lon = None, None

        try:
            zoom_level = max(2, min(18, int(parsed.get("zoom_level", 11))))
        except (TypeError, ValueError):
            zoom_level = 11

        result = {
            "text_reply": str(parsed.get("text_reply") or "No meteorological summary returned."),
            "update_map": bool(parsed.get("update_map", False)) and target_lat is not None and target_lon is not None,
            "target_lat": target_lat,
            "target_lon": target_lon,
            "zoom_level": zoom_level,
            "location_name": str(parsed.get("location_name") or "Requested Location"),
            "weather_type": weather_type,
            "temperature": str(parsed.get("temperature") or "N/A"),
            "condition_summary": str(parsed.get("condition_summary") or "Unavailable"),
        }
        return jsonify(result)
    except AuthenticationError as e:
        _log_ai_auth_error("Map", e)
        return jsonify({"error": "Map intelligence is temporarily unavailable. Please try again later."}), 503
    except Exception as e:
        print(f"Map AI Error: {e}")
        return jsonify({"error": "Unable to analyze map data right now. Please try again later."}), 500


@app.route("/api/auth/session", methods=["GET"])
def auth_session():
    user = _current_session_user()
    if not user:
        return jsonify({"authenticated": False, "user": None}), 200
    return jsonify({
        "authenticated": True,
        "user": {"email": user["email"], "phone": user["phone"]},
    }), 200


@app.route("/api/auth/register", methods=["POST"])
def auth_register():
    if _is_rate_limited("auth"):
        return jsonify({"error": "Too many requests. Please wait a minute."}), 429

    payload = request.get_json(silent=True) or {}
    if _is_honeypot_triggered(payload.get("website")):
        return jsonify({"error": "Invalid request."}), 400

    email = _valid_email(payload.get("email"))
    phone = _valid_phone(payload.get("phone"))
    password = payload.get("password") or ""

    if not email:
        return jsonify({"error": "Enter a valid email address."}), 400
    if not phone:
        return jsonify({"error": "Enter a valid phone number (7 to 20 digits)."}), 400
    if not isinstance(password, str) or len(password) < 8 or len(password) > 128:
        return jsonify({"error": "Password must be between 8 and 128 characters."}), 400

    now_iso = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    pw_hash = generate_password_hash(password)

    try:
        with closing(_get_db()) as conn:
            cur = conn.execute(
                """
                INSERT INTO users (email, phone, password_hash, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?)
                """,
                (email, phone, pw_hash, now_iso, now_iso),
            )
            conn.commit()
            user_id = cur.lastrowid
    except sqlite3.IntegrityError:
        return jsonify({"error": "An account with this email already exists. Please sign in."}), 409

    _start_user_session(user_id, email, phone)
    return jsonify({
        "authenticated": True,
        "user": {"email": email, "phone": phone},
    }), 201


@app.route("/api/auth/login", methods=["POST"])
def auth_login():
    if _is_rate_limited("auth"):
        return jsonify({"error": "Too many login attempts. Please wait a minute."}), 429

    payload = request.get_json(silent=True) or {}
    if _is_honeypot_triggered(payload.get("website")):
        return jsonify({"error": "Invalid request."}), 400

    email = _valid_email(payload.get("email"))
    password = payload.get("password") or ""

    if not email or not isinstance(password, str) or not password:
        return jsonify({"error": "Enter both your email address and password."}), 400

    with closing(_get_db()) as conn:
        row = conn.execute(
            "SELECT id, email, phone, password_hash FROM users WHERE email = ?",
            (email,),
        ).fetchone()

    if row is None or not check_password_hash(row["password_hash"], password):
        return jsonify({"error": "Invalid email or password."}), 401

    _start_user_session(row["id"], row["email"], row["phone"])
    return jsonify({
        "authenticated": True,
        "user": {"email": row["email"], "phone": row["phone"]},
    }), 200


@app.route("/api/auth/logout", methods=["POST"])
def auth_logout():
    session.clear()
    return jsonify({"authenticated": False, "user": None}), 200


@app.route("/api/auth/profile", methods=["POST", "PUT"])
@login_required
def auth_update_profile(user):
    if _is_rate_limited("auth"):
        return jsonify({"error": "Too many requests. Please wait a minute."}), 429

    payload = request.get_json(silent=True) or {}
    phone = _valid_phone(payload.get("phone"))
    if not phone:
        return jsonify({"error": "Enter a valid phone number (7 to 20 digits)."}), 400

    now_iso = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    with closing(_get_db()) as conn:
        conn.execute(
            "UPDATE users SET phone = ?, updated_at = ? WHERE id = ? AND email = ?",
            (phone, now_iso, user["id"], user["email"]),
        )
        conn.commit()

    session["phone"] = phone
    return jsonify({
        "authenticated": True,
        "user": {"email": user["email"], "phone": phone},
    }), 200


@app.route("/api/sos/prepare", methods=["POST"])
@login_required
def prepare_sos(user):
    if _is_rate_limited("sos"):
        return jsonify({"error": "Too many SOS requests. Please wait a minute."}), 429

    payload = request.get_json(silent=True) or {}
    lat, lon = _parse_coords(payload.get("lat"), payload.get("lon"))
    if lat is None or lon is None:
        return jsonify({"error": "Valid coordinates are required."}), 400

    raw_condition = str(payload.get("condition") or "").strip()[:160]
    final_condition = raw_condition or "Unspecified status"
    emergency_numbers = "112,100,108,1078"
    message = (
        f"SOS ALERT: AtmosVision Mesh. Target Offline. "
        f"Lat: {lat:.5f}, Lng: {lon:.5f}. "
        f"Condition: {final_condition}. "
        f"Registered Phone: {user['phone']}. Requesting immediate extraction."
    )
    return jsonify({
        "emergency_numbers": emergency_numbers,
        "message": message,
        "registered_phone": user["phone"],
    }), 200


@app.route("/analytics", methods=["POST"])
def record_analytics():
    if _is_rate_limited("analytics"):
        return Response(status=429)

    payload = request.get_json(silent=True) or {}
    if _is_honeypot_triggered(payload.get("website")):
        return Response(status=400)

    raw_path = str(payload.get("path") or "/")[:100]
    path = raw_path if raw_path.startswith("/") else "/"
    event = re.sub(r"[^a-zA-Z0-9_\-]", "", str(payload.get("event") or "pageview"))[:40] or "pageview"

    if event == "pageview":
        _analytics_store["total_pageviews"] += 1
        _analytics_store["paths"][path] = _analytics_store["paths"].get(path, 0) + 1
    else:
        _analytics_store["events"][event] = _analytics_store["events"].get(event, 0) + 1

    _analytics_store["last_updated"] = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    _save_analytics_store()
    return jsonify({"status": "ok"}), 202


@app.route("/analytics/summary")
def analytics_summary():
    return jsonify({
        "total_pageviews": _analytics_store["total_pageviews"],
        "paths": _analytics_store["paths"],
        "events": _analytics_store["events"],
        "last_updated": _analytics_store.get("last_updated"),
    })


if __name__ == "__main__":
    app.run(debug=os.environ.get("FLASK_DEBUG", "false").lower() == "true")
