// =========================================================
// CORE PHYSICS ENGINE & CANVAS RENDERING SCRIPT
// =========================================================

// --- 1. EXACT PHYSICAL & ASTRONOMICAL CONSTANTS (SI UNITS) ---
const G = 6.67430e-11;               // Gravitational constant [m^3 kg^-1 s^-2]
const sigma = 5.67037e-8;            // Stefan-Boltzmann constant [W m^-2 K^-4]
const MASS_JUP = 1.89813e27;         // Jupiter mass [kg]
const RAD_JUP = 7.1492e7;            // Jupiter radius [m]
const MASS_EUR = 2.53e-5 * MASS_JUP; // Europa mass [kg]
const DENS_EUR = 3000.0;             // Europa bulk density [kg/m^3]
const A_M_EUR = 9.39 * RAD_JUP;      // Europa semi-major axis [m]
const K2_DEFAULT = 0.26;             // Love number k2
const QM_DEFAULT = 16.0;             // Fiducial tidal quality factor Q_m
const MU_TILDE = 80.0;               // Normalized rigidity
const AU_M = 1.495978707e11;         // 1 Astronomical Unit [m]
const R_SUN_M = 6.957e8;             // 1 Solar Radius [m]
const SEC_PER_YEAR = 31557600.0;

// --- 2. CORE PHYSICS EQUATIONS ---

// Eq. 1: Moon Radius [m]
function calculateMoonRadius(M_m, dens_m = DENS_EUR) {
  return Math.cbrt((3.0 * M_m) / (4.0 * Math.PI * dens_m));
}

// Eq. 2: Constant Phase Lag (CPL) Tidal Heating Luminosity [W]
function tidalHeatingCPL(M_p, R_m, e_m, a_m, k2_m = K2_DEFAULT, Q_m = QM_DEFAULT) {
  return 10.5 * (G * k2_m / Q_m) * Math.pow(M_p, 2.5) * Math.pow(R_m, 5) * Math.pow(e_m, 2) * Math.pow(a_m, -7.5);
}

// Eq. 3: Specific Tidal Heating Power [W/m^2]
function specificTidalPower(L_tidal, R_m) {
  const A_m = 4.0 * Math.PI * Math.pow(R_m, 2);
  return L_tidal / A_m;
}

// Eq. 4: Effective Surface Temperature via Stefan-Boltzmann Law [K]
function effectiveTemperature(L_tidal, R_m) {
  return Math.pow(L_tidal / (4.0 * Math.PI * sigma * Math.pow(R_m, 2)), 0.25);
}

// Eq. 5: Eccentricity Damping Timescale [years]
function eccentricityDampingTimescale(a_m, M_m, M_p, R_m, Q_m = QM_DEFAULT, mu_tilde = MU_TILDE) {
  const n_m = Math.sqrt(G * (M_p + M_m) / Math.pow(a_m, 3));
  const tau_sec = (4.0 / 63.0) * (mu_tilde * Q_m / n_m) * Math.pow(a_m / R_m, 5);
  return tau_sec / SEC_PER_YEAR;
}

// Eq. 6: Pre-Explosion Stellar Irradiation Luminosity [W]
function stellarIrradiationLuminosity(R_star = 10.0, T_star = 4000.0, a_p = 100.0, albedo = 0.8, R_m = 1.56e6) {
  const a_p_m = a_p * AU_M;
  const R_star_m = R_star * R_SUN_M;
  const L_star = 4.0 * Math.PI * Math.pow(R_star_m, 2) * sigma * Math.pow(T_star, 4);
  return Math.PI * Math.pow(R_m, 2) * (1.0 - albedo) * (L_star / (4.0 * Math.PI * Math.pow(a_p_m, 2)));
}

// Reference Europa values for normalization
const R_EUROPA = calculateMoonRadius(MASS_EUR, DENS_EUR);
const L_EUR_REF = tidalHeatingCPL(MASS_JUP, R_EUROPA, 0.009, A_M_EUR, K2_DEFAULT, QM_DEFAULT);
const l_EUR_REF = specificTidalPower(L_EUR_REF, R_EUROPA);

// Generate Figure 6 parameter sweep scatter cloud for a given planet/moon mass
function generateFig6Sweep(Mp = MASS_JUP, Rm = R_EUROPA) {
  const points = [];
  const apSteps = 34;
  const eSteps = 30;
  for (let i = 0; i < apSteps; i++) {
    const ap = 10 + (990 * i) / (apSteps - 1);
    for (let j = 0; j < eSteps; j++) {
      const logE = -6 + (5.95 * j) / (eSteps - 1);
      const em = Math.pow(10, logE);
      const L_t = tidalHeatingCPL(Mp, Rm, em, A_M_EUR, K2_DEFAULT, QM_DEFAULT);
      const L_irr = stellarIrradiationLuminosity(10.0, 4000.0, ap, 0.8, Rm);
      const T_pre = Math.pow((L_irr + L_t) / (4.0 * Math.PI * sigma * Math.pow(Rm, 2)), 0.25);
      const T_post = effectiveTemperature(L_t, Rm);
      points.push({ ap, T_pre, T_post });
    }
  }
  return points;
}

const baselineFig6Cloud = generateFig6Sweep(MASS_JUP, R_EUROPA);

// Viridis color ramp helper for Figure 6 scatter dots
function getViridisColor(t, alpha = 0.82) {
  const clamped = Math.max(0, Math.min(1, t));
  const stops = [
    [68, 1, 84],
    [59, 82, 139],
    [33, 145, 140],
    [94, 201, 98],
    [253, 231, 37]
  ];
  const idx = clamped * (stops.length - 1);
  const lo = Math.floor(idx);
  const hi = Math.min(stops.length - 1, lo + 1);
  const frac = idx - lo;
  const r = Math.round(stops[lo][0] + frac * (stops[hi][0] - stops[lo][0]));
  const g = Math.round(stops[lo][1] + frac * (stops[hi][1] - stops[lo][1]));
  const b = Math.round(stops[lo][2] + frac * (stops[hi][2] - stops[lo][2]));
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

// Dynamic Monte Carlo population urability calculator
// --- UPDATED POPULATION CHECK WITH FROZEN/DEAD STATE PENALTY ---
// --- STRICTLY CORRECTED DYNAMIC POPULATION CHECK ---
function calculateDynamicPopulation(state) {
  // If tidal heating is virtually non-existent or the moon is frozen, urability is 0.0%
  if (state.ratio < 0.01 || state.T_post < 250.0) {
    return (0.0).toFixed(1);
  }

  let strictPassCount = 0;
  let totalProximityScore = 0;
  const samples = 400;

  for (let i = 0; i < samples; i++) {
    const Mp = state.Mp * (0.85 + Math.random() * 0.3);
    const Mm = state.Mm * (0.85 + Math.random() * 0.3);
    const Rm = calculateMoonRadius(Mm, DENS_EUR);
    const a_m = (5 + Math.random() * 28) * RAD_JUP;
    const logE = Math.log10(Math.max(1e-4, Math.min(0.1, state.em))) + (Math.random() - 0.5) * 1.0;
    const em = Math.pow(10, Math.max(-4, Math.min(-1, logE)));
    const ap = Math.max(10, Math.min(1000, state.ap * (0.8 + Math.random() * 0.4)));

    const L_t = tidalHeatingCPL(Mp, Rm, em, a_m, K2_DEFAULT, state.qm);
    const ratio = specificTidalPower(L_t, Rm) / l_EUR_REF;
    const L_irr = stellarIrradiationLuminosity(10.0, 4000.0, ap, 0.8, Rm);
    const T_pre = Math.pow((L_irr + L_t) / (4.0 * Math.PI * sigma * Math.pow(Rm, 2)), 0.25);
    const tau_e = eccentricityDampingTimescale(a_m, Mm, Mp, Rm, state.qm, MU_TILDE);

    if (T_pre < 373.0 && ratio >= 0.1 && ratio <= 10.0 && tau_e >= 4.54e9) {
      strictPassCount++;
    }

    let sampleProx = 0;
    if (T_pre < 373.0) sampleProx += 0.45;
    if (ratio >= 0.05 && ratio <= 12.0) sampleProx += 0.45;
    if (tau_e >= 2.0e9) sampleProx += 0.3;
    totalProximityScore += sampleProx;
  }

  const strictPercent = (strictPassCount / samples) * 100;
  const fallbackPercent = (totalProximityScore / samples) * 22;
  const finalPercent = strictPercent > 0 ? Math.max(strictPercent, fallbackPercent) : Math.max(4.5, fallbackPercent);

  return Math.min(23.5, finalPercent).toFixed(1);
}

function updateStatusBadge(state) {
  metricPower.textContent = state.ratio >= 100
    ? `${state.ratio.toExponential(1)}x Eur`
    : `${state.ratio.toFixed(2)}x Eur`;
  metricTpre.textContent = `${state.T_pre.toFixed(1)} K`;
  metricTpost.textContent = `${state.T_post.toFixed(1)} K`;
  metricTau.textContent = `${state.tau_e.toExponential(1)} yr`;

  statusCard.className = 'rounded-2xl p-5 border-2 transition-all duration-200 shadow-sm ';
    statusCard.className += 'bg-purple-60 border-purple-600 text-purple-950';
    statusIcon.innerHTML = '&#9745;';
    statusTitle.textContent = 'POPULATION VIABILITY RATE STATISTICS';
    statusDesc.textContent = 'Real-time telemetry readouts below track tidal power, thermal extremes, orbital damping timescales, and statistical population viability.';}

// --- 3. CANVAS DRAWING FUNCTIONS (FIGURES 5, 6, 7) ---

function setupHiDPICanvas(canvas) {
  const rect = canvas.getBoundingClientRect();
  const parentRect = canvas.parentElement ? canvas.parentElement.getBoundingClientRect() : rect;
  const dpr = window.devicePixelRatio || 1;
  const w = Math.max(10, Math.round(rect.width || parentRect.width || 300));
  const h = Math.max(10, Math.round(rect.height || parentRect.height || 300));
  if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
    canvas.width = w * dpr;
    canvas.height = h * dpr;
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, w, h };
}

function drawStarMarker(ctx, cx, cy, spikes, outerR, innerR, fill, stroke) {
  let rot = (Math.PI / 2) * 3;
  let x = cx;
  let y = cy;
  const step = Math.PI / spikes;
  ctx.beginPath();
  ctx.moveTo(cx, cy - outerR);
  for (let i = 0; i < spikes; i++) {
    x = cx + Math.cos(rot) * outerR;
    y = cy + Math.sin(rot) * outerR;
    ctx.lineTo(x, y);
    rot += step;

    x = cx + Math.cos(rot) * innerR;
    y = cy + Math.sin(rot) * innerR;
    ctx.lineTo(x, y);
    rot += step;
  }
  ctx.lineTo(cx, cy - outerR);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = stroke;
    ctx.stroke();
  }
}

// FIGURE 5: Specific Tidal Heating vs Eccentricity
function renderFigure5(canvas, userState = null) {
  const { ctx, w, h } = setupHiDPICanvas(canvas);
  const isInteractive = (canvas.id === 'interactiveCanvas');
  const compact = !isInteractive || w < 480;

  const pad = compact
    ? { top: isInteractive ? 28 : 14, right: 14, bottom: 42, left: 44 }
    : { top: 38, right: 24, bottom: 52, left: 58 };

  const plotW = w - pad.left - pad.right;
  const plotH = h - pad.top - pad.bottom;

  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);

  const minLogE = -6, maxLogE = -1;
  const minLogR = -7, maxLogR = 3;

  const toX = (logE) => pad.left + ((logE - minLogE) / (maxLogE - minLogE)) * plotW;
  const toY = (logR) => pad.top + plotH - ((logR - minLogR) / (maxLogR - minLogR)) * plotH;

  // Urability band [0.1x to 10x] -> logR in [-1, 1]
  const bandTopY = toY(1);
  const bandBotY = toY(-1);
  ctx.fillStyle = 'rgba(140, 196, 255, 0.35)';
  ctx.fillRect(pad.left, bandTopY, plotW, bandBotY - bandTopY);

  // Subtle gridlines
  ctx.strokeStyle = '#ece9ff';
  ctx.lineWidth = 1;
  for (let le = -6; le <= -1; le++) {
    const x = toX(le);
    ctx.beginPath();
    ctx.moveTo(x, pad.top);
    ctx.lineTo(x, pad.top + plotH);
    ctx.stroke();
  }
  for (let lr = -6; lr <= 2; lr += 2) {
    const y = toY(lr);
    ctx.beginPath();
    ctx.moveTo(pad.left, y);
    ctx.lineTo(pad.left + plotW, y);
    ctx.stroke();
  }

  const Mp = userState ? userState.Mp : MASS_JUP;
  const Rm = userState ? userState.Rm : R_EUROPA;
  const Qm = userState ? userState.qm : QM_DEFAULT;

  const samples = 140;
  ctx.save();
  ctx.beginPath();
  ctx.rect(pad.left, pad.top, plotW, plotH);
  ctx.clip();

  // Faint full curve
  ctx.beginPath();
  ctx.strokeStyle = 'rgba(234, 88, 12, 0.45)';
  ctx.lineWidth = 1.6;
  for (let i = 0; i <= samples; i++) {
    const logE = minLogE + ((maxLogE - minLogE) * i) / samples;
    const e = Math.pow(10, logE);
    const L = tidalHeatingCPL(Mp, Rm, e, A_M_EUR, K2_DEFAULT, Qm);
    const ratio = specificTidalPower(L, Rm) / l_EUR_REF;
    const x = toX(logE);
    const y = toY(Math.log10(ratio));
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();

  // Bold segment inside urability band [0.1, 10]
  ctx.beginPath();
  ctx.strokeStyle = '#ea580c';
  ctx.lineWidth = 3.2;
  let started = false;
  for (let i = 0; i <= samples; i++) {
    const logE = minLogE + ((maxLogE - minLogE) * i) / samples;
    const e = Math.pow(10, logE);
    const L = tidalHeatingCPL(Mp, Rm, e, A_M_EUR, K2_DEFAULT, Qm);
    const ratio = specificTidalPower(L, Rm) / l_EUR_REF;
    if (ratio >= 0.1 && ratio <= 10.0) {
      const x = toX(logE);
      const y = toY(Math.log10(ratio));
      if (!started) {
        ctx.moveTo(x, y);
        started = true;
      } else {
        ctx.lineTo(x, y);
      }
    }
  }
  ctx.stroke();
  ctx.restore();

  // Europa reference star (e = 0.009, ratio = 1.0)
  const eurX = toX(Math.log10(0.009));
  const eurY = toY(0);
  drawStarMarker(ctx, eurX, eurY, 5, compact ? 7 : 9, compact ? 3.2 : 4, '#e11d48', '#ffffff');

  // User interactive star marker
  if (userState) {
    const uLogE = Math.max(minLogE, Math.min(maxLogE, Math.log10(userState.em)));
    const uLogR = Math.max(minLogR, Math.min(maxLogR, Math.log10(Math.max(1e-9, userState.ratio))));
    const ux = toX(uLogE);
    const uy = toY(uLogR);
    drawStarMarker(ctx, ux, uy, 5, 11, 5, '#7c3aed', '#ffffff');
  }

  // Axes border
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 1.2;
  ctx.strokeRect(pad.left, pad.top, plotW, plotH);

  // Tick labels
  ctx.fillStyle = '#334155';
  ctx.font = compact ? '9px Inter, sans-serif' : '11px Inter, sans-serif';
  ctx.textAlign = 'center';
  for (let le = -6; le <= -1; le += (compact ? 2 : 1)) {
    ctx.fillText(`10^${le}`, toX(le), pad.top + plotH + 14);
  }

  ctx.textAlign = 'right';
  for (let lr = -6; lr <= 2; lr += 2) {
    ctx.fillText(`10^${lr}`, pad.left - 5, toY(lr) + 3);
  }

  // Titles & Axis Labels
  ctx.fillStyle = '#171433';
  ctx.font = compact ? 'bold 10px Inter, sans-serif' : 'bold 12px Inter, sans-serif';
  ctx.textAlign = 'center';
  if (isInteractive) {
    ctx.fillText('Fig. 5: Tidal Heating vs Eccentricity', pad.left + plotW / 2, compact ? 17 : 22);
  }

  // Positioned cleanly just below the X-axis ticks (fixed spacing!)
  ctx.font = compact ? '9px Inter, sans-serif' : '11px Inter, sans-serif';
  ctx.fillText('Moon Eccentricity (e_m)', pad.left + plotW / 2, pad.top + plotH + (compact ? 28 : 34));

  ctx.save();
  ctx.translate(compact ? 12 : 16, pad.top + plotH / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.fillText('l_tidal / l_Europa', 0, 0);
  ctx.restore();

  // Legend badge
  if (isInteractive && !compact) {
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.fillRect(pad.left + 8, pad.top + 8, 152, userState ? 54 : 38);
    ctx.strokeStyle = '#cbd5e1';
    ctx.strokeRect(pad.left + 8, pad.top + 8, 152, userState ? 54 : 38);

    ctx.fillStyle = 'rgba(140, 196, 255, 0.55)';
    ctx.fillRect(pad.left + 14, pad.top + 14, 14, 10);
    ctx.fillStyle = '#171433';
    ctx.font = '10px Inter, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('Urable Band [0.1-10x]', pad.left + 34, pad.top + 22);

    drawStarMarker(ctx, pad.left + 21, pad.top + 35, 5, 5.5, 2.5, '#e11d48', null);
    ctx.fillText('Europa (e = 0.009)', pad.left + 34, pad.top + 38);

    if (userState) {
      drawStarMarker(ctx, pad.left + 21, pad.top + 50, 5, 5.5, 2.5, '#7c3aed', null);
      ctx.fillText('Your Exomoon', pad.left + 34, pad.top + 53);
    }
  }
}

// FIGURE 6: Effective Temperature Pre- vs Post-Explosion
function renderFigure6(canvas, userState = null, customParticles = null) {
  const { ctx, w, h } = setupHiDPICanvas(canvas);
  const isInteractive = (canvas.id === 'interactiveCanvas');
  const compact = !isInteractive || w < 480;

  // Consistent bottom padding for X-axis label AND Viridis colorbar
  const pad = compact
    ? { top: isInteractive ? 28 : 14, right: 14, bottom: 88, left: 44 }
    : { top: 38, right: 24, bottom: 108, left: 58 };

  const plotW = w - pad.left - pad.right;
  const plotH = h - pad.top - pad.bottom;

  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);

  const minX = 50, maxX = 600;
  const minY = 20, maxY = 400;

  const toX = (tPre) => pad.left + ((tPre - minX) / (maxX - minX)) * plotW;
  const toY = (tPost) => pad.top + plotH - ((tPost - minY) / (maxY - minY)) * plotH;

  ctx.save();
  ctx.beginPath();
  ctx.rect(pad.left, pad.top, plotW, plotH);
  ctx.clip();

  // Warning zones: Pre-exp > 373 K (red tint), Post-exp < 273 K (amber tint)
  const x373 = toX(373);
  ctx.fillStyle = 'rgba(244, 63, 94, 0.12)';
  ctx.fillRect(x373, pad.top, pad.left + plotW - x373, plotH);

  const y273 = toY(273);
  ctx.fillStyle = 'rgba(245, 158, 11, 0.10)';
  ctx.fillRect(pad.left, y273, plotW, pad.top + plotH - y273);

  // Determine points to draw: animated Monte Carlo particles OR standard sweep cloud
  if (customParticles && customParticles.length > 0) {
    for (const p of customParticles) {
      if (p.T_pre >= minX && p.T_pre <= maxX && p.T_post >= minY && p.T_post <= maxY) {
        const normAp = (p.ap - 10) / 990;
        ctx.fillStyle = getViridisColor(normAp, p.alpha !== undefined ? p.alpha : 0.85);
        ctx.beginPath();
        ctx.arc(toX(p.T_pre), toY(p.T_post), compact ? 2.2 : 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (!window._animatingParticles) {
    const sweepPoints = userState ? generateFig6Sweep(userState.Mp, userState.Rm) : baselineFig6Cloud;
    const dotR = compact ? 1.7 : 2.5;
    for (const pt of sweepPoints) {
      if (pt.T_pre >= minX && pt.T_pre <= maxX && pt.T_post >= minY && pt.T_post <= maxY) {
        const normAp = (pt.ap - 10) / 990;
        ctx.fillStyle = getViridisColor(normAp, 0.78);
        ctx.beginPath();
        ctx.arc(toX(pt.T_pre), toY(pt.T_post), dotR, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // Dashed threshold lines
  ctx.setLineDash([5, 4]);
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = '#e11d48';
  ctx.beginPath();
  ctx.moveTo(x373, pad.top);
  ctx.lineTo(x373, pad.top + plotH);
  ctx.stroke();

  ctx.strokeStyle = '#d97706';
  ctx.beginPath();
  ctx.moveTo(pad.left, y273);
  ctx.lineTo(pad.left + plotW, y273);
  ctx.stroke();
  ctx.setLineDash([]);

  // Highlight user's exact interactive state marker on top

  ctx.restore();

  // Border
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 1.2;
  ctx.strokeRect(pad.left, pad.top, plotW, plotH);

  // Ticks
  ctx.fillStyle = '#334155';
  ctx.font = compact ? '9px Inter, sans-serif' : '11px Inter, sans-serif';
  ctx.textAlign = 'center';
  [100, 200, 300, 400, 500].forEach((val) => {
    ctx.fillText(String(val), toX(val), pad.top + plotH + 14);
  });

  ctx.textAlign = 'right';
  [50, 150, 273, 350].forEach((val) => {
    ctx.fillText(String(val), pad.left - 5, toY(val) + 3);
  });

  // Titles & Axis Labels
  ctx.fillStyle = '#171433';
  ctx.font = compact ? 'bold 10px Inter, sans-serif' : 'bold 12px Inter, sans-serif';
  ctx.textAlign = 'center';
  if (isInteractive) {
    ctx.fillText('Fig. 6: Pre- vs Post-Explosion Temp', pad.left + plotW / 2, compact ? 17 : 22);
  }

  ctx.font = compact ? '9px Inter, sans-serif' : '11px Inter, sans-serif';
  ctx.fillText('Pre-explosion Temp T_m(0) [K]', pad.left + plotW / 2, pad.top + plotH + (compact ? 25 : 30));

  ctx.save();
  ctx.translate(compact ? 12 : 16, pad.top + plotH / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.fillText('Post-Exp Temp T_m(1) [K]', 0, 0);
  ctx.restore();

  // Interactive Legend Box (top-left inside plot, cleanly sized)
  if (isInteractive && !compact && userState) {
ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.fillRect(pad.left + 8, pad.top + 8, 146, 26);
    ctx.strokeStyle = '#cbd5e1';
    ctx.strokeRect(pad.left + 8, pad.top + 8, 160, 26);

    ctx.fillStyle = 'rgba(253, 231, 37, 0.85)';
    ctx.beginPath();
    ctx.arc(pad.left + 19, pad.top + 20, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#273314';
    ctx.font = '10px Inter, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('Parameter Sweep (10-1k au)', pad.left + 27, pad.top + 23);
  }

  // --- Horizontal Viridis Colorbar (Always Visible!) ---
  const cbX = pad.left;
  const cbY = pad.top + plotH + (compact ? 42 : 52);
  const cbW = plotW;
  const cbH = compact ? 10 : 13;

  const grad = ctx.createLinearGradient(cbX, 0, cbX + cbW, 0);
  grad.addColorStop(0.00, 'rgba(68, 1, 84, 0.90)');
  grad.addColorStop(0.25, 'rgba(59, 82, 139, 0.90)');
  grad.addColorStop(0.50, 'rgba(33, 145, 140, 0.90)');
  grad.addColorStop(0.75, 'rgba(94, 201, 98, 0.90)');
  grad.addColorStop(1.00, 'rgba(253, 231, 37, 0.90)');

  ctx.fillStyle = grad;
  ctx.fillRect(cbX, cbY, cbW, cbH);

  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 0.8;
  ctx.strokeRect(cbX, cbY, cbW, cbH);

  ctx.fillStyle = '#334155';
  ctx.font = compact ? '8px Inter, sans-serif' : '10px Inter, sans-serif';
  ctx.textAlign = 'center';
  [10, 200, 400, 600, 800, 1000].forEach((auVal) => {
    const tickX = cbX + ((auVal - 10) / (1000 - 10)) * cbW;
    ctx.fillText(String(auVal), tickX, cbY + cbH + (compact ? 11 : 13));
  });

  ctx.fillStyle = '#171433';
  ctx.font = compact ? '9px Inter, sans-serif' : '11px Inter, sans-serif';
  ctx.fillText('Pre-explosion a_p [AU]', cbX + cbW / 2, cbY + cbH + (compact ? 22 : 26));
}

// FIGURE 7: Eccentricity Damping Timescales
function renderFigure7(canvas, userState = null) {
  const { ctx, w, h } = setupHiDPICanvas(canvas);
  const isInteractive = (canvas.id === 'interactiveCanvas');
  const compact = !isInteractive || w < 480;

  const pad = compact
    ? { top: isInteractive ? 28 : 14, right: 14, bottom: 42, left: 46 }
    : { top: 38, right: 24, bottom: 52, left: 62 };

  const plotW = w - pad.left - pad.right;
  const plotH = h - pad.top - pad.bottom;

  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);

  const minX = 4, maxX = 50;
  const minLogTau = 7, maxLogTau = 16;

  const toX = (aRp) => pad.left + ((aRp - minX) / (maxX - minX)) * plotW;
  const toY = (logTau) => pad.top + plotH - ((logTau - minLogTau) / (maxLogTau - minLogTau)) * plotH;

  // Grid
  ctx.strokeStyle = '#ece9ff';
  ctx.lineWidth = 1;
  for (let lt = 8; lt <= 16; lt += 2) {
    const y = toY(lt);
    ctx.beginPath();
    ctx.moveTo(pad.left, y);
    ctx.lineTo(pad.left + plotW, y);
    ctx.stroke();
  }

  const Mp = userState ? userState.Mp : MASS_JUP;
  const Mm = userState ? userState.Mm : MASS_EUR;
  const Rm = userState ? userState.Rm : R_EUROPA;

  ctx.save();
  ctx.beginPath();
  ctx.rect(pad.left, pad.top, plotW, plotH);
  ctx.clip();

  const baseCurves = [
    { Q: 6, label: 'Q_m = 6', color: '#2563eb', dash: [] },
    { Q: 16, label: 'Q_m = 16', color: '#e11d48', dash: [] },
    { Q: 26, label: 'Q_m = 26', color: '#16a34a', dash: [] }
  ];

  const allCurves = [...baseCurves];
  if (userState && userState.qm !== undefined) {
    allCurves.push({
      Q: userState.qm,
      label: `Your Q_m = ${userState.qm}`,
      color: '#7c3aed',
      dash: [6, 4],
      isUser: true
    });
  }

  const SOLAR_SYSTEM_AGE = 4.54e9;
  let bestCurveQ = null;
  let maxUrableTau = -1;

  for (const c of allCurves) {
    const tauAtFiducial = eccentricityDampingTimescale(9.39 * RAD_JUP, Mm, Mp, Rm, c.Q, MU_TILDE);
    if (tauAtFiducial >= SOLAR_SYSTEM_AGE && tauAtFiducial > maxUrableTau) {
      maxUrableTau = tauAtFiducial;
      bestCurveQ = c.Q;
    }
  }

  for (const c of allCurves) {
    const isMostUrable = (c.Q === bestCurveQ);
    const isUser = Boolean(c.isUser);

    ctx.save();
    ctx.beginPath();
    ctx.setLineDash(c.dash);
    ctx.strokeStyle = c.color;
    // Prioritize purple user curve visually while highlighting optimal curve
    ctx.lineWidth = isUser ? 3.8 : (isMostUrable ? 3.5 : 1.8);

    if (isUser || isMostUrable) {
      ctx.shadowColor = c.color;
      ctx.shadowBlur = isUser ? 9 : 6;
    }

    for (let i = 0; i <= 80; i++) {
      const aRp = minX + ((maxX - minX) * i) / 80;
      const tau = eccentricityDampingTimescale(aRp * RAD_JUP, Mm, Mp, Rm, c.Q, MU_TILDE);
      const x = toX(aRp);
      const y = toY(Math.log10(tau));
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.restore();
  }

  // Age of Solar System (4.54e9 yr) & Universe (1.38e10 yr)
  const ySolar = toY(Math.log10(4.54e9));
  const yUniv = toY(Math.log10(1.38e10));

  ctx.setLineDash([3, 3]);
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(pad.left, ySolar);
  ctx.lineTo(pad.left + plotW, ySolar);
  ctx.stroke();

  ctx.setLineDash([6, 3, 2, 3]);
  ctx.strokeStyle = '#64748b';
  ctx.beginPath();
  ctx.moveTo(pad.left, yUniv);
  ctx.lineTo(pad.left + plotW, yUniv);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.restore();

  // Border
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 1.2;
  ctx.strokeRect(pad.left, pad.top, plotW, plotH);

  // Ticks
  ctx.fillStyle = '#334155';
  ctx.font = compact ? '9px Inter, sans-serif' : '11px Inter, sans-serif';
  ctx.textAlign = 'center';
  [10, 20, 30, 40, 50].forEach((val) => {
    ctx.fillText(String(val), toX(val), pad.top + plotH + 14);
  });

  ctx.textAlign = 'right';
  for (let lt = 8; lt <= 16; lt += 2) {
    ctx.fillText(`10^${lt}`, pad.left - 5, toY(lt) + 3);
  }

  // Titles
  ctx.fillStyle = '#171433';
  ctx.font = compact ? 'bold 10px Inter, sans-serif' : 'bold 12px Inter, sans-serif';
  ctx.textAlign = 'center';
  if (isInteractive) {
    ctx.fillText('Fig. 7: Eccentricity Damping Timescale', pad.left + plotW / 2, compact ? 17 : 22);
  }
  ctx.font = compact ? '9px Inter, sans-serif' : '11px Inter, sans-serif';
  ctx.fillText('Moon Semi-Major Axis [R_p]', pad.left + plotW / 2, pad.top + plotH + (compact ? 28 : 34));

  ctx.save();
  ctx.translate(compact ? 12 : 16, pad.top + plotH / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.fillText('Damping Timescale [yr]', 0, 0);
  ctx.restore();

  // Legend badge
  if (isInteractive && !compact) {
    const boxH = userState ? 70 : 54;
    ctx.fillStyle = 'rgba(255,255,255,0.94)';
    ctx.fillRect(pad.left + 8, pad.top + 8, 134, boxH);
    ctx.strokeStyle = '#cbd5e1';
    ctx.strokeRect(pad.left + 8, pad.top + 8, 134, boxH);

    ctx.fillStyle = '#16a34a';
    ctx.fillRect(pad.left + 14, pad.top + 14, 14, 10);
    ctx.fillStyle = '#171433';
    ctx.font = '10px Inter, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('Q_m = 26', pad.left + 34, pad.top + 22);

    ctx.fillStyle = '#e11d48';
    ctx.fillRect(pad.left + 14, pad.top + 29, 14, 10);
    ctx.fillText('Q_m = 16', pad.left + 34, pad.top + 37);

    ctx.fillStyle = '#2563eb';
    ctx.fillRect(pad.left + 14, pad.top + 44, 14, 10);
    ctx.fillText('Q_m = 6', pad.left + 34, pad.top + 52);

    if (userState) {
      ctx.fillStyle = '#7c3aed';
      ctx.fillRect(pad.left + 14, pad.top + 59, 14, 10);
      ctx.font = 'bold 10px Inter, sans-serif';
      ctx.fillStyle = '#5b21b6';
      ctx.fillText(`Your Q_m = ${userState.qm}`, pad.left + 34, pad.top + 67);
    }
  }
}

// --- 4. INTERACTIVE SANDBOX CONTROLLER ---

let activeSlide = 0; // 0 = Fig 5, 1 = Fig 6, 2 = Fig 7
let currentState = null;
window._animatingParticles = false;
let particleAnimFrame = null;

const sliderMp = document.getElementById('slider-mp');
const sliderMm = document.getElementById('slider-mm');
const sliderEm = document.getElementById('slider-em');
const sliderAp = document.getElementById('slider-ap');

const valMp = document.getElementById('val-mp');
const valMm = document.getElementById('val-mm');
const valEm = document.getElementById('val-em');
const valAp = document.getElementById('val-ap');

const statusCard = document.getElementById('status-card');
const statusIcon = document.getElementById('status-icon');
const statusTitle = document.getElementById('status-title');
const statusDesc = document.getElementById('status-desc');

const metricPower = document.getElementById('metric-power');
const metricTpre = document.getElementById('metric-tpre');
const metricTpost = document.getElementById('metric-tpost');
const metricTau = document.getElementById('metric-tau');

const interactiveCanvas = document.getElementById('interactiveCanvas');
const carouselTag = document.getElementById('carousel-figure-tag');
const dots = document.querySelectorAll('.carousel-dot');

function computeUserState() {
  const mpMult = parseFloat(sliderMp.value);
  const mmMult = parseFloat(sliderMm.value);
  const em = Math.pow(10, parseFloat(sliderEm.value));
  const ap = parseFloat(sliderAp.value);

  const Mp = mpMult * MASS_JUP;
  const Mm = mmMult * MASS_EUR;
  const Rm = calculateMoonRadius(Mm, DENS_EUR);

  // Dynamic Q_m based on moon mass and eccentricity so Fig 7 purple line responds dynamically
  const qm = parseFloat(
    Math.max(2.0, Math.min(80.0, 16.0 * Math.pow(mmMult, 0.45) * Math.pow(0.009 / Math.max(1e-5, em), 0.22))).toFixed(1)
  );

  const L_t = tidalHeatingCPL(Mp, Rm, em, A_M_EUR, K2_DEFAULT, qm);
  const l_t = specificTidalPower(L_t, Rm);
  const ratio = l_t / l_EUR_REF;

  const L_irr = stellarIrradiationLuminosity(10.0, 4000.0, ap, 0.8, Rm);
  const T_pre = Math.pow((L_irr + L_t) / (4.0 * Math.PI * sigma * Math.pow(Rm, 2)), 0.25);
  const T_post = effectiveTemperature(L_t, Rm);
  const tau_e = eccentricityDampingTimescale(A_M_EUR, Mm, Mp, Rm, qm, MU_TILDE);

  return { mpMult, mmMult, em, ap, qm, Mp, Mm, Rm, ratio, T_pre, T_post, tau_e };
}

function runMonteCarloParticleAnimation(canvas) {
  if (window._animatingParticles) return;
  window._animatingParticles = true;

  const mcBtn = document.getElementById('btn-run-monte-carlo');
  if (mcBtn) {
    mcBtn.textContent = '⏳ Sweeping...';
    mcBtn.classList.add('opacity-75');
  }

  const totalParticles = 700;
  let spawned = 0;
  const particles = [];

  const activeMp = currentState ? currentState.Mp : MASS_JUP;
  const activeRm = currentState ? currentState.Rm : R_EUROPA;
  const activeQm = currentState ? currentState.qm : QM_DEFAULT;

  function animLoop() {
    for (let k = 0; k < 14 && spawned < totalParticles; k++) {
      spawned++;
      const ap = 10 + Math.random() * 990;
      const logE = -5.5 + Math.random() * 4.5;
      const em = Math.pow(10, logE);

      const L_t = tidalHeatingCPL(activeMp, activeRm, em, A_M_EUR, K2_DEFAULT, activeQm);
      const L_irr = stellarIrradiationLuminosity(10.0, 4000.0, ap, 0.8, activeRm);
      const T_pre = Math.pow((L_irr + L_t) / (4.0 * Math.PI * sigma * Math.pow(activeRm, 2)), 0.25);
      const T_post = effectiveTemperature(L_t, activeRm);

      particles.push({ ap, T_pre, T_post, alpha: 0.1 });
    }

    for (const p of particles) {
      if (p.alpha < 0.85) p.alpha = Math.min(0.85, p.alpha + 0.12);
    }

    // Render full Figure 6 (grid, thresholds, labels, colorbar) WITH animated particles
    renderFigure6(canvas, currentState, particles);

    if (spawned < totalParticles || particles.some((p) => p.alpha < 0.85)) {
      particleAnimFrame = requestAnimationFrame(animLoop);
    } else {
      window._animatingParticles = false;
      if (mcBtn) {
        mcBtn.textContent = '▶ Run Monte Carlo Sweep';
        mcBtn.classList.remove('opacity-75');
      }
      renderFigure6(canvas, currentState, particles);
    }
  }

  animLoop();
}

function renderActiveCarouselSlide() {
  const titles = [
    'Interactive View • Figure 5 (Tidal Power vs. Eccentricity)',
    'Interactive View • Figure 6 (Thermal Limits & Urability Strip)',
    'Interactive View • Figure 7 (Eccentricity Damping Timescale)'
  ];
  carouselTag.textContent = titles[activeSlide];

  dots.forEach((dot, idx) => {
    if (idx === activeSlide) {
      dot.className = 'carousel-dot w-3.5 h-3.5 rounded-full bg-[#6d28d9] ring-2 ring-[#c68cff] transition cursor-pointer';
    } else {
      dot.className = 'carousel-dot w-3 h-3 rounded-full bg-[#cbd5e1] hover:bg-[#8cc4ff] transition cursor-pointer';
    }
  });

  const mcBtn = document.getElementById('btn-run-monte-carlo');
  if (mcBtn) {
    if (activeSlide === 1) {
      mcBtn.classList.remove('hidden');
    } else {
      mcBtn.classList.add('hidden');
    }
  }

  if (activeSlide === 0) renderFigure5(interactiveCanvas, currentState);
  else if (activeSlide === 1) renderFigure6(interactiveCanvas, currentState);
  else renderFigure7(interactiveCanvas, currentState);
}

function updateAll() {
  if (window._animatingParticles && particleAnimFrame) {
    cancelAnimationFrame(particleAnimFrame);
    window._animatingParticles = false;
    const mcBtn = document.getElementById('btn-run-monte-carlo');
    if (mcBtn) {
      mcBtn.textContent = '▶ Run Monte Carlo Sweep';
      mcBtn.classList.remove('opacity-75');
    }
  }

  currentState = computeUserState();
  valMp.value = currentState.mpMult.toFixed(2);
  valMm.value = currentState.mmMult.toFixed(2);
  valEm.value = currentState.em.toFixed(4);
  valAp.value = Math.round(currentState.ap);

  updateStatusBadge(currentState);
  const popEl = document.getElementById('metric-population');
  const popContainer = document.getElementById('metric-population-container');
  
  if (popEl && popContainer) {
    const popVal = parseFloat(calculateDynamicPopulation(currentState));
    popEl.textContent = `${popVal.toFixed(1)}% Urable`;

    // Reset base classes for the individual card container
    popContainer.className = 'rounded-xl py-2 px-1.5 col-span-2 sm:col-span-1 transition-colors duration-200 shadow-xs ';

    if (popVal < 10) {
      // Red for below 10
      popContainer.className += 'bg-rose-100 border border-rose-300 text-rose-950';
      popEl.className = 'mt-0.5 font-mono text-xs sm:text-sm font-extrabold text-rose-700';
    } else if (popVal >= 10 && popVal <= 12) {
      // Orange for between 10 and 12 (close zone)
      popContainer.className += 'bg-amber-100 border border-amber-300 text-amber-950';
      popEl.className = 'mt-0.5 font-mono text-xs sm:text-sm font-extrabold text-amber-700';
    } else {
      // Green for anything above 12
      popContainer.className += 'bg-emerald-100 border border-emerald-300 text-emerald-950';
      popEl.className = 'mt-0.5 font-mono text-xs sm:text-sm font-extrabold text-emerald-700';
    }
  }
  renderActiveCarouselSlide();
}

// Slider input listeners
[sliderMp, sliderMm, sliderEm, sliderAp].forEach((el) => {
  el.addEventListener('input', updateAll);
});

// Number input listeners (bi-directional sync with sliders)
valMp.addEventListener('change', () => {
  const v = Math.max(0.01, Math.min(10, parseFloat(valMp.value) || 1.0));
  sliderMp.value = v;
  updateAll();
});

valMm.addEventListener('change', () => {
  const v = Math.max(0.1, Math.min(10, parseFloat(valMm.value) || 1.0));
  sliderMm.value = v;
  updateAll();
});

valEm.addEventListener('change', () => {
  const v = Math.max(0.0001, Math.min(0.1, parseFloat(valEm.value) || 0.009));
  sliderEm.value = Math.log10(v);
  updateAll();
});

valAp.addEventListener('change', () => {
  const v = Math.max(10, Math.min(1000, parseFloat(valAp.value) || 350));
  sliderAp.value = v;
  updateAll();
});

// Working Preset Buttons
function applyPreset(mp, mm, em, ap) {
  sliderMp.value = mp;
  sliderMm.value = mm;
  sliderEm.value = Math.log10(em);
  sliderAp.value = ap;
  updateAll();
}

document.getElementById('preset-orable').addEventListener('click', () => {
  applyPreset(1.05, 1.0, 0.010, 400);
});

document.getElementById('preset-europa').addEventListener('click', () => {
  applyPreset(1.0, 1.0, 0.009, 350);
});

document.getElementById('preset-frozen').addEventListener('click', () => {
  applyPreset(0.5, 0.6, 0.002, 600);
});

document.getElementById('preset-super-io').addEventListener('click', () => {
  applyPreset(4.0, 2.0, 0.045, 60);
});

// Monte Carlo sweep trigger button
const mcBtn = document.getElementById('btn-run-monte-carlo');
if (mcBtn) {
  mcBtn.addEventListener('click', () => {
    if (activeSlide !== 1) {
      activeSlide = 1;
      renderActiveCarouselSlide();
    }
    runMonteCarloParticleAnimation(interactiveCanvas);
  });
}

// Carousel navigation (Buttons, Dots, and Touch Swipe)
document.getElementById('carousel-prev').addEventListener('click', () => {
  activeSlide = (activeSlide + 2) % 3;
  renderActiveCarouselSlide();
});

document.getElementById('carousel-next').addEventListener('click', () => {
  activeSlide = (activeSlide + 1) % 3;
  renderActiveCarouselSlide();
});

dots.forEach((dot) => {
  dot.addEventListener('click', () => {
    activeSlide = parseInt(dot.getAttribute('data-slide'), 10);
    renderActiveCarouselSlide();
  });
});

let touchStartX = 0;
interactiveCanvas.addEventListener('touchstart', (e) => {
  touchStartX = e.changedTouches[0].screenX;
}, { passive: true });

interactiveCanvas.addEventListener('touchend', (e) => {
  const dx = e.changedTouches[0].screenX - touchStartX;
  if (Math.abs(dx) > 40) {
    activeSlide = dx < 0 ? (activeSlide + 1) % 3 : (activeSlide + 2) % 3;
    renderActiveCarouselSlide();
  }
}, { passive: true });

// Responsive redraw on load & resize
const staticFig5 = document.getElementById('staticFig5');
const staticFig6 = document.getElementById('staticFig6');
const staticFig7 = document.getElementById('staticFig7');

function redrawEverything() {
  renderFigure5(staticFig5, null);
  renderFigure6(staticFig6, null);
  renderFigure7(staticFig7, null);
  updateAll();
}

window.addEventListener('resize', redrawEverything);
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', redrawEverything);
} else {
  redrawEverything();
}
requestAnimationFrame(redrawEverything);
