import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const serverSrc = fs.readFileSync(path.join(root, 'server.mjs'), 'utf8');

// 1. Server syntax check
execFileSync(process.execPath, ['--check', path.join(root, 'server.mjs')], { stdio: 'inherit' });

// 2. Public-repo security & hygiene audit
for (const fname of ['index.html', 'server.mjs', 'package.json', 'README.md', '.env.example', '.gitignore']) {
  const content = fs.readFileSync(path.join(root, fname), 'utf8');
  assert(!/xai-[A-Za-z0-9]{12,}/.test(content), `Secret xai key pattern leaked in ${fname}`);
  assert(!/AIza[0-9A-Za-z_-]{20,}/.test(content), `Secret AIza key pattern leaked in ${fname}`);
  assert(!/gstatic\.com\/_/i.test(content), `Internal gstatic dev URL in ${fname}`);
  assert(!/Users[\\/]+mount/i.test(content), `Local machine path leaked in ${fname}`);
}
assert(!/role="menu"/.test(html), 'Invalid role="menu" found on #headerOptionsMenu');
assert(/#stageView\s*\{/.test(html) && /\.hidden\s*\{\s*display:\s*none/i.test(html), 'Offline fallback CSS missing');

// 3. Server bibliography & task coverage
const bibMatches = serverSrc.match(/id:\s*'SRC-[A-Z0-9-]+'/g) || [];
assert.equal(bibMatches.length, 34, `Expected 34 verified bibliography sources, got ${bibMatches.length}`);
for (const reqTask of ['socratic', 'judge_case', 'bayes_translate', 'demarcate_claim', 'social_audit', 'other_audit', 'grounding_compare', 'generate_case', 'quiz_debrief']) {
  assert(serverSrc.includes(`task === '${reqTask}'`), `Missing server AI task: ${reqTask}`);
}

// 4. Inline script VM execution with mock DOM & Canvas
const scriptBlocks = [...html.matchAll(/<script>([\s\S]*?)<\/script>/gi)];
assert(scriptBlocks.length >= 1, 'No inline script found in index.html');
const appJs = scriptBlocks[scriptBlocks.length - 1][1];
const instrumentedJs = appJs.replace(
  /requestAnimationFrame\(frame\);\s*$/,
  `globalThis.__TEST__ = {
    STORAGE_KEY, UI_PREFS_KEY,
    state, chapters, CONCEPTS, STEP_CONCEPT_MAP, CONTINUITY_FOOTBRIDGE_THREAD,
    bridgePracticeData, bridgePracticeMeta, quizData, quizPracticeMeta, glossaryItems,
    CORE_TRACK_INDICES, CURRICULUM_ARCS, CHAPTERS_WITH_EMBEDDED_AI, palette,
    selectChapter, setBeat, renderControls, applyTheme, applyWideStageUI,
    savePersistedState, loadPersistedState, saveUiPrefs, loadUiPrefs,
    getSandboxNarrative, computeAgrippaWarrant, computeOtherRecognitionMetrics,
    computeOtherAssemblageMetrics, computeBankStakesMetrics, pointInZone, drawBadge, frame,
    getHitTargets: () => hitTargets,
    getGraphNodes: () => graphNodes,
    setCanvasDims: (w, h) => { cw = w; ch = h; }
  };`
);
new vm.Script(instrumentedJs, { filename: 'index.html' });

class MockClassList {
  constructor(initial = []) { this.set = new Set(initial.filter(Boolean)); }
  add(...cls) { cls.forEach(c => this.set.add(c)); }
  remove(...cls) { cls.forEach(c => this.set.delete(c)); }
  toggle(c, force) {
    const on = force !== undefined ? Boolean(force) : !this.set.has(c);
    if (on) this.set.add(c); else this.set.delete(c);
    return on;
  }
  contains(c) { return this.set.has(c); }
}

const elementsById = new Map();
function makeEl(tag = 'div', id = '') {
  const listeners = {};
  const attrs = {};
  const el = {
    id, tagName: tag.toUpperCase(), className: '',
    classList: new MockClassList(id.includes('Modal') || id === 'headerOptionsMenu' || id === 'canvasConceptCard' || id === 'hoverTooltip' ? ['hidden'] : []),
    style: {}, dataset: {}, children: [], parentElement: null, offsetParent: {},
    scrollTop: 0, scrollHeight: 200, scrollLeft: 0, clientWidth: 760, clientHeight: 380,
    value: '', checked: false, disabled: false, _innerHTML: '', _textContent: '',
    get innerHTML() { return this._innerHTML; },
    set innerHTML(v) {
      this._innerHTML = String(v);
      this.children = [];
      const tagRe = /<(button|input|textarea|div|span|p)\b([^>]*)>/gi;
      let m;
      while ((m = tagRe.exec(this._innerHTML)) !== null) {
        const childTag = m[1];
        const attrChunk = m[2];
        const idM = attrChunk.match(/\bid="([^"]+)"/);
        const clsM = attrChunk.match(/\bclass="([^"]+)"/);
        const valM = attrChunk.match(/\bvalue="([^"]*)"/);
        const dpM = attrChunk.match(/\bdata-([a-z0-9-]+)="([^"]*)"/i);
        const child = makeEl(childTag, idM ? idM[1] : '');
        if (clsM) { child.className = clsM[1]; child.classList = new MockClassList(clsM[1].split(/\s+/)); }
        if (valM) child.value = valM[1];
        if (dpM) child.setAttribute(`data-${dpM[1]}`, dpM[2]);
        child.parentElement = this;
        this.children.push(child);
        if (idM) elementsById.set(idM[1], child);
      }
    },
    get textContent() { return this._textContent; },
    set textContent(v) { this._textContent = String(v); },
    setAttribute(k, v) { attrs[k] = String(v); },
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(attrs, k) ? attrs[k] : null; },
    appendChild(child) { child.parentElement = this; this.children.push(child); if (child.id) elementsById.set(child.id, child); return child; },
    contains(other) { let cur = other; while (cur) { if (cur === this) return true; cur = cur.parentElement; } return false; },
    closest() { return null; },
    focus() { mockDoc.activeElement = this; },
    scrollIntoView() {},
    addEventListener(type, fn) { if (!listeners[type]) listeners[type] = []; listeners[type].push(fn); },
    dispatchEvent(evt) { (listeners[evt.type] || []).forEach(fn => fn(evt)); },
    click() { this.dispatchEvent({ type: 'click', target: this, preventDefault() {}, stopPropagation() {} }); },
    getBoundingClientRect() { return { left: 0, top: 0, width: this._rectW || 760, height: this._rectH || 380 }; },
    querySelectorAll(sel) {
      const results = [];
      const visit = (node) => { for (const ch of node.children) { if (matchesSel(ch, sel)) results.push(ch); visit(ch); } };
      visit(this);
      return results;
    },
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  };
  if (tag.toLowerCase() === 'canvas') { el.width = 760; el.height = 380; el.getContext = () => mockCtx; }
  return el;
}

function matchesSel(node, sel) {
  if (sel.startsWith('#')) return node.id === sel.slice(1);
  if (sel.startsWith('.')) return (node.className || '').split(/\s+/).includes(sel.slice(1));
  if (sel.startsWith('[data-')) return node.getAttribute(sel.slice(1, -1).split('=')[0]) !== null;
  if (sel.includes(',')) return sel.split(',').some(s => matchesSel(node, s.trim()));
  return node.tagName.toLowerCase() === sel.toLowerCase();
}

const mockCtx = {
  font: '12px sans-serif', fillStyle: '#000', strokeStyle: '#000',
  lineWidth: 1, lineCap: 'butt', textAlign: 'left', textBaseline: 'alphabetic',
  setTransform() {}, clearRect() {}, fillRect() {}, strokeRect() {},
  beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, arc() {}, arcTo() {},
  ellipse() {}, quadraticCurveTo() {}, bezierCurveTo() {}, fill() {}, stroke() {},
  setLineDash() {}, save() {}, restore() {}, fillText() {},
  measureText(txt) { return { width: String(txt).length * 6.4 }; },
  getImageData() { return { data: [100, 120, 220, 255] }; },
  createLinearGradient() { return { addColorStop() {} }; },
  createRadialGradient() { return { addColorStop() {} }; }
};

for (const m of html.matchAll(/\bid="([^"]+)"/g)) {
  const id = m[1];
  if (!elementsById.has(id)) elementsById.set(id, makeEl(id === 'stageCanvas' ? 'canvas' : 'div', id));
}

const storageMap = new Map();
const mockStorage = {
  getItem: (k) => (storageMap.has(k) ? storageMap.get(k) : null),
  setItem: (k, v) => storageMap.set(k, String(v)),
  removeItem: (k) => storageMap.delete(k)
};
const docEl = makeEl('html', 'rootHtml');
const computedDark = { '--background': '#0b0e14', '--foreground': '#e6edf3', '--content': '#111620', '--card': '#161c28', '--card-border': '#263042', '--border': '#303c52', '--primary': '#6366f1', '--muted-foreground': '#94a3b8', '--success': '#10b981', '--warning': '#f59e0b', '--error': '#ef4444', '--chart-1': '#60a5fa', '--chart-2': '#34d399', '--chart-3': '#fbbf24', '--chart-4': '#a78bfa', '--chart-5': '#f472b6', '--chart-6': '#38bdf8' };
const computedLight = { '--background': '#f8fafc', '--foreground': '#0f172a', '--content': '#f1f5f9', '--card': '#ffffff', '--card-border': '#cbd5e1', '--border': '#94a3b8', '--primary': '#4f46e5', '--muted-foreground': '#475569', '--success': '#059669', '--warning': '#d97706', '--error': '#dc2626', '--chart-1': '#2563eb', '--chart-2': '#059669', '--chart-3': '#d97706', '--chart-4': '#7c3aed', '--chart-5': '#db2777', '--chart-6': '#0284c7' };

const mockDoc = {
  documentElement: docEl, body: makeEl('body', 'body'), activeElement: makeEl('button', 'initialFocus'),
  getElementById(id) { if (!elementsById.has(id)) elementsById.set(id, makeEl('div', id)); return elementsById.get(id); },
  createElement(tag) { return makeEl(tag); }, querySelectorAll() { return []; }, addEventListener() {}, execCommand() { return true; }
};

const sandbox = {
  console, Math, Number, String, Boolean, Array, Object, Set, Map, JSON, RegExp, Date, Error, Promise,
  URLSearchParams, setTimeout: () => 1, clearTimeout: () => {}, requestAnimationFrame: () => 1,
  ResizeObserver: class { observe() {} disconnect() {} },
  MutationObserver: class { observe() {} disconnect() {} },
  performance: { now: () => 1000 },
  fetch: async () => ({ ok: false, status: 503, json: async () => ({ ok: false }) }),
  getComputedStyle: () => ({ getPropertyValue: (p) => (docEl.classList.contains('light') ? computedLight[p] : computedDark[p]) || '#888888' }),
  document: mockDoc, navigator: { clipboard: { writeText: async () => {} } }, localStorage: mockStorage
};
sandbox.window = {
  ...sandbox, document: mockDoc, localStorage: mockStorage,
  devicePixelRatio: 1, innerWidth: 1280, innerHeight: 800,
  location: { search: '', hash: '', pathname: '/', href: 'http://localhost:5177/' },
  history: { pushState() {}, replaceState() {} }, addEventListener() {}, getComputedStyle: sandbox.getComputedStyle
};
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(instrumentedJs, sandbox);

const T = sandbox.__TEST__;

// Structural assertions
assert.equal(T.chapters.length, 15);
assert.equal(T.chapters[12].id, 'the-other');
assert.equal(T.chapters[13].id, 'value-stakes-pramana');
assert.equal(T.chapters[14].isQuiz, true);
assert.equal(Object.keys(T.CONCEPTS).length, 82);
assert.equal(T.bridgePracticeData.length, 6);
assert.equal(T.bridgePracticeMeta.length, 6);
assert.equal(T.quizData.length, 18);
assert.equal(T.quizPracticeMeta.length, 18);
assert.equal(T.CONTINUITY_FOOTBRIDGE_THREAD.length, 14);
assert.equal(T.glossaryItems.length, 15);
assert(T.CHAPTERS_WITH_EMBEDDED_AI.has(12), 'Ch 13 must be registered in CHAPTERS_WITH_EMBEDDED_AI');
assert.equal(T.CORE_TRACK_INDICES[T.CORE_TRACK_INDICES.length - 1], 14);

// Rectangular pill hitbox & baseline reset
mockCtx.textBaseline = 'alphabetic';
T.setCanvasDims(560, 312);
T.drawBadge(280, 20, 'Wide Top Banner Pill Test', T.palette.primary, 0.2, 'epistemology');
assert.equal(mockCtx.textBaseline, 'alphabetic');
const badgeHit = T.getHitTargets()[T.getHitTargets().length - 1];
assert.equal(T.pointInZone(280, 20, badgeHit), true);
assert.equal(T.pointInZone(280, 65, badgeHit), false);

// Coherentism 1-node defeat & BonJour 15% cap
const stageCanvas = elementsById.get('stageCanvas');
stageCanvas._rectW = 560; stageCanvas._rectH = 312;
const conceptModal = elementsById.get('conceptModal');
conceptModal.classList.add('hidden');
T.selectChapter(5, 1);
T.setCanvasDims(560, 312);
let ts = 2000;
for (let f = 1; f <= 12; f++) { ts += 40; T.frame(ts); }
const webB1 = T.getGraphNodes()[1];
stageCanvas.dispatchEvent({ type: 'click', clientX: webB1.x, clientY: webB1.y });
assert.equal(conceptModal.classList.contains('hidden'), true);
assert.equal(T.state.defeatedNodes.has(1), true);
const coh1 = T.computeAgrippaWarrant().primaryScore;
assert(coh1 >= 84 && coh1 <= 90, `Expected Coherentism 1-node defeat ~86%, got ${coh1}%`);
T.state.defeatedNodes = new Set();
T.state.coherentismWorldTether = false;
assert.equal(T.computeAgrippaWarrant().primaryScore, 15);
T.state.coherentismWorldTether = true;

// Ch 13 Recognition & Assemblage zero-lag sync + UI prefs persistence
T.selectChapter(12, 2);
assert.equal(T.computeOtherRecognitionMetrics().isMasterServant, true);
elementsById.get('otherCoercionSlider').dispatchEvent({ type: 'input', target: { value: '10' } });
assert(elementsById.get('beatHeading').textContent.includes('10%'));
T.state.otherMutualSignal = true;
assert.equal(T.computeOtherRecognitionMetrics().isCommonKnowledge, true);

T.selectChapter(12, 3);
elementsById.get('otherTerrSlider').dispatchEvent({ type: 'input', target: { value: '88' } });
assert(elementsById.get('beatHeading').textContent.includes('88%'));
assert.equal(T.computeOtherAssemblageMetrics().isOverTerr, true);

T.applyTheme('light');
T.applyWideStageUI(true);
T.saveUiPrefs();
T.savePersistedState();
const savedProg = JSON.parse(mockStorage.getItem(T.STORAGE_KEY));
savedProg.theme = 'dark';
mockStorage.setItem(T.STORAGE_KEY, JSON.stringify(savedProg));
T.loadPersistedState();
T.loadUiPrefs();
assert.equal(T.state.theme, 'light');
assert.equal(T.state.wideStage, true);
assert.equal(elementsById.get('asideTabLabBtn').textContent, 'Lab');

// Anti-spoiler checks
T.state.predictions.ch3Cafe = null;
T.state.gettierXray = false;
T.state.gettierCase = 'cafe';
T.state.cafeBasis = 'calendar';
assert(!/Outdated|Leon/i.test(T.getSandboxNarrative(2).text));

T.state.predictions.ch4Thermo = null;
T.state.repairMode = 'thermometer';
T.state.roomTemp = 20;
T.state.backupThermometer = false;
assert(!/frozen|stuck/i.test(T.getSandboxNarrative(3).text));

// Ch 14 Bank Cases zero-lag stakes threshold flip
T.selectChapter(13, 1);
assert.equal(T.computeBankStakesMetrics().knowsHolds, true);
elementsById.get('vspStakesSlider').dispatchEvent({ type: 'input', target: { value: '90' } });
assert(elementsById.get('beatHeading').textContent.includes('90%'));
assert.equal(T.computeBankStakesMetrics().knowsHolds, false);
T.state.vspStakesTheory = 'invariantism';
assert.equal(T.computeBankStakesMetrics().knowsHolds, true);

// Full 15-chapter x 4-step x Dark/Light x 560x312 & 880x440 render sweep
for (const theme of ['dark', 'light']) {
  T.applyTheme(theme);
  for (const [w, h] of [[560, 312], [880, 440]]) {
    T.setCanvasDims(w, h);
    for (let c = 0; c < T.chapters.length; c++) {
      T.selectChapter(c, 0);
      const beats = T.chapters[c].beats || [];
      for (let b = 0; b < beats.length; b++) {
        T.setBeat(b, true);
        ts += 25;
        T.frame(ts);
      }
    }
    T.selectChapter(12, 0); T.state.otherStructureCollapsed = true; ts += 25; T.frame(ts);
    T.selectChapter(12, 1); T.state.otherEncounterLens = 'levinas'; ts += 25; T.frame(ts);
    T.selectChapter(12, 3); T.state.otherTopology = 'interior'; T.state.otherDetachedAgent = true; ts += 25; T.frame(ts);
    T.selectChapter(13, 2); T.state.vspParadoxKind = 'preface'; T.state.vspParadoxDrop = 'probability'; ts += 25; T.frame(ts);
    T.selectChapter(13, 3); T.state.vspPramanaSchool = 'buddhist'; T.state.vspWarrantView = 'svatah'; ts += 25; T.frame(ts);
  }
}

console.log('TEST_SUITE_OK: 15 modules, 82 concepts, 6 Footbridge cases, 18 quiz items, 34 bibliography sources, security clean.');
