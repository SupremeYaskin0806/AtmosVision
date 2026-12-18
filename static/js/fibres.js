(() => {
    'use strict';

    // =========================================================
    // 1. FRITSCH-CARLSON MONOTONE CUBIC KEYFRAME TRACKS
    // =========================================================
    function buildMonotoneTrack(points) {
        const n = points.length;
        const xs = points.map((p) => p[0]);
        const ys = points.map((p) => p[1]);
        if (n === 1) return () => ys[0];

        const d = new Array(n - 1);
        const h = new Array(n - 1);
        for (let i = 0; i < n - 1; i++) {
            h[i] = Math.max(1e-6, xs[i + 1] - xs[i]);
            d[i] = (ys[i + 1] - ys[i]) / h[i];
        }

        const m = new Array(n).fill(0);
        // Flat tangents at both ends so values start and settle softly
        m[0] = 0;
        m[n - 1] = 0;

        for (let i = 1; i < n - 1; i++) {
            if (d[i - 1] * d[i] <= 0) {
                m[i] = 0;
            } else {
                const w1 = 2 * h[i] + h[i - 1];
                const w2 = h[i] + 2 * h[i - 1];
                m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i]);
            }
        }

        for (let i = 0; i < n - 1; i++) {
            if (Math.abs(d[i]) < 1e-8) {
                m[i] = 0;
                m[i + 1] = 0;
            } else {
                const a = m[i] / d[i];
                const b = m[i + 1] / d[i];
                const sq = a * a + b * b;
                if (sq > 9) {
                    const t = 3 / Math.sqrt(sq);
                    m[i] = t * a * d[i];
                    m[i + 1] = t * b * d[i];
                }
            }
        }

        return (x) => {
            if (x <= xs[0]) return ys[0];
            if (x >= xs[n - 1]) return ys[n - 1];
            let lo = 0;
            let hi = n - 1;
            while (hi - lo > 1) {
                const mid = (lo + hi) >> 1;
                if (xs[mid] <= x) lo = mid;
                else hi = mid;
            }
            const span = h[lo];
            const t = (x - xs[lo]) / span;
            const t2 = t * t;
            const t3 = t2 * t;
            const h00 = 2 * t3 - 3 * t2 + 1;
            const h10 = t3 - 2 * t2 + t;
            const h01 = -2 * t3 + 3 * t2;
            const h11 = t3 - t2;
            return h00 * ys[lo] + h10 * span * m[lo] + h01 * ys[lo + 1] + h11 * span * m[lo + 1];
        };
    }

    function mapPiecewise(val, inPts, outPts) {
        if (val <= inPts[0]) return outPts[0];
        const last = inPts.length - 1;
        if (val >= inPts[last]) return outPts[last];
        for (let i = 0; i < last; i++) {
            if (val <= inPts[i + 1]) {
                const u = (val - inPts[i]) / (inPts[i + 1] - inPts[i]);
                return outPts[i] + u * (outPts[i + 1] - outPts[i]);
            }
        }
        return outPts[last];
    }

    function clamp01(v) {
        return v < 0 ? 0 : v > 1 ? 1 : v;
    }

    function smoothstep(e0, e1, x) {
        const t = clamp01((x - e0) / (e1 - e0));
        return t * t * (3 - 2 * t);
    }

    function easeOutCubic(t) {
        const u = 1 - clamp01(t);
        return 1 - u * u * u;
    }

    // =========================================================
    // 2. GLYPH SCRAMBLE REVEAL
    // =========================================================
    const SCRAMBLE_GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

    function createScrambler(el, { delay = 0, stepSec = 0.028 } = {}) {
        if (!el) return { update: () => {}, finish: () => {} };
        const target = el.dataset.scrambleText || el.textContent || '';
        const chars = Array.from(target);
        const spans = [];
        el.textContent = '';

        chars.forEach((ch) => {
            if (ch === '\n') {
                el.appendChild(document.createElement('br'));
                spans.push(null);
            } else if (ch === ' ') {
                el.appendChild(document.createTextNode(' '));
                spans.push(null);
            } else {
                const sp = document.createElement('span');
                sp.className = 'scramble-char';
                sp.textContent = ch;
                el.appendChild(sp);
                spans.push({ sp, ch, seed: Math.floor(Math.random() * SCRAMBLE_GLYPHS.length) });
            }
        });

        let finished = false;
        let lastTick = -1;

        function finish() {
            if (finished) return;
            finished = true;
            spans.forEach((item) => {
                if (!item) return;
                item.sp.textContent = item.ch;
                item.sp.style.opacity = '';
            });
        }

        function update(elapsedSec, reducedMotion) {
            if (reducedMotion) {
                finish();
                return;
            }
            const t = elapsedSec - delay;
            if (t <= 0) {
                spans.forEach((item) => {
                    if (!item) return;
                    item.sp.style.opacity = '0';
                });
                return;
            }
            const resolvedCount = Math.floor(t / stepSec);
            const tick = Math.floor(elapsedSec * 24);
            const needsTick = tick !== lastTick;
            lastTick = tick;

            let idx = 0;
            let allDone = true;
            spans.forEach((item) => {
                if (!item) return;
                if (idx < resolvedCount) {
                    item.sp.textContent = item.ch;
                    item.sp.style.opacity = '1';
                } else if (idx < resolvedCount + 8) {
                    allDone = false;
                    if (needsTick) {
                        const gIdx = (item.seed + tick + idx * 7) % SCRAMBLE_GLYPHS.length;
                        item.sp.textContent = SCRAMBLE_GLYPHS[gIdx];
                    }
                    item.sp.style.opacity = '0.45';
                } else {
                    allDone = false;
                    item.sp.style.opacity = '0';
                }
                idx++;
            });
            if (allDone && resolvedCount >= idx) {
                finish();
            }
        }

        return { update, finish };
    }

    // =========================================================
    // 3. STORY KEYFRAME TRACKS (τ = 3.2 .. 22.6)
    // =========================================================
    const S_IN = [0, 2.5, 3.0, 10.5, 11.1, 18.0];
    const TAU_OUT = [3.2, 5.7, 7.0, 14.5, 15.7, 22.6];

    const trCamZ = buildMonotoneTrack([[3.2, 0], [3.6, 0.5], [4.0, 2.4], [4.4, 3.2], [5.4, 3.5], [14.5, 3.5], [18.4, 3.5]]);
    const trCamYaw = buildMonotoneTrack([[3.2, 0], [4.4, 0.18], [9.2, 0.18], [11.6, 0.0], [22.6, 0.0]]);

    const trHeroDrop = buildMonotoneTrack([[3.2, 0], [4.5, 0.25], [8.5, 0.25]]);
    const trHeroWave = buildMonotoneTrack([[3.2, 0.012], [4.6, 0.23], [7.0, 0.23], [8.4, 0.06]]);
    const trHeroCurl = buildMonotoneTrack([[3.2, 0], [4.6, 0.35], [8.4, 0.14]]);
    const trHeroWallX = buildMonotoneTrack([[3.2, 0.47], [3.6, 0.48], [4.6, 0.53], [7.0, 0.55]]);
    const trHeroSpread = buildMonotoneTrack([[3.2, 1.0], [7.0, 1.0], [8.4, 0.38]]);
    const trHeroDensity = buildMonotoneTrack([[3.2, 1.0], [7.0, 1.0], [8.4, 0.30]]);
    const trHeroAlpha = buildMonotoneTrack([[3.2, 1.0], [7.0, 1.0], [8.4, 0.75], [9.2, 0.75], [11.6, 0.0]]);
    const trHeroShiftX = buildMonotoneTrack([[3.2, 0], [9.2, 0], [11.6, 0.55]]);

    const trWall1BeadAlpha = buildMonotoneTrack([[3.2, 0.0], [3.4, 1.0], [7.2, 1.0], [8.2, 0.0]]);
    const trBokehScrollFade = buildMonotoneTrack([[3.2, 1.0], [3.3, 1.0], [4.6, 0.0]]);

    const trLineReveal = buildMonotoneTrack([[4.15, 0.0], [4.6, 1.0], [7.0, 1.0], [8.2, 0.0]]);
    const trNodeAlpha = buildMonotoneTrack([[4.45, 0.0], [4.65, 1.0], [7.2, 1.0], [8.2, 0.0]]);

    const trBrushReveal = buildMonotoneTrack([[4.55, 0.0], [4.6, 0.0], [4.7, 0.2], [4.85, 0.38], [5.0, 0.52], [5.2, 0.68], [5.5, 0.86], [5.9, 1.0]]);
    const trBrushWidth = buildMonotoneTrack([[4.6, 2.8], [7.0, 2.8], [8.2, 1.9], [10.4, 1.7]]);
    const trBrushDroop = buildMonotoneTrack([[4.6, 2.2], [7.0, 2.0], [7.6, 0.9], [8.2, 0.2], [9.2, 0.1]]);
    const trBrushSpread = buildMonotoneTrack([[4.6, 1.0], [7.0, 1.1], [8.2, 1.8], [9.2, 2.2]]);
    const trBrushNodeX = buildMonotoneTrack([[4.6, 0.605], [7.0, 0.60], [9.2, 1.08]]);
    const trBrushNodeY = buildMonotoneTrack([[4.6, 0.50], [7.0, 0.50], [9.2, 0.18]]);
    const trBrushAlpha = buildMonotoneTrack([[4.55, 0.0], [4.65, 1.0], [10.4, 1.0], [11.8, 0.0]]);

    const trWall2X = buildMonotoneTrack([[8.5, 0.38], [9.05, 0.48], [9.1, 0.49], [9.25, 0.52], [9.8, 0.58], [10.5, 0.62], [11.5, 0.70]]);
    const trWall2Sharp = buildMonotoneTrack([[8.5, 0.0], [9.05, 1.0]]);
    const trWall2BeadAlpha = buildMonotoneTrack([[8.5, 0.0], [8.55, 0.1], [9.0, 1.0], [10.4, 1.0], [11.2, 0.0]]);

    const trBeamReveal = buildMonotoneTrack([[8.95, 0.0], [9.0, 0.0], [9.3, 0.2], [9.6, 0.45], [10.0, 0.8], [10.4, 1.0]]);
    const trBeamAnchorX = buildMonotoneTrack([[9.0, 0.52], [9.3, 0.58], [9.6, 0.62], [10.0, 0.66], [10.5, 0.50], [12.0, 0.50]]);
    const trBeamHornRadius = buildMonotoneTrack([[9.0, 0.04], [10.5, 0.40], [12.0, 0.09], [13.4, 0.62], [14.5, 1.0], [15.7, 1.35], [16.4, 0.03]]);
    const trBeamRoll = buildMonotoneTrack([[9.0, 0.0], [12.0, -0.35], [12.4, -0.52], [12.8, -0.7], [13.1, -1.15], [13.4, -1.8], [13.7, -2.62], [14.0, -3.1], [14.5, -Math.PI]]);
    const trBeamToHourglass = buildMonotoneTrack([[12.8, 0.0], [13.5, 0.5], [14.3, 1.0]]);
    const trHourglassTwist = buildMonotoneTrack([[13.0, 0.6], [14.5, 2.75], [15.7, 2.75], [16.4, 0.4]]);
    const trBeamWidth = buildMonotoneTrack([[9.0, 1.6], [12.8, 1.8], [14.2, 2.9], [15.7, 2.6], [16.4, 2.1]]);
    const trBeamFocus = buildMonotoneTrack([[9.0, 6.0], [13.2, 15.0], [13.5, 15.0], [14.2, 6.0]]);
    const trToTube = buildMonotoneTrack([[15.8, 0.0], [16.5, 1.0]]);
    const trTubeScale = buildMonotoneTrack([[16.0, 0.70], [16.4, 0.82], [16.8, 0.98], [17.2, 1.08], [17.6, 1.22], [18.0, 1.50], [18.4, 1.90]]);
    const trTubeZ = buildMonotoneTrack([[16.0, 0.0], [16.4, 0.6], [16.8, 0.9], [17.2, 1.4], [17.8, 3.0], [18.4, 4.4]]);
    const trTubeOffsetX = buildMonotoneTrack([[16.0, 0.0], [18.4, 0.7]]);
    const trTubeTiltX = buildMonotoneTrack([[16.0, 0.0], [18.4, 0.9]]);
    const trBeamAlpha = buildMonotoneTrack([[8.95, 0.0], [9.1, 1.0], [18.2, 1.0], [18.6, 0.0]]);

    const trIrisInner = buildMonotoneTrack([[18.55, 0.02], [18.6, 0.03], [18.8, 0.04], [19.2, 0.09], [19.6, 0.16], [20.2, 0.32]]);
    const trIrisOuter = buildMonotoneTrack([[18.55, 0.03], [18.6, 0.05], [18.8, 0.09], [19.2, 0.19], [19.6, 0.45], [20.2, 0.95]]);
    const trIrisTilt = buildMonotoneTrack([[18.55, 0.8], [20.2, 0.5]]);
    const trIrisY = buildMonotoneTrack([[18.55, 0.5], [20.2, 0.4]]);
    const trIrisAlpha = buildMonotoneTrack([[18.55, 0.0], [18.85, 1.0], [22.6, 1.0]]);

    const trDashProg = buildMonotoneTrack([[19.3, 0.0], [20.2, 0.45], [21.4, 0.85], [22.6, 1.0]]);

    // =========================================================
    // 4. WEBGL2 FIBRE ENGINE
    // =========================================================
    function initWebGL2Fibres(canvas) {
        if (!canvas) return null;
        const gl = canvas.getContext('webgl2', {
            alpha: false,
            antialias: false,
            depth: false,
            stencil: false,
            powerPreference: 'high-performance'
        });
        if (!gl) return null;

        const hasFloat = !!gl.getExtension('EXT_color_buffer_float');
        let texInternal = hasFloat ? gl.RGBA16F : gl.RGBA8;
        let texType = hasFloat ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;

        function compile(type, src) {
            const sh = gl.createShader(type);
            gl.shaderSource(sh, src);
            gl.compileShader(sh);
            if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
                console.warn('Shader compile error:', gl.getShaderInfoLog(sh));
                gl.deleteShader(sh);
                return null;
            }
            return sh;
        }

        function link(vsSrc, fsSrc) {
            const vs = compile(gl.VERTEX_SHADER, vsSrc);
            const fs = compile(gl.FRAGMENT_SHADER, fsSrc);
            if (!vs || !fs) return null;
            const prog = gl.createProgram();
            gl.attachShader(prog, vs);
            gl.attachShader(prog, fs);
            gl.linkProgram(prog);
            if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
                console.warn('Program link error:', gl.getProgramInfoLog(prog));
                return null;
            }
            return prog;
        }

        // ---- Strands Vertex Shader ----
        const STRAND_VS = `#version 300 es
        precision highp float;

        layout(location = 0) in vec2 aSeg;   // x: t in [0..1], y: side (-1 or +1)
        layout(location = 1) in vec4 aSeed1;
        layout(location = 2) in vec4 aSeed2;

        uniform int uMode; // 0: fan/brush, 1: beam/hourglass/tube, 2: iris
        uniform float uTime;
        uniform vec2 uRes;
        uniform float uDpr;
        uniform float uAspect;
        uniform float uFovHalfTan;
        uniform float uCamZ;
        uniform float uCamDolly;
        uniform float uCamYaw;
        uniform float uWidth;
        uniform float uFocus;
        uniform float uDof;
        uniform float uAlpha;
        uniform float uReveal;
        uniform float uDensity;

        // Fan / brush uniforms
        uniform vec2 uOrigin;
        uniform float uLength;
        uniform float uSpread;
        uniform float uDroop;
        uniform float uWaveAmp;
        uniform float uCurl;
        uniform float uWallX;
        uniform float uWallSoft;
        uniform float uWallDim;
        uniform float uShiftX;
        uniform int uHasStem;
        uniform vec2 uStemStart;

        // Beam / Hourglass / Tube uniforms
        uniform float uHornRadius;
        uniform float uRoll;
        uniform float uHourglassMix;
        uniform float uTwist;
        uniform float uTubeMix;
        uniform float uTubeScale;
        uniform float uTubeZ;
        uniform float uTubeOffsetX;
        uniform float uTubeTiltX;

        // Iris uniforms
        uniform float uIrisInner;
        uniform float uIrisOuter;
        uniform float uIrisTilt;
        uniform float uIrisY;

        out float vCross;
        out float vU;
        out float vAlpha;
        out float vTemp;

        const float PI = 3.14159265359;

        vec3 toWorld(vec2 s, float zDepth) {
            float hh = uFovHalfTan * (uCamZ - zDepth);
            float hw = hh * uAspect;
            return vec3((s.x - 0.5) * 2.0 * hw, (0.5 - s.y) * 2.0 * hh, zDepth);
        }

        vec3 catmullRom(float t) {
            // 16-point loop path: enters low left, loops up, curls down, exits right
            vec3 pts[16];
            pts[0]  = vec3(-1.35, -0.58, -0.55);
            pts[1]  = vec3(-0.98, -0.44, -0.35);
            pts[2]  = vec3(-0.62, -0.18, -0.15);
            pts[3]  = vec3(-0.34,  0.18,  0.08);
            pts[4]  = vec3(-0.08,  0.48,  0.24);
            pts[5]  = vec3( 0.22,  0.54,  0.34);
            pts[6]  = vec3( 0.42,  0.32,  0.28);
            pts[7]  = vec3( 0.36, -0.02,  0.14);
            pts[8]  = vec3( 0.08, -0.26,  0.02);
            pts[9]  = vec3(-0.18, -0.22,  0.10);
            pts[10] = vec3(-0.22,  0.04,  0.26);
            pts[11] = vec3( 0.02,  0.22,  0.42);
            pts[12] = vec3( 0.38,  0.16,  0.50);
            pts[13] = vec3( 0.72, -0.05,  0.44);
            pts[14] = vec3( 1.08, -0.24,  0.26);
            pts[15] = vec3( 1.48, -0.36,  0.05);

            float f = clamp(t, 0.0, 1.0) * 13.0 + 1.0;
            int idx = int(floor(f));
            idx = clamp(idx, 1, 13);
            float u = fract(f);
            float u2 = u * u;
            float u3 = u2 * u;

            vec3 p0 = pts[idx - 1];
            vec3 p1 = pts[idx];
            vec3 p2 = pts[idx + 1];
            vec3 p3 = pts[idx + 2];

            return 0.5 * (
                (2.0 * p1) +
                (-p0 + p2) * u +
                (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * u2 +
                (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * u3
            );
        }

        vec3 evalFan(float t, out float wallFade) {
            wallFade = 1.0;
            float strandIdxNorm = aSeed1.x;
            if (strandIdxNorm > uDensity) {
                return vec3(99.0, 99.0, -99.0);
            }

            // Target angle distribution: denser toward outer bands + 7 loose layers
            float uRand = aSeed1.y;
            float snapped = floor(uRand * 7.0) / 6.0;
            float band = mix(uRand, snapped, 0.55);
            float signedAngle = (band - 0.5) * 2.0;
            float shaped = sign(signedAngle) * pow(abs(signedAngle), 0.78);
            float theta0 = shaped * uSpread;

            float totalLen = uLength * (0.76 + 0.36 * aSeed1.z) * clamp(uReveal, 0.0, 1.0);
            float az = (aSeed2.x - 0.5) * 1.4;
            float closePass = step(0.965, aSeed2.y);
            az = mix(az, (aSeed2.x - 0.5) * 2.5, closePass);

            vec3 origW = toWorld(uOrigin + vec2(uShiftX, 0.0), 0.0);
            if (uHasStem == 1) {
                vec3 stemW = toWorld(uStemStart, 0.0);
                if (t < 0.18) {
                    float st = t / 0.18;
                    return mix(stemW, origW, st);
                }
                t = (t - 0.18) / 0.82;
            }

            // Integrate 20 steps of arc length pointing left (-x)
            const int STEPS = 20;
            float ds = (totalLen * t) / float(STEPS);
            vec3 pos = origW;
            float s0 = max(0.16, uLength * (0.22 + 0.24 * aSeed1.w));
            float freq = 1.6 + 2.0 * aSeed2.z;
            float phase = aSeed2.w * 6.283185;
            float speed = 0.65 + 0.9 * aSeed1.z;
            float waveFadeAmp = 0.06 + 0.14 * aSeed2.y;

            for (int i = 0; i < STEPS; i++) {
                float s = (float(i) + 0.5) * ds;
                float uRatio = s / max(totalLen, 0.001);
                float bend1 = 1.0 - exp(-s / s0);
                float bend2 = 1.0 - exp(-(s * s) / (s0 * s0));
                float bend = mix(bend1, bend2, 0.42);
                float curlExtra = aSeed1.w * (1.0 - aSeed2.z) * theta0 * 0.55 * uCurl * uRatio;
                float wave = sin(s * freq + phase - uTime * speed * 1.4)
                           * waveFadeAmp * smoothstep(0.0, 0.35, uRatio)
                           * (uWaveAmp / 0.14);
                float droopTerm = uDroop * uRatio * uRatio;
                float heading = theta0 * bend + curlExtra + wave;
                // Gravity pulls downward (-y); keep fan heading aimed cleanly into left hemisphere
                float clampedHead = clamp(heading, -1.38, 1.38);
                float vy = sin(clampedHead) - droopTerm;
                float vx = max(0.08, cos(clampedHead));
                float ang = max(atan(vy, vx), -1.56);
                vec3 dir = vec3(-cos(ang) * cos(az * 0.22), sin(ang), sin(az) * 0.55 + closePass * 0.95 * uRatio);
                pos += normalize(dir) * ds;
            }

            if (uWallX > 0.0) {
                float ragged = uWallX + (aSeed2.x - 0.5) * 0.035;
                float projX = 0.5 + pos.x / (2.0 * uFovHalfTan * (uCamZ - pos.z) * uAspect);
                if (projX < ragged) {
                    float edgeMin = ragged - max(0.015, uWallSoft);
                    float edge = 1.0 - smoothstep(edgeMin, ragged, projX);
                    wallFade = mix(1.0, uWallDim, edge);
                }
            }
            return pos;
        }

        vec3 evalBeamOrTube(float t, out float satinShade) {
            satinShade = 1.0;
            float strandNorm = aSeed1.x;
            float snappedAngle = floor(strandNorm * 72.0) / 72.0 * 2.0 * PI;
            float freeAngle = aSeed1.y * 2.0 * PI;
            float ang = mix(freeAngle, snappedAngle, uHourglassMix);

            float revealT = t * clamp(uReveal, 0.0, 1.0);
            float span = mix(-1.45, 1.45, revealT);

            // Horn / Hourglass geometry
            float anchorWorldX = (uOrigin.x - 0.5) * 2.0 * uFovHalfTan * uCamZ * uAspect;
            float hornR = mix(0.02, uHornRadius, smoothstep(0.0, 0.85, revealT));
            float hgR = uHornRadius * (0.14 + 0.86 * abs(revealT * 2.0 - 1.0));
            float r = mix(hornR, hgR, uHourglassMix);
            float twistAngle = ang + (revealT - 0.5) * uTwist * uHourglassMix;

            vec3 hgPos = vec3(
                anchorWorldX - revealT * 2.6 * (1.0 - uHourglassMix) + span * uHourglassMix,
                r * sin(twistAngle),
                r * cos(twistAngle)
            );

            // Apply roll
            float cr = cos(uRoll);
            float sr = sin(uRoll);
            hgPos.xy = mat2(cr, -sr, sr, cr) * hgPos.xy;

            // Catmull-Rom braided satin tube
            vec3 c0 = catmullRom(revealT);
            vec3 c1 = catmullRom(min(1.0, revealT + 0.01));
            vec3 tangent = normalize(c1 - c0 + vec3(0.0001));
            vec3 up = abs(tangent.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
            vec3 binorm = normalize(cross(tangent, up));
            vec3 norm = normalize(cross(binorm, tangent));

            float ph = aSeed2.x * 2.0 * PI;
            float tubeR = mix(0.045, 0.05, revealT);
            float braid = ph + revealT * 14.0;
            vec3 tubePos = c0 + (cos(braid) * norm + sin(braid) * binorm) * tubeR;

            // Tilt and scale tube
            float ct = cos(uTubeTiltX);
            float st = sin(uTubeTiltX);
            tubePos.yz = mat2(ct, -st, st, ct) * tubePos.yz;
            tubePos = tubePos * uTubeScale + vec3(-uTubeOffsetX, 0.0, uTubeZ);

            // Satin shading: bright center, dim rim
            float rim = pow(abs(cos(ph)), 2.0);
            float tubeShade = mix(0.12, 1.5, rim);
            satinShade = mix(1.0, tubeShade, uTubeMix);

            return mix(hgPos, tubePos, uTubeMix);
        }

        vec3 evalIris(float t, out float irisFalloff) {
            float angle = aSeed1.x * 2.0 * PI + (aSeed1.y - 0.5) * 0.05;
            float scaleVar = 0.86 + 0.24 * aSeed1.z;
            float rIn = uIrisInner * scaleVar;
            float rOut = uIrisOuter * scaleVar;
            float r = mix(rIn, rOut, t);
            float coneZ = -0.18 * t;
            vec3 p = vec3(cos(angle) * r, sin(angle) * r, coneZ);

            float ct = cos(uIrisTilt);
            float st = sin(uIrisTilt);
            p.yz = mat2(ct, -st, st, ct) * p.yz;

            vec3 center = toWorld(vec2(0.5, uIrisY), 0.0);
            irisFalloff = mix(1.1, 0.7, t);
            return center + p;
        }

        vec3 applyCamera(vec3 wp) {
            vec3 p = wp;
            // Camera yaw around origin
            float cy = cos(uCamYaw);
            float sy = sin(uCamYaw);
            p.xz = mat2(cy, sy, -sy, cy) * p.xz;
            // Camera at z = uCamZ - uCamDolly looking toward -z
            p.z -= (uCamZ - uCamDolly);
            return p;
        }

        vec2 projectToClip(vec3 cp, out float wDepth) {
            wDepth = max(0.08, -cp.z);
            float x = cp.x / (wDepth * uFovHalfTan * uAspect);
            float y = cp.y / (wDepth * uFovHalfTan);
            return vec2(x, y);
        }

        void main() {
            float t = aSeg.x;
            float side = aSeg.y;
            float dt = 1.0 / 96.0;
            float tPrev = max(0.0, t - dt);
            float tNext = min(1.0, t + dt);

            float extraShade = 1.0;
            float dummy1, dummy2;
            vec3 pCur, pPrev, pNext;

            if (uMode == 0) {
                pCur = evalFan(t, extraShade);
                pPrev = evalFan(tPrev, dummy1);
                pNext = evalFan(tNext, dummy2);
            } else if (uMode == 1) {
                pCur = evalBeamOrTube(t, extraShade);
                pPrev = evalBeamOrTube(tPrev, dummy1);
                pNext = evalBeamOrTube(tNext, dummy2);
            } else {
                pCur = evalIris(t, extraShade);
                pPrev = evalIris(tPrev, dummy1);
                pNext = evalIris(tNext, dummy2);
            }

            vec3 cCur = applyCamera(pCur);
            vec3 cPrev = applyCamera(pPrev);
            vec3 cNext = applyCamera(pNext);

            float wCur, wPrev, wNext;
            vec2 ndcCur = projectToClip(cCur, wCur);
            vec2 ndcPrev = projectToClip(cPrev, wPrev);
            vec2 ndcNext = projectToClip(cNext, wNext);

            vec2 dir = (ndcNext - ndcPrev) * uRes * 0.5;
            float dirLen = length(dir);
            vec2 normPx = dirLen > 1e-4 ? vec2(-dir.y, dir.x) / dirLen : vec2(0.0, 1.0);

            float baseWidth = uWidth * uDpr * (6.0 / wCur) * (0.55 + 0.9 * aSeed1.z);
            float blurWidth = abs(wCur - uFocus) * uDof * uDpr;
            float finalWidth = max(0.6, baseWidth + blurWidth);
            float dofFade = baseWidth / max(0.6, finalWidth);

            vec2 offsetNdc = (normPx * side * finalWidth * 2.0) / uRes;
            gl_Position = vec4(ndcCur + offsetNdc, 0.0, 1.0);

            float tipFade = (1.0 - smoothstep(0.94, 1.0, t)) * smoothstep(0.0, 0.025, t);
            float randBright = 0.55 + 0.9 * aSeed2.z;

            vCross = side;
            vU = t;
            vTemp = aSeed2.w;
            vAlpha = uAlpha * extraShade * dofFade * tipFade * randBright;
        }`;

        // ---- Strands Fragment Shader ----
        const STRAND_FS = `#version 300 es
        precision highp float;

        in float vCross;
        in float vU;
        in float vAlpha;
        in float vTemp;

        uniform int uMode;
        out vec4 fragColor;

        vec3 toLinear(vec3 c) {
            return c * c;
        }

        void main() {
            float x = vCross;
            float body = exp(-x * x * 2.4);
            float core = exp(-x * x * 14.0);

            vec3 cHighlight = toLinear(vec3(0.9686, 0.9020, 0.7686)); // #f7e6c4
            vec3 cGold      = toLinear(vec3(0.9059, 0.7412, 0.3922)); // #e7bd64
            vec3 cDeep      = toLinear(vec3(0.6471, 0.4314, 0.2118)); // #a56e36

            vec3 baseCol = mix(cGold, cDeep, smoothstep(0.25, 0.95, vU));
            if (uMode == 2) {
                baseCol = mix(cHighlight, cDeep, smoothstep(0.08, 0.92, vU));
            }
            vec3 col = baseCol * body * 0.68 + cHighlight * core * 0.85;

            float alpha = max(0.0, vAlpha) * (body * 0.72 + core * 0.45);
            fragColor = vec4(col * alpha, alpha);
        }`;

        // ---- Sprites (Wall Beads, Bokeh, Node Glow) ----
        const SPRITE_VS = `#version 300 es
        precision highp float;

        layout(location = 0) in vec2 aQuad; // [-1..1]
        layout(location = 1) in vec4 aSeed1;
        layout(location = 2) in vec4 aSeed2;

        uniform int uSpriteMode; // 0: wall beads, 1: bokeh, 2: node glow
        uniform float uTime;
        uniform vec2 uRes;
        uniform float uDpr;
        uniform float uAspect;
        uniform float uFovHalfTan;
        uniform float uCamZ;
        uniform float uCamDolly;
        uniform float uCamYaw;
        uniform float uAlpha;

        // Wall params
        uniform vec2 uOrigin;
        uniform float uLength;
        uniform float uSpread;
        uniform float uDroop;
        uniform float uWaveAmp;
        uniform float uCurl;
        uniform float uWallX;
        uniform float uShiftX;
        uniform float uDensity;

        // Bokeh / Node params
        uniform float uScrollS;
        uniform vec2 uNodePos;

        out vec2 vUv;
        out float vAlpha;
        out float vSoft;

        vec3 toWorld(vec2 s, float zDepth) {
            float hh = uFovHalfTan * (uCamZ - zDepth);
            float hw = hh * uAspect;
            return vec3((s.x - 0.5) * 2.0 * hw, (0.5 - s.y) * 2.0 * hh, zDepth);
        }

        vec3 applyCamera(vec3 wp) {
            vec3 p = wp;
            float cy = cos(uCamYaw);
            float sy = sin(uCamYaw);
            p.xz = mat2(cy, sy, -sy, cy) * p.xz;
            p.z -= (uCamZ - uCamDolly);
            return p;
        }

        void main() {
            vUv = aQuad;
            vec3 wp = vec3(0.0);
            float sizePx = 8.0;
            float alpha = uAlpha;
            vSoft = 0.0;

            if (uSpriteMode == 0) {
                if (aSeed1.x > uDensity) {
                    gl_Position = vec4(2.0, 2.0, 0.0, 1.0);
                    vAlpha = 0.0;
                    return;
                }
                float uRand = aSeed1.y;
                float snapped = floor(uRand * 7.0) / 6.0;
                float band = mix(uRand, snapped, 0.55);
                float signedAngle = (band - 0.5) * 2.0;
                float shaped = sign(signedAngle) * pow(abs(signedAngle), 0.78);
                float theta0 = shaped * uSpread;

                float totalLen = uLength * (0.76 + 0.36 * aSeed1.z);
                float az = (aSeed2.x - 0.5) * 1.4;
                vec3 origW = toWorld(uOrigin + vec2(uShiftX, 0.0), 0.0);
                float ragged = uWallX + (aSeed2.x - 0.5) * 0.035 - 0.008;

                // Walk strand in 28 steps to locate wall crossing
                const int STEPS = 28;
                float ds = totalLen / float(STEPS);
                vec3 pos = origW;
                vec3 hitPos = origW;
                bool found = false;
                float s0 = max(0.16, uLength * (0.22 + 0.24 * aSeed1.w));
                float freq = 1.6 + 2.0 * aSeed2.z;
                float phase = aSeed2.w * 6.283185;
                float speed = 0.65 + 0.9 * aSeed1.z;
                float waveFadeAmp = 0.06 + 0.14 * aSeed2.y;

                float isWallBead = step(aSeed2.y, 0.62);
                float twinkleFrac = 0.42 + 0.32 * aSeed2.z;

                for (int i = 0; i < STEPS; i++) {
                    float s = (float(i) + 0.5) * ds;
                    float uRatio = s / max(totalLen, 0.001);
                    float bend1 = 1.0 - exp(-s / s0);
                    float bend2 = 1.0 - exp(-(s * s) / (s0 * s0));
                    float bend = mix(bend1, bend2, 0.42);
                    float curlExtra = aSeed1.w * (1.0 - aSeed2.z) * theta0 * 0.55 * uCurl * uRatio;
                    float wave = sin(s * freq + phase - uTime * speed * 1.4)
                               * waveFadeAmp * smoothstep(0.0, 0.35, uRatio)
                               * (uWaveAmp / 0.14);
                    float droopTerm = uDroop * uRatio * uRatio;
                    float heading = theta0 * bend + curlExtra + wave;
                    float clampedHead = clamp(heading, -1.38, 1.38);
                    float vy = sin(clampedHead) - droopTerm;
                    float vx = max(0.08, cos(clampedHead));
                    float ang = max(atan(vy, vx), -1.56);
                    vec3 dir = vec3(-cos(ang) * cos(az * 0.22), sin(ang), sin(az) * 0.55);
                    pos += normalize(dir) * ds;

                    if (isWallBead > 0.5 && !found) {
                        float projX = 0.5 + pos.x / (2.0 * uFovHalfTan * (uCamZ - pos.z) * uAspect);
                        if (projX <= ragged) {
                            hitPos = pos;
                            found = true;
                        }
                    } else if (isWallBead < 0.5 && uRatio >= twinkleFrac && !found) {
                        hitPos = pos;
                        found = true;
                    }
                }
                if (!found) hitPos = pos;
                hitPos.x += (aSeed1.w - 0.5) * 0.04;
                wp = hitPos;

                vec3 cp = applyCamera(wp);
                float wDepth = max(0.08, -cp.z);
                float rSq = aSeed2.z * aSeed2.z;
                float narrowScale = clamp(uRes.x / (1100.0 * uDpr), 0.65, 1.0);
                sizePx = min(13.0, (3.0 + rSq * 10.0) * (6.0 / wDepth)) * narrowScale;
                float bright = 0.7 + 1.2 * aSeed1.z;

                float isBigDisc = step(0.93, aSeed2.w) * isWallBead;
                if (isBigDisc > 0.5) {
                    sizePx = min(110.0, sizePx * 7.0);
                    bright *= 0.16;
                    vSoft = 1.0;
                }
                alpha *= bright;
            } else if (uSpriteMode == 1) {
                // 30 large defocused bokeh discs
                float x = fract(aSeed1.x - uTime * (0.008 + 0.01 * aSeed1.y) - uScrollS * 0.03);
                float y = clamp(0.12 + 0.76 * aSeed1.z + sin(uTime * 0.35 + aSeed2.x * 6.2831) * 0.025, 0.05, 0.95);
                wp = toWorld(vec2(x, y), (aSeed2.y - 0.5) * 0.8);
                float rSq = aSeed2.z * aSeed2.z;
                sizePx = 10.0 + rSq * 150.0;
                alpha *= 0.42;
                vSoft = 1.0;
            } else {
                // Single glowing node at wall junction
                wp = toWorld(uNodePos, 0.0);
                sizePx = 76.0;
                alpha *= 1.15;
                vSoft = 1.0;
            }

            vec3 cp = applyCamera(wp);
            float wDepth = max(0.08, -cp.z);
            vec2 ndc = vec2(
                cp.x / (wDepth * uFovHalfTan * uAspect),
                cp.y / (wDepth * uFovHalfTan)
            );
            vec2 offset = (aQuad * sizePx * uDpr * 2.0) / uRes;
            gl_Position = vec4(ndc + offset, 0.0, 1.0);
            vAlpha = alpha;
        }`;

        const SPRITE_FS = `#version 300 es
        precision highp float;

        in vec2 vUv;
        in float vAlpha;
        in float vSoft;

        out vec4 fragColor;

        vec3 toLinear(vec3 c) {
            return c * c;
        }

        void main() {
            float d = length(vUv);
            if (d > 1.0) discard;
            float g = vSoft > 0.5 ? pow(1.0 - d, 2.2) : exp(-d * d * 5.2);
            vec3 cHighlight = toLinear(vec3(0.9686, 0.9020, 0.7686));
            vec3 cGold      = toLinear(vec3(0.9059, 0.7412, 0.3922));
            vec3 col = mix(cGold, cHighlight, g);
            float a = vAlpha * g;
            fragColor = vec4(col * a, a);
        }`;

        // ---- Fullscreen Blur & Composite Shaders ----
        const QUAD_VS = `#version 300 es
        precision highp float;
        layout(location = 0) in vec2 aPos;
        out vec2 vUv;
        void main() {
            vUv = aPos * 0.5 + 0.5;
            gl_Position = vec4(aPos, 0.0, 1.0);
        }`;

        const BLUR_FS = `#version 300 es
        precision highp float;
        in vec2 vUv;
        uniform sampler2D uTex;
        uniform vec2 uDir; // texelSize * axis
        out vec4 fragColor;
        void main() {
            float w[5] = float[](0.227027, 0.1945946, 0.1216216, 0.054054, 0.016216);
            vec4 sum = texture(uTex, vUv) * w[0];
            for (int i = 1; i < 5; i++) {
                vec2 off = uDir * float(i);
                sum += texture(uTex, vUv + off) * w[i];
                sum += texture(uTex, vUv - off) * w[i];
            }
            fragColor = sum;
        }`;

        const COMPOSITE_FS = `#version 300 es
        precision highp float;
        in vec2 vUv;
        uniform sampler2D uSharp;
        uniform sampler2D uBlur4;
        uniform sampler2D uBlur8;
        out vec4 fragColor;
        void main() {
            vec3 sharp = texture(uSharp, vUv).rgb;
            vec3 b4 = texture(uBlur4, vUv).rgb;
            vec3 b8 = texture(uBlur8, vUv).rgb;
            vec3 hdr = sharp + b4 * 0.26 + b8 * 0.34;
            vec3 toned = 1.0 - exp(-hdr * 0.95);
            vec3 stageLin = vec3(0.0549, 0.0353, 0.0157);
            stageLin *= stageLin;
            vec3 outLin = stageLin + toned * (1.0 - stageLin);
            vec3 srgb = pow(max(outLin, vec3(0.0)), vec3(1.0 / 2.2));
            fragColor = vec4(srgb, 1.0);
        }`;

        const progStrand = link(STRAND_VS, STRAND_FS);
        const progSprite = link(SPRITE_VS, SPRITE_FS);
        const progBlur = link(QUAD_VS, BLUR_FS);
        const progComp = link(QUAD_VS, COMPOSITE_FS);
        if (!progStrand || !progSprite || !progBlur || !progComp) return null;

        // Build 96-segment triangle strip geometry
        const SEGS = 96;
        const segVerts = new Float32Array((SEGS + 1) * 4);
        for (let i = 0; i <= SEGS; i++) {
            const t = i / SEGS;
            const o = i * 4;
            segVerts[o] = t;
            segVerts[o + 1] = -1;
            segVerts[o + 2] = t;
            segVerts[o + 3] = 1;
        }

        function createSeedPool(count) {
            const s1 = new Float32Array(count * 4);
            const s2 = new Float32Array(count * 4);
            for (let i = 0; i < count; i++) {
                const o = i * 4;
                s1[o] = i / count;
                s1[o + 1] = Math.random();
                s1[o + 2] = Math.random();
                s1[o + 3] = Math.random();
                s2[o] = Math.random();
                s2[o + 1] = Math.random();
                s2[o + 2] = Math.random();
                s2[o + 3] = Math.random();
            }
            return { count, s1, s2 };
        }

        function buildStrandVao(pool) {
            const vao = gl.createVertexArray();
            gl.bindVertexArray(vao);

            const vboSeg = gl.createBuffer();
            gl.bindBuffer(gl.ARRAY_BUFFER, vboSeg);
            gl.bufferData(gl.ARRAY_BUFFER, segVerts, gl.STATIC_DRAW);
            gl.enableVertexAttribArray(0);
            gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

            const b1 = gl.createBuffer();
            gl.bindBuffer(gl.ARRAY_BUFFER, b1);
            gl.bufferData(gl.ARRAY_BUFFER, pool.s1, gl.STATIC_DRAW);
            gl.enableVertexAttribArray(1);
            gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 0, 0);
            gl.vertexAttribDivisor(1, 1);

            const b2 = gl.createBuffer();
            gl.bindBuffer(gl.ARRAY_BUFFER, b2);
            gl.bufferData(gl.ARRAY_BUFFER, pool.s2, gl.STATIC_DRAW);
            gl.enableVertexAttribArray(2);
            gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 0, 0);
            gl.vertexAttribDivisor(2, 1);

            gl.bindVertexArray(null);
            return { vao, count: pool.count, vertCount: (SEGS + 1) * 2 };
        }

        const quadVerts = new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]);
        function buildSpriteVao(pool) {
            const vao = gl.createVertexArray();
            gl.bindVertexArray(vao);

            const vboQ = gl.createBuffer();
            gl.bindBuffer(gl.ARRAY_BUFFER, vboQ);
            gl.bufferData(gl.ARRAY_BUFFER, quadVerts, gl.STATIC_DRAW);
            gl.enableVertexAttribArray(0);
            gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

            const b1 = gl.createBuffer();
            gl.bindBuffer(gl.ARRAY_BUFFER, b1);
            gl.bufferData(gl.ARRAY_BUFFER, pool.s1, gl.STATIC_DRAW);
            gl.enableVertexAttribArray(1);
            gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 0, 0);
            gl.vertexAttribDivisor(1, 1);

            const b2 = gl.createBuffer();
            gl.bindBuffer(gl.ARRAY_BUFFER, b2);
            gl.bufferData(gl.ARRAY_BUFFER, pool.s2, gl.STATIC_DRAW);
            gl.enableVertexAttribArray(2);
            gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 0, 0);
            gl.vertexAttribDivisor(2, 1);

            gl.bindVertexArray(null);
            return { vao, count: pool.count };
        }

        const fsQuadVao = gl.createVertexArray();
        gl.bindVertexArray(fsQuadVao);
        const fsQuadBuf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, fsQuadBuf);
        gl.bufferData(gl.ARRAY_BUFFER, quadVerts, gl.STATIC_DRAW);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
        gl.bindVertexArray(null);

        const vaoHero = buildStrandVao(createSeedPool(300));
        const vaoBrush = buildStrandVao(createSeedPool(460));
        const vaoBeam = buildStrandVao(createSeedPool(250));
        const vaoIris = buildStrandVao(createSeedPool(720));
        const vaoLine = buildStrandVao(createSeedPool(1));

        const vaoWallBeads1 = buildSpriteVao(createSeedPool(300));
        const vaoWallBeads2 = buildSpriteVao(createSeedPool(300));
        const vaoBokeh = buildSpriteVao(createSeedPool(30));
        const vaoNode = buildSpriteVao(createSeedPool(1));

        // Framebuffers for scene + 1/4 and 1/8 bloom
        function makeTarget(w, h) {
            const tex = gl.createTexture();
            gl.bindTexture(gl.TEXTURE_2D, tex);
            gl.texImage2D(gl.TEXTURE_2D, 0, texInternal, w, h, 0, gl.RGBA, texType, null);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

            const fbo = gl.createFramebuffer();
            gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
            gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
            return { tex, fbo, w, h };
        }

        let targets = null;
        let width = 1;
        let height = 1;
        let dpr = 1;

        function resize() {
            dpr = Math.min(window.devicePixelRatio || 1, 1.6);
            width = Math.max(1, Math.floor(canvas.clientWidth * dpr));
            height = Math.max(1, Math.floor(canvas.clientHeight * dpr));
            canvas.width = width;
            canvas.height = height;

            const w4 = Math.max(1, Math.floor(width / 4));
            const h4 = Math.max(1, Math.floor(height / 4));
            const w8 = Math.max(1, Math.floor(width / 8));
            const h8 = Math.max(1, Math.floor(height / 8));

            if (targets) {
                Object.values(targets).forEach((t) => {
                    gl.deleteTexture(t.tex);
                    gl.deleteFramebuffer(t.fbo);
                });
            }
            targets = {
                scene: makeTarget(width, height),
                qA: makeTarget(w4, h4),
                qB: makeTarget(w4, h4),
                eA: makeTarget(w8, h8),
                eB: makeTarget(w8, h8)
            };

            gl.bindFramebuffer(gl.FRAMEBUFFER, targets.scene.fbo);
            if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE && texInternal !== gl.RGBA8) {
                Object.values(targets).forEach((t) => {
                    gl.deleteTexture(t.tex);
                    gl.deleteFramebuffer(t.fbo);
                });
                texInternal = gl.RGBA8;
                texType = gl.UNSIGNED_BYTE;
                targets = {
                    scene: makeTarget(width, height),
                    qA: makeTarget(w4, h4),
                    qB: makeTarget(w4, h4),
                    eA: makeTarget(w8, h8),
                    eB: makeTarget(w8, h8)
                };
            }
            gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        }

        resize();

        const uS = {};
        [
            'uMode', 'uTime', 'uRes', 'uDpr', 'uAspect', 'uFovHalfTan',
            'uCamZ', 'uCamDolly', 'uCamYaw', 'uWidth', 'uFocus', 'uDof',
            'uAlpha', 'uReveal', 'uDensity', 'uOrigin', 'uLength', 'uSpread',
            'uDroop', 'uWaveAmp', 'uCurl', 'uWallX', 'uWallSoft', 'uWallDim',
            'uShiftX', 'uHasStem', 'uStemStart', 'uHornRadius', 'uRoll',
            'uHourglassMix', 'uTwist', 'uTubeMix', 'uTubeScale', 'uTubeZ',
            'uTubeOffsetX', 'uTubeTiltX', 'uIrisInner', 'uIrisOuter',
            'uIrisTilt', 'uIrisY'
        ].forEach((n) => { uS[n] = gl.getUniformLocation(progStrand, n); });

        const uP = {};
        [
            'uSpriteMode', 'uTime', 'uRes', 'uDpr', 'uAspect', 'uFovHalfTan',
            'uCamZ', 'uCamDolly', 'uCamYaw', 'uAlpha', 'uOrigin', 'uLength',
            'uSpread', 'uDroop', 'uWaveAmp', 'uCurl', 'uWallX', 'uShiftX',
            'uDensity', 'uScrollS', 'uNodePos'
        ].forEach((n) => { uP[n] = gl.getUniformLocation(progSprite, n); });

        const uBlurTex = gl.getUniformLocation(progBlur, 'uTex');
        const uBlurDir = gl.getUniformLocation(progBlur, 'uDir');
        const uCompSharp = gl.getUniformLocation(progComp, 'uSharp');
        const uCompB4 = gl.getUniformLocation(progComp, 'uBlur4');
        const uCompB8 = gl.getUniformLocation(progComp, 'uBlur8');

        function render(state) {
            if (!targets) return;
            const aspect = width / height;
            const portrait = aspect < 1 || window.innerWidth <= 820;
            const fovHalfTan = Math.tan((30 * Math.PI) / 360);
            const camZ = 6.0;
            const camDolly = state.camZ;
            const camYaw = state.camYaw;

            const fanLenScale = portrait ? 1.5 : 1.0;
            const fanSpreadScale = portrait ? 0.85 : 1.0;
            const heroOriginY = portrait ? 0.36 : 0.55;
            const beamScale = portrait ? 0.68 : 1.0;

            // 1. Render scene to HDR/scene FBO with additive blending
            gl.bindFramebuffer(gl.FRAMEBUFFER, targets.scene.fbo);
            gl.viewport(0, 0, width, height);
            gl.clearColor(0, 0, 0, 0);
            gl.clear(gl.COLOR_BUFFER_BIT);
            gl.enable(gl.BLEND);
            gl.blendFunc(gl.ONE, gl.ONE);

            gl.useProgram(progStrand);
            gl.uniform1f(uS.uTime, state.time);
            gl.uniform2f(uS.uRes, width, height);
            gl.uniform1f(uS.uDpr, dpr);
            gl.uniform1f(uS.uAspect, aspect);
            gl.uniform1f(uS.uFovHalfTan, fovHalfTan);
            gl.uniform1f(uS.uCamZ, camZ);
            gl.uniform1f(uS.uCamDolly, camDolly);
            gl.uniform1f(uS.uCamYaw, camYaw);
            gl.uniform1f(uS.uDof, 0.22);

            const halfW = fovHalfTan * camZ * aspect;

            // Hero Fan
            if (state.heroAlpha > 0.004 && state.introReveal > 0.004) {
                gl.uniform1i(uS.uMode, 0);
                gl.uniform1f(uS.uWidth, 1.85);
                gl.uniform1f(uS.uFocus, camZ - camDolly * 0.9);
                gl.uniform1f(uS.uAlpha, state.heroAlpha * 0.28);
                gl.uniform1f(uS.uReveal, state.introReveal);
                gl.uniform1f(uS.uDensity, state.introDensity * state.heroDensity);
                gl.uniform2f(uS.uOrigin, 1.0, heroOriginY + state.heroDrop);
                gl.uniform1f(uS.uLength, 2.1 * halfW * fanLenScale);
                gl.uniform1f(uS.uSpread, 2.05 * fanSpreadScale * state.heroSpread);
                gl.uniform1f(uS.uDroop, 0.24);
                gl.uniform1f(uS.uWaveAmp, state.heroWave);
                gl.uniform1f(uS.uCurl, state.heroCurl);
                gl.uniform1f(uS.uWallX, state.heroWallX);
                gl.uniform1f(uS.uWallSoft, 0.05);
                gl.uniform1f(uS.uWallDim, state.heroWallDim);
                gl.uniform1f(uS.uShiftX, state.heroShiftX);
                gl.uniform1i(uS.uHasStem, 0);
                gl.bindVertexArray(vaoHero.vao);
                gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, vaoHero.vertCount, vaoHero.count);
            }

            // Connecting Line
            if (state.lineReveal > 0.004 && state.tau >= 4.1) {
                gl.uniform1i(uS.uMode, 0);
                gl.uniform1f(uS.uWidth, 2.4);
                gl.uniform1f(uS.uFocus, camZ - camDolly * 0.9);
                gl.uniform1f(uS.uAlpha, 0.72 * (1.0 - smoothstep(7.0, 8.2, state.tau)));
                gl.uniform1f(uS.uReveal, state.lineReveal);
                gl.uniform1f(uS.uDensity, 1.0);
                gl.uniform2f(uS.uOrigin, 1.0, 0.5);
                gl.uniform1f(uS.uLength, 0.92 * halfW);
                gl.uniform1f(uS.uSpread, 0.0);
                gl.uniform1f(uS.uDroop, 0.0);
                gl.uniform1f(uS.uWaveAmp, 0.03);
                gl.uniform1f(uS.uCurl, 0.0);
                gl.uniform1f(uS.uWallX, -1.0);
                gl.uniform1f(uS.uShiftX, 0.0);
                gl.uniform1i(uS.uHasStem, 0);
                gl.bindVertexArray(vaoLine.vao);
                gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, vaoLine.vertCount, 1);
            }

            // Node Brush (460 strands)
            if (state.brushAlpha > 0.004 && state.brushReveal > 0.004) {
                gl.uniform1i(uS.uMode, 0);
                gl.uniform1f(uS.uWidth, state.brushWidth);
                gl.uniform1f(uS.uFocus, mix(camZ + 2.8, camZ, smoothstep(7.0, 8.0, state.tau)));
                gl.uniform1f(uS.uAlpha, state.brushAlpha * 0.24);
                gl.uniform1f(uS.uReveal, state.brushReveal);
                gl.uniform1f(uS.uDensity, 1.0);
                gl.uniform2f(uS.uOrigin, state.brushNodeX, state.brushNodeY);
                gl.uniform1f(uS.uLength, 1.3 * halfW * fanLenScale);
                gl.uniform1f(uS.uSpread, state.brushSpread * fanSpreadScale);
                gl.uniform1f(uS.uDroop, state.brushDroop);
                gl.uniform1f(uS.uWaveAmp, 0.14);
                gl.uniform1f(uS.uCurl, 0.22);
                gl.uniform1f(uS.uWallX, state.tau >= 8.5 ? state.wall2X : -1.0);
                gl.uniform1f(uS.uWallSoft, mix(0.18, 0.035, state.wall2Sharp));
                gl.uniform1f(uS.uWallDim, 0.25);
                gl.uniform1f(uS.uShiftX, 0.0);
                gl.uniform1i(uS.uHasStem, 1);
                gl.uniform2f(uS.uStemStart, 1.0, 0.5);
                gl.bindVertexArray(vaoBrush.vao);
                gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, vaoBrush.vertCount, vaoBrush.count);
            }

            // Beam -> Hourglass -> Satin Tube
            if (state.beamAlpha > 0.004 && state.beamReveal > 0.004) {
                gl.uniform1i(uS.uMode, 1);
                gl.uniform1f(uS.uWidth, state.beamWidth * mix(1.0, 0.8, state.hourglassMix));
                gl.uniform1f(uS.uFocus, state.beamFocus);
                gl.uniform1f(uS.uAlpha, state.beamAlpha * 0.28);
                gl.uniform1f(uS.uReveal, state.beamReveal);
                gl.uniform2f(uS.uOrigin, state.beamAnchorX, portrait ? 0.38 : 0.5);
                gl.uniform1f(uS.uHornRadius, state.hornRadius * beamScale);
                gl.uniform1f(uS.uRoll, state.beamRoll);
                gl.uniform1f(uS.uHourglassMix, state.hourglassMix);
                gl.uniform1f(uS.uTwist, state.hourglassTwist);
                gl.uniform1f(uS.uTubeMix, state.tubeMix);
                gl.uniform1f(uS.uTubeScale, state.tubeScale * beamScale);
                gl.uniform1f(uS.uTubeZ, state.tubeZ);
                gl.uniform1f(uS.uTubeOffsetX, state.tubeOffsetX);
                gl.uniform1f(uS.uTubeTiltX, state.tubeTiltX);
                gl.bindVertexArray(vaoBeam.vao);
                gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, vaoBeam.vertCount, vaoBeam.count);
            }

            // Radial Iris (720 fibres)
            if (state.irisAlpha > 0.004) {
                gl.uniform1i(uS.uMode, 2);
                gl.uniform1f(uS.uWidth, 1.9);
                gl.uniform1f(uS.uFocus, camZ);
                gl.uniform1f(uS.uAlpha, state.irisAlpha * 0.25);
                gl.uniform1f(uS.uIrisInner, state.irisInner * (portrait ? 0.65 : 1.0));
                gl.uniform1f(uS.uIrisOuter, state.irisOuter * (portrait ? 0.65 : 1.0));
                gl.uniform1f(uS.uIrisTilt, state.irisTilt);
                gl.uniform1f(uS.uIrisY, portrait ? 0.32 : state.irisY);
                gl.bindVertexArray(vaoIris.vao);
                gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, vaoIris.vertCount, vaoIris.count);
            }

            // Sprites: Wall Beads, Bokeh, Node Glow
            gl.useProgram(progSprite);
            gl.uniform1f(uP.uTime, state.time);
            gl.uniform2f(uP.uRes, width, height);
            gl.uniform1f(uP.uDpr, dpr);
            gl.uniform1f(uP.uAspect, aspect);
            gl.uniform1f(uP.uFovHalfTan, fovHalfTan);
            gl.uniform1f(uP.uCamZ, camZ);
            gl.uniform1f(uP.uCamDolly, camDolly);
            gl.uniform1f(uP.uCamYaw, camYaw);
            gl.uniform1f(uP.uScrollS, state.scrollS);

            if (state.wall1BeadAlpha > 0.004) {
                gl.uniform1i(uP.uSpriteMode, 0);
                gl.uniform1f(uP.uAlpha, state.wall1BeadAlpha * 0.55);
                gl.uniform2f(uP.uOrigin, 1.0, heroOriginY + state.heroDrop);
                gl.uniform1f(uP.uLength, 2.1 * halfW * fanLenScale);
                gl.uniform1f(uP.uSpread, 2.05 * fanSpreadScale * state.heroSpread);
                gl.uniform1f(uP.uDroop, 0.24);
                gl.uniform1f(uP.uWaveAmp, state.heroWave);
                gl.uniform1f(uP.uCurl, state.heroCurl);
                gl.uniform1f(uP.uWallX, state.heroWallX);
                gl.uniform1f(uP.uShiftX, state.heroShiftX);
                gl.uniform1f(uP.uDensity, state.heroDensity);
                gl.bindVertexArray(vaoWallBeads1.vao);
                gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, vaoWallBeads1.count);
            }

            if (state.wall2BeadAlpha > 0.004) {
                gl.uniform1i(uP.uSpriteMode, 0);
                gl.uniform1f(uP.uAlpha, state.wall2BeadAlpha * 0.55);
                gl.uniform2f(uP.uOrigin, state.brushNodeX, state.brushNodeY);
                gl.uniform1f(uP.uLength, 1.3 * halfW * fanLenScale);
                gl.uniform1f(uP.uSpread, state.brushSpread * fanSpreadScale);
                gl.uniform1f(uP.uDroop, state.brushDroop);
                gl.uniform1f(uP.uWaveAmp, 0.14);
                gl.uniform1f(uP.uCurl, 0.22);
                gl.uniform1f(uP.uWallX, state.wall2X);
                gl.uniform1f(uP.uShiftX, 0.0);
                gl.uniform1f(uP.uDensity, 1.0);
                gl.bindVertexArray(vaoWallBeads2.vao);
                gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, vaoWallBeads2.count);
            }

            if (state.bokehAlpha > 0.004) {
                gl.uniform1i(uP.uSpriteMode, 1);
                gl.uniform1f(uP.uAlpha, state.bokehAlpha);
                gl.bindVertexArray(vaoBokeh.vao);
                gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, vaoBokeh.count);
            }

            if (state.nodeAlpha > 0.004) {
                gl.uniform1i(uP.uSpriteMode, 2);
                gl.uniform1f(uP.uAlpha, state.nodeAlpha);
                gl.uniform2f(uP.uNodePos, 0.605, 0.5);
                gl.bindVertexArray(vaoNode.vao);
                gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, 1);
            }

            // 2. Two-level separable 9-tap Gaussian bloom (1/4 & 1/8)
            gl.disable(gl.BLEND);
            gl.useProgram(progBlur);
            gl.bindVertexArray(fsQuadVao);
            gl.uniform1i(uBlurTex, 0);

            function runBlur(srcTex, dstA, dstB) {
                // Pass 1: H
                gl.bindFramebuffer(gl.FRAMEBUFFER, dstA.fbo);
                gl.viewport(0, 0, dstA.w, dstA.h);
                gl.activeTexture(gl.TEXTURE0);
                gl.bindTexture(gl.TEXTURE_2D, srcTex);
                gl.uniform2f(uBlurDir, 1.0 / dstA.w, 0.0);
                gl.drawArrays(gl.TRIANGLES, 0, 6);

                // Pass 2: V
                gl.bindFramebuffer(gl.FRAMEBUFFER, dstB.fbo);
                gl.bindTexture(gl.TEXTURE_2D, dstA.tex);
                gl.uniform2f(uBlurDir, 0.0, 1.0 / dstB.h);
                gl.drawArrays(gl.TRIANGLES, 0, 6);
            }

            runBlur(targets.scene.tex, targets.qA, targets.qB);
            runBlur(targets.qB.tex, targets.qA, targets.qB);
            runBlur(targets.qB.tex, targets.eA, targets.eB);
            runBlur(targets.eB.tex, targets.eA, targets.eB);

            // 3. Composite to screen
            gl.bindFramebuffer(gl.FRAMEBUFFER, null);
            gl.viewport(0, 0, width, height);
            gl.useProgram(progComp);
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, targets.scene.tex);
            gl.uniform1i(uCompSharp, 0);

            gl.activeTexture(gl.TEXTURE1);
            gl.bindTexture(gl.TEXTURE_2D, targets.qB.tex);
            gl.uniform1i(uCompB4, 1);

            gl.activeTexture(gl.TEXTURE2);
            gl.bindTexture(gl.TEXTURE_2D, targets.eB.tex);
            gl.uniform1i(uCompB8, 2);

            gl.drawArrays(gl.TRIANGLES, 0, 6);
        }

        return { resize, render };
    }

    function mix(a, b, t) {
        return a + (b - a) * t;
    }

    // =========================================================
    // 5. GOLD WEATHER-SYNCED ATMOSPHERIC FX OVERLAY
    // =========================================================
    function initWeatherFx(fxCanvas) {
        if (!fxCanvas) return { setCondition: () => {}, resize: () => {}, render: () => {} };
        const ctx = fxCanvas.getContext('2d');
        if (!ctx) return { setCondition: () => {}, resize: () => {}, render: () => {} };

        let mode = 'ambient';
        let w = 1;
        let h = 1;
        let dpr = 1;

        const drops = Array.from({ length: 95 }, () => ({
            x: Math.random(),
            y: Math.random(),
            len: 0.02 + Math.random() * 0.045,
            speed: 0.35 + Math.random() * 0.55,
            size: 1 + Math.random() * 2.2,
            alpha: 0.15 + Math.random() * 0.45,
            phase: Math.random() * Math.PI * 2
        }));

        const clouds = Array.from({ length: 9 }, (_, idx) => ({
            x: 0.42 + (idx % 3) * 0.18 + Math.random() * 0.08,
            y: 0.18 + Math.floor(idx / 3) * 0.24 + Math.random() * 0.08,
            rx: 0.12 + Math.random() * 0.12,
            ry: 0.06 + Math.random() * 0.06,
            speed: 0.008 + Math.random() * 0.012,
            phase: Math.random() * Math.PI * 2
        }));

        function setCondition(desc) {
            const s = String(desc || '').toLowerCase();
            if (/thunder|storm|lightning/.test(s)) mode = 'thunderstorm';
            else if (/rain|drizzle|shower/.test(s)) mode = 'rain';
            else if (/snow|sleet|ice|blizzard/.test(s)) mode = 'snow';
            else if (/cloud|overcast|mist|fog|haze|smoke/.test(s)) mode = 'clouds';
            else if (/clear|sun/.test(s)) mode = 'clear';
            else if (/wind|breeze|gale/.test(s)) mode = 'wind';
            else mode = 'ambient';
        }

        function resize() {
            dpr = Math.min(window.devicePixelRatio || 1, 1.6);
            w = Math.max(1, Math.floor(fxCanvas.clientWidth * dpr));
            h = Math.max(1, Math.floor(fxCanvas.clientHeight * dpr));
            fxCanvas.width = w;
            fxCanvas.height = h;
        }

        resize();

        function render(t, opacity) {
            ctx.clearRect(0, 0, w, h);
            if (opacity <= 0.01) return;

            ctx.save();
            ctx.globalAlpha = opacity;
            ctx.globalCompositeOperation = 'lighter';

            // Focus glow softly behind the right-side weather panel
            const cx = w * 0.74;
            const cy = h * 0.48;
            const baseGrad = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(w, h) * 0.42);
            baseGrad.addColorStop(0, 'rgba(231, 189, 100, 0.14)');
            baseGrad.addColorStop(0.5, 'rgba(165, 110, 54, 0.05)');
            baseGrad.addColorStop(1, 'rgba(14, 9, 4, 0)');
            ctx.fillStyle = baseGrad;
            ctx.fillRect(0, 0, w, h);

            if (mode === 'clear') {
                // Warm solar corona rays + rising embers
                ctx.save();
                ctx.translate(cx, cy - h * 0.06);
                ctx.rotate(t * 0.08);
                for (let i = 0; i < 12; i++) {
                    ctx.rotate((Math.PI * 2) / 12);
                    const rg = ctx.createLinearGradient(0, 0, w * 0.28, 0);
                    rg.addColorStop(0, 'rgba(247, 230, 196, 0.20)');
                    rg.addColorStop(0.55, 'rgba(231, 189, 100, 0.08)');
                    rg.addColorStop(1, 'rgba(165, 110, 54, 0)');
                    ctx.fillStyle = rg;
                    ctx.beginPath();
                    ctx.moveTo(0, -4 * dpr);
                    ctx.lineTo(w * 0.28, -26 * dpr);
                    ctx.lineTo(w * 0.28, 26 * dpr);
                    ctx.lineTo(0, 4 * dpr);
                    ctx.closePath();
                    ctx.fill();
                }
                ctx.restore();
            }

            if (mode === 'clouds' || mode === 'thunderstorm' || mode === 'ambient') {
                clouds.forEach((c) => {
                    const px = ((c.x + t * c.speed) % 0.65 + 0.38) * w;
                    const py = (c.y + Math.sin(t * 0.4 + c.phase) * 0.015) * h;
                    const rad = Math.max(w * c.rx, h * c.ry);
                    const cg = ctx.createRadialGradient(px, py, 0, px, py, rad);
                    const cloudStrength = mode === 'clouds' ? 0.14 : 0.075;
                    cg.addColorStop(0, `rgba(247, 230, 196, ${cloudStrength})`);
                    cg.addColorStop(0.5, `rgba(231, 189, 100, ${cloudStrength * 0.55})`);
                    cg.addColorStop(1, 'rgba(165, 110, 54, 0)');
                    ctx.fillStyle = cg;
                    ctx.beginPath();
                    ctx.ellipse(px, py, w * c.rx, h * c.ry, 0, 0, Math.PI * 2);
                    ctx.fill();
                });
            }

            if (mode === 'thunderstorm') {
                const flash = Math.pow(Math.max(0, Math.sin(t * 2.3) * Math.sin(t * 7.1)), 12);
                if (flash > 0.05) {
                    const lg = ctx.createRadialGradient(cx, h * 0.25, 0, cx, h * 0.25, w * 0.45);
                    lg.addColorStop(0, `rgba(247, 230, 196, ${0.32 * flash})`);
                    lg.addColorStop(1, 'rgba(231, 189, 100, 0)');
                    ctx.fillStyle = lg;
                    ctx.fillRect(0, 0, w, h);
                }
            }

            if (mode === 'rain' || mode === 'thunderstorm') {
                ctx.lineCap = 'round';
                drops.forEach((d) => {
                    const px = ((d.x + t * 0.08) % 1.0) * w;
                    const py = ((d.y + t * d.speed) % 1.0) * h;
                    const dx = -d.len * h * 0.22;
                    const dy = d.len * h;
                    const grad = ctx.createLinearGradient(px, py, px + dx, py + dy);
                    grad.addColorStop(0, 'rgba(165, 110, 54, 0)');
                    grad.addColorStop(0.7, `rgba(231, 189, 100, ${d.alpha})`);
                    grad.addColorStop(1, `rgba(247, 230, 196, ${Math.min(1, d.alpha * 1.4)})`);
                    ctx.strokeStyle = grad;
                    ctx.lineWidth = 1.4 * dpr;
                    ctx.beginPath();
                    ctx.moveTo(px, py);
                    ctx.lineTo(px + dx, py + dy);
                    ctx.stroke();
                });
            } else if (mode === 'snow') {
                drops.forEach((d) => {
                    const px = ((d.x + Math.sin(t * 0.7 + d.phase) * 0.03 + t * 0.015) % 1.0) * w;
                    const py = ((d.y + t * d.speed * 0.22) % 1.0) * h;
                    ctx.fillStyle = `rgba(247, 230, 196, ${d.alpha * 0.9})`;
                    ctx.beginPath();
                    ctx.arc(px, py, d.size * dpr * 1.3, 0, Math.PI * 2);
                    ctx.fill();
                });
            } else if (mode === 'wind') {
                ctx.lineCap = 'round';
                drops.slice(0, 48).forEach((d) => {
                    const px = ((d.x + t * d.speed * 0.45) % 1.0) * w;
                    const py = (d.y + Math.sin(t * 1.8 + d.phase) * 0.015) * h;
                    const span = (0.04 + d.len) * w;
                    const wg = ctx.createLinearGradient(px, py, px + span, py);
                    wg.addColorStop(0, 'rgba(165, 110, 54, 0)');
                    wg.addColorStop(0.6, `rgba(231, 189, 100, ${d.alpha * 0.65})`);
                    wg.addColorStop(1, 'rgba(247, 230, 196, 0)');
                    ctx.strokeStyle = wg;
                    ctx.lineWidth = 1.3 * dpr;
                    ctx.beginPath();
                    ctx.moveTo(px, py);
                    ctx.lineTo(px + span, py - 4 * dpr);
                    ctx.stroke();
                });
            } else {
                // Warm floating gold dust motes & atmospheric wind filaments
                drops.slice(0, 56).forEach((d, idx) => {
                    const px = ((d.x - t * 0.022 * d.speed + 10) % 1.0) * w;
                    const py = ((d.y + Math.sin(t * 0.6 + d.phase) * 0.02 + 1) % 1.0) * h;
                    const r = d.size * dpr * (idx % 5 === 0 ? 1.8 : 1.0);
                    ctx.fillStyle = `rgba(247, 230, 196, ${d.alpha * 0.55})`;
                    ctx.beginPath();
                    ctx.arc(px, py, r, 0, Math.PI * 2);
                    ctx.fill();
                });
            }

            ctx.restore();
        }

        return { setCondition, resize, render };
    }

    // =========================================================
    // 6. STORY CONTROLLER & INTRO CHOREOGRAPHY
    // =========================================================
    document.addEventListener('DOMContentLoaded', () => {
        const track = document.getElementById('track');
        const stage = document.getElementById('stage');
        const canvas = document.getElementById('fibres-canvas');
        const fxCanvas = document.getElementById('weather-fx-canvas');
        if (!track || !stage) return;

        const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const renderer = initWebGL2Fibres(canvas);
        const weatherFx = initWeatherFx(fxCanvas);
        window.setHeroWeatherFx = (desc) => weatherFx.setCondition(desc);

        const navbar = document.getElementById('main-navbar');
        const heroGrid = document.getElementById('hero-stage-grid');
        const heroBlock = document.getElementById('hero-block');
        const heroPanel = document.getElementById('hero-weather-panel');
        const heroEyebrow = document.getElementById('hero-eyebrow');
        const heroTitle = document.getElementById('hero-title');
        const heroSub = document.getElementById('hero-subtitle');
        const heroWidget = document.getElementById('weather-search-form');
        const heroActions = document.getElementById('hero-actions-row');

        const secB = document.getElementById('section-b');
        const secBEyebrow = document.getElementById('sec-b-eyebrow');
        const secBTitle1 = document.getElementById('sec-b-title-1');
        const secBTitle2 = document.getElementById('sec-b-title-2');
        const secBBody = document.getElementById('sec-b-body');

        const secC = document.getElementById('section-c');
        const secCEyebrow = document.getElementById('sec-c-eyebrow');
        const secCTitle1 = document.getElementById('sec-c-title-1');
        const secCTitle2 = document.getElementById('sec-c-title-2');

        const dashCard = document.getElementById('dashboard-card');

        const scrHeroEye = createScrambler(heroEyebrow, { delay: 0.13, stepSec: 0.028 });
        const scrHeroTitle = createScrambler(heroTitle, { delay: 0.18, stepSec: 0.022 });

        const scrBEye = createScrambler(secBEyebrow, { delay: 0.0, stepSec: 0.028 });
        const scrBT1 = createScrambler(secBTitle1, { delay: 0.08, stepSec: 0.028 });
        const scrBT2 = createScrambler(secBTitle2, { delay: 0.35, stepSec: 0.028 });

        const scrCEye = createScrambler(secCEyebrow, { delay: 0.0, stepSec: 0.028 });
        const scrCT1 = createScrambler(secCTitle1, { delay: 0.08, stepSec: 0.028 });
        const scrCT2 = createScrambler(secCTitle2, { delay: 0.35, stepSec: 0.028 });

        const introLenTrack = buildMonotoneTrack([
            [0.2, 0], [0.4, 0.26], [0.6, 0.43], [1.0, 0.72], [1.5, 0.90], [2.1, 1.0]
        ]);

        let sSm = 0;
        let lastTs = performance.now();
        const startTs = lastTs;
        let secBStartTime = null;
        let secCStartTime = null;

        function updateCssUnit() {
            const w = window.innerWidth;
            const h = window.innerHeight;
            const u = (w <= 820 || w < h) ? (w / 430) : Math.min(w / 1440, h / 900);
            document.documentElement.style.setProperty('--u', `${u}px`);
            if (renderer) renderer.resize();
            weatherFx.resize();
        }

        updateCssUnit();
        window.addEventListener('resize', updateCssUnit);

        function tick(now) {
            const dtMs = Math.min(64, Math.max(1, now - lastTs));
            lastTs = now;
            const elapsed = reducedMotion ? 10.0 : (now - startTs) / 1000;

            const k = Math.max(1, 0.22 * window.innerHeight);
            const targetS = clamp01(window.scrollY / (18 * k)) * 18;
            if (reducedMotion) {
                sSm = targetS;
            } else {
                sSm = targetS + (sSm - targetS) * Math.exp(-dtMs / 150);
            }
            const tau = mapPiecewise(sSm, S_IN, TAU_OUT);

            // Intro timings
            const navFade = reducedMotion ? 1 : smoothstep(0.067, 0.13, elapsed);
            if (navbar) navbar.style.opacity = String(navFade);

            scrHeroEye.update(elapsed, reducedMotion);
            scrHeroTitle.update(elapsed, reducedMotion);

            const wipeProg = reducedMotion ? 1 : easeOutCubic((elapsed - 0.83) / 0.30);
            if (heroWidget) {
                if (wipeProg >= 0.995) {
                    heroWidget.style.clipPath = 'none';
                } else {
                    const insetRight = Math.max(0, (1 - wipeProg) * 100);
                    heroWidget.style.clipPath = `inset(0 ${insetRight.toFixed(2)}% 0 0 round 999px)`;
                }
                heroWidget.style.opacity = elapsed >= 0.80 || reducedMotion ? '1' : '0';
            }
            if (heroSub) heroSub.style.opacity = String(reducedMotion ? 1 : smoothstep(0.97, 1.30, elapsed));
            if (heroActions) heroActions.style.opacity = String(reducedMotion ? 1 : smoothstep(1.10, 1.35, elapsed));
            if (heroPanel) heroPanel.style.opacity = String(reducedMotion ? 1 : smoothstep(0.65, 1.15, elapsed));

            // Hero + Right Weather Panel scroll exit (3.6 -> 3.95)
            const heroExit = smoothstep(3.6, 3.95, tau);
            const heroContainer = heroGrid || heroBlock;
            if (heroContainer) {
                const ty = -heroExit * 75;
                heroContainer.style.transform = `translate3d(0, ${ty.toFixed(2)}vh, 0)`;
                heroContainer.style.opacity = String(1 - heroExit);
                heroContainer.style.pointerEvents = heroExit > 0.8 ? 'none' : 'auto';
            }

            // Section B (4.8 -> 7.9)
            if (secB) {
                const bIn = smoothstep(4.75, 5.0, tau);
                const bExit = smoothstep(7.0, 7.9, tau);
                if (tau >= 4.78 && tau < 7.9) {
                    if (secBStartTime === null) secBStartTime = elapsed;
                    const bElapsed = elapsed - secBStartTime;
                    scrBEye.update(bElapsed, reducedMotion);
                    scrBT1.update(bElapsed, reducedMotion);
                    scrBT2.update(bElapsed, reducedMotion);
                    if (secBBody) secBBody.style.opacity = String(reducedMotion ? 1 : smoothstep(0.45, 0.80, bElapsed));
                } else if (tau < 4.7) {
                    secBStartTime = null;
                }
                const bVis = bIn * (1 - bExit);
                secB.style.opacity = String(bVis);
                secB.style.transform = `translate3d(0, ${(-bExit * 60).toFixed(2)}vh, 0)`;
                secB.style.pointerEvents = bVis > 0.25 ? 'auto' : 'none';
            }

            // Section C (14.0 -> 16.45)
            if (secC) {
                const cIn = smoothstep(13.95, 14.2, tau);
                const cExit = smoothstep(15.75, 16.45, tau);
                if (tau >= 13.98 && tau < 16.45) {
                    if (secCStartTime === null) secCStartTime = elapsed;
                    const cElapsed = elapsed - secCStartTime;
                    scrCEye.update(cElapsed, reducedMotion);
                    scrCT1.update(cElapsed, reducedMotion);
                    scrCT2.update(cElapsed, reducedMotion);
                } else if (tau < 13.9) {
                    secCStartTime = null;
                }
                const cVis = cIn * (1 - cExit);
                secC.style.opacity = String(cVis);
                secC.style.transform = `translate3d(0, ${(-cExit * 60).toFixed(2)}vh, 0)`;
                secC.style.pointerEvents = cVis > 0.25 ? 'auto' : 'none';
            }

            // Dashboard (19.3 -> 22.6)
            const dashProg = trDashProg(tau);
            if (dashCard) {
                const riseY = (1 - dashProg) * 62;
                const tiltX = (1 - dashProg) * 48;
                const dashAlpha = smoothstep(19.2, 19.75, tau);
                dashCard.style.opacity = String(dashAlpha);
                dashCard.style.transform = `perspective(calc(1400 * var(--u))) translate3d(0, ${riseY.toFixed(2)}vh, 0) rotateX(${tiltX.toFixed(2)}deg)`;
                dashCard.style.pointerEvents = dashAlpha > 0.3 ? 'auto' : 'none';
            }

            // WebGL2 render
            if (renderer) {
                const introReveal = reducedMotion ? 1.0 : introLenTrack(elapsed);
                const introDensity = reducedMotion ? 1.0 : mix(0.3, 1.0, smoothstep(0.3, 2.0, elapsed));
                const settleWall = reducedMotion ? 1.0 : smoothstep(1.9, 3.0, elapsed);
                const bokehIn = reducedMotion ? 1.0 : smoothstep(0.9, 1.8, elapsed);

                renderer.render({
                    time: elapsed,
                    scrollS: sSm,
                    tau,
                    introReveal,
                    introDensity,
                    camZ: trCamZ(tau),
                    camYaw: trCamYaw(tau),
                    heroDrop: trHeroDrop(tau),
                    heroWave: trHeroWave(tau),
                    heroCurl: trHeroCurl(tau),
                    heroWallX: trHeroWallX(tau),
                    heroWallDim: mix(1.0, 0.3, settleWall),
                    heroSpread: trHeroSpread(tau),
                    heroDensity: trHeroDensity(tau),
                    heroAlpha: trHeroAlpha(tau),
                    heroShiftX: trHeroShiftX(tau),
                    wall1BeadAlpha: trWall1BeadAlpha(tau) * settleWall,
                    bokehAlpha: bokehIn * trBokehScrollFade(tau),
                    lineReveal: trLineReveal(tau),
                    nodeAlpha: trNodeAlpha(tau),
                    brushReveal: trBrushReveal(tau),
                    brushWidth: trBrushWidth(tau),
                    brushDroop: trBrushDroop(tau),
                    brushSpread: trBrushSpread(tau),
                    brushNodeX: trBrushNodeX(tau),
                    brushNodeY: trBrushNodeY(tau),
                    brushAlpha: trBrushAlpha(tau),
                    wall2X: trWall2X(tau),
                    wall2Sharp: trWall2Sharp(tau),
                    wall2BeadAlpha: trWall2BeadAlpha(tau),
                    beamReveal: trBeamReveal(tau),
                    beamAnchorX: trBeamAnchorX(tau),
                    hornRadius: trBeamHornRadius(tau),
                    beamRoll: trBeamRoll(tau),
                    hourglassMix: trBeamToHourglass(tau),
                    hourglassTwist: trHourglassTwist(tau),
                    beamWidth: trBeamWidth(tau),
                    beamFocus: trBeamFocus(tau),
                    tubeMix: trToTube(tau),
                    tubeScale: trTubeScale(tau),
                    tubeZ: trTubeZ(tau),
                    tubeOffsetX: trTubeOffsetX(tau),
                    tubeTiltX: trTubeTiltX(tau),
                    beamAlpha: trBeamAlpha(tau),
                    irisInner: trIrisInner(tau),
                    irisOuter: trIrisOuter(tau),
                    irisTilt: trIrisTilt(tau),
                    irisY: trIrisY(tau),
                    irisAlpha: trIrisAlpha(tau)
                });
            }

            weatherFx.render(elapsed, (1 - heroExit) * (reducedMotion ? 0.55 : 1.0));

            requestAnimationFrame(tick);
        }

        requestAnimationFrame(tick);
    });
})();
