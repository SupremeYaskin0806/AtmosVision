// ==========================================
// 1. HTML ESCAPING & MARKDOWN PARSER
// ==========================================
function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function parseMarkdown(rawText) {
    if (!rawText) return '';
    let html = escapeHtml(rawText).replace(/\r/g, '');

    html = html.replace(/^(?:---|\*\*\*|___)\s*$/gm, '<hr class="chat-divider">');
    html = html.replace(/^#### (.*$)/gm, '<div class="chat-heading-4">$1</div>');
    html = html.replace(/^### (.*$)/gm, '<div class="chat-heading-3">$1</div>');
    html = html.replace(/^## (.*$)/gm, '<div class="chat-heading-2">$1</div>');
    html = html.replace(/^# (.*$)/gm, '<div class="chat-heading-2">$1</div>');
    html = html.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
    html = html.replace(/^\s*[\*\-]\s+(.*$)/gm, '<div class="chat-bullet"><span class="bullet-dot">&bull;</span><span>$1</span></div>');
    html = html.replace(/^\s*(\d+)\.\s+(.*$)/gm, '<div class="chat-bullet"><span class="bullet-num">$1.</span><span>$2</span></div>');
    html = html.replace(/\n\n+/g, '<div class="chat-gap"></div>');
    html = html.replace(/\n/g, '<br>');

    return html;
}

document.addEventListener('DOMContentLoaded', () => {
    // ==========================================
    // 2. HERO WEATHER SEARCH WIDGET
    // ==========================================
    const searchBtn = document.getElementById('search-btn');
    const cityInput = document.getElementById('city-input');
    const resultDiv = document.getElementById('weather-result');

    async function fetchCityWeather() {
        if (!cityInput || !resultDiv) return;
        const city = cityInput.value.trim();
        if (!city) return;

        resultDiv.textContent = 'Loading weather data...';
        try {
            const formData = new FormData();
            formData.append('city', city);
            const res = await fetch('/get_weather', { method: 'POST', body: formData });
            const data = await res.json();

            if (res.ok) {
                const countryPart = data.country ? `, ${escapeHtml(data.country)}` : '';
                resultDiv.innerHTML = `
                    <div class="weather-result-card">
                        <div class="weather-result-city">${escapeHtml(data.city)}${countryPart}</div>
                        <div class="weather-result-metrics">
                            <span><strong>Temp:</strong> ${escapeHtml(data.temperature)}&deg;C</span>
                            <span><strong>Condition:</strong> ${escapeHtml(data.description)}</span>
                            <span><strong>Humidity:</strong> ${escapeHtml(data.humidity)}%</span>
                            <span><strong>Wind:</strong> ${escapeHtml(data.wind_speed)} m/s</span>
                        </div>
                    </div>`;
            } else {
                resultDiv.innerHTML = `<span class="weather-error">${escapeHtml(data.error || 'Unable to fetch weather.')}</span>`;
            }
        } catch (err) {
            resultDiv.innerHTML = '<span class="weather-error">Server connection failed.</span>';
        }
    }

    if (searchBtn && cityInput && resultDiv) {
        searchBtn.addEventListener('click', fetchCityWeather);
        cityInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') fetchCityWeather();
        });
    }

    // ==========================================
    // 3. PERSISTENT MULTI-SESSION WEATHER CHAT
    // ==========================================
    const aiBtn = document.getElementById('ai-modal-btn');
    const navChatBtn = document.getElementById('nav-chat-btn');
    const chatModal = document.getElementById('chat-modal');
    const closeChat = document.getElementById('close-chat');
    const sendChat = document.getElementById('send-chat');
    const chatInput = document.getElementById('chat-input');
    const chatHistory = document.getElementById('chat-history');
    const chatTitle = document.getElementById('chat-modal-title');

    const chatStores = {
        'general': [], 'srv-trip': [], 'srv-agri': [], 'srv-event': [], 'srv-aero': [], 'srv-disaster': []
    };

    const apiHistory = {
        'general': [], 'srv-trip': [], 'srv-agri': [], 'srv-event': [], 'srv-aero': [], 'srv-disaster': []
    };

    const serviceTitles = {
        'general': 'AtmosVision Assistant',
        'srv-trip': 'Trip & Route Planner',
        'srv-agri': 'Agri-Weather Advisor',
        'srv-event': 'Event Risk Assessment',
        'srv-aero': 'Aviation & Marine Brief',
        'srv-disaster': 'Disaster & Hazard Alerts'
    };

    const serviceGreetings = {
        'general': 'Ask about current weather conditions, temperatures, or forecasts for any city.',
        'srv-trip': 'Welcome to **Trip & Route Planner**.\n\nShare your **starting location**, **destination**, and **travel dates** to evaluate road weather hazards and transit conditions.',
        'srv-agri': 'Welcome to **Agri-Weather Advisor**.\n\nShare your **crop type** and **location** for an agricultural weather outlook covering moisture, frost, and rainfall windows.',
        'srv-event': 'Welcome to **Event Risk Assessment**.\n\nProvide your **event type, venue location, and date** to review rain likelihood and wind gust risks.',
        'srv-aero': 'Welcome to **Aviation & Marine Brief**.\n\nShare your **departure, destination, and altitude or route** to review cloud ceilings, visibility, and wind shear.',
        'srv-disaster': 'Welcome to **Disaster & Hazard Alerts**.\n\nShare your **city or region** to assess severe weather advisories and emergency precautions.'
    };

    const servicePlaceholders = {
        'general': 'Ask about the weather...',
        'srv-trip': 'Enter start, destination, and travel date...',
        'srv-agri': 'Enter crop name and farm location...',
        'srv-event': 'Enter event type, venue, and date...',
        'srv-aero': 'Enter departure, destination, and route...',
        'srv-disaster': 'Enter your city or region for hazard alerts...'
    };

    let activeService = 'general';

    function appendChatBubble(container, sender, htmlContent) {
        const msgDiv = document.createElement('div');
        msgDiv.className = `chat-message ${sender}-msg`;
        msgDiv.innerHTML = htmlContent;
        container.appendChild(msgDiv);
        container.scrollTop = container.scrollHeight;
        return msgDiv;
    }

    function renderCurrentSession() {
        if (!chatHistory) return;
        chatHistory.innerHTML = '';
        chatStores[activeService].forEach((msg) => {
            appendChatBubble(chatHistory, msg.sender, msg.html);
        });

        if (chatTitle) chatTitle.textContent = serviceTitles[activeService] || 'AtmosVision Assistant';
        if (chatInput) {
            chatInput.value = '';
            chatInput.placeholder = servicePlaceholders[activeService] || 'Ask about the weather...';
        }
    }

    function openChatModal(serviceKey = 'general') {
        activeService = serviceKey;
        if (chatStores[activeService].length === 0 && serviceGreetings[activeService]) {
            chatStores[activeService].push({
                sender: 'ai',
                html: parseMarkdown(serviceGreetings[activeService])
            });
        }
        renderCurrentSession();
        if (chatModal) chatModal.style.display = 'flex';
        if (chatInput) chatInput.focus();
    }

    if (aiBtn) aiBtn.addEventListener('click', () => openChatModal('general'));
    if (navChatBtn) navChatBtn.addEventListener('click', () => openChatModal('general'));
    if (closeChat && chatModal) {
        closeChat.addEventListener('click', () => {
            chatModal.style.display = 'none';
        });
    }
    if (chatModal) {
        chatModal.addEventListener('click', (e) => {
            if (e.target === chatModal) chatModal.style.display = 'none';
        });
    }

    async function sendMessage() {
        if (!chatInput || !chatHistory) return;
        const rawMessage = chatInput.value.trim();
        if (!rawMessage) return;

        const escapedUserHtml = escapeHtml(rawMessage);
        chatStores[activeService].push({ sender: 'user', html: escapedUserHtml });
        appendChatBubble(chatHistory, 'user', escapedUserHtml);
        chatInput.value = '';

        const loadingEl = appendChatBubble(
            chatHistory,
            'ai',
            escapeHtml(`Consulting ${serviceTitles[activeService]}...`)
        );

        try {
            const response = await fetch('/chat', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    message: rawMessage,
                    service: activeService,
                    history: apiHistory[activeService]
                })
            });
            const data = await response.json();

            if (!response.ok || !data.reply) {
                loadingEl.textContent = data.error || 'Error connecting to weather assistant.';
                return;
            }

            loadingEl.remove();
            apiHistory[activeService].push({ role: 'user', content: rawMessage });
            apiHistory[activeService].push({ role: 'assistant', content: data.reply });

            const formattedHTML = parseMarkdown(data.reply);
            chatStores[activeService].push({ sender: 'ai', html: formattedHTML });
            appendChatBubble(chatHistory, 'ai', formattedHTML);
        } catch (error) {
            loadingEl.textContent = 'Error connecting to weather assistant.';
        }
    }

    if (sendChat && chatInput) {
        sendChat.addEventListener('click', sendMessage);
        chatInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') sendMessage();
        });
    }

    // ==========================================
    // 4. SERVICE CARD CLICK & KEYBOARD HANDLERS
    // ==========================================
    ['srv-trip', 'srv-agri', 'srv-event', 'srv-aero', 'srv-disaster'].forEach((id) => {
        const card = document.getElementById(id);
        if (card) {
            card.addEventListener('click', () => openChatModal(id));
            card.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    openChatModal(id);
                }
            });
        }
    });

    // ==========================================
    // 5. INTERACTIVE RADAR MAP & GEOLOCATION
    // ==========================================
    if (typeof L !== 'undefined') {
        delete L.Icon.Default.prototype._getIconUrl;
        L.Icon.Default.mergeOptions({
            iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
            iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
            shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png'
        });
    }

    const mapElement = document.getElementById('interactive-map');
    let map = null;
    let markersLayer = null;

    if (mapElement && typeof L !== 'undefined') {
        const streetMap = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            attribution: '&copy; OpenStreetMap'
        });
        const darkMap = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}', {
            attribution: '&copy; Esri'
        });
        const satelliteMap = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
            attribution: '&copy; Esri'
        });

        map = L.map('interactive-map', { center: [20, 0], zoom: 2, layers: [streetMap] });
        L.control.layers(
            { 'Streets': streetMap, 'Dark Mode': darkMap, 'Satellite': satelliteMap },
            null,
            { position: 'bottomright' }
        ).addTo(map);
        markersLayer = L.layerGroup().addTo(map);

        setTimeout(() => map.invalidateSize(), 500);

        const geoOptions = { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 };

        if (navigator.geolocation) {
            navigator.geolocation.getCurrentPosition(
                (position) => {
                    const lat = position.coords.latitude;
                    const lon = position.coords.longitude;
                    map.flyTo([lat, lon], 12, { duration: 2 });
                    markersLayer.clearLayers();
                    L.marker([lat, lon]).addTo(markersLayer).bindPopup('<b>Your Current Location</b>').openPopup();
                },
                () => {
                    console.log('Location unavailable or denied. Keeping global map view.');
                },
                geoOptions
            );
        }

        const rainRadar = L.tileLayer('/radar_tile/{z}/{x}/{y}.png', { opacity: 0.65 });
        let radarActive = false;

        document.getElementById('btn-radar')?.addEventListener('click', function () {
            if (radarActive) {
                map.removeLayer(rainRadar);
                this.classList.remove('radar-active');
                radarActive = false;
            } else {
                map.addLayer(rainRadar);
                this.classList.add('radar-active');
                radarActive = true;
            }
        });

        document.getElementById('btn-locate')?.addEventListener('click', () => {
            if (navigator.geolocation) {
                navigator.geolocation.getCurrentPosition(
                    (position) => {
                        const lat = position.coords.latitude;
                        const lon = position.coords.longitude;
                        map.flyTo([lat, lon], 14, { duration: 1.5 });
                        markersLayer.clearLayers();
                        L.marker([lat, lon]).addTo(markersLayer).bindPopup('<b>Your Current Location</b>').openPopup();
                    },
                    () => {
                        alert('Cannot access location. Please check browser location permissions.');
                    },
                    geoOptions
                );
            }
        });

        map.on('click', (e) => {
            const lat = e.latlng.lat.toFixed(4);
            const lon = e.latlng.lng.toFixed(4);
            markersLayer.clearLayers();
            L.marker([lat, lon]).addTo(markersLayer).bindPopup('Checking coordinates...').openPopup();
            const mapChatInput = document.getElementById('map-chat-input');
            if (mapChatInput) {
                mapChatInput.value = `What is the weather at Latitude ${lat}, Longitude ${lon}?`;
                sendMapMessage();
            }
        });
    }

    // ==========================================
    // 6. MAP INTELLIGENCE AGENT
    // ==========================================
    const weatherSvgs = {
        sunny: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="5"></circle><line x1="12" y1="1" x2="12" y2="3"></line><line x1="12" y1="21" x2="12" y2="23"></line><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line><line x1="1" y1="12" x2="3" y2="12"></line><line x1="21" y1="12" x2="23" y2="12"></line><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line></svg>',
        rainy: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 16.58A5 5 0 0 0 18 7h-1.26A8 8 0 1 0 4 15.25"></path><line x1="8" y1="16" x2="8" y2="21"></line><line x1="12" y1="18" x2="12" y2="22"></line><line x1="16" y1="16" x2="16" y2="21"></line></svg>',
        cloudy: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 10h-1.26A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z"></path></svg>',
        snowy: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="2" x2="12" y2="22"></line><line x1="4.93" y1="4.93" x2="19.07" y2="19.07"></line><line x1="19.07" y1="4.93" x2="4.93" y2="19.07"></line></svg>',
        windy: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9.59 4.59A2 2 0 1 1 11 8H2m10.59 11.41A2 2 0 1 0 14 16H2m15.73-8.27A2.5 2.5 0 1 1 19.5 12H2"></path></svg>',
        thunderstorm: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M19 16.9A5 5 0 0 0 18 7h-1.26a8 8 0 1 0-11.62 9"></path><polyline points="13 11 9 17 15 17 11 23"></polyline></svg>',
        default: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><line x1="2" y1="12" x2="22" y2="12"></line><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"></path></svg>'
    };

    const mapChatInput = document.getElementById('map-chat-input');
    const mapSendBtn = document.getElementById('map-send-btn');
    const mapChatHistory = document.getElementById('map-chat-history');

    async function sendMapMessage() {
        if (!mapChatInput || !mapChatHistory) return;
        const message = mapChatInput.value.trim();
        if (!message) return;

        appendChatBubble(mapChatHistory, 'user', escapeHtml(message));
        mapChatInput.value = '';

        const loadingEl = appendChatBubble(mapChatHistory, 'ai', 'Analyzing coordinates and atmosphere...');

        try {
            const response = await fetch('/map_chat', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ message })
            });
            const aiData = await response.json();

            if (!response.ok) {
                loadingEl.textContent = aiData.error || 'Error analyzing map data.';
                return;
            }

            loadingEl.remove();
            appendChatBubble(mapChatHistory, 'ai', parseMarkdown(aiData.text_reply || ''));

            if (aiData.update_map && map && markersLayer) {
                const lat = parseFloat(aiData.target_lat);
                const lon = parseFloat(aiData.target_lon);
                if (Number.isFinite(lat) && Number.isFinite(lon)) {
                    const zoom = parseInt(aiData.zoom_level, 10) || 12;
                    map.flyTo([lat, lon], zoom, { duration: 1.8, easeLinearity: 0.25 });

                    markersLayer.clearLayers();
                    const popupHtml = `<b>${escapeHtml(aiData.location_name)}</b><br>${escapeHtml(aiData.temperature || '')} - ${escapeHtml(aiData.condition_summary || '')}`;
                    L.marker([lat, lon]).addTo(markersLayer).bindPopup(popupHtml).openPopup();

                    const weatherBox = document.getElementById('weather-animation-box');
                    if (weatherBox) {
                        const key = String(aiData.weather_type || 'default').toLowerCase().trim();
                        const iconSvg = weatherSvgs[key] || weatherSvgs.default;
                        weatherBox.style.display = 'flex';
                        weatherBox.innerHTML = `
                            <div class="weather-badge-icon">${iconSvg}</div>
                            <div class="weather-badge-details">
                                <span class="weather-badge-temp">${escapeHtml(aiData.temperature || 'N/A')}</span>
                                <span class="weather-badge-desc">${escapeHtml(aiData.condition_summary || key)}</span>
                            </div>`;
                    }
                }
            }
        } catch (error) {
            loadingEl.textContent = 'Error analyzing map data.';
        }
    }

    if (mapSendBtn && mapChatInput) {
        mapSendBtn.addEventListener('click', sendMapMessage);
        mapChatInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') sendMapMessage();
        });
    }

    // ==========================================
    // 7. 3D CLIMATE GLOBE
    // ==========================================
    const globeContainer = document.getElementById('globe-viz-container');

    if (globeContainer && typeof Globe !== 'undefined') {
        const globeHeight = window.innerWidth <= 640 ? 420 : 580;
        const world = Globe()(globeContainer)
            .globeImageUrl('https://unpkg.com/three-globe/example/img/earth-blue-marble.jpg')
            .bumpImageUrl('https://unpkg.com/three-globe/example/img/earth-topology.png')
            .backgroundImageUrl('https://unpkg.com/three-globe/example/img/night-sky.png')
            .showGraticules(true)
            .width(globeContainer.clientWidth)
            .height(globeHeight)
            .htmlElement((d) => {
                const el = document.createElement('div');
                el.className = 'globe-marker';

                if (d.loading) {
                    el.innerHTML = `
                        <h4>Atmospheric Scan</h4>
                        <div><strong>Status:</strong> Scanning coordinates...</div>
                        <div><strong>Lat:</strong> ${d.lat.toFixed(2)}&deg; | <strong>Lon:</strong> ${d.lng.toFixed(2)}&deg;</div>
                    `;
                } else {
                    el.innerHTML = `
                        <h4>${escapeHtml(d.name)}</h4>
                        <div><strong>Temp:</strong> ${escapeHtml(d.temp)}</div>
                        <div><strong>Condition:</strong> ${escapeHtml(d.cond)}</div>
                        <div><strong>Coords:</strong> ${d.lat.toFixed(2)}&deg;, ${d.lng.toFixed(2)}&deg;</div>
                    `;
                }
                return el;
            });

        world.pointOfView({ lat: 20, lng: 80, altitude: 2 });

        window.addEventListener('resize', () => {
            if (globeContainer) {
                world.width(globeContainer.clientWidth);
            }
        });

        world.onGlobeClick(async (coords) => {
            const lat = coords.lat;
            const lon = coords.lng;

            world.htmlElementsData([{ lat, lng: lon, loading: true }]);

            try {
                const response = await fetch('/map_chat', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ message: `What is the weather at Latitude ${lat.toFixed(4)}, Longitude ${lon.toFixed(4)}?` })
                });
                const aiData = await response.json();

                if (!response.ok) {
                    throw new Error(aiData.error || 'Request failed');
                }

                world.htmlElementsData([{
                    lat,
                    lng: lon,
                    loading: false,
                    name: aiData.location_name || 'Unknown Region',
                    temp: aiData.temperature || 'N/A',
                    cond: aiData.condition_summary || 'Unavailable'
                }]);

                world.pointOfView({ lat, lng: lon, altitude: 1.2 }, 1200);
            } catch (error) {
                world.htmlElementsData([{
                    lat,
                    lng: lon,
                    loading: false,
                    name: 'Connection Error',
                    temp: 'N/A',
                    cond: 'Unable to reach weather stream'
                }]);
            }
        });
    }

    // ==========================================
    // 8. DEVICE REGISTRATION & DISASTER MESH MODULE
    // ==========================================
    const loginBtn = document.getElementById('login-btn');
    const loginModal = document.getElementById('login-modal');
    const saveLoginBtn = document.getElementById('save-login-btn');
    const closeLoginBtn = document.getElementById('close-login-btn');
    const mobileEditBtn = document.getElementById('mobile-edit-btn');
    const displayPhone = document.getElementById('display-registered-phone');

    let pendingSOS = false;

    function syncRegisteredUI(phone) {
        if (loginBtn) {
            loginBtn.textContent = 'Update Profile';
            loginBtn.classList.add('is-registered');
        }
        if (displayPhone) {
            displayPhone.textContent = phone;
        }
    }

    const existingPhone = localStorage.getItem('atmosPhone');
    if (existingPhone) {
        syncRegisteredUI(existingPhone);
    }

    const openLoginModal = () => {
        if (!loginModal) return;
        loginModal.style.display = 'flex';
        const emailField = document.getElementById('user-email');
        const phoneField = document.getElementById('user-phone');
        if (emailField) emailField.value = localStorage.getItem('atmosEmail') || '';
        if (phoneField) phoneField.value = localStorage.getItem('atmosPhone') || '';
        if (emailField) emailField.focus();
    };

    if (loginBtn) loginBtn.addEventListener('click', openLoginModal);
    if (mobileEditBtn) mobileEditBtn.addEventListener('click', openLoginModal);

    if (closeLoginBtn && loginModal) {
        closeLoginBtn.addEventListener('click', () => {
            loginModal.style.display = 'none';
            pendingSOS = false;
        });
    }

    if (loginModal) {
        loginModal.addEventListener('click', (e) => {
            if (e.target === loginModal) {
                loginModal.style.display = 'none';
                pendingSOS = false;
            }
        });
    }

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            if (chatModal && chatModal.style.display === 'flex') {
                chatModal.style.display = 'none';
            }
            if (loginModal && loginModal.style.display === 'flex') {
                loginModal.style.display = 'none';
                pendingSOS = false;
            }
        }
    });

    if (saveLoginBtn) {
        saveLoginBtn.addEventListener('click', () => {
            const email = (document.getElementById('user-email')?.value || '').trim();
            const phone = (document.getElementById('user-phone')?.value || '').trim();

            if (!email || !phone) {
                alert('Please enter both an email address and a phone number.');
                return;
            }
            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
                alert('Please enter a valid email address.');
                return;
            }

            localStorage.setItem('atmosEmail', email);
            localStorage.setItem('atmosPhone', phone);
            syncRegisteredUI(phone);

            if (loginModal) loginModal.style.display = 'none';

            if (pendingSOS) {
                pendingSOS = false;
                document.getElementById('simulate-sos-btn')?.click();
            } else {
                alert('Credentials saved locally on this device.');
            }
        });
    }

    // Disaster Mesh Map & SMS Simulation
    const meshMapContainer = document.getElementById('disaster-map');
    if (meshMapContainer && typeof L !== 'undefined') {
        let meshLat = 16.494;
        let meshLng = 80.498;

        const meshMap = L.map('disaster-map').setView([meshLat, meshLng], 15);
        L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
            attribution: 'Tiles &copy; Esri - Source: Esri, i-cubed, USDA, USGS, AEX, GeoEye, Getmapping, Aerogrid, IGN, IGP, UPR-EGP, and the GIS User Community'
        }).addTo(meshMap);

        setTimeout(() => meshMap.invalidateSize(), 500);

        const createPulseIcon = (color) => L.divIcon({
            className: 'mesh-node-icon',
            html: `<div style="background-color:${color}; width:16px; height:16px; border-radius:50%; border:2px solid #fff; box-shadow: 0 0 12px ${color};"></div>`,
            iconSize: [16, 16]
        });

        const gatewayMarker = L.marker([meshLat + 0.003, meshLng - 0.002], { icon: createPulseIcon('#2ea043') })
            .addTo(meshMap)
            .bindPopup('<b>Rescue Base Camp</b><br>Simulated Cellular Uplink');
        const relayMarker = L.marker([meshLat + 0.001, meshLng - 0.001], { icon: createPulseIcon('#d29922') })
            .addTo(meshMap)
            .bindPopup('<b>Simulated Repeater Node</b>');
        const userMarker = L.marker([meshLat, meshLng], { icon: createPulseIcon('#f85149') })
            .addTo(meshMap)
            .bindPopup('<b>Your Location</b>');

        const transmissionRoute = L.polyline(
            [[meshLat, meshLng], [meshLat + 0.001, meshLng - 0.001], [meshLat + 0.003, meshLng - 0.002]],
            { color: '#ff3e3e', weight: 3, dashArray: '8, 8', opacity: 0 }
        ).addTo(meshMap);

        if (navigator.geolocation) {
            navigator.geolocation.getCurrentPosition(
                (position) => {
                    meshLat = position.coords.latitude;
                    meshLng = position.coords.longitude;
                    meshMap.setView([meshLat, meshLng], 16);
                    userMarker.setLatLng([meshLat, meshLng]);
                    relayMarker.setLatLng([meshLat + 0.001, meshLng - 0.001]);
                    gatewayMarker.setLatLng([meshLat + 0.003, meshLng - 0.002]);
                    transmissionRoute.setLatLngs([
                        [meshLat, meshLng],
                        [meshLat + 0.001, meshLng - 0.001],
                        [meshLat + 0.003, meshLng - 0.002]
                    ]);
                },
                () => {
                    console.log('GPS unavailable or denied. Using fallback coordinates.');
                }
            );
        }

        const simBtn = document.getElementById('simulate-sos-btn');
        if (simBtn) {
            simBtn.addEventListener('click', () => {
                const savedPhone = localStorage.getItem('atmosPhone');
                if (!savedPhone) {
                    pendingSOS = true;
                    alert('Please register your device phone number before running the SOS simulation.');
                    openLoginModal();
                    return;
                }

                const userCondition = window.prompt(
                    'EMERGENCY STATUS (SIMULATION):\nBriefly describe your condition (e.g., "Stranded due to flooding", "Safe, need pickup"):',
                    ''
                );
                if (userCondition === null) {
                    return;
                }

                const finalCondition = userCondition.trim() || 'Unspecified status';

                simBtn.textContent = 'Preparing SOS SMS Payload...';
                simBtn.classList.add('is-dispatching');
                transmissionRoute.setStyle({ opacity: 1 });

                const emergencyNumbers = '112,100,108,1078';
                const emergencyText = `SOS ALERT: AtmosVision Mesh. Target Offline. Lat: ${meshLat.toFixed(5)}, Lng: ${meshLng.toFixed(5)}. Condition: ${finalCondition}. Registered Phone: ${savedPhone}. Requesting immediate extraction.`;

                setTimeout(() => {
                    simBtn.textContent = 'Opening Native SMS App...';

                    const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream;
                    if (isIOS) {
                        window.location.href = `sms:${emergencyNumbers}&body=${encodeURIComponent(emergencyText)}`;
                    } else {
                        window.location.href = `sms:${emergencyNumbers}?body=${encodeURIComponent(emergencyText)}`;
                    }

                    setTimeout(() => {
                        transmissionRoute.setStyle({ opacity: 0 });
                        simBtn.textContent = 'Run SOS Broadcast Simulation';
                        simBtn.classList.remove('is-dispatching');
                    }, 3000);
                }, 1000);
            });
        }
    }
});
