import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import http from 'node:http';
import { createEpistemologyServer, VERIFIED_BIBLIOGRAPHY, verifyCitationsAgainstCorpus } from '../server.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const evidenceDir = path.join(root, 'test-results');
fs.mkdirSync(evidenceDir, {recursive:true});
const report = {status:'CHECKS_INCOMPLETE',hostVerified:{},notes:['Synthetic exercise. No live AI requests or human learning outcomes measured.']};
// A killed run must not leave the last successful gate in place.
fs.writeFileSync(path.join(evidenceDir,'checks.json'),JSON.stringify(report)+'\n');
let phase = 'state';
process.on('exit',code=>{
  if (code || report.status!=='PASS') {
    report.status='CHECKS_INCOMPLETE';
    report.failedPhase=phase;
    process.exitCode=1;
  }
  const {browser,snapshots,...summary}=report;
  const write=(name,data)=>fs.writeFileSync(path.join(evidenceDir,name+'.json'),JSON.stringify(data,null,0)+'\n');
  write('layout',browser || {status:'NOT_MEASURED'});
  write('snapshots',snapshots || {status:'NOT_MEASURED'});
  write('checks',summary);
});
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const serverSrc = fs.readFileSync(path.join(root, 'server.mjs'), 'utf8');

// 1. Server syntax check
execFileSync(process.execPath, ['--check', path.join(root, 'server.mjs')], { stdio: 'inherit' });

// 2. Public-repo security & hygiene audit
const scanFiles = ['index.html', 'server.mjs', 'package.json', 'README.md', '.env.example', '.gitignore', 'LICENSE'];
if (fs.existsSync(path.join(root, 'retrospective-answerability.html'))) {
  scanFiles.push('retrospective-answerability.html');
}
for (const fname of scanFiles) {
  const content = fs.readFileSync(path.join(root, fname), 'utf8');
  assert(!/xai-[A-Za-z0-9]{12,}/.test(content), `Secret xai key pattern leaked in ${fname}`);
  assert(!/AIza[0-9A-Za-z_-]{20,}/.test(content), `Secret AIza key pattern leaked in ${fname}`);
  assert(!/gstatic\.com\/(?:_|antigravity)/i.test(content), `Internal gstatic dev URL in ${fname}`);
  assert(!/Users[\\/]+mount/i.test(content), `Local machine path leaked in ${fname}`);
}
assert(!/role="menu"/.test(html), 'Invalid role="menu" found on #headerOptionsMenu');
assert(/#stageView\s*\{/.test(html) && /\.hidden\s*\{\s*display:\s*none/i.test(html), 'Offline fallback CSS missing');
assert(/@media\s+print\b/.test(html), 'Print study sheet CSS missing');
assert(/id="sourcesModal"/.test(html) && /id="exportProgressBtn"/.test(html) && /id="importProgressBtn"/.test(html), 'Wave C UI controls missing');

// 3. Server bibliography, verifier & task coverage
const bibMatches = serverSrc.match(/id:\s*'SRC-[A-Z0-9-]+'/g) || [];
assert.equal(bibMatches.length, 41, `Expected 41 verified bibliography source literals, got ${bibMatches.length}`);
assert.equal(VERIFIED_BIBLIOGRAPHY.length, 41, `Expected 41 VERIFIED_BIBLIOGRAPHY items, got ${VERIFIED_BIBLIOGRAPHY.length}`);
for (const reqTask of ['socratic', 'judge_case', 'bayes_translate', 'demarcate_claim', 'social_audit', 'other_audit', 'grounding_compare', 'generate_case', 'quiz_debrief']) {
  assert(serverSrc.includes(`task === '${reqTask}'`), `Missing server AI task: ${reqTask}`);
}

// 3b. Citation verifier unit tests
const camelMismatch = verifyCitationsAgainstCorpus('BonJour (1999) and DeLanda (1999) and DeRose (1999) argued this.');
assert(camelMismatch.authorYearMismatches.some(x => x.includes('BonJour')), `Expected BonJour (1999) mismatch, got ${camelMismatch.authorYearMismatches}`);
assert(camelMismatch.authorYearMismatches.some(x => x.includes('DeLanda')), `Expected DeLanda (1999) mismatch, got ${camelMismatch.authorYearMismatches}`);
assert(camelMismatch.authorYearMismatches.some(x => x.includes('DeRose')), `Expected DeRose (1999) mismatch, got ${camelMismatch.authorYearMismatches}`);

const cartesianCheck = verifyCitationsAgainstCorpus('Sosa (1981), Searle (2024), and Kripke (1962) agreed.');
assert(cartesianCheck.authorYearMismatches.some(x => x.includes('Sosa')), `Expected Sosa (1981) cross-product rejection, got ${cartesianCheck.authorYearMismatches}`);
assert(cartesianCheck.authorYearMismatches.some(x => x.includes('Searle')), `Expected Searle (2024) cross-product rejection, got ${cartesianCheck.authorYearMismatches}`);
assert(cartesianCheck.authorYearMismatches.some(x => x.includes('Kripke')), `Expected Kripke (1962) cross-product rejection, got ${cartesianCheck.authorYearMismatches}`);

const rows=VERIFIED_BIBLIOGRAPHY.flatMap(group=>group.works);
for (const row of rows) {
  const audit = refs=>verifyCitationsAgainstCorpus('['+row.id+']','',refs);
  assert.equal(audit([row]).status,'CITATION_RECORDS_MATCHED',row.work);
  for (const key of ['author','work','year','doi','id']) {
    assert.equal(audit([{...row,[key]:'mismatch'}]).status,'OUTSIDE_VERIFIED_CORPUS',key);
  }
  assert.equal(audit([]).verifiedAnchors.length,0);
}
const zag = rows.find(r=>r.id==='SRC-SOSA-2007' && r.year==='2003');
const zagOk = verifyCitationsAgainstCorpus('Zagzebski (2003) framed the swamping problem [SRC-SOSA-2007].','',[zag]);
const wrongWork={...zag,work:'A Virtue Epistemology'};
assert.equal(verifyCitationsAgainstCorpus('Zagzebski (2003) [SRC-SOSA-2007]','',[wrongWork]).status,'OUTSIDE_VERIFIED_CORPUS');
assert.equal(verifyCitationsAgainstCorpus('Zagzebski (1994) [SRC-SOSA-2007]','',[zag]).status,'OUTSIDE_VERIFIED_CORPUS');
assert.equal(verifyCitationsAgainstCorpus('Sosa (2003) [SRC-SOSA-2007]','',[zag]).status,'OUTSIDE_VERIFIED_CORPUS');
assert.equal(verifyCitationsAgainstCorpus('[SRC-SOSA-2007]','',[zag,wrongWork]).verifiedAnchors.length,0);
report.hostVerified.citationRecords=rows.length;
assert.equal(zagOk.authorYearMismatches.length, 0, `Expected Zagzebski (2003) to pass, got ${zagOk.authorYearMismatches}`);
assert.equal(zagOk.verifiedAnchors.length, 1);

const realDoiOk = verifyCitationsAgainstCorpus('Gettier (1963) [SRC-GETTIER-1963] doi:10.1093/analys/23.6.121');
assert.equal(realDoiOk.unverifiedDoiCount, 0, 'Expected real Gettier DOI to pass verification');

const fakeDoiFlag = verifyCitationsAgainstCorpus('See Smith (1984) at 10.9999/fake.1984');
assert.equal(fakeDoiFlag.unverifiedDoiCount, 1, 'Expected fake DOI to be flagged');

const bceMismatch = verifyCitationsAgainstCorpus('Plato (420 BCE) discussed Meno.');
assert(bceMismatch.authorYearMismatches.some(x => x.includes('Plato')), `Expected Plato (420 BCE) mismatch, got ${bceMismatch.authorYearMismatches}`);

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
    computeOtherAssemblageMetrics, computeBankStakesMetrics, computeAheMetrics, toggleAgrippaNodeDefeat,
    foldDiacritics, renderDictionaryGrid, applyModalPreset, evaluateModalModel,
    getVisibleState, buildAuthoritativeStageContext, masterySummary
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
assert.equal(T.chapters.length, 16);
assert.equal(T.chapters[12].id, 'the-other');
assert.equal(T.chapters[13].id, 'value-stakes-pramana');
assert.equal(T.chapters[14].isQuiz, true);
assert.equal(T.chapters[15].id, 'attested-horizon');
assert.equal(Object.keys(T.CONCEPTS).length, 87);
assert.equal(T.bridgePracticeData.length, 6);
assert.equal(T.bridgePracticeMeta.length, 6);
assert.equal(T.quizData.length, 18);
assert.equal(T.quizPracticeMeta.length, 18);
assert.equal(T.CONTINUITY_FOOTBRIDGE_THREAD.length, 14);
assert.equal(T.glossaryItems.length, 15);
assert(T.CHAPTERS_WITH_EMBEDDED_AI.has(12), 'Ch 13 must be registered in CHAPTERS_WITH_EMBEDDED_AI');
assert.equal(T.CORE_TRACK_INDICES[T.CORE_TRACK_INDICES.length - 1], 14);

// Pure scoring checks. Actual hit regions, fonts, and paint run in Chromium.
T.selectChapter(5, 1);
T.toggleAgrippaNodeDefeat(1);
assert(T.state.defeatedNodes.has(1));
const coh1 = T.computeAgrippaWarrant().primaryScore;
assert(coh1 >= 84 && coh1 <= 90, `Expected Coherentism 1-node defeat ~86%, got ${coh1}%`);
T.state.defeatedNodes = new Set();
T.state.coherentismWorldTether = false;
assert.equal(T.computeAgrippaWarrant().primaryScore, 15);
T.state.coherentismWorldTether = true;

// Ch 13 Recognition & Assemblage zero-lag sync + UI prefs persistence
T.state.predictions.ch13Recognition = null;
T.selectChapter(12, 2);
assert.equal(T.computeOtherRecognitionMetrics().isMasterServant, true);
elementsById.get('otherCoercionSlider').dispatchEvent({ type: 'input', target: { value: '10' } });
assert(elementsById.get('beatHeading').textContent.includes('Predict First!'), 'beatHeading must stay spoiler-locked before commit');
T.state.predictions.ch13Recognition = 'hollow';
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

T.state.predictions.ch13Recognition = null;
T.selectChapter(12, 2);
const ch13ControlsHtml = elementsById.get('interactiveControls').innerHTML;
assert(!/Master:\s*Hollow|Master–Servant|11%|Safety Fails!/i.test(ch13ControlsHtml), 'Ch 13 Step 3 spoiled recognition verdict in controls before prediction commit');
const ch13Narr = T.getSandboxNarrative(12);
assert(!/11%|Master–Servant|Hollow|Safety\/Sensitivity/i.test(`${ch13Narr.heading} ${ch13Narr.text}`), 'Ch 13 Step 3 spoiled recognition verdict in sandbox narrative before prediction commit');

// Ch 15 sticky jump-bar scroll margin check
assert(/id="quizSection"[^>]*scroll-mt-16/.test(html), 'Ch 15 #quizSection missing scroll-mt-16 offset');
assert(/scroll-margin-top:\s*4rem/.test(html), 'Offline scroll-margin-top rule missing');

for (const value of [null, 'unknown', false]) {
  T.state.predictions.ch13Recognition=value;
  const context=T.buildAuthoritativeStageContext();
  assert(context.spoilerLock);
  assert(!('recognitionMetrics' in context.formalState));
  assert(!('recognition' in T.getVisibleState(T.state)));
}
T.state.predictions.ch13Recognition=null;
T.selectChapter(9,3);
T.applyModalPreset('puzzle-mutual');
assert(!T.evaluateModalModel().mutualOnly);
assert.throws(()=>{T.state.modal.worlds[1].id='w₃';},TypeError);

// Bonus Ch 16 (AHE) metrics & weakest-link cap checks
T.selectChapter(15, 0);
T.state.aheLeak = false; T.state.aheStaleMem = false; T.state.aheLabelDrift = false;
T.state.ahePrematureBanner = false; T.state.aheRealEnv = true; T.state.aheHostAttested = true;
T.state.aheLegibleRefusal = true; T.state.aheStakesPct = 60;
assert.equal(T.computeAheMetrics().allHold, true);
assert.equal(T.computeAheMetrics().meetsStakes, true);
T.state.aheRealEnv = false;
assert.equal(T.computeAheMetrics().attestedCapPct, 15, 'mockCtx vat must cap AHE credence at 15%');
T.state.aheRealEnv = true; T.state.aheLeak = true;
assert.equal(T.computeAheMetrics().eCoh, false, 'Split-horizon leak must fail E_coh');
T.state.aheLeak = false;

// Quiz & Cases E–F answer balance and option-length symmetry
const ratios = [];
const answerCounts = [0, 0, 0, 0];
T.quizData.forEach((item, idx) => {
  assert(item.answer >= 0 && item.answer <= 3, `Invalid answer index on Q${idx + 1}`);
  answerCounts[item.answer]++;
  const correctLen = item.options[item.answer].length;
  const distLens = item.options.filter((_, i) => i !== item.answer).map(o => o.length);
  const avgDist = distLens.reduce((a, b) => a + b, 0) / distLens.length;
  const ratio = correctLen / avgDist;
  ratios.push(ratio);
  assert(ratio <= 1.30, `Q${idx + 1} correct option too long relative to distractors (${ratio.toFixed(2)}x)`);
});
answerCounts.forEach((cnt, idx) => {
  assert(cnt >= 3, `Answer index ${idx} underrepresented in quizData (${cnt})`);
});
T.bridgePracticeData.filter(c => Array.isArray(c.options)).forEach((c) => {
  const correctLen = c.options[c.answer].length;
  const distLens = c.options.filter((_, i) => i !== c.answer).map(o => o.length);
  const avgDist = distLens.reduce((a, b) => a + b, 0) / distLens.length;
  const ratio = correctLen / avgDist;
  ratios.push(ratio);
  assert(ratio <= 1.30, `${c.title} correct option too long relative to distractors (${ratio.toFixed(2)}x)`);
});

// Diacritic-folded concept search
assert.equal(T.foldDiacritics('Pramāṇa'), 'pramana');
assert.equal(T.foldDiacritics('Nyāya'), 'nyaya');
T.renderDictionaryGrid('pramana');
assert(elementsById.get('dictGrid').children.some(ch => ch.innerHTML.includes('Pramāṇa')), 'Diacritic search "pramana" failed to match Pramāṇa');
T.renderDictionaryGrid('nyaya');
assert(elementsById.get('dictGrid').children.some(ch => ch.innerHTML.includes('Pramāṇa')), 'Diacritic search "nyaya" failed to match Pramāṇa');

// Ch 14 Bank Cases zero-lag stakes threshold flip
T.selectChapter(13, 1);
assert.equal(T.computeBankStakesMetrics().knowsHolds, true);
elementsById.get('vspStakesSlider').dispatchEvent({ type: 'input', target: { value: '90' } });
assert(elementsById.get('beatHeading').textContent.includes('90%'));
assert.equal(T.computeBankStakesMetrics().knowsHolds, false);
T.state.vspStakesTheory = 'invariantism';
assert.equal(T.computeBankStakesMetrics().knowsHolds, true);

report.hostVerified.quiz = {items:T.quizData.length, caseItems:ratios.length-T.quizData.length, maxRatio:Math.max(...ratios), limit:1.3};

// 5. Companion retrospective-answerability.html syntax & manuscript alignment check
const raPath = path.join(root, 'retrospective-answerability.html');
if (fs.existsSync(raPath)) {
  const raHtml = fs.readFileSync(raPath, 'utf8');
  const raScript = [...raHtml.matchAll(/<script>([\s\S]*?)<\/script>/gi)].pop();
  assert(raScript, 'No inline script in retrospective-answerability.html');
  new vm.Script(raScript[1], { filename: 'retrospective-answerability.html' });
  for (const tok of ['P2c', 'P3c', 'P3d', 'ρ_T', 'Table 3', 'Nellore', 'Deng', 'Fricker', 'Kripke', 'Star & Griesemer']) {
    assert(raHtml.includes(tok), `Missing expanded manuscript element "${tok}" in retrospective-answerability.html`);
  }
  assert(!/Yang–Mills|AlphaProof|Kotliar|Zuzul/i.test(raHtml), 'Stale draft reference remained in retrospective-answerability.html');
}

// 6. Ephemeral HTTP route tests (127.0.0.1:0, self-closing)
function httpRequest({ port, method = 'GET', reqPath = '/', headers = {}, body = null }) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method, path: reqPath, headers }, (res) => {
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: data }));
    });
    req.on('error', reject);
    if (body !== null) req.write(body);
    req.end();
  });
}

phase = 'http';
const testServer = createEpistemologyServer();
await new Promise((resolve) => testServer.listen(0, '127.0.0.1', resolve));
try {
  const { port } = testServer.address();

  const statusRes = await httpRequest({ port, reqPath: '/api/ai/status' });
  assert.equal(statusRes.status, 200);
  assert.equal(statusRes.headers['x-content-type-options'], 'nosniff');
  assert.equal(JSON.parse(statusRes.body).ok, true);

  const bibRes = await httpRequest({ port, reqPath: '/api/bibliography' });
  assert.equal(bibRes.status, 200);
  assert.equal(bibRes.headers['x-content-type-options'], 'nosniff');
  const bibJson = JSON.parse(bibRes.body);
  assert.equal(bibJson.ok, true);
  assert.equal(bibJson.count, 41);
  assert.equal(bibJson.sources.length, 41);

  const badOriginRes = await httpRequest({ port, reqPath: '/api/ai/status', headers: { Origin: 'https://evil.example' } });
  assert.equal(badOriginRes.status, 403);

  const badJsonRes = await httpRequest({
    port, method: 'POST', reqPath: '/api/ai/epistemology',
    headers: { 'Content-Type': 'application/json' },
    body: '{bad json'
  });
  assert.equal(badJsonRes.status, 400);

  const bigBody = JSON.stringify({ task: 'socratic', input: { question: 'x'.repeat(35 * 1024) } });
  const bigRes = await httpRequest({
    port, method: 'POST', reqPath: '/api/ai/epistemology',
    headers: { 'Content-Type': 'application/json' },
    body: bigBody
  });
  assert.equal(bigRes.status, 413);
  assert.equal(JSON.parse(bigRes.body).status,'PAYLOAD_TOO_LARGE');
  const sizes = [];
  for (const n of [32768,32769,512*1024]) {
    const body='{"task":"invalid","input":"é"}'.padEnd(n-1,' ');
    assert.equal(Buffer.byteLength(body),n);
    const res=await httpRequest({port,method:'POST',reqPath:'/api/ai/epistemology',
      headers:{'Content-Type':'application/json'},body});
    if (n>32768) {
      assert.equal(res.status,413);
      assert.equal(JSON.parse(res.body).status,'PAYLOAD_TOO_LARGE');
    } else {
      assert.equal(res.status,400);
      assert.match(JSON.parse(res.body).error,/Unsupported AI task/);
    }
    sizes.push({bytes:n,http:res.status});
  }
  report.hostVerified.payload=sizes;

  const dotRes = await httpRequest({ port, reqPath: '/.env' });
  assert.equal(dotRes.status, 404);

  const travRes = await httpRequest({ port, reqPath: '/../server.mjs' });
  assert.equal(travRes.status, 404);

  phase='hosted';
  const {default: hosted} = await import('../api/ai/epistemology.js');
  assert.equal((await import('../api/ai/status.js')).default, hosted);
  assert.equal((await import('../api/bibliography.js')).default, hosted);
  const production = http.createServer(hosted);
  await new Promise(resolve => production.listen(0, '127.0.0.1', resolve));
  try {
    const request = (reqPath, opts = {}) => httpRequest({port: production.address().port, reqPath, ...opts});
    const headers = {Host: 'tutorial.example', Origin: 'https://tutorial.example'};
    assert.equal((await request('/api/ai/status', {headers})).status, 200);
    assert.equal((await request('/api/ai/status', {headers:{...headers, Origin:'https://wrong.example'}})).status, 403);
    assert.equal(JSON.parse((await request('/api/bibliography')).body).count, VERIFIED_BIBLIOGRAPHY.length);
    assert.equal((await request('/server.mjs')).status, 404);
    const oversized = await request('/api/ai/epistemology', {method:'POST', headers, body:'x'.repeat(32769)});
    assert.equal(oversized.status, 413);
    assert.equal(JSON.parse(oversized.body).status, 'PAYLOAD_TOO_LARGE');
    report.hostVerified.hosted = {sameOrigin:200, foreignOrigin:403, source:404, oversized:413};
  } finally {
    production.close();
  }

  phase='chromium';
  const {checkBrowser}=await import('./browser.mjs');
  await checkBrowser(port,report);
  report.hostVerified.paint={engine:report.browser.engine,css:report.browser.css,frames:report.browser.results.length,
    nodes:report.browser.results.reduce((n,r)=>n+r.nodes,0),
    labels:report.browser.results.reduce((n,r)=>n+r.labels,0),
    failures:report.browser.results.reduce((n,r)=>n+r.failures.length,0)};
  phase='cleanup';
} finally {
  await new Promise((resolve) => testServer.close(resolve));
}

report.status='PASS';
console.log('TEST_SUITE_OK: 16 modules (incl. Ch 16 AHE Bonus), 87 concepts, 6 Footbridge cases, 18 balanced quiz items, 41 bibliography sources, state, citations, HTTP and Chromium passed.');
