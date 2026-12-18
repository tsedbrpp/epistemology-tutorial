# Epistemology: How Do We Know What We Know?

An interactive, zero-build 13-module philosophy seminar and simulation lab exploring classical and contemporary epistemology through live HTML5 Canvas models, Predict-Before-Reveal experiments, formal possible-worlds and Bayesian engines, and optional source-grounded AI labs.

## Curriculum Overview (5 Thematic Arcs)

- **Arc I · Classical Analysis & Gettier (Ch 1–4)**
  1. *What Is Knowledge?* — Propositional (*know-that*), Procedural (*know-how*), and Acquaintance
  2. *JTB & Sufficiency* — Classical conditions, fallible support, and Necessity vs. Sufficiency
  3. *Gettier's Challenge* — Worked 8:15 Café X-Ray, 1963 Cases, Stopped Clock vs. Drawer Keys, and **AI Scenario Epistemic Judge**
  4. *Barns & Safety* — No False Lemmas, Goldman's Fake Barn County, Modal Safety vs. Sensitivity, 99.9% Digital Thermometer, and **AI Safety & Repair Stress-Tester**
- **Arc II · Sources, Structure & Skepticism (Ch 5–7)**
  5. *Rationalism vs. Empiricism* — Hume's Swan Induction Pond, A Priori Deduction, and Kant's Synthesis
  6. *Agrippa's Trilemma* — Foundationalism, Coherentist Web of Belief (Quine), Infinitism, and Circularity
  7. *Skepticism & Limits* — Brain-in-a-Vat Dial, Descartes' *Cogito*, G.E. Moore's *Two Hands*, and Fallibilism
- **Arc III · Scientific & Formal Epistemology (Ch 8–10)**
  8. *Bayesian Updating* — 2% Base-Rate Intuition Challenge, Multi-Agent Convergence, and **AI Claim → Bayes Visualizer**
  9. *Popper & Kuhn* — Severe Falsifiability Gate, Ad Hoc Immunization Dodge, Kuhn's Paradigm Shifts, and **AI Popper Falsifiability Auditor**
  10. *Epistemic Logic* — Interactive 4-World Kripke Graph (`S5` vs. `KD45`), Dynamic Public Announcements `[!p]`, and Mutual (`E_{a,b}p`) vs. Common (`C_{a,b}p`) Knowledge Puzzle
- **Arc IV · Social & AI Epistemology (Ch 11–12)**
  11. *Social & Testimony* — Reid vs. Hume, C. Thi Nguyen's Echo Chambers vs. Bubbles, Miranda Fricker's Testimonial Injustice, and **AI Testimony & Echo-Chamber Auditor**
  12. *AI & Algorithms* — Black-Box Opacity vs. Process Reliabilism, Symbol Grounding, Model Collapse, and **Live Dual AI Grounding Experiment** (*Raw Parametric Weights vs. Corpus-Grounded RAG + Deterministic Citation Verifier*)
- **Capstone · Mastery Lab (Ch 13)**
  13. *Mastery Lab* — Four Footbridge Diagnostic Cases, **Infinite AI Transfer Case Generator**, 14-Question Scenario Diagnostic with `50%–100%` Credence Calibration, **AI Epistemic Calibration & Mastery Debrief**, and 64-Term Concept Inspector Guide

## Quick Start

Requires **Node.js 20+** (zero npm packages required).

```bash
# 1. Optional: configure Grok and/or Gemini API keys for live AI labs
cp .env.example .env

# 2. Start the server (defaults to http://localhost:5177)
npm start
```

Open **http://localhost:5177/** in your browser.

> **Offline-First Guarantee:** All 13 interactive chapters, canvas simulations, Kripke and Bayesian evaluators, Predict-Before-Reveal challenges, Footbridge diagnostics, and the 14-question quiz run 100% locally without any API keys. Configuring `GROK_API_KEY` and/or `GEMINI_API_KEY` in `.env` unlocks the server-proxied **Ask AI ✦ (Clarify / Socratic Gadfly)** tutor and embedded AI labs with automatic Grok ↔ Gemini failover.

## Deep-Link Routing

Every module and step supports shareable URL query parameters:
- `http://localhost:5177/?ch=gettier&step=1`
- `http://localhost:5177/?ch=modal&step=4`
- `http://localhost:5177/?ch=quiz`
