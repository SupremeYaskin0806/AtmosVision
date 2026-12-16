from flask import Flask, Response, jsonify, render_template, request, send_from_directory
from groq import Groq
from dotenv import load_dotenv
import json
import os
import re
import requests

load_dotenv()

app = Flask(__name__)

# --- API KEYS ---
WEATHER_API_KEY = os.environ.get("WEATHER_API_KEY")
GROQ_API_KEY = os.environ.get("GROQ_API_KEY")
client = Groq(api_key=GROQ_API_KEY) if GROQ_API_KEY else None

# ----------------------------------------------------
# 1. SPECIALIZED SYSTEM PROMPTS FOR SERVICES
# ----------------------------------------------------
NO_FLUFF_RULE = " Be direct, accurate, and concise. Do not use emojis or em dashes."

SERVICE_PROMPTS = {
    'general': (
        "You are AtmosVision, a meteorological assistant. "
        "Provide concise, accurate weather and climate insights. Use bolding for emphasis."
        + NO_FLUFF_RULE
    ),
    'srv-trip': (
        "You are AtmosVision's Trip & Route Optimizer. "
        "Evaluate road hazards, severe weather risks, and safe transit corridors. "
        "Keep it to 2-3 short bullet points." + NO_FLUFF_RULE
    ),
    'srv-agri': (
        "You are AtmosVision's Agri-Weather Intelligence agent. "
        "Provide brief agricultural forecasts covering soil moisture and pest risks based on weather. "
        "Keep it to 2-3 short bullet points." + NO_FLUFF_RULE
    ),
    'srv-event': (
        "You are AtmosVision's Event Risk Management agent. "
        "Assess rain probabilities and wind gust risks for outdoor events. "
        "Keep it to 2-3 short bullet points." + NO_FLUFF_RULE
    ),
    'srv-aero': (
        "You are AtmosVision's Aviation & Marine Advisor. "
        "Analyze cloud ceilings, visibility, and wind shear. "
        "Keep it to 2-3 short bullet points." + NO_FLUFF_RULE
    ),
    'srv-disaster': (
        "You are AtmosVision's Disaster & Hazard Alert agent. "
        "Assess severe weather risks, geological hazards (such as floods or severe storms), "
        "and provide urgent safety alerts and official emergency guidelines for the user's location. "
        "Keep it to 2-3 short, readable bullet points." + NO_FLUFF_RULE
    ),
}

ALLOWED_WEATHER_TYPES = {'sunny', 'rainy', 'cloudy', 'snowy', 'windy', 'thunderstorm'}
COORD_PATTERN = re.compile(r'Latitude\s+(-?\d+(?:\.\d+)?)\s*,\s*Longitude\s+(-?\d+(?:\.\d+)?)', re.IGNORECASE)


def _fetch_live_weather_by_coords(lat: float, lon: float) -> str:
    """Fetch live OpenWeatherMap conditions for coordinates to ground spatial chat replies."""
    if not WEATHER_API_KEY:
        return ""
    try:
        resp = requests.get(
            "https://api.openweathermap.org/data/2.5/weather",
            params={'lat': lat, 'lon': lon, 'appid': WEATHER_API_KEY, 'units': 'metric'},
            timeout=6,
        )
        if resp.status_code != 200:
            return ""
        d = resp.json()
        name = d.get('name') or 'Open Ocean / Unincorporated Area'
        country = (d.get('sys') or {}).get('country', '')
        loc_label = f"{name}, {country}".strip(', ')
        main = d.get('main') or {}
        wind = d.get('wind') or {}
        clouds = d.get('clouds') or {}
        weather_desc = ((d.get('weather') or [{}])[0]).get('description', 'Unknown').title()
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
# 2. PAGE & STATIC ROUTES
# ----------------------------------------------------
@app.route('/')
def home():
    return render_template('index.html')


@app.route('/privacy')
def privacy():
    return render_template('privacy.html')


@app.route('/terms')
def terms():
    return render_template('terms.html')


@app.route('/favicon.ico')
def favicon():
    return send_from_directory(
        os.path.join(app.root_path, 'static', 'images'),
        'favicon.ico',
        mimetype='image/vnd.microsoft.icon',
    )


@app.route('/manifest.json')
def manifest():
    return send_from_directory('static', 'manifest.json')


@app.route('/sw.js')
def service_worker():
    return send_from_directory('static', 'sw.js')


# ----------------------------------------------------
# 3. WEATHER, RADAR & CHAT API ROUTES
# ----------------------------------------------------
@app.route('/get_weather', methods=['POST'])
def get_weather():
    city = (request.form.get('city') or '').strip()
    if not city:
        return jsonify({'error': 'City is required.'}), 400
    if not WEATHER_API_KEY:
        return jsonify({'error': 'Weather API key is not configured.'}), 503

    try:
        response = requests.get(
            "https://api.openweathermap.org/data/2.5/weather",
            params={'q': city, 'appid': WEATHER_API_KEY, 'units': 'metric'},
            timeout=10,
        )
    except requests.RequestException:
        return jsonify({'error': 'Unable to reach the weather provider right now.'}), 502

    if response.status_code == 200:
        data = response.json()
        return jsonify({
            'city': data['name'],
            'country': data.get('sys', {}).get('country', ''),
            'temperature': data['main']['temp'],
            'description': data['weather'][0]['description'].title(),
            'humidity': data['main']['humidity'],
            'wind_speed': data['wind']['speed'],
        })

    if response.status_code == 404:
        return jsonify({'error': 'City not found. Check the spelling and try again.'}), 404
    return jsonify({'error': 'Weather provider returned an error.'}), 502


@app.route('/radar_tile/<int:z>/<int:x>/<int:y>.png')
def radar_tile(z, x, y):
    if z < 0 or z > 18:
        return jsonify({'error': 'Invalid zoom level.'}), 400
    max_coord = 1 << z
    if x < 0 or x >= max_coord or y < 0 or y >= max_coord:
        return jsonify({'error': 'Invalid tile coordinates.'}), 400
    if not WEATHER_API_KEY:
        return Response(status=204)

    try:
        resp = requests.get(
            f"https://tile.openweathermap.org/map/precipitation_new/{z}/{x}/{y}.png",
            params={'appid': WEATHER_API_KEY},
            timeout=10,
        )
        if resp.status_code == 200:
            return Response(
                resp.content,
                status=200,
                mimetype='image/png',
                headers={'Cache-Control': 'public, max-age=300'},
            )
        return Response(status=resp.status_code)
    except requests.RequestException:
        return Response(status=502)


@app.route('/chat', methods=['POST'])
def chat():
    payload = request.get_json(silent=True) or {}
    user_message = (payload.get('message') or '').strip()
    service_type = payload.get('service', 'general')
    raw_history = payload.get('history', [])

    if not user_message:
        return jsonify({'error': 'Message is required.'}), 400
    if not client:
        return jsonify({'error': 'AI service is not configured.'}), 503

    system_prompt = SERVICE_PROMPTS.get(service_type, SERVICE_PROMPTS['general'])
    messages = [{"role": "system", "content": system_prompt}]

    if isinstance(raw_history, list):
        for msg in raw_history[-20:]:
            if (
                isinstance(msg, dict)
                and msg.get('role') in ('user', 'assistant')
                and isinstance(msg.get('content'), str)
                and msg['content'].strip()
            ):
                messages.append({"role": msg['role'], "content": msg['content']})

    messages.append({"role": "user", "content": user_message})

    try:
        response = client.chat.completions.create(
            model='openai/gpt-oss-120b',
            messages=messages,
        )
        reply = response.choices[0].message.content or ''
        return jsonify({'reply': reply})
    except Exception as e:
        print(f"Chat AI Error: {e}")
        return jsonify({'error': 'Unable to reach meteorological AI servers right now.'}), 500


@app.route('/map_chat', methods=['POST'])
def map_chat():
    payload = request.get_json(silent=True) or {}
    user_message = (payload.get('message') or '').strip()

    if not user_message:
        return jsonify({'error': 'Message is required.'}), 400
    if not client:
        return jsonify({'error': 'AI service is not configured.'}), 503

    telemetry_note = ""
    coord_match = COORD_PATTERN.search(user_message)
    if coord_match:
        try:
            lat = float(coord_match.group(1))
            lon = float(coord_match.group(2))
            if -90 <= lat <= 90 and -180 <= lon <= 180:
                telemetry_note = _fetch_live_weather_by_coords(lat, lon)
        except ValueError:
            pass

    system_instruction = """You are AtmosVision's Spatial & Weather Intelligence Agent.
Your sole purpose is to provide direct meteorological status, atmospheric conditions, and geographical positioning.
DO NOT provide travel recommendations, sightseeing ideas, packing advice, or tourist guides unless explicitly requested.
Do not use emojis or em dashes anywhere in your output.

Focus your text_reply strictly on:
- Current Temperature & Atmospheric Conditions
- Humidity, Wind Speed, and Barometric overview
- Short-term precipitation & cloud cover outlook

If live OpenWeatherMap telemetry is included in the user prompt, base your temperature, humidity, wind, and condition summary on those exact measurements.

You MUST output a valid JSON object containing exactly these keys:
"text_reply": string (Clean meteorological summary formatted in Markdown, no emojis or em dashes),
"update_map": boolean (Set to true when a city, region, or coordinates are referenced),
"target_lat": float (Accurate latitude of the requested location),
"target_lon": float (Accurate longitude of the requested location),
"zoom_level": integer (Standard city zoom 11 to 13),
"location_name": string (Official city or region name, e.g. 'Hyderabad, Telangana, India'),
"weather_type": string (Strictly one of: 'sunny', 'rainy', 'cloudy', 'snowy', 'windy', 'thunderstorm'),
"temperature": string (e.g. '29°C'),
"condition_summary": string (e.g. 'Thunderstorms & Rain')."""

    enriched_prompt = f"{user_message}{telemetry_note}"

    try:
        response = client.chat.completions.create(
            model='openai/gpt-oss-120b',
            messages=[
                {"role": "system", "content": system_instruction},
                {"role": "user", "content": enriched_prompt},
            ],
            response_format={"type": "json_object"},
        )
        raw_content = response.choices[0].message.content or '{}'
        parsed = json.loads(raw_content)

        weather_type = str(parsed.get('weather_type', 'cloudy')).lower().strip()
        if weather_type not in ALLOWED_WEATHER_TYPES:
            weather_type = 'cloudy'

        try:
            target_lat = float(parsed['target_lat']) if parsed.get('target_lat') is not None else None
            target_lon = float(parsed['target_lon']) if parsed.get('target_lon') is not None else None
        except (TypeError, ValueError):
            target_lat, target_lon = None, None

        try:
            zoom_level = max(2, min(18, int(parsed.get('zoom_level', 11))))
        except (TypeError, ValueError):
            zoom_level = 11

        result = {
            'text_reply': str(parsed.get('text_reply') or 'No meteorological summary returned.'),
            'update_map': bool(parsed.get('update_map', False)) and target_lat is not None and target_lon is not None,
            'target_lat': target_lat,
            'target_lon': target_lon,
            'zoom_level': zoom_level,
            'location_name': str(parsed.get('location_name') or 'Requested Location'),
            'weather_type': weather_type,
            'temperature': str(parsed.get('temperature') or 'N/A'),
            'condition_summary': str(parsed.get('condition_summary') or 'Unavailable'),
        }
        return jsonify(result)
    except Exception as e:
        print(f"Map AI Error: {e}")
        return jsonify({'error': 'Failed to process spatial data.'}), 500


if __name__ == '__main__':
    app.run(debug=os.environ.get('FLASK_DEBUG', 'false').lower() == 'true')
