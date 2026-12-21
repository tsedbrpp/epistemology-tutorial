# Epistemology: How Do We Know What We Know?

An interactive, zero-build 16-module philosophy seminar and simulation lab (15 core/mastery chapters + **Bonus Module Ch 16: Attested Horizon Epistemology**) exploring classical, contemporary, intersubjective, global, and agentic epistemology through live HTML5 Canvas models, Predict-Before-Reveal experiments, formal possible-worlds and Bayesian engines, and optional source-grounded AI labs.

## Curriculum Overview (5 Thematic Arcs)

- **Arc I · Classical Analysis & Gettier (Ch 1–4)**
  1. *What Is Knowledge?* — Propositional (*know-that*), Procedural (*know-how*), and Acquaintance
  2. *JTB & Sufficiency* — Classical conditions, fallible support, and Necessity vs. Sufficiency
  3. *Gettier's Challenge* — Worked 8:15 Café X-Ray, 1963 Cases, Stopped Clock vs. Drawer Keys, and **AI Scenario Epistemic Judge**
  4. *Barns & Safety* — No False Lemmas, Goldman's Fake Barn County, Modal Safety vs. Sensitivity, 99.9% Digital Thermometer, and **AI Safety & Repair Stress-Tester**
- **Arc II · Sources, Structure & Skepticism (Ch 5–7)**
  5. *Rationalism vs. Empiricism* — Hume's Swan Induction Pond, **Mystery Pond Hidden-Law & Nelson Goodman's *"Grue"* Lab**, A Priori Deduction, and Kant's Synthesis
  6. *Agrippa's Trilemma* — Interactive Warrant-Flow Propagation (`0%–100%`), Node Defeat Surgery, and **BonJour's Perceptual World Tether** across Foundationalism, Coherentism, Infinitism, and Circularity
  7. *Skepticism & Limits* — Brain-in-a-Vat Dial and **3-Premise Skeptical Closure Argument Surgery** (*Descartes' Cogito*, *G.E. Moore's Modus Tollens*, *Nozick Sensitivity / Denying Closure*, and *Fallibilist Safety*)
- **Arc III · Scientific & Formal Epistemology (Ch 8–10)**
  8. *Bayesian Updating* — 2% Base-Rate Intuition Challenge, **`10×10` Natural-Frequency Icon Grid + Positive-Alarm Isolation** (Gigerenzer & Hoffrage), Multi-Agent Convergence, and **AI Claim → Bayes Visualizer**
  9. *Popper & Kuhn* — **Interactive Prediction Tolerance (`±Δ`) Gate, Live Popperian Empirical Content Meter, Rival `0.87"` Refutation Test**, Ad Hoc Immunization Dodge, Kuhn's Paradigm Shifts, and **AI Popper Falsifiability Auditor**
  10. *Epistemic Logic* — Interactive 4-World Kripke Graph (`S5` vs. `KD45`), Dynamic Public Announcements `[!p]`, and Mutual (`Eₐ,ᵦp`) vs. Common (`Cₐ,ᵦp`) Knowledge Puzzle
- **Arc IV · Contemporary & Global Debates (Ch 11–14)**
  11. *Social & Testimony* — Reid vs. Hume, **Continuous Outsider Trust & Witness Credibility Sliders + Live Community Truth Convergence (%)** unifying C. Thi Nguyen's Echo Chambers and Miranda Fricker's Testimonial Injustice, plus **AI Testimony & Echo-Chamber Auditor**
  12. *AI & Algorithms* — Black-Box Opacity vs. Process Reliabilism, Symbol Grounding, Model Collapse, and **Live Dual AI Grounding Experiment** (*Raw Parametric Weights vs. Corpus-Grounded RAG + Deterministic Citation Verifier* with 2-Column Side-by-Side Comparison Sheet)
  13. *The Other & Intersubjectivity* — Interactive reconciliation of **Deleuze's *Other-Structure*** (*Tournier's Island* toggle), **Heidegger's *Mitsein***, **Sartre's *The Look* vs. Levinas's *Face*** (*Partial Opacity* `P < 1`), **Hegel's *Anerkennung* vs. Master–Servant** (*Coercion* slider + `[!Recip]` Common Knowledge), **DeLanda's *Relations of Exteriority* vs. Hegelian *Totality*** (*Detachable Agent* + *Territorialization* slider), Predict-Before-Reveal challenge, and **AI Intersubjectivity Lens**
  14. *Value, Stakes, Paradoxes & Global Pramāṇa* — **Meno's Value & Zagzebski's Swamping Problem**, **DeRose's Bank Cases** (*Invariantism / Contextualism / Pragmatic Encroachment* live threshold slider), **Lottery & Preface Paradoxes** (*Williamson's Knowledge-First `E = K`* triad), and **Classical Indian *Pramāṇa* Theory** (*Nyāya 4 vs. Buddhist 2 sources* & *Svataḥ vs. Parataḥ* warrant)
- **Capstone · Mastery Lab (Ch 15)**
  15. *Mastery Lab* — Six Footbridge Diagnostic Cases (A–F), **Infinite AI Transfer Case Generator**, 18-Question Scenario Diagnostic with `50%–100%` Credence Calibration, **AI Epistemic Calibration & Mastery Debrief**, **14-Module Footbridge Continuity Lens**, **Print Study Sheet**, and 87-Term Concept Inspector Guide
- **Bonus · Agentic Synthesis (Ch 16)**
  16. *Attested Horizon Epistemology (`AHE`)* — Interactive 5-clause epistemic harness forged from live simulation anomalies: **Cross-Channel Coherence (`E_coh`)**, **Rigid World-Indexing (`I_rigid`)**, **Differential-Resistance Tether (`T_env`, `mockCtx` vat vs. real pushback)**, **Stratified Tuple-Bound Attestation (`A_host`)**, and **Graceful Boundary Refusal (`R_grace`, `HTTP 413` vs. `ECONNRESET`)**, with live weakest-link credence cap and stakes threshold slider

## Seminar UI & Classroom Features

- **Daylight Seminar Paper & Dark Lab Themes (`L` key / `☀ / ☾` button)**: Live CSS + HTML5 Canvas palette switching for bright lecture halls, projectors, or dark study setups.
- **Wide Stage Mode (`W` key / `Wide Stage ⤢`)**: Expands canvas dimensions and switches to a `9:3` wide stage layout for spatial models.
- **Sandbox-Synchronized Narrative Lens**: Manipulating any canvas element or lab control automatically aligns the narrative caption and concept pills with the active sub-simulation.
- **Keyboard Shortcuts (`?` key)**: Press `?` anytime to view live seminar shortcuts (`Space`, `←/→`, `[/]`, `L`, `W`, `Esc`).
- **Sources & Further Reading (`Options → Sources & Reading` & Ch 15)**: Browse the live corpus of 41 verified primary sources served from `GET /api/bibliography` alongside curated open-access **SEP** and **IEP** encyclopedia entries.
- **Progress Backup & Printable Study Sheet**: Export/import saved progress and theme preferences as JSON from `Options`, and print a clean black-on-white Mastery Lab handout via **Print Study Sheet** (`@media print`).

## Quick Start

Requires **Node.js 20+**. The server uses only built-in modules. The acceptance suite also uses Playwright and Chromium.

```bash
# 1. Optional: configure Grok and/or Gemini API keys for live AI labs
# macOS / Linux / Git Bash:
cp .env.example .env
# Windows PowerShell:
Copy-Item .env.example .env

# 2. Start the server (defaults to http://127.0.0.1:5177)
npm start

# 3. In a second terminal, install test dependencies and run acceptance checks
npm ci
npx playwright install chromium
npm test
```

Open **http://localhost:5177/** in your browser.

> **Offline-First & Styling Notes:** All 15 interactive chapters, canvas simulations, Kripke and Bayesian evaluators, Predict-Before-Reveal challenges, Footbridge diagnostics, and the 18-question quiz run 100% locally without any API keys. Styling uses the Tailwind Play CDN (`https://cdn.tailwindcss.com`) for zero-build simplicity alongside inline fallback CSS so core layout, theme tokens, and hidden modals still work when offline. Configuring `GROK_API_KEY` and/or `GEMINI_API_KEY` in `.env` unlocks the server-proxied **Ask AI ✦ (Clarify / Socratic Gadfly)** tutor and embedded AI labs (grounded in 41 verified primary sources) with automatic Grok ↔ Gemini failover. Licensed under the [MIT License](LICENSE).

## Deep-Link Routing

Every module and step supports shareable URL query parameters:
- `http://localhost:5177/?ch=gettier&step=1`
- `http://localhost:5177/?ch=modal&step=4`
- `http://localhost:5177/?ch=quiz`


## Verification and scope

Use `CHROMIUM_PATH` for a compatible local Chromium executable. The default browser run blocks external resources and tests the offline styles. For a second run with the utility classes compiled locally, supply a stylesheet path in `TUTORIAL_CSS`. For example, using Tailwind 3 on a POSIX shell:

```sh
printf '@tailwind base; @tailwind components; @tailwind utilities;' > test-results/base.css
npx --yes tailwindcss@3.4.17 -i test-results/base.css --content ./index.html -o test-results/stage.css --minify
TUTORIAL_CSS=test-results/stage.css npm test
```

Each run replaces three files in `test-results/`. Check `checks.json` for a PASS before using `layout.json` and `snapshots.json`. Browser startup failures fail the suite. Only synthetic records are used. Chapter 15 uses DOM controls and an intercepted request, so no live tutor call or student data is needed.

Chromium exercises the 60 guided canvas steps and additional variants in four viewport profiles. The tests observe native text ink bounds and the actual node paths. Draw new semantic nodes with `nodeArc` or `nodeRect`. A caption inside its own node is allowed. Decorative effects and intentionally intersecting Venn regions are excluded. Negative controls deliberately introduce overlap and clipping. These checks cover sampled frames and fonts. They cannot establish readability or learning outcomes.

Chapter 13 computes recognition feedback only after a valid prediction. Chapter 15 separates attempts, first-try hits, and assisted answers. Model prose is interpretive. The displayed scores come from the same snapshot used for the request, and outdated responses are discarded.

The grounding endpoint checks complete citation records within the source collection. A matched record establishes bibliographic identity only. The verifier does not establish whether prose accurately represents a work. Missing or inconsistent tuples return `OUTSIDE_VERIFIED_CORPUS`. AI request bodies over 32 KiB return HTTP 413 with `PAYLOAD_TOO_LARGE`.
