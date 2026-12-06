# Replica-of-Rogue-Exomoon-Urability-Simulator
> *An interactive web-based simulator and Monte Carlo demographic engine for analyzing subsurface ocean habitability on exomoons across extreme astrophysical environments.*

## 🚀 What Does It Do?
Instead of just looking at a single static point, this simulator runs a **400-sample Monte Carlo population check** behind the scenes. When you tweak sliders like semi-major axis, eccentricity, or planetary mass, the app tests randomized orbital variations to calculate the **Viability Rate**—the percentage of the population that successfully maintains a stable, liquid-water-friendly environment without freezing solid or boiling away.

---

## 📊 Key Telemetry & Status Readouts
The UI updates live with a sleek Tailwind-styled telemetry dashboard tracking five core metrics:
* **Tidal Power ($l / l_{\text{Eur}}$):** Measured relative to Europa's baseline tidal dissipation via the constant-phase-lag (CPL) tidal heating model.
* **Pre-Explosion Temperature ($T_{\text{pre}}$):** Combines stellar irradiation and internal tidal heating before any stellar cataclysms.
* **Post-Explosion Temperature ($T_{\text{post}}$):** Evaluates thermal survival post-supernova or during orbital drift.
* **Damping Timescale ($\tau_e$):** Tracks how quickly orbital eccentricity decays due to tidal friction.
* **Viability Rate:** The statistical success percentage from the Monte Carlo demographic engine, color-coded dynamically (Rose for thermal failure, Amber/Purple for boundary regimes, Emerald for optimal urable zones).

---

## 🔬 The Science & Math
* **Tidal Heating:** Uses gravitational flexing equations to simulate internal friction (think of it like bending a metal coat hanger back and forth, but on a planetary scale!).
* **Multi-Variate Thresholds:** Evaluates thermal survival limits ($< 373\text{ K}$ to avoid surface boiling), tidal sweet spots, and billion-year orbital longevity ($\tau_e \ge 4.54\text{ Gyr}$).
* **Smart Edge-Case Handling:** Fully locks dead or frozen rogue planets (near-zero tidal power) to a clean $0.0\%$ viability rate rather than generating false positives.

---

## 🛠️ Tech Stack
Built to be fast, responsive, and completely client-side:
* **HTML5 / Canvas:** For responsive particle animations and Figure 6 simulations.
* **Tailwind CSS:** For clean, modern styling, dynamic card transitions, and responsive grid layouts.
* **Vanilla JavaScript:** Powers the real-time math engine, preset configurations, and Monte Carlo population loops.
