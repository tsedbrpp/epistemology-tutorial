import { chromium } from 'playwright';
import fs from 'node:fs';
import assert from 'node:assert/strict';

// Observe native draws. A canvas has no DOM children with measurable boxes.
function observeStage() {
  const c = document.querySelector('#stageCanvas');
  const ctx = c.getContext('2d');
  const boxes = [];
  function record(kind, name, x, y, w, h) {
    const m = ctx.getTransform();
    const points = [
      [x, y],
      [x + w, y],
      [x, y + h],
      [x + w, y + h],
    ].map(([x, y]) => m.transformPoint({ x, y }));
    const xs = points.map((p) => p.x / c.width);
    const ys = points.map((p) => p.y / c.height);
    boxes.push({
      kind,
      name,
      x: Math.min(...xs),
      y: Math.min(...ys),
      r: Math.max(...xs),
      b: Math.max(...ys),
    });
  }
  const arc = nodeArc,
    rect = nodeRect;
  nodeArc = (x, y, r, ...args) => {
    record('node', 'circle', x - r, y - r, 2 * r, 2 * r);
    arc(x, y, r, ...args);
  };
  nodeRect = (x, y, w, h, ...args) => {
    record('node', 'card', x, y, w, h);
    rect(x, y, w, h, ...args);
  };
  const draw = ctx.fillText.bind(ctx);
  ctx.fillText = (text, x, y, max) => {
    const m = ctx.measureText(text);
    const scale = max && max < m.width ? max / m.width : 1;
    if (ctx.globalAlpha > 0 && String(text).trim()) {
      record(
        'text',
        String(text),
        x - m.actualBoundingBoxLeft * scale,
        y - m.actualBoundingBoxAscent,
        (m.actualBoundingBoxLeft + m.actualBoundingBoxRight) * scale,
        m.actualBoundingBoxAscent + m.actualBoundingBoxDescent,
      );
    }
    draw(text, x, y, ...(max === undefined ? [] : [max]));
  };
  const clear = ctx.clearRect.bind(ctx);
  ctx.clearRect = (...a) => {
    boxes.length = 0;
    clear(...a);
  };
  window.stageBoxes = boxes;
}
function inspectStage(fixture) {
  const c = document.querySelector('#stageCanvas');
  const rect = c.getBoundingClientRect();
  const wrap = c.parentElement.getBoundingClientRect();
  const boxes = fixture || window.stageBoxes;
  const failures = [];
  const describe = (a) => [
    a.name.slice(0, 26),
    ...[a.x * rect.width, a.y * rect.height, a.r * rect.width, a.b * rect.height].map(Math.round),
  ];
  if (
    !rect.width ||
    !rect.height ||
    rect.left < -0.5 ||
    rect.right > innerWidth + 0.5 ||
    rect.left < wrap.left - 0.5 ||
    rect.right > wrap.right + 0.5 ||
    rect.top < wrap.top - 0.5 ||
    rect.bottom > wrap.bottom + 0.5
  )
    failures.push(['clipped stage', rect.left, rect.right, innerWidth]);
  if (!boxes.some((a) => a.kind === 'text')) failures.push(['no labels']);
  if (!boxes.some((a) => a.kind === 'node')) failures.push(['no nodes']);
  for (const [i, a] of boxes.entries()) {
    if (!(a.x >= 0 && a.y >= 0 && a.r <= 1 && a.b <= 1 && a.x < a.r && a.y < a.b))
      failures.push(['bounds', describe(a)]);
    for (const b of boxes.slice(i + 1)) {
      if (Math.min(a.r, b.r) <= Math.max(a.x, b.x) || Math.min(a.b, b.b) <= Math.max(a.y, b.y)) continue;
      // A node owns its fully contained caption. Sibling labels are always checked.
      if (a.kind !== b.kind) {
        const [node, label] = a.kind === 'node' ? [a, b] : [b, a];
        if (node.x <= label.x && node.y <= label.y && node.r >= label.r && node.b >= label.b) continue;
      }
      failures.push(['overlap', describe(a), describe(b)]);
    }
  }
  return {
    width: Math.round(rect.width),
    height: Math.round(rect.height),
    nodes: boxes.filter((a) => a.kind === 'node').length,
    labels: boxes.filter((a) => a.kind === 'text').length,
    failures,
  };
}

export async function checkBrowser(port, report) {
  const executablePath =
    process.env.CHROMIUM_PATH ||
    (fs.existsSync(chromium.executablePath())
      ? undefined
      : ['/usr/bin/chromium', '/usr/bin/chromium-browser'].find((p) => fs.existsSync(p)));
  const browser = await chromium.launch({ executablePath, headless: true });
  try {
    const page = await browser.newPage({ reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const origin = 'http://127.0.0.1:' + port;
    await page.route('**/*', (r) =>
      r
        .request()
        .url()
        .startsWith(origin + '/')
        ? r.continue()
        : r.abort(),
    );
    const css = process.env.TUTORIAL_CSS;
    if (css) {
      const stylesheet = fs.readFileSync(css, 'utf8');
      await page.route('https://cdn.tailwindcss.com/', (r) =>
        r.fulfill({
          contentType: 'application/javascript',
          body:
            'document.head.appendChild(document.createElement("style")).textContent=' +
            JSON.stringify(stylesheet),
        }),
      );
    }
    await page.goto(origin);
    await page.evaluate(() => document.fonts.ready);
    await page.evaluate(observeStage);
    const steps = await page.evaluate(() =>
      chapters.flatMap((c, i) => (c.isQuiz ? [] : c.beats.map((_, j) => [i, j]))),
    );
    assert.equal(steps.length, 60);
    const results = [];
    const profiles = [
      [390, 844, 'light', false],
      [560, 720, 'dark', false],
      [1280, 900, 'light', false],
      [1440, 900, 'dark', true],
    ];
    const variants = [
      [12, 0, { otherStructureCollapsed: true }],
      [12, 1, { otherEncounterLens: 'levinas' }],
      [12, 3, { otherTopology: 'interior', otherDetachedAgent: true }],
      [13, 2, { vspParadoxKind: 'preface', vspParadoxDrop: 'probability' }],
      [13, 3, { vspPramanaSchool: 'buddhist', vspWarrantView: 'svatah' }],
      [11, 0, { aiXray: true }],
    ];
    for (const [width, height, theme, wide] of profiles) {
      await page.evaluate(
        ([theme, wide]) => {
          applyTheme(theme);
          applyWideStageUI(wide);
        },
        [theme, wide],
      );
      await page.setViewportSize({ width, height });
      for (const [chapter, step, variant] of [...steps, ...variants]) {
        await page.evaluate(
          async ([i, j, variant]) => {
            selectChapter(i, j);
            if (variant) Object.assign(state, variant);
            state.playing = false;
            resizeCanvas();
            await document.fonts.ready;
            await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
            if (state.chapterIndex !== i || state.beatIndex !== j) throw Error('Wrong step');
          },
          [chapter, step, variant],
        );
        results.push({
          viewport: width,
          theme,
          wide,
          variant,
          chapter: chapter + 1,
          step: step + 1,
          ...(await page.evaluate(inspectStage)),
        });
      }
    }
    report.browser = {
      engine: 'Chromium ' + browser.version(),
      css: css ? 'compiled' : 'offline',
      steps: steps.length,
      errors,
      results,
    };
    report.snapshots = await checkInteractions(page);
    const bad = results.filter((r) => r.failures.length);
    assert.deepEqual(errors, []);
    assert(!bad.length, 'Layout failures: ' + JSON.stringify(bad.slice(0, 3)));
  } finally {
    await browser.close();
  }
}

async function checkInteractions(page) {
  // Negative controls prove both policies can fail on a real paint.
  const fixture = await page.evaluate(() => {
    const ctx = document.querySelector('#stageCanvas').getContext('2d');
    ctx.fillText('collision', 50, 90);
    ctx.fillText('collision', 50, 90);
    ctx.fillText('outside', -100, 80);
    nodeRect(25, 32, 60, 45, 5);
    nodeRect(48, 42, 60, 45, 5);
    return window.stageBoxes.slice(-5);
  });
  // Reuse these measured boxes since the next animation frame clears the canvas.
  const negative = (await page.evaluate(inspectStage, fixture)).failures.map((f) => f[0]);
  assert(negative.filter((t) => t === 'overlap').length >= 2 && negative.includes('bounds'));

  await page.evaluate(() => applyWideStageUI(false));
  await page.setViewportSize({ width: 390, height: 844 });
  const graph = await page.evaluate(async () => {
    selectChapter(5, 1);
    resizeCanvas();
    await new Promise((r) => requestAnimationFrame(r));
    if (ctx.textBaseline !== 'alphabetic') throw Error('Badge leaked baseline');
    const badge = hitTargets.find((t) => t.isConceptLink && t.w);
    if (!badge || !pointInZone(badge.x, badge.y, badge) || pointInZone(badge.x, badge.y + badge.h, badge))
      throw Error('Badge hit region');
    return {
      distance: Math.hypot(graphNodes[0].x - graphNodes[6].x, graphNodes[0].y - graphNodes[6].y),
    };
  });
  assert(graph.distance >= 60);
  await page.locator('#stageCanvas').scrollIntoViewIfNeeded();
  const position = await page.evaluate(() => {
    const rect = document.querySelector('#stageCanvas').getBoundingClientRect();
    return { x: (graphNodes[1].x * rect.width) / cw, y: (graphNodes[1].y * rect.height) / ch };
  });
  await page.locator('#stageCanvas').click({ position, timeout: 3000 });
  assert(await page.evaluate(() => state.defeatedNodes.has(1) && conceptModal.classList.contains('hidden')));

  const banners = await page.evaluate(async () => {
    selectChapter(9, 3);
    const counts = { incomplete: 0, mutual: 0, common: 0, belief: 0 };
    for (const preset of ['puzzle-mutual', 'doxastic']) {
      applyModalPreset(preset);
      const worlds = state.modal.worlds.filter((w) => w.active);
      for (let mask = 0; mask < 2 ** worlds.length; mask++) {
        worlds.forEach((w, i) => {
          w.p = Boolean(mask & (1 << i));
        });
        renderControls();
        await new Promise((r) => requestAnimationFrame(r));
        const labels = window.stageBoxes.filter((b) => b.kind === 'text').map((b) => b.name);
        const buttons = [
          ...document.querySelectorAll('[aria-label="Keyboard world valuation toggles"] button'),
        ];
        worlds.forEach((w, i) => {
          const label = 'w' + '₁₂₃₄'[i] + ': ' + (w.p ? 'p' : '¬p');
          if (!labels.includes(label) || buttons[i]?.textContent !== label)
            throw Error('World mismatch ' + label);
        });
        const has = (s) => labels.some((t) => t.includes(s));
        if (preset === 'doxastic') {
          if (has('False belief') !== (mask === 2)) throw Error('KD45 label');
          counts.belief++;
          continue;
        }
        // Independent truth table for edges A(1,3), B(1,2) and B(3,4).
        const mutual = (mask & 7) === 7 && mask !== 15;
        const common = mask === 15;
        if (
          has('Mutual ≠ Common') !== mutual ||
          has('Common Knowledge Achieved') !== common ||
          has('Incomplete Knowledge') !== (!mutual && !common) ||
          interactiveControls.textContent.includes('PUZZLE SOLVED') !== mutual
        )
          throw Error('Premature or missing diagnostic for mask ' + mask);
        counts[common ? 'common' : mutual ? 'mutual' : 'incomplete']++;
      }
    }
    return counts;
  });

  const recognition = await page.evaluate(async () => {
    selectChapter(12, 2);
    const read = async () => {
      await new Promise((r) => requestAnimationFrame(r));
      const context = buildAuthoritativeStageContext();
      const screen = [
        beatHeading.textContent,
        beatNarration.textContent,
        interactiveControls.innerText,
        ...window.stageBoxes.map((b) => b.name),
        JSON.stringify(context),
      ].join(' ');
      const locked = context.spoilerLock;
      if (
        locked &&
        (/11%|Master–Servant Impasse|Coerced Safety Failure|Safety Fails|warrantPct|isMasterServant|recognitionMetrics|Forced Praise|Verdict: Hollow/i.test(
          screen,
        ) ||
          context.concepts.length ||
          context.chapterOverview ||
          context.stepNarration ||
          document.querySelector('.other-ai-btn'))
      )
        throw Error('Recognition leak: ' + screen.slice(0, 500));
      return { locked, warrant: context.formalState.recognitionMetrics?.warrantPct ?? null };
    };
    const before = await read();
    await submitSocraticQuestion('What does the warrant gauge show?');
    if (!document.querySelector('#aiChatFeed').textContent.includes('Commit a recognition prediction'))
      throw Error('Locked tutor');
    [...interactiveControls.querySelectorAll('button')]
      .find((b) => b.textContent === 'Strong Warrant')
      .click();
    const committed = await read();
    const slider = document.querySelector('#otherCoercionSlider');
    slider.value = 82;
    slider.dispatchEvent(new Event('input'));
    const changed = await read();
    const score = changed.warrant + '%';
    if (
      !document.querySelector('#otherWarrantVal').textContent.includes(score) ||
      !beatHeading.textContent.includes(score) ||
      !window.stageBoxes.some((b) => b.name.includes('Warrant: ' + score))
    )
      throw Error('Views out of sync');
    document.querySelector('.reset-other-pred').click();
    return { before, committed, changed, reset: await read() };
  });
  assert.deepEqual(recognition.before, { locked: true, warrant: null });
  assert.deepEqual(recognition.reset, recognition.before);
  assert.equal(recognition.committed.warrant, 11);
  assert.equal(recognition.changed.warrant, 7);

  // No AI key or traffic. Capture the real outgoing request before any upstream call.
  await page.evaluate(() => {
    selectChapter(14, 0);
    state.bridgeAnswers = { 0: bridgePracticeData[0].answer, 1: (bridgePracticeData[1].answer + 1) % 4 };
    state.quizAnswers = { 0: quizData[0].answer, 1: quizData[1].answer };
    state.quizAttempts = { 1: [(quizData[1].answer + 1) % 4], 2: [(quizData[2].answer + 1) % 4] };
    savePersistedState();
  });
  await page.reload();
  await page.evaluate(() => selectChapter(14, 0));
  let release;
  const delayed = new Promise((resolve) => {
    release = resolve;
  });
  await page.route('**/api/ai/epistemology', async (r) => {
    await delayed;
    await r.fulfill({
      json: { ok: true, provider: 'fixture', data: { calibrationAnalysis: 'STALE RESPONSE' } },
    });
  });
  const pending = page.waitForRequest((r) => r.url().endsWith('/api/ai/epistemology'));
  await page.locator('#runAiDebriefBtn').click({ timeout: 5000 });
  const payload = (await pending).postDataJSON();
  const counts = payload.context.formalState;
  const summary = payload.input.summary;
  for (const [key, value] of Object.entries(counts)) assert.equal(summary[key], value, key);
  assert.equal(summary.bridgeCasesSolved, 1);
  assert.equal(summary.bridgeAttempts, 2);
  assert.equal(summary.firstTryCorrect, 1);
  assert.equal(summary.assistedSecondTry, 1);
  assert.equal(summary.unresolvedFirstTryMisses, 1);
  assert.match(await page.locator('#quizScoreBadge').textContent(), /Score: 2 .*1 1st-try .*1 assisted/);
  assert.match(await page.locator('#bridgeScoreBadge').textContent(), /Cases Solved: 1 /);
  await page.evaluate(() => {
    delete state.quizAnswers[0];
    renderQuizAndGlossary();
  });
  release();
  await page.waitForFunction(() => !state.aiLabs.debriefBusy);
  assert.match(await page.locator('#aiDebriefContainer').textContent(), /results changed/);
  assert.equal(await page.evaluate(() => state.aiLabs.debriefResult), null);
  return { negative, banners, recognition, mastery: counts, staleDebriefRejected: true };
}
