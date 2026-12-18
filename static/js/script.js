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
    // 1B. RESPONSIVE NAVIGATION DRAWER
    // ==========================================
    const mainNavbar = document.getElementById('main-navbar');
    const navToggleBtn = document.getElementById('nav-toggle-btn');

    function setMobileNavOpen(open) {
        if (!mainNavbar || !navToggleBtn) return;
        mainNavbar.classList.toggle('is-open', open);
        navToggleBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    }

    if (navToggleBtn && mainNavbar) {
        navToggleBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            setMobileNavOpen(!mainNavbar.classList.contains('is-open'));
        });

        mainNavbar.querySelectorAll('.nav-links a, .nav-buttons button, .nav-buttons a').forEach((item) => {
            item.addEventListener('click', () => setMobileNavOpen(false));
        });

        document.addEventListener('click', (e) => {
            if (mainNavbar.classList.contains('is-open') && !mainNavbar.contains(e.target)) {
                setMobileNavOpen(false);
            }
        });

        window.addEventListener('resize', () => {
            if (window.innerWidth > 1120 && mainNavbar.classList.contains('is-open')) {
                setMobileNavOpen(false);
            }
        });
    }

    // ==========================================
    // 2. COOKIE / STORAGE CONSENT & ANALYTICS
    // ==========================================
    const cookieBanner = document.getElementById('cookie-banner');
    const acceptCookieBtn = document.getElementById('cookie-accept-btn');
    const declineCookieBtn = document.getElementById('cookie-decline-btn');
    let gaLoaded = false;

    function initOptionalGA() {
        if (gaLoaded || !window.__GA_ID) return;
        gaLoaded = true;
        const gaScript = document.createElement('script');
        gaScript.async = true;
        gaScript.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(window.__GA_ID)}`;
        document.head.appendChild(gaScript);
        window.dataLayer = window.dataLayer || [];
        window.gtag = function () { window.dataLayer.push(arguments); };
        window.gtag('js', new Date());
        window.gtag('config', window.__GA_ID, { anonymize_ip: true });
    }

    function trackAnalytics(eventName = 'pageview') {
        if (localStorage.getItem('atmosConsent') !== 'accepted') return;
        fetch('/analytics', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            keepalive: true,
            body: JSON.stringify({
                path: window.location.pathname || '/',
                event: eventName
            })
        }).catch(() => {});

        if (typeof window.gtag === 'function' && eventName !== 'pageview') {
            window.gtag('event', eventName);
        }
    }

    const savedConsent = localStorage.getItem('atmosConsent');
    if (!savedConsent && cookieBanner) {
        cookieBanner.style.display = 'flex';
    } else if (savedConsent === 'accepted') {
        initOptionalGA();
        trackAnalytics('pageview');
    }

    if (acceptCookieBtn && cookieBanner) {
        acceptCookieBtn.addEventListener('click', () => {
            localStorage.setItem('atmosConsent', 'accepted');
            cookieBanner.style.display = 'none';
            initOptionalGA();
            trackAnalytics('pageview');
        });
    }

    if (declineCookieBtn && cookieBanner) {
        declineCookieBtn.addEventListener('click', () => {
            localStorage.setItem('atmosConsent', 'declined');
            cookieBanner.style.display = 'none';
        });
    }

    // ==========================================
    // 3. HERO WEATHER SEARCH WIDGET -> RIGHT PANEL
    // ==========================================
    const weatherForm = document.getElementById('weather-search-form');
    const cityInput = document.getElementById('city-input');
    const resultDiv = document.getElementById('weather-result');
    const standbyBox = document.getElementById('weather-standby');
    const statusPill = document.getElementById('weather-status-pill');
    const hpWebsite = document.getElementById('hp-website');

    function getConditionSvg(desc) {
        const s = String(desc || '').toLowerCase();
        if (/thunder|storm/.test(s)) {
            return '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M19 16.9A5 5 0 0 0 18 7h-1.26a8 8 0 1 0-11.62 9"></path><polyline points="13 11 9 17 15 17 11 23"></polyline></svg>';
        }
        if (/rain|drizzle|shower/.test(s)) {
            return '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 16.58A5 5 0 0 0 18 7h-1.26A8 8 0 1 0 4 15.25"></path><line x1="8" y1="16" x2="8" y2="21"></line><line x1="12" y1="18" x2="12" y2="22"></line><line x1="16" y1="16" x2="16" y2="21"></line></svg>';
        }
        if (/snow|sleet|ice/.test(s)) {
            return '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="2" x2="12" y2="22"></line><line x1="4.93" y1="4.93" x2="19.07" y2="19.07"></line><line x1="19.07" y1="4.93" x2="4.93" y2="19.07"></line></svg>';
        }
        if (/clear|sun/.test(s)) {
            return '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="5"></circle><line x1="12" y1="1" x2="12" y2="3"></line><line x1="12" y1="21" x2="12" y2="23"></line><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line><line x1="1" y1="12" x2="3" y2="12"></line><line x1="21" y1="12" x2="23" y2="12"></line></svg>';
        }
        return '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 10h-1.26A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z"></path></svg>';
    }

    async function fetchCityWeather(e) {
        if (e) e.preventDefault();
        if (!cityInput || !resultDiv) return;

        if (hpWebsite && hpWebsite.value.trim()) {
            return;
        }

        const city = cityInput.value.trim();
        if (!city) {
            if (standbyBox) standbyBox.style.display = 'none';
            resultDiv.innerHTML = '<span class="weather-error">Please enter a city or area name.</span>';
            cityInput.focus();
            return;
        }
        if (city.length > 100 || !/^[A-Za-z0-9\s,.\-'()]{1,100}$/.test(city)) {
            if (standbyBox) standbyBox.style.display = 'none';
            resultDiv.innerHTML = '<span class="weather-error">Enter a valid city name (letters, spaces, commas, or hyphens).</span>';
            return;
        }

        if (standbyBox) standbyBox.style.display = 'none';
        if (statusPill) {
            statusPill.textContent = 'Scanning';
            statusPill.classList.remove('is-live');
        }
        resultDiv.textContent = 'Fetching live atmospheric telemetry...';

        try {
            const formData = new FormData();
            formData.append('city', city);
            if (hpWebsite) formData.append('website', hpWebsite.value);

            const res = await fetch('/get_weather', { method: 'POST', body: formData });
            const data = await res.json();

            if (res.ok) {
                const countryPart = data.country ? `, ${escapeHtml(data.country)}` : '';
                const cityLabel = `${data.city}${data.country ? `, ${data.country}` : ''}`;
                if (statusPill) {
                    statusPill.textContent = 'Live';
                    statusPill.classList.add('is-live');
                }
                resultDiv.innerHTML = `
                    <div class="weather-result-card">
                        <div class="weather-result-top">
                            <div>
                                <div class="weather-result-city">${escapeHtml(data.city)}${countryPart}</div>
                                <div class="weather-result-desc">${escapeHtml(data.description)}</div>
                            </div>
                            <div class="weather-result-temp-wrap">
                                <span class="weather-result-icon" aria-hidden="true">${getConditionSvg(data.description)}</span>
                                <span class="weather-result-temp">${escapeHtml(data.temperature)}&deg;C</span>
                            </div>
                        </div>
                        <div class="weather-result-metrics">
                            <span><strong>Humidity:</strong> ${escapeHtml(data.humidity)}%</span>
                            <span><strong>Wind:</strong> ${escapeHtml(data.wind_speed)} m/s</span>
                        </div>
                        <button type="button" class="weather-radar-jump-btn" id="hero-radar-jump-btn">Inspect on Radar Map &rarr;</button>
                    </div>`;

                const jumpBtn = document.getElementById('hero-radar-jump-btn');
                if (jumpBtn) {
                    jumpBtn.addEventListener('click', () => {
                        document.getElementById('radar')?.scrollIntoView({ behavior: 'smooth' });
                        const mapInput = document.getElementById('map-chat-input');
                        if (mapInput) {
                            mapInput.value = cityLabel;
                            document.getElementById('map-chat-form')?.dispatchEvent(new Event('submit', { cancelable: true }));
                        }
                    });
                }

                if (typeof window.setHeroWeatherFx === 'function') {
                    window.setHeroWeatherFx(data.description);
                }

                const kpiTemp = document.getElementById('dash-kpi-temp');
                const kpiHum = document.getElementById('dash-kpi-humidity');
                const kpiWind = document.getElementById('dash-kpi-wind');
                const dashCity = document.getElementById('dash-city-label');
                const dashCond = document.getElementById('dash-condition-label');
                if (kpiTemp) kpiTemp.textContent = `${data.temperature}°C`;
                if (kpiHum) kpiHum.textContent = `${data.humidity}%`;
                if (kpiWind) kpiWind.textContent = `${data.wind_speed} m/s`;
                if (dashCity) dashCity.textContent = cityLabel;
                if (dashCond) dashCond.textContent = `${data.description} · Live OpenWeatherMap reading`;
                trackAnalytics('weather_search');
            } else {
                if (statusPill) {
                    statusPill.textContent = 'Standby';
                    statusPill.classList.remove('is-live');
                }
                resultDiv.innerHTML = `<span class="weather-error">${escapeHtml(data.error || 'Unable to fetch weather.')}</span>`;
            }
        } catch (err) {
            if (statusPill) {
                statusPill.textContent = 'Standby';
                statusPill.classList.remove('is-live');
            }
            resultDiv.innerHTML = '<span class="weather-error">Server connection failed.</span>';
        }
    }

    if (weatherForm) {
        weatherForm.addEventListener('submit', fetchCityWeather);
    }

    document.querySelectorAll('.quick-city-chip[data-city]').forEach((chip) => {
        chip.addEventListener('click', () => {
            if (!cityInput) return;
            cityInput.value = chip.dataset.city;
            fetchCityWeather();
        });
    });

    // ==========================================
    // 4. PERSISTENT MULTI-SESSION WEATHER CHAT
    // ==========================================
    const aiBtn = document.getElementById('ai-modal-btn');
    const navChatBtn = document.getElementById('nav-chat-btn');
    const navChatCompactBtn = document.getElementById('nav-chat-compact-btn');
    const chatModal = document.getElementById('chat-modal');
    const closeChat = document.getElementById('close-chat');
    const modalChatForm = document.getElementById('modal-chat-form');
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
    let userLat = null;
    let userLon = null;

    function getClientDatetime() {
        const now = new Date();
        const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
        return `${now.toLocaleString('en-US', {
            weekday: 'long',
            year: 'numeric',
            month: 'long',
            day: 'numeric',
            hour: 'numeric',
            minute: '2-digit'
        })}${tz ? ` (${tz})` : ''}`;
    }

    function ensureLocationIfRequested(text) {
        const needsLocation = /\b(my location|current location|my area|my city|where i am|around me|here)\b/i.test(text);
        if (!needsLocation || (userLat !== null && userLon !== null) || !navigator.geolocation) {
            return Promise.resolve();
        }
        return new Promise((resolve) => {
            navigator.geolocation.getCurrentPosition(
                (pos) => {
                    userLat = pos.coords.latitude;
                    userLon = pos.coords.longitude;
                    resolve();
                },
                () => resolve(),
                { enableHighAccuracy: true, timeout: 3500, maximumAge: 60000 }
            );
        });
    }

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

    const dashOpenBtn = document.getElementById('dash-open-assistant');
    if (dashOpenBtn) dashOpenBtn.addEventListener('click', () => openChatModal('general'));
    document.querySelectorAll('.dash-tile[data-service]').forEach((tile) => {
        tile.addEventListener('click', () => openChatModal(tile.dataset.service));
    });

    if (aiBtn) aiBtn.addEventListener('click', () => openChatModal('general'));
    if (navChatBtn) navChatBtn.addEventListener('click', () => openChatModal('general'));
    if (navChatCompactBtn) {
        navChatCompactBtn.addEventListener('click', () => {
            setMobileNavOpen(false);
            openChatModal('general');
        });
    }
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

    async function sendMessage(e) {
        if (e) e.preventDefault();
        if (!chatInput || !chatHistory) return;

        const rawMessage = chatInput.value.trim();
        if (!rawMessage) return;
        if (rawMessage.length > 1500) {
            appendChatBubble(chatHistory, 'ai', 'Please keep your message under 1500 characters.');
            return;
        }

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
            await ensureLocationIfRequested(rawMessage);
            const response = await fetch('/chat', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    message: rawMessage,
                    service: activeService,
                    history: apiHistory[activeService],
                    user_lat: userLat,
                    user_lon: userLon,
                    client_datetime: getClientDatetime(),
                    website: hpWebsite ? hpWebsite.value : ''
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
            trackAnalytics('chat_query');
        } catch (error) {
            loadingEl.textContent = 'Error connecting to weather assistant.';
        }
    }

    if (modalChatForm) {
        modalChatForm.addEventListener('submit', sendMessage);
    }

    // ==========================================
    // 5. SERVICE CARD CLICK & KEYBOARD HANDLERS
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
    // 6. INTERACTIVE RADAR MAP & GEOLOCATION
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
        window.addEventListener('resize', () => map.invalidateSize());

        const geoOptions = { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 };

        if (navigator.geolocation) {
            navigator.geolocation.getCurrentPosition(
                (position) => {
                    userLat = position.coords.latitude;
                    userLon = position.coords.longitude;
                    map.flyTo([userLat, userLon], 12, { duration: 2 });
                    markersLayer.clearLayers();
                    L.marker([userLat, userLon]).addTo(markersLayer).bindPopup('<b>Your Current Location</b>').openPopup();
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
                trackAnalytics('toggle_radar');
            }
        });

        document.getElementById('btn-locate')?.addEventListener('click', () => {
            if (navigator.geolocation) {
                navigator.geolocation.getCurrentPosition(
                    (position) => {
                        userLat = position.coords.latitude;
                        userLon = position.coords.longitude;
                        map.flyTo([userLat, userLon], 14, { duration: 1.5 });
                        markersLayer.clearLayers();
                        L.marker([userLat, userLon]).addTo(markersLayer).bindPopup('<b>Your Current Location</b>').openPopup();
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
    // 7. MAP INTELLIGENCE AGENT
    // ==========================================
    const weatherSvgs = {
        sunny: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" role="img" aria-label="Sunny"><circle cx="12" cy="12" r="5"></circle><line x1="12" y1="1" x2="12" y2="3"></line><line x1="12" y1="21" x2="12" y2="23"></line><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line><line x1="1" y1="12" x2="3" y2="12"></line><line x1="21" y1="12" x2="23" y2="12"></line><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line></svg>',
        rainy: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" role="img" aria-label="Rainy"><path d="M20 16.58A5 5 0 0 0 18 7h-1.26A8 8 0 1 0 4 15.25"></path><line x1="8" y1="16" x2="8" y2="21"></line><line x1="12" y1="18" x2="12" y2="22"></line><line x1="16" y1="16" x2="16" y2="21"></line></svg>',
        cloudy: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" role="img" aria-label="Cloudy"><path d="M18 10h-1.26A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z"></path></svg>',
        snowy: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" role="img" aria-label="Snowy"><line x1="12" y1="2" x2="12" y2="22"></line><line x1="4.93" y1="4.93" x2="19.07" y2="19.07"></line><line x1="19.07" y1="4.93" x2="4.93" y2="19.07"></line></svg>',
        windy: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" role="img" aria-label="Windy"><path d="M9.59 4.59A2 2 0 1 1 11 8H2m10.59 11.41A2 2 0 1 0 14 16H2m15.73-8.27A2.5 2.5 0 1 1 19.5 12H2"></path></svg>',
        thunderstorm: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" role="img" aria-label="Thunderstorm"><path d="M19 16.9A5 5 0 0 0 18 7h-1.26a8 8 0 1 0-11.62 9"></path><polyline points="13 11 9 17 15 17 11 23"></polyline></svg>',
        default: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" role="img" aria-label="Weather condition"><circle cx="12" cy="12" r="10"></circle><line x1="2" y1="12" x2="22" y2="12"></line><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"></path></svg>'
    };

    const mapChatForm = document.getElementById('map-chat-form');
    const mapChatInput = document.getElementById('map-chat-input');
    const mapChatHistory = document.getElementById('map-chat-history');

    async function sendMapMessage(e) {
        if (e) e.preventDefault();
        if (!mapChatInput || !mapChatHistory) return;

        const message = mapChatInput.value.trim();
        if (!message) return;
        if (message.length > 1000) {
            appendChatBubble(mapChatHistory, 'ai', 'Please keep your query under 1000 characters.');
            return;
        }

        appendChatBubble(mapChatHistory, 'user', escapeHtml(message));
        mapChatInput.value = '';

        const loadingEl = appendChatBubble(mapChatHistory, 'ai', 'Analyzing coordinates and atmosphere...');

        try {
            await ensureLocationIfRequested(message);
            const response = await fetch('/map_chat', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    message,
                    user_lat: userLat,
                    user_lon: userLon,
                    client_datetime: getClientDatetime(),
                    website: hpWebsite ? hpWebsite.value : ''
                })
            });
            const aiData = await response.json();

            if (!response.ok) {
                loadingEl.textContent = aiData.error || 'Error analyzing map data.';
                return;
            }

            loadingEl.remove();
            appendChatBubble(mapChatHistory, 'ai', parseMarkdown(aiData.text_reply || ''));
            trackAnalytics('map_query');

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

    if (mapChatForm) {
        mapChatForm.addEventListener('submit', sendMapMessage);
    }

    // ==========================================
    // 8. 3D CLIMATE GLOBE
    // ==========================================
    const globeContainer = document.getElementById('globe-viz-container');

    if (globeContainer && typeof Globe !== 'undefined') {
        const getGlobeHeight = () => (window.innerWidth <= 640 ? 360 : 580);
        const world = Globe()(globeContainer)
            .globeImageUrl('https://unpkg.com/three-globe/example/img/earth-blue-marble.jpg')
            .bumpImageUrl('https://unpkg.com/three-globe/example/img/earth-topology.png')
            .backgroundImageUrl('https://unpkg.com/three-globe/example/img/night-sky.png')
            .showGraticules(true)
            .width(globeContainer.clientWidth)
            .height(getGlobeHeight())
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
                world.height(getGlobeHeight());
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
                    body: JSON.stringify({
                        message: `What is the weather at Latitude ${lat.toFixed(4)}, Longitude ${lon.toFixed(4)}?`,
                        website: hpWebsite ? hpWebsite.value : ''
                    })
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
                trackAnalytics('globe_scan');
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
    // 9. AUTHENTICATED SESSION & DISASTER MESH MODULE
    // ==========================================
    // Purge any legacy shared-browser registration keys
    try {
        localStorage.removeItem('atmosEmail');
        localStorage.removeItem('atmosPhone');
    } catch (_) {}

    const loginBtn = document.getElementById('login-btn');
    const loginModal = document.getElementById('login-modal');
    const authGuestView = document.getElementById('auth-guest-view');
    const authAccountView = document.getElementById('auth-account-view');
    const tabLoginBtn = document.getElementById('tab-login-btn');
    const tabRegisterBtn = document.getElementById('tab-register-btn');

    const loginForm = document.getElementById('login-form');
    const loginEmailInput = document.getElementById('login-email');
    const loginPasswordInput = document.getElementById('login-password');
    const loginError = document.getElementById('login-error');
    const loginHp = document.getElementById('login-hp-website');

    const registerForm = document.getElementById('register-form');
    const regEmailInput = document.getElementById('reg-email');
    const regPhoneInput = document.getElementById('reg-phone');
    const regPasswordInput = document.getElementById('reg-password');
    const registerError = document.getElementById('register-error');
    const regHp = document.getElementById('reg-hp-website');

    const profileForm = document.getElementById('profile-form');
    const profilePhoneInput = document.getElementById('profile-phone');
    const profileError = document.getElementById('profile-error');
    const accountEmailDisplay = document.getElementById('account-email-display');

    const closeLoginBtn = document.getElementById('close-login-btn');
    const closeAccountBtn = document.getElementById('close-account-btn');
    const logoutBtn = document.getElementById('logout-btn');
    const meshLogoutBtn = document.getElementById('mesh-logout-btn');
    const mobileEditBtn = document.getElementById('mobile-edit-btn');
    const displayPhone = document.getElementById('display-registered-phone');
    const displayAccountLine = document.getElementById('display-account-line');
    const displayEmail = document.getElementById('display-registered-email');

    let currentUser = null;
    let pendingSOS = false;

    function clearAuthInputs() {
        [loginEmailInput, loginPasswordInput, regEmailInput, regPhoneInput, regPasswordInput, profilePhoneInput].forEach((el) => {
            if (el) el.value = '';
        });
        [loginError, registerError, profileError].forEach((el) => {
            if (el) el.textContent = '';
        });
    }

    function setAuthTab(mode) {
        const isRegister = mode === 'register';
        if (tabLoginBtn) {
            tabLoginBtn.classList.toggle('is-active', !isRegister);
            tabLoginBtn.setAttribute('aria-selected', !isRegister ? 'true' : 'false');
        }
        if (tabRegisterBtn) {
            tabRegisterBtn.classList.toggle('is-active', isRegister);
            tabRegisterBtn.setAttribute('aria-selected', isRegister ? 'true' : 'false');
        }
        if (loginForm) loginForm.style.display = isRegister ? 'none' : 'block';
        if (registerForm) registerForm.style.display = isRegister ? 'block' : 'none';
        if (loginError) loginError.textContent = '';
        if (registerError) registerError.textContent = '';
    }

    function syncAuthUI(user) {
        currentUser = user || null;
        if (currentUser) {
            if (loginBtn) {
                loginBtn.textContent = 'My Account';
                loginBtn.classList.add('is-registered');
            }
            if (displayPhone) displayPhone.textContent = currentUser.phone || '';
            if (displayEmail) displayEmail.textContent = currentUser.email || '';
            if (displayAccountLine) displayAccountLine.style.display = 'block';
            if (mobileEditBtn) mobileEditBtn.textContent = 'Update Phone';
            if (meshLogoutBtn) meshLogoutBtn.style.display = 'inline-flex';
            if (accountEmailDisplay) accountEmailDisplay.textContent = currentUser.email || '';
            if (profilePhoneInput) profilePhoneInput.value = currentUser.phone || '';
        } else {
            clearAuthInputs();
            if (loginBtn) {
                loginBtn.textContent = 'Sign In';
                loginBtn.classList.remove('is-registered');
            }
            if (displayPhone) displayPhone.textContent = 'Not signed in';
            if (displayEmail) displayEmail.textContent = '';
            if (displayAccountLine) displayAccountLine.style.display = 'none';
            if (mobileEditBtn) mobileEditBtn.textContent = 'Sign In / Register';
            if (meshLogoutBtn) meshLogoutBtn.style.display = 'none';
            if (accountEmailDisplay) accountEmailDisplay.textContent = '';
        }
    }

    async function refreshSession() {
        try {
            const res = await fetch('/api/auth/session', {
                method: 'GET',
                credentials: 'same-origin',
                cache: 'no-store'
            });
            if (!res.ok) {
                syncAuthUI(null);
                return;
            }
            const data = await res.json();
            syncAuthUI(data.authenticated && data.user ? data.user : null);
        } catch (_) {
            syncAuthUI(null);
        }
    }

    function openAuthModal(defaultTab = 'login', promptMsg = '') {
        if (!loginModal) return;
        loginModal.style.display = 'flex';
        if (currentUser) {
            if (authGuestView) authGuestView.style.display = 'none';
            if (authAccountView) authAccountView.style.display = 'block';
            if (accountEmailDisplay) accountEmailDisplay.textContent = currentUser.email || '';
            if (profilePhoneInput) {
                profilePhoneInput.value = currentUser.phone || '';
                profilePhoneInput.focus();
            }
            if (profileError) profileError.textContent = '';
        } else {
            clearAuthInputs();
            if (authAccountView) authAccountView.style.display = 'none';
            if (authGuestView) authGuestView.style.display = 'block';
            setAuthTab(defaultTab);
            if (promptMsg && loginError && defaultTab === 'login') {
                loginError.textContent = promptMsg;
            }
            const focusTarget = defaultTab === 'register' ? regEmailInput : loginEmailInput;
            if (focusTarget) focusTarget.focus();
        }
    }

    function closeAuthModal() {
        if (loginModal) loginModal.style.display = 'none';
        pendingSOS = false;
        if (loginPasswordInput) loginPasswordInput.value = '';
        if (regPasswordInput) regPasswordInput.value = '';
    }

    refreshSession();

    if (tabLoginBtn) tabLoginBtn.addEventListener('click', () => setAuthTab('login'));
    if (tabRegisterBtn) tabRegisterBtn.addEventListener('click', () => setAuthTab('register'));
    const dashAccountBtn = document.getElementById('dash-account-btn');
    if (loginBtn) loginBtn.addEventListener('click', () => openAuthModal('login'));
    if (dashAccountBtn) dashAccountBtn.addEventListener('click', () => openAuthModal('login'));
    if (mobileEditBtn) mobileEditBtn.addEventListener('click', () => openAuthModal('login'));
    if (closeLoginBtn) closeLoginBtn.addEventListener('click', closeAuthModal);
    if (closeAccountBtn) closeAccountBtn.addEventListener('click', closeAuthModal);

    if (loginModal) {
        loginModal.addEventListener('click', (e) => {
            if (e.target === loginModal) closeAuthModal();
        });
    }

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            setMobileNavOpen(false);
            if (chatModal && chatModal.style.display === 'flex') {
                chatModal.style.display = 'none';
            }
            if (loginModal && loginModal.style.display === 'flex') {
                closeAuthModal();
            }
        }
    });

    if (loginForm) {
        loginForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            if (loginHp && loginHp.value.trim()) return;

            const email = (loginEmailInput?.value || '').trim();
            const password = loginPasswordInput?.value || '';

            if (!email || !password) {
                if (loginError) loginError.textContent = 'Enter both your email address and password.';
                return;
            }
            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
                if (loginError) loginError.textContent = 'Enter a valid email address.';
                return;
            }

            if (loginError) loginError.textContent = '';
            try {
                const res = await fetch('/api/auth/login', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    credentials: 'same-origin',
                    body: JSON.stringify({
                        email,
                        password,
                        website: loginHp ? loginHp.value : ''
                    })
                });
                const data = await res.json();
                if (loginPasswordInput) loginPasswordInput.value = '';

                if (!res.ok || !data.authenticated || !data.user) {
                    if (loginError) loginError.textContent = data.error || 'Sign in failed.';
                    return;
                }

                syncAuthUI(data.user);
                const resumeSOS = pendingSOS;
                closeAuthModal();
                if (resumeSOS) {
                    document.getElementById('simulate-sos-btn')?.click();
                }
            } catch (_) {
                if (loginError) loginError.textContent = 'Unable to reach authentication service.';
            }
        });
    }

    if (registerForm) {
        registerForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            if (regHp && regHp.value.trim()) return;

            const email = (regEmailInput?.value || '').trim();
            const phone = (regPhoneInput?.value || '').trim();
            const password = regPasswordInput?.value || '';

            if (!email || !phone || !password) {
                if (registerError) registerError.textContent = 'Complete email, phone number, and password.';
                return;
            }
            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
                if (registerError) registerError.textContent = 'Enter a valid email address.';
                return;
            }
            if (!/^[+\d\s\-()]{7,20}$/.test(phone)) {
                if (registerError) registerError.textContent = 'Enter a valid phone number (7 to 20 digits).';
                return;
            }
            if (password.length < 8) {
                if (registerError) registerError.textContent = 'Password must be at least 8 characters.';
                return;
            }

            if (registerError) registerError.textContent = '';
            try {
                const res = await fetch('/api/auth/register', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    credentials: 'same-origin',
                    body: JSON.stringify({
                        email,
                        phone,
                        password,
                        website: regHp ? regHp.value : ''
                    })
                });
                const data = await res.json();
                if (regPasswordInput) regPasswordInput.value = '';

                if (!res.ok || !data.authenticated || !data.user) {
                    if (registerError) registerError.textContent = data.error || 'Account creation failed.';
                    return;
                }

                syncAuthUI(data.user);
                const resumeSOS = pendingSOS;
                closeAuthModal();
                if (resumeSOS) {
                    document.getElementById('simulate-sos-btn')?.click();
                }
            } catch (_) {
                if (registerError) registerError.textContent = 'Unable to reach authentication service.';
            }
        });
    }

    if (profileForm) {
        profileForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const phone = (profilePhoneInput?.value || '').trim();
            if (!/^[+\d\s\-()]{7,20}$/.test(phone)) {
                if (profileError) profileError.textContent = 'Enter a valid phone number (7 to 20 digits).';
                return;
            }

            if (profileError) profileError.textContent = '';
            try {
                const res = await fetch('/api/auth/profile', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    credentials: 'same-origin',
                    body: JSON.stringify({ phone })
                });
                const data = await res.json();
                if (res.status === 401) {
                    syncAuthUI(null);
                    openAuthModal('login', 'Session expired. Please sign in again.');
                    return;
                }
                if (!res.ok || !data.authenticated || !data.user) {
                    if (profileError) profileError.textContent = data.error || 'Unable to update phone number.';
                    return;
                }
                syncAuthUI(data.user);
                closeAuthModal();
            } catch (_) {
                if (profileError) profileError.textContent = 'Unable to reach authentication service.';
            }
        });
    }

    async function performLogout() {
        try {
            await fetch('/api/auth/logout', {
                method: 'POST',
                credentials: 'same-origin'
            });
        } catch (_) {}
        syncAuthUI(null);
        closeAuthModal();
    }

    if (logoutBtn) logoutBtn.addEventListener('click', performLogout);
    if (meshLogoutBtn) meshLogoutBtn.addEventListener('click', performLogout);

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
        window.addEventListener('resize', () => meshMap.invalidateSize());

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
            simBtn.addEventListener('click', async () => {
                if (!currentUser) {
                    pendingSOS = true;
                    openAuthModal('login', 'Sign in or create an account before running the SOS simulation.');
                    return;
                }

                const userCondition = window.prompt(
                    'EMERGENCY STATUS (SIMULATION):\nBriefly describe your condition (e.g., "Stranded due to flooding", "Safe, need pickup"):',
                    ''
                );
                if (userCondition === null) {
                    return;
                }

                const finalCondition = userCondition.trim().slice(0, 160) || 'Unspecified status';

                simBtn.textContent = 'Preparing SOS SMS Payload...';
                simBtn.classList.add('is-dispatching');
                transmissionRoute.setStyle({ opacity: 1 });

                try {
                    const res = await fetch('/api/sos/prepare', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        credentials: 'same-origin',
                        body: JSON.stringify({
                            lat: meshLat,
                            lon: meshLng,
                            condition: finalCondition
                        })
                    });
                    const sosData = await res.json();

                    if (res.status === 401) {
                        transmissionRoute.setStyle({ opacity: 0 });
                        simBtn.textContent = 'Run SOS Broadcast Simulation';
                        simBtn.classList.remove('is-dispatching');
                        syncAuthUI(null);
                        pendingSOS = true;
                        openAuthModal('login', 'Please sign in to authorize SOS simulation.');
                        return;
                    }

                    if (!res.ok || !sosData.message) {
                        throw new Error(sosData.error || 'Failed to prepare SOS payload.');
                    }

                    trackAnalytics('sos_simulation');
                    const emergencyNumbers = sosData.emergency_numbers || '112,100,108,1078';
                    const emergencyText = sosData.message;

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
                    }, 800);
                } catch (_) {
                    transmissionRoute.setStyle({ opacity: 0 });
                    simBtn.textContent = 'Run SOS Broadcast Simulation';
                    simBtn.classList.remove('is-dispatching');
                }
            });
        }
    }
});
