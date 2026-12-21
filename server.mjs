import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)));
const port = Number(process.env.PORT || 5177);
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml'
};

// ---------------------------------------------------------------------------
// 1. Server-Only .env Loader (Never exposed to client bundles)
// ---------------------------------------------------------------------------
function loadDotEnvFiles(paths) {
  const envMap = {};
  for (const p of paths) {
    try {
      if (!p || !fs.existsSync(p)) continue;
      const content = fs.readFileSync(p, 'utf8');
      for (const rawLine of content.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line || line.startsWith('#')) continue;
        const eqIdx = line.indexOf('=');
        if (eqIdx <= 0) continue;
        const key = line.slice(0, eqIdx).trim();
        let val = line.slice(eqIdx + 1).trim();
        if (
          (val.startsWith('"') && val.endsWith('"')) ||
          (val.startsWith("'") && val.endsWith("'"))
        ) {
          val = val.slice(1, -1);
        }
        if (key && !(key in envMap)) {
          envMap[key] = val;
        }
      }
    } catch (_) {
      // Ignore optional missing .env
    }
  }
  return { ...envMap, ...process.env };
}

const serverEnv = loadDotEnvFiles([
  process.env.DOTENV_PATH,
  path.join(root, '.env'),
  path.join(process.cwd(), '.env')
]);

let cachedDemotedGrokModel = null;
let cachedDemotedGrokUntil = 0;

function getProviderConfig() {
  const grokKey = (serverEnv.GROK_API_KEY || '').trim();
  const geminiKey = (serverEnv.GEMINI_API_KEY || '').trim();
  if (cachedDemotedGrokModel && Date.now() > cachedDemotedGrokUntil) {
    cachedDemotedGrokModel = null;
    cachedDemotedGrokUntil = 0;
  }
  const grokModel = cachedDemotedGrokModel || (serverEnv.GROK_MODEL || 'grok-4.3').trim();
  const geminiModel = (serverEnv.GEMINI_GENERATION_MODEL || 'gemini-2.5-flash-lite').trim();
  const pref = (serverEnv.LLM_PROVIDER || 'grok').trim().toLowerCase();

  let defaultProvider = 'none';
  if (pref === 'grok' && grokKey) defaultProvider = 'grok';
  else if (pref === 'gemini' && geminiKey) defaultProvider = 'gemini';
  else if (grokKey) defaultProvider = 'grok';
  else if (geminiKey) defaultProvider = 'gemini';

  return {
    available: Boolean(grokKey || geminiKey),
    defaultProvider,
    grokKey,
    geminiKey,
    grokModel,
    geminiModel
  };
}

// ---------------------------------------------------------------------------
// 2. Verified Primary-Source Bibliography for Ch 12 Grounded RAG + Verifier
// ---------------------------------------------------------------------------
const SOURCE_GROUPS = [
  {
    id: 'SRC-PLATO-MENO',
    author: 'Plato',
    year: 'c. 385 BCE',
    work: 'Meno (97a–98b) & Theaetetus (201c–210d)',
    claim: 'Distinguishes true belief (orthē doxa) from knowledge (epistēmē) via an explanatory tether (aitias logismos) tying down Daedalus-like runaway beliefs.'
  },
  {
    id: 'SRC-DESCARTES-1641',
    author: 'René Descartes',
    year: '1641',
    work: 'Meditations on First Philosophy',
    claim: 'Uses radical methodological doubt (dreaming and evil demon hypotheses) to locate an indubitable foundation in Cogito, ergo sum.'
  },
  {
    id: 'SRC-HUME-1748',
    author: 'David Hume',
    year: '1748',
    work: 'An Enquiry Concerning Human Understanding (Section IV & Section X)',
    claim: 'Separates Relations of Ideas from Matters of Fact; argues inductive projection relies on custom/uniformity of nature without non-circular proof, and evaluates testimony via prior probability.'
  },
  {
    id: 'SRC-REID-1764',
    author: 'Thomas Reid',
    year: '1764',
    work: 'An Inquiry into the Human Mind on the Principles of Common Sense',
    claim: 'Defends non-reductionist default testimonial warrant via the Principles of Veracity and Credulity unless defeated by counter-evidence.'
  },
  {
    id: 'SRC-BAYES-1763',
    author: 'Thomas Bayes (comm. Richard Price)',
    year: '1763',
    work: 'An Essay towards solving a Problem in the Doctrine of Chances (Philosophical Transactions)',
    claim: 'Establishes inverse probability updating prior credences P(H) with likelihoods P(E|H) and base rates.'
  },
  {
    id: 'SRC-KANT-1781',
    author: 'Immanuel Kant',
    year: '1781',
    work: 'Critique of Pure Reason (A51/B75)',
    claim: 'Synthesizes rationalism and empiricism via synthetic a priori structuring categories: thoughts without content are empty, intuitions without concepts are blind.'
  },
  {
    id: 'SRC-QUINE-1951',
    author: 'W. V. O. Quine',
    year: '1951',
    work: 'Two Dogmas of Empiricism (The Philosophical Review, 60(1), 20–43)',
    claim: 'Advances confirmation holism and the coherentist Web of Belief facing the tribunal of experience as a corporate body.'
  },
  {
    id: 'SRC-POPPER-1959',
    author: 'Karl Popper',
    year: '1934 / 1959',
    work: 'The Logic of Scientific Discovery (orig. Logik der Forschung, 1934)',
    claim: 'Demarcates empirical science from pseudo-science via risky falsifiable predictions and critiques ad hoc immunizing stratagems.'
  },
  {
    id: 'SRC-KUHN-1962',
    author: 'Thomas S. Kuhn',
    year: '1962',
    work: 'The Structure of Scientific Revolutions (University of Chicago Press)',
    claim: 'Models normal science puzzle-solving within paradigms, anomaly accumulation, crisis, and revolutionary paradigm shifts.'
  },
  {
    id: 'SRC-GETTIER-1963',
    author: 'Edmund L. Gettier',
    year: '1963',
    doi: '10.1093/analys/23.6.121',
    work: 'Is Justified True Belief Knowledge? (Analysis, 23(6), 121–123)',
    claim: 'Refutes the sufficiency of JTB for knowledge using two counterexamples (10 Coins job case and Jones/Ford or Brown in Barcelona disjunction) relying on deduction from justified false beliefs.'
  },
  {
    id: 'SRC-KRIPKE-1963',
    author: 'Saul A. Kripke & Jaakko Hintikka',
    year: '1962–1963',
    work: 'Knowledge and Belief (Hintikka, 1962) & Semantical Considerations on Modal Logic (Kripke, 1963)',
    claim: 'Formalizes modal/epistemic logic over relational possible-worlds frames (W, ~ₐ, V), distinguishing S5 knowledge (Axiom T reflexivity) from KD45 belief.'
  },
  {
    id: 'SRC-GOLDMAN-1967',
    author: 'Alvin I. Goldman',
    year: '1967 / 1979',
    work: 'A Causal Theory of Knowing (J. Philosophy, 64(12), 1967) & What Is Justified Belief? (1979)',
    claim: 'Proposes causal connection and process reliabilism—justification arises from reliable truth-conducive belief-forming processes.'
  },
  {
    id: 'SRC-GOLDMAN-1976',
    author: 'Alvin I. Goldman (attrib. Carl Ginet)',
    year: '1976',
    doi: '10.2307/2025679',
    work: 'Discrimination and Perceptual Knowledge (The Journal of Philosophy, 73(20), 771–791)',
    claim: 'Introduces Fake Barn County where Henry genuinely sees the lone real barn surrounded by papier-mâché facades, showing environmental luck defeats knowledge even without a false lemma.'
  },
  {
    id: 'SRC-NOZICK-1981',
    author: 'Robert Nozick & Ernest Sosa',
    year: '1981 / 1999',
    work: 'Philosophical Explanations (Nozick, 1981) & How to Defeat Opposition to Moore (Sosa, 1999)',
    claim: 'Contrasts modal Sensitivity (if P were false, S would not believe P—denying Epistemic Closure to block radical skepticism) with modal Safety (in nearby worlds where S believes P via M, P is not easily false, preserving ordinary closure).'
  },
  {
    id: 'SRC-MOORE-1939-DRETSKE-1970',
    author: 'G. E. Moore (1939) & Fred Dretske (1970)',
    year: '1939 / 1970',
    work: 'Proof of an External World (Proc. British Academy, 25, 1939) & Epistemic Operators (J. Philosophy, 67(24), 1007–1023, 1970)',
    claim: 'Moore reverses skeptical Modus Tollens from "Here is one hand" via Epistemic Closure to refute external-world doubt, while Dretske argues epistemic operators are semi-penetrating and fail full deductive closure.'
  },
  {
    id: 'SRC-GOODMAN-1955',
    author: 'Nelson Goodman',
    year: '1955',
    work: 'Fact, Fiction, and Forecast (Harvard University Press)',
    claim: 'Formulates the New Riddle of Induction via the time-indexed predicate "grue" (green before T, blue after T), proving finite past regularities underdetermine future projections without projectible predicates.'
  },
  {
    id: 'SRC-BONJOUR-1985',
    author: 'Laurence BonJour',
    year: '1985',
    work: 'The Structure of Empirical Knowledge (Harvard University Press)',
    claim: 'Presses the Isolation and Alternative-Coherent-Systems objections against pure Coherentism: internal mutual consistency cannot yield empirical warrant without experiential observation input from the world.'
  },
  {
    id: 'SRC-GIGERENZER-1995',
    author: 'Gerd Gigerenzer & Ulrich Hoffrage',
    year: '1995',
    work: 'How to Improve Bayesian Reasoning Without Instruction: Frequency Formats (Psychological Review, 102(4), 684–704)',
    claim: 'Demonstrates that translating conditional probabilities into discrete natural-frequency counts (e.g., 100-case grids) dramatically reduces base-rate neglect.'
  },
  {
    id: 'SRC-SOSA-2007',
    author: 'Ernest Sosa & Linda Zagzebski',
    year: '1994 / 2003 / 2007',
    work: 'The Inescapability of Gettier Problems (Zagzebski, 1994), The Search for the Source of Epistemic Good (Zagzebski, 2003) & A Virtue Epistemology (Sosa, 2007)',
    claim: 'Diagnoses Gettier cases via double luck, poses the Swamping Problem for pure reliabilism, and defines knowledge as Apt belief (Accurate because Adroit).'
  },
  {
    id: 'SRC-FRICKER-2007',
    author: 'Miranda Fricker',
    year: '2007',
    work: 'Epistemic Injustice: Power and the Ethics of Knowing (Oxford University Press)',
    claim: 'Defines Testimonial Injustice (identity prejudice deflating speaker credibility) and Hermeneutical Injustice (structural gaps in collective interpretive resources).'
  },
  {
    id: 'SRC-NGUYEN-2020',
    author: 'C. Thi Nguyen',
    year: '2020',
    doi: '10.1017/epi.2018.32',
    work: 'Echo Chambers and Epistemic Bubbles (Episteme, 17(2), 141–161)',
    claim: 'Distinguishes epistemic bubbles (omission of outside voices) from echo chambers (active pre-emptive distrust of outsiders that makes contrary evidence backfire).'
  },
  {
    id: 'SRC-HARNAD-1990-SHUMAILOV-2024',
    author: 'Stevan Harnad (1990) & Ilia Shumailov et al. (2024)',
    year: '1990 / 2024',
    doi: '10.1038/s41586-024-07566-y',
    work: 'The Symbol Grounding Problem (Physica D, 42, 335–346) & AI models collapse when trained on recursively generated data (Nature, 631, 755–759)',
    claim: 'Explains why ungrounded statistical token manipulation lacks intrinsic semantic reference and why recursive synthetic training erodes distribution tails (Model Collapse).'
  },
  {
    id: 'SRC-HEGEL-1807',
    author: 'G. W. F. Hegel',
    year: '1807',
    work: 'Phenomenology of Spirit (Section B.IV.A: Lordship and Bondage, §§178–196)',
    claim: 'Argues self-consciousness requires reciprocal recognition (Anerkennung) from another free self-consciousness; coerced Master-Servant recognition defeats its own authority.'
  },
  {
    id: 'SRC-HEIDEGGER-1927',
    author: 'Martin Heidegger',
    year: '1927',
    work: 'Being and Time (Sein und Zeit, Division I, Ch. IV, §§25–27)',
    claim: 'Reframes intersubjectivity as equiprimordial Being-with (Mitsein) inside a shared practical equipmental world, vulnerable to conformist leveling in das Man ("the They").'
  },
  {
    id: 'SRC-SARTRE-1943',
    author: 'Jean-Paul Sartre',
    year: '1943',
    work: 'Being and Nothingness (Part III, Ch. 1: The Existence of Others)',
    claim: 'Critiques solipsism and Hegel/Husserl/Heidegger; analyzes The Look (le regard) and shame as immediate non-inferential awareness of being objectified by another freedom.'
  },
  {
    id: 'SRC-BEAUVOIR-1949',
    author: 'Simone de Beauvoir',
    year: '1947 / 1949',
    work: 'The Ethics of Ambiguity (1947) & The Second Sex (1949)',
    claim: 'Distinguishes reciprocal existential alterity from asymmetric structural Othering and demonstrates that concrete freedom depends on mutually free Others.'
  },
  {
    id: 'SRC-LEVINAS-1961',
    author: 'Emmanuel Levinas',
    year: '1961',
    work: 'Totality and Infinity: An Essay on Exteriority (Totalité et Infini)',
    claim: 'Establishes ethics as first philosophy: the Face (le visage) of the Other overflows conceptual totalization and issues an asymmetric ethical summons.'
  },
  {
    id: 'SRC-DELEUZE-1969',
    author: 'Gilles Deleuze',
    year: '1968–1969',
    work: 'Difference and Repetition (1968) & The Logic of Sense, Appendix I: Michel Tournier and the World Without Others (1969)',
    claim: 'Models the Other (Autrui) as an a priori structure of the perceptual field that expresses a possible world and stabilizes depth and horizon.'
  },
  {
    id: 'SRC-DELANDA-2006',
    author: 'Manuel DeLanda',
    year: '2006',
    work: 'A New Philosophy of Society: Assemblage Theory and Social Complexity (Continuum)',
    claim: 'Replaces Hegelian relations of interiority with relations of exteriority, distinguishing detachable intrinsic properties from emergent relational capacities in multi-scale assemblages.'
  },
  {
    id: 'SRC-DARWALL-2006',
    author: 'Stephen Darwall',
    year: '2006',
    work: 'The Second-Person Standpoint: Morality, Respect, and Accountability (Harvard University Press)',
    claim: 'Demonstrates that distinctive epistemic and normative accountability arises irreducibly within reciprocal I-You second-personal address.'
  },
  {
    id: 'SRC-DEROSE-1992',
    author: 'Keith DeRose & Jason Stanley',
    year: '1992 / 2005',
    work: 'Contextualism and Knowledge Attributions (DeRose, 1992) & Knowledge and Practical Interests (Stanley, 2005)',
    claim: 'Introduces the Bank Cases to contrast conversational Contextualism (attributor stakes shift "knows") against Pragmatic Encroachment (subject stakes affect knowledge itself).'
  },
  {
    id: 'SRC-KYBURG-1961-MAKINSON-1965',
    author: 'Henry E. Kyburg Jr. (1961) & D. C. Makinson (1965)',
    year: '1961 / 1965',
    work: 'Probability and the Logic of Rational Belief (Kyburg, 1961) & The Paradox of the Preface (Analysis, 25, 205–207)',
    claim: 'Formulates the Lottery and Preface paradoxes exposing the tension among high-probability justification, deductive conjunction closure, and logical consistency.'
  },
  {
    id: 'SRC-WILLIAMSON-2000',
    author: 'Timothy Williamson',
    year: '2000',
    work: 'Knowledge and Its Limits (Oxford University Press)',
    claim: 'Advances Knowledge-First epistemology: knowledge is a primitive factive mental state unanalyzable into JTB, and one\'s total evidence equals one\'s knowledge (E = K).'
  },
  {
    id: 'SRC-NYAYA-DHARMAKIRTI',
    author: 'Gautama (Nyāya Sūtra) · Dignāga · Dharmakīrti',
    year: 'c. 2nd–7th c. CE',
    work: 'Nyāya Sūtra & Pramāṇasamuccaya / Pramāṇavārttika',
    claim: 'Systematizes valid sources of knowledge (pramāṇas: perception, inference, comparison, testimony) and debates intrinsic (svataḥ) vs. extrinsic (parataḥ) warrant.'
  },
  {
    id: 'SRC-RYLE-1949',
    author: 'Gilbert Ryle',
    year: '1949',
    work: 'The Concept of Mind (Hutchinson)',
    claim: 'Distinguishes knowing-how (procedural competence) from knowing-that (propositional knowledge), refuting the intellectualist legend.'
  },
  {
    id: 'SRC-RUSSELL-1910-1948',
    author: 'Bertrand Russell',
    year: '1910 / 1948',
    work: 'Knowledge by Acquaintance and Knowledge by Description (1910) & Human Knowledge: Its Scope and Limits (1948)',
    claim: 'Separates direct acquaintance from propositional description and introduces the classic stopped-clock case of accidental true belief.'
  },
  {
    id: 'SRC-PUTNAM-1981',
    author: 'Hilary Putnam',
    year: '1981',
    work: 'Reason, Truth and History (Cambridge University Press, Ch. 1: Brains in a Vat)',
    claim: 'Articulates the modern Brain-in-a-Vat skeptical hypothesis and argues semantic externalism undermines its coherent assertion.'
  },
  {
    id: 'SRC-RAMSEY-1926',
    author: 'Frank P. Ramsey',
    year: '1926',
    work: 'Truth and Probability (The Foundations of Mathematics, 1931)',
    claim: 'Founds subjective Bayesian epistemology by linking degrees of belief (credences) to coherent betting behavior.'
  },
  {
    id: 'SRC-AUMANN-1976',
    author: 'Robert J. Aumann',
    year: '1976',
    doi: '10.1214/aos/1176343654',
    work: 'Agreeing to Disagree (Annals of Statistics, 4(6), 1236–1239)',
    claim: 'Proves that Bayesian agents with common priors cannot agree to disagree when their posteriors are Common Knowledge.'
  },
  {
    id: 'SRC-HUMPHREYS-2009',
    author: 'Paul Humphreys',
    year: '2009',
    doi: '10.1007/s11229-008-9435-2',
    work: 'The Philosophical Novelty of Computer Simulation Methods (Synthese, 169, 615–626)',
    claim: 'Introduces epistemic opacity for complex computational systems whose internal transitions exceed unaided human step-by-step inspection.'
  },
  {
    id: 'SRC-SEARLE-1980',
    author: 'John R. Searle',
    year: '1980',
    doi: '10.1017/S0140525X00005756',
    work: 'Minds, Brains, and Programs (Behavioral and Brain Sciences, 3(3), 417–424)',
    claim: 'Presents the Chinese Room thought experiment arguing syntactic symbol manipulation alone does not generate semantic understanding.'
  }
];

// A source group is a reading list, never a Cartesian product of names and years.
// Split grouped entries by work. Deliberately omit dates with no identified work.
const groupedWorks = {
  'SRC-PLATO-MENO': [['Plato', 'Meno', 'c. 385 BCE']],
  'SRC-POPPER-1959': [['Karl Popper', 'Logik der Forschung', '1934'], ['Karl Popper', 'The Logic of Scientific Discovery', '1959']],
  'SRC-KRIPKE-1963': [['Jaakko Hintikka', 'Knowledge and Belief', '1962'], ['Saul A. Kripke', 'Semantical Considerations on Modal Logic', '1963']],
  'SRC-GOLDMAN-1967': [['Alvin I. Goldman', 'A Causal Theory of Knowing', '1967'], ['Alvin I. Goldman', 'What Is Justified Belief?', '1979']],
  'SRC-NOZICK-1981': [['Robert Nozick', 'Philosophical Explanations', '1981'], ['Ernest Sosa', 'How to Defeat Opposition to Moore', '1999']],
  'SRC-MOORE-1939-DRETSKE-1970': [['G. E. Moore', 'Proof of an External World', '1939'], ['Fred Dretske', 'Epistemic Operators', '1970']],
  'SRC-SOSA-2007': [
    ['Linda Zagzebski', 'The Inescapability of Gettier Problems', '1994'],
    ['Linda Zagzebski', 'The Search for the Source of Epistemic Good', '2003'],
    ['Ernest Sosa', 'A Virtue Epistemology', '2007']
  ],
  'SRC-HARNAD-1990-SHUMAILOV-2024': [
    ['Stevan Harnad', 'The Symbol Grounding Problem', '1990'],
    ['Ilia Shumailov et al.', 'AI models collapse when trained on recursively generated data', '2024']
  ],
  'SRC-BEAUVOIR-1949': [['Simone de Beauvoir', 'The Ethics of Ambiguity', '1947'], ['Simone de Beauvoir', 'The Second Sex', '1949']],
  'SRC-DELEUZE-1969': [['Gilles Deleuze', 'Difference and Repetition', '1968'], ['Gilles Deleuze', 'The Logic of Sense', '1969']],
  'SRC-DEROSE-1992': [['Keith DeRose', 'Contextualism and Knowledge Attributions', '1992'], ['Jason Stanley', 'Knowledge and Practical Interests', '2005']],
  'SRC-KYBURG-1961-MAKINSON-1965': [['Henry E. Kyburg Jr.', 'Probability and the Logic of Rational Belief', '1961'], ['D. C. Makinson', 'The Paradox of the Preface', '1965']],
  'SRC-NYAYA-DHARMAKIRTI': [['Gautama', 'Nyāya Sūtra', 'c. 200 CE'], ['Dignāga', 'Pramāṇasamuccaya', 'c. 500 CE'], ['Dharmakīrti', 'Pramāṇavārttika', 'c. 650 CE']],
  'SRC-RUSSELL-1910-1948': [['Bertrand Russell', 'Knowledge by Acquaintance and Knowledge by Description', '1910'], ['Bertrand Russell', 'Human Knowledge: Its Scope and Limits', '1948']]
};
const VERIFIED_BIBLIOGRAPHY = SOURCE_GROUPS.map(group => {
  const works = groupedWorks[group.id] || [[group.author.split(' (')[0], group.work.split(' (')[0], group.year]];
  return { ...group, works: works.map(([author, work, year]) => ({
    id: group.id, author, work, year,
    doi: group.id === 'SRC-HARNAD-1990-SHUMAILOV-2024' && year === '1990' ? null : group.doi || null
  })) };
});
const citations = VERIFIED_BIBLIOGRAPHY.flatMap(group => group.works);
const normalize = value => String(value ?? '').normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();
function matchCitation(input) {
  if (!input || typeof input !== 'object') return undefined;
  return citations.find(row => row.id === input.id &&
    normalize(row.author) === normalize(input.author) &&
    normalize(row.work) === normalize(input.work) &&
    normalize(row.year) === normalize(input.year) &&
    (input.doi == null || (row.doi && normalize(row.doi) === normalize(input.doi))));
}

const CHAPTER_SHORT_TITLES = [
  'Ch 1: Kinds of Knowledge',
  'Ch 2: JTB & Sufficiency',
  'Ch 3: Gettier\'s Challenge',
  'Ch 4: Barns & Safety',
  'Ch 5: Rationalism vs. Empiricism',
  'Ch 6: Agrippa\'s Trilemma',
  'Ch 7: Skepticism & Limits',
  'Ch 8: Bayesian Updating',
  'Ch 9: Popper & Kuhn',
  'Ch 10: Epistemic Logic',
  'Ch 11: Social & Testimony',
  'Ch 12: AI & Grounding',
  'Ch 13: The Other & Intersubjectivity',
  'Ch 14: Value, Stakes, Paradoxes & Pramāṇa'
];

// ---------------------------------------------------------------------------
// 3. Grok & Gemini HTTP Clients with Cancelation & Automatic Failover
// ---------------------------------------------------------------------------
function combineAbortSignals(externalSignal, timeoutMs) {
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  if (!externalSignal) return timeoutSignal;
  if (typeof AbortSignal.any === 'function') {
    return AbortSignal.any([externalSignal, timeoutSignal]);
  }
  return timeoutSignal;
}

async function callGrokChat({ systemPrompt, userPrompt, jsonMode = true, temperature = 0.3, maxTokens = 550, signal }) {
  const cfg = getProviderConfig();
  if (!cfg.grokKey) throw new Error('GROK_API_KEY is not configured.');

  const candidateModels = [...new Set([cfg.grokModel, 'grok-3-mini'].filter(Boolean))];
  let lastErr = null;

  for (const modelName of candidateModels) {
    const payload = {
      model: modelName,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt }
      ],
      temperature,
      max_tokens: maxTokens
    };
    if (jsonMode) {
      payload.response_format = { type: 'json_object' };
    }

    try {
      const resp = await fetch('https://api.x.ai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${cfg.grokKey}`
        },
        body: JSON.stringify(payload),
        signal: combineAbortSignals(signal, 22000)
      });

      if (!resp.ok) {
        const errText = await resp.text().catch(() => '');
        const err = new Error(`Grok HTTP ${resp.status}: ${errText.slice(0, 240)}`);
        err.status = resp.status;
        lastErr = err;
        if ((resp.status === 400 || resp.status === 404) && modelName !== candidateModels[candidateModels.length - 1]) {
          cachedDemotedGrokModel = candidateModels[candidateModels.length - 1];
          cachedDemotedGrokUntil = Date.now() + 5 * 60 * 1000;
          console.warn(`[Grok] Demoting unavailable model "${modelName}" to "${cachedDemotedGrokModel}" for 5 minutes.`);
          continue;
        }
        console.error(`[Grok] HTTP ${resp.status}:`, errText.slice(0, 240));
        throw Object.assign(new Error(`Grok AI returned HTTP ${resp.status}. Please retry or switch providers.`), { status: resp.status });
      }

      const data = await resp.json();
      const text = data?.choices?.[0]?.message?.content || '';
      return { provider: 'grok', model: modelName, text };
    } catch (e) {
      if (signal?.aborted) throw e;
      lastErr = e;
      if ((e.status === 400 || e.status === 404) && modelName !== candidateModels[candidateModels.length - 1]) {
        cachedDemotedGrokModel = candidateModels[candidateModels.length - 1];
        cachedDemotedGrokUntil = Date.now() + 5 * 60 * 1000;
        console.warn(`[Grok] Demoting unavailable model "${modelName}" to "${cachedDemotedGrokModel}" for 5 minutes.`);
        continue;
      }
      throw e;
    }
  }
  throw lastErr || new Error('Grok call failed.');
}

async function callGeminiChat({ systemPrompt, userPrompt, jsonMode = true, temperature = 0.3, maxTokens = 550, signal }) {
  const cfg = getProviderConfig();
  if (!cfg.geminiKey) throw new Error('GEMINI_API_KEY is not configured.');

  const candidateModels = [...new Set([cfg.geminiModel, 'gemini-2.5-flash'].filter(Boolean))];
  let lastErr = null;

  for (const modelName of candidateModels) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelName)}:generateContent?key=${encodeURIComponent(cfg.geminiKey)}`;
    const generationConfig = {
      temperature,
      maxOutputTokens: maxTokens
    };
    if (jsonMode) {
      generationConfig.responseMimeType = 'application/json';
    }

    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
        generationConfig
      }),
      signal: combineAbortSignals(signal, 22000)
    });

    if (!resp.ok) {
      const errText = await resp.text().catch(() => '');
      lastErr = Object.assign(new Error(`Gemini AI returned HTTP ${resp.status}. Please retry or switch providers.`), { status: resp.status });
      if ((resp.status === 400 || resp.status === 404) && modelName !== candidateModels[candidateModels.length - 1]) {
        console.warn(`[Gemini] Falling back from "${modelName}" to "${candidateModels[candidateModels.length - 1]}".`);
        continue;
      }
      console.error(`[Gemini] HTTP ${resp.status}:`, errText.slice(0, 240));
      throw lastErr;
    }

    const data = await resp.json();
    const parts = data?.candidates?.[0]?.content?.parts || [];
    const text = parts.map(p => p.text || '').join('\n');
    return { provider: 'gemini', model: modelName, text };
  }
  throw lastErr || new Error('Gemini call failed.');
}

async function invokeLLMWithFailover(opts, preferredProvider) {
  const cfg = getProviderConfig();
  if (!cfg.available) {
    throw new Error('No AI provider API key is configured on the server.');
  }

  const primary =
    preferredProvider === 'gemini' && cfg.geminiKey
      ? 'gemini'
      : preferredProvider === 'grok' && cfg.grokKey
        ? 'grok'
        : cfg.defaultProvider;

  const order = primary === 'gemini' ? ['gemini', 'grok'] : ['grok', 'gemini'];
  let firstError = null;

  for (let i = 0; i < order.length; i++) {
    if (opts.signal?.aborted) throw new Error('Request aborted by client.');
    const p = order[i];
    if (p === 'grok' && !cfg.grokKey) continue;
    if (p === 'gemini' && !cfg.geminiKey) continue;
    try {
      const res = p === 'grok' ? await callGrokChat(opts) : await callGeminiChat(opts);
      return { ...res, failoverUsed: i > 0 };
    } catch (err) {
      if (opts.signal?.aborted) throw err;
      if (!firstError) firstError = err;
    }
  }
  throw firstError || new Error('All configured AI providers failed.');
}

// ---------------------------------------------------------------------------
// 4. Safe JSON Extraction, Deterministic Citation Verifier & Task Handlers
// ---------------------------------------------------------------------------
function extractJsonObject(raw) {
  if (!raw || typeof raw !== 'string') return {};
  let cleaned = raw.trim();
  cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  try {
    return JSON.parse(cleaned);
  } catch (_) {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1));
      } catch (_) {
        return {};
      }
    }
    return {};
  }
}

function clampInt(val, min, max, fallback) {
  const n = Math.round(Number(val));
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function strOr(val, fallback, maxLen = 900) {
  if (typeof val !== 'string' || !val.trim()) return fallback;
  return val.trim().slice(0, maxLen);
}

function verifyCitationsAgainstCorpus(text, query = '', references = []) {
  // Prose scans are diagnostics only. Only explicit tuples can earn a match.
  const tags = [...new Set(text.match(/\bSRC-[A-Z0-9-]+/gi) || [])];
  const supplied = Array.isArray(references) ? references : [];
  const matches = supplied.map(matchCitation);
  const matched = [...new Set(matches.filter(Boolean))];
  const invalidAnchors = tags.filter(id => !matched.some(row => row.id === id));
  const tupleMismatch = !matched.length || matches.some(row => !row || !tags.includes(row.id));
  const normYear = y => normalize(y).replace(/^c\.\s*/, '').replace(/\s+/g, '');
  const prose = text.replace(/\bSRC-[A-Z0-9-]+/gi, '');
  const authorYearMismatches = [];
  const checkRows = matched.length ? matched : citations;
  const pairs = /\b([A-Z]\p{L}{2,})\s*(?:\(|,\s*)(?:c\.\s*)?(\d{2,4}(?:\s*(?:BCE|CE))?)\b/gu;
  for (const [,author,year] of prose.matchAll(pairs)) {
    const ok = checkRows.some(row => normYear(row.year) === normYear(year) &&
      normalize(row.author).split(/[^\p{L}]+/u).includes(normalize(author)));
    if (!ok) authorYearMismatches.push(author + ' (' + year + ')');
  }
  const rawDois = [...new Set(prose.match(/\b10\.\d{4,9}\/[-._;()/:A-Z0-9]+\b/gi) || [])];
  const unverifiedDois = rawDois.filter(d => !checkRows.some(row => normalize(row.doi) === normalize(d)));
  const years = prose.replace(/\b10\.\d{4,9}\/[-._;()/:A-Z0-9]+\b/gi,'').match(/\b(?:1[6-9]\d{2}|20\d{2}|\d{2,4}\s*(?:BCE|CE))\b/gi) || [];
  const mentionedYears = [...new Set(years.map(normYear))];
  const unanchoredYears = mentionedYears.filter(y => !checkRows.some(row => normYear(row.year) === y));
  const refused = /OUTSIDE_VERIFIED_CORPUS/i.test(text);
  const failed = refused || tupleMismatch || invalidAnchors.length || authorYearMismatches.length ||
    unanchoredYears.length || unverifiedDois.length;
  return {
    status: failed ? 'OUTSIDE_VERIFIED_CORPUS' : 'CITATION_RECORDS_MATCHED',
    verifiedAnchors: failed ? [] : matched.map(r => ({ ...r, citation: r.author + ' (' + r.year + ') — ' + r.work })),
    invalidAnchors, tupleMismatch, authorYearMismatches, mentionedYears, unanchoredYears,
    unverifiedDois, unverifiedDoiCount: unverifiedDois.length,
    outsideCorpusFlagged: Boolean(failed),
    cleanedDisplayAnswer: failed ? 'The supplied references could not be matched to complete records in this collection.' : text.trim()
  };
}

async function handleEpistemologyTask(body, signal) {
  const task = String(body.task || '').trim();
  const preferredProvider = String(body.provider || '').trim().toLowerCase();
  const context = body.context && typeof body.context === 'object' ? body.context : {};
  const input = body.input && typeof body.input === 'object' ? body.input : {};

  if (task === 'socratic') {
    const mode = input.mode === 'gadfly' ? 'gadfly' : 'clarify';
    const question = strOr(input.question, 'Explain what is happening in this step.', 600);
    const spoilerLock = Boolean(context.spoilerLock);
    const conceptList = Array.isArray(context.concepts) ? context.concepts.slice(0, 12) : [];

    const systemPrompt = [
      'You are an insightful, rigorous university epistemology seminar tutor embedded inside an interactive philosophy lab.',
      'AUTHORITATIVE GROUNDING RULE: Treat the provided Stage State & Formal Engine Output (including exact Bayesian posteriors, exact Kripke edgesA/edgesB & w1 valuations, and JTB switch states) as exact ground truth. Pay close attention to which agent (~_a vs ~_b) owns each Kripke edge.',
      spoilerLock
        ? 'ANTI-SPOILER LOCK ACTIVE: The learner has an uncommitted micro-challenge open. Do NOT reveal the final verdict, hidden character names, or whether an instrument is frozen/broken; coach with a sharp question about which condition or nearby world to test.'
        : 'Be direct, lucid, and concrete. If the learner asks about a thinker or distinction from another step of the same chapter (shown in chapterOverview), answer it directly AND connect it back to the active diagram.',
      mode === 'gadfly'
        ? 'SOCRATIC GADFLY MODE: Keep your response under 115 words. Briefly pressure-test the learner\'s thought, then pose ONE sharp philosophical counterexample or probing question.'
        : 'CLARIFY MODE: Keep your response under 125 words. Connect the philosophical distinction directly to the live visual diagram on stage.',
      'CONCEPT LINKING: You may embed 1–2 relevant concept IDs from availableConcepts in double brackets like [[gettier-problem]] ONLY where the concept\'s title fits grammatically (e.g. "as seen in [[gettier-problem]]")—never replace formal symbols like E_{a,b}p or w₁ with a bracketed tag.',
      'Return valid JSON with exact keys: { "reply": "string", "suggestedPrompts": ["short follow-up 1", "short follow-up 2"] }.'
    ].join('\n');

    const userPrompt = JSON.stringify({
      chapter: context.chapterTitle || '',
      chapterOverview: context.chapterOverview || '',
      step: context.stepHeading || '',
      narration: spoilerLock ? '(Narration redacted while prediction lock is active)' : (context.stepNarration || ''),
      formalState: context.formalState || {},
      availableConcepts: conceptList,
      recentHistory: Array.isArray(input.history) ? input.history.slice(-4) : [],
      learnerMessage: question
    });

    const llm = await invokeLLMWithFailover(
      { systemPrompt, userPrompt, jsonMode: true, temperature: mode === 'gadfly' ? 0.45 : 0.25, maxTokens: 460, signal },
      preferredProvider
    );
    const parsed = extractJsonObject(llm.text);
    return {
      ok: true,
      provider: llm.provider,
      model: llm.model,
      failoverUsed: llm.failoverUsed,
      data: {
        reply: strOr(parsed.reply, llm.text, 1400),
        suggestedPrompts: Array.isArray(parsed.suggestedPrompts)
          ? parsed.suggestedPrompts.map(s => strOr(s, '', 90)).filter(Boolean).slice(0, 2)
          : []
      }
    };
  }

  if (task === 'judge_case') {
    const scenario = strOr(input.scenario, '', 900);
    if (scenario.length < 12) {
      throw Object.assign(new Error('Please enter at least one complete sentence describing a belief scenario.'), { status: 400 });
    }

    const systemPrompt = [
      'You are an analytic epistemologist diagnosing whether an agent in a scenario possesses propositional knowledge.',
      'Evaluate (1) Propositional Belief, (2) Truth in reality, (3) Epistemic Justification/evidence, and (4) Post-Gettier Modal Safety & Virtue Aptness.',
      'TAXONOMY PRECISION: Strictly separate (a) "Double Luck (Gettier)" (bad luck defeats the basis, then independent good luck makes P true anyway -> tag "epistemic-luck" / "gettier-problem") from (b) "Environmental Luck (Fake-Barn)" (genuine direct perception/method succeeds, yet surrounding decoys make error too easy in nearby worlds -> tag "fake-barns" and "epistemic-safety", NOT "epistemic-luck").',
      'Return strictly valid JSON matching:',
      '{',
      '  "targetBelief": "Concise proposition P believed by the agent",',
      '  "belief": { "holds": true, "reason": "1 concise clause" },',
      '  "truth": { "holds": true, "reason": "1 concise clause" },',
      '  "justification": { "holds": true, "reason": "1 concise clause" },',
      '  "luckProfile": "Safe & Apt | Double Luck (Gettier) | Environmental Luck (Fake-Barn) | Benign Epistemic Luck | Unreliable / Defeated",',
      '  "verdict": "Genuine Knowledge | Gettierized JTB | Unsafe True Belief | Justified False Belief | Mere True Belief (Lucky Hunch) | False & Unjustified",',
      '  "nearbyWorldTest": "1-2 sentences testing what happens in nearby possible worlds (Safety/Sensitivity/Aptness)",',
      '  "relatedConceptIds": ["subset of exact IDs: jtb, gettier-problem, epistemic-luck, opportunity-luck, fake-barns, epistemic-safety, epistemic-closure, virtue-epistemology, aptness, fallible-justification, no-false-lemmas, reliabilism, second-person-epistemology, recognition, partial-opacity, the-look, face-alterity"]',
      '}'
    ].join('\n');

    const llm = await invokeLLMWithFailover(
      { systemPrompt, userPrompt: `Scenario to diagnose:\n${scenario}`, jsonMode: true, temperature: 0.2, maxTokens: 540, signal },
      preferredProvider
    );
    const p = extractJsonObject(llm.text);
    const allowedConcepts = new Set(['jtb', 'gettier-problem', 'epistemic-luck', 'opportunity-luck', 'fake-barns', 'epistemic-safety', 'epistemic-closure', 'virtue-epistemology', 'aptness', 'fallible-justification', 'no-false-lemmas', 'reliabilism', 'second-person-epistemology', 'recognition', 'partial-opacity', 'the-look', 'face-alterity']);
    const mappedConcepts = Array.isArray(p.relatedConceptIds)
      ? p.relatedConceptIds
          .map(id => (id === 'safety-sensitivity' ? 'epistemic-safety' : id))
          .filter(id => allowedConcepts.has(id))
      : [];

    return {
      ok: true,
      provider: llm.provider,
      model: llm.model,
      failoverUsed: llm.failoverUsed,
      data: {
        targetBelief: strOr(p.targetBelief, 'Target proposition P', 180),
        belief: { holds: Boolean(p.belief?.holds ?? true), reason: strOr(p.belief?.reason, 'Evaluated from scenario.', 180) },
        truth: { holds: Boolean(p.truth?.holds ?? false), reason: strOr(p.truth?.reason, 'Evaluated from scenario.', 180) },
        justification: { holds: Boolean(p.justification?.holds ?? false), reason: strOr(p.justification?.reason, 'Evaluated from scenario.', 180) },
        luckProfile: strOr(p.luckProfile, 'Evaluated', 80),
        verdict: strOr(p.verdict, 'Diagnostic Complete', 80),
        nearbyWorldTest: strOr(p.nearbyWorldTest, 'Consider whether the belief-forming method still tracks truth in nearby counterfactual worlds.', 380),
        relatedConceptIds: mappedConcepts.length > 0 ? [...new Set(mappedConcepts)].slice(0, 3) : ['gettier-problem', 'epistemic-safety']
      }
    };
  }

  if (task === 'bayes_translate') {
    const claim = strOr(input.claim, '', 600);
    if (claim.length < 8) {
      throw Object.assign(new Error('Describe a diagnostic claim or real-world signal to parameterize.'), { status: 400 });
    }

    const systemPrompt = [
      'You are a Bayesian epistemology coach translating an everyday, medical, forensic, or scientific scenario into realistic teaching parameters for a base-rate visualizer.',
      'Constrain integer percentages strictly to slider bounds: priorPct in [1, 90], sensPct in [50, 99], fprPct in [1, 45].',
      'Return strictly valid JSON:',
      '{',
      '  "hypothesis": "Short label for H (max 55 chars)",',
      '  "evidence": "Short label for positive signal E (max 55 chars)",',
      '  "priorPct": 4,',
      '  "sensPct": 92,',
      '  "fprPct": 10,',
      '  "rationale": "2 concise sentences explaining why this base rate and false-positive rate are plausible and what base-rate lesson they illustrate."',
      '}'
    ].join('\n');

    const llm = await invokeLLMWithFailover(
      { systemPrompt, userPrompt: `Scenario:\n${claim}`, jsonMode: true, temperature: 0.25, maxTokens: 380, signal },
      preferredProvider
    );
    const p = extractJsonObject(llm.text);
    const priorPct = clampInt(p.priorPct, 1, 90, 5);
    const sensPct = clampInt(p.sensPct, 50, 99, 90);
    const fprPct = clampInt(p.fprPct, 1, 45, 10);
    const tp = (priorPct / 100) * (sensPct / 100);
    const fp = (1 - priorPct / 100) * (fprPct / 100);
    const posteriorPct = Number(((tp / Math.max(1e-9, tp + fp)) * 100).toFixed(1));

    return {
      ok: true,
      provider: llm.provider,
      model: llm.model,
      failoverUsed: llm.failoverUsed,
      data: {
        hypothesis: strOr(p.hypothesis, 'Target Hypothesis H', 70),
        evidence: strOr(p.evidence, 'Positive Signal E', 70),
        priorPct,
        sensPct,
        fprPct,
        posteriorPct,
        rationale: strOr(p.rationale, 'Base-rate prior weighed against true hits and false alarms.', 360)
      }
    };
  }

  if (task === 'demarcate_claim') {
    const claim = strOr(input.claim, '', 600);
    if (claim.length < 8) {
      throw Object.assign(new Error('Enter a hypothesis or claim to test for falsifiability.'), { status: 400 });
    }

    const systemPrompt = [
      'You are Karl Popper\'s philosophy of science lab evaluator.',
      'Audit the user\'s claim for empirical falsifiability vs. ad hoc immunization.',
      'Return strictly valid JSON:',
      '{',
      '  "classification": "falsifiable | adhoc | ambiguous",',
      '  "shortClaimLabel": "3-5 word summary for canvas probe badge",',
      '  "label": "Bold Falsifiable Claim | Ad Hoc Immunized / Unfalsifiable | Vague / Needs Risky Threshold",',
      '  "potentialFalsifier": "Concrete observable test outcome that WOULD refute the claim (or why none is currently permitted)",',
      '  "immunizationAudit": "1-2 sentences diagnosing risky predictive content vs. built-in escape clauses",',
      '  "sharpenedClaim": "A rewritten version of the claim that makes a bold, risky, empirically falsifiable prediction"',
      '}'
    ].join('\n');

    const llm = await invokeLLMWithFailover(
      { systemPrompt, userPrompt: `Claim to audit:\n${claim}`, jsonMode: true, temperature: 0.25, maxTokens: 460, signal },
      preferredProvider
    );
    const p = extractJsonObject(llm.text);
    const rawClass = String(p.classification || '').toLowerCase();
    const classification = rawClass === 'adhoc' ? 'adhoc' : rawClass === 'falsifiable' ? 'falsifiable' : 'ambiguous';

    return {
      ok: true,
      provider: llm.provider,
      model: llm.model,
      failoverUsed: llm.failoverUsed,
      data: {
        classification,
        shortClaimLabel: strOr(p.shortClaimLabel, claim.slice(0, 34), 40),
        label: strOr(p.label, classification === 'adhoc' ? 'Ad Hoc Immunized / Unfalsifiable' : 'Falsifiability Audit', 90),
        potentialFalsifier: strOr(p.potentialFalsifier, 'Specify an observation incompatible with the hypothesis.', 320),
        immunizationAudit: strOr(p.immunizationAudit, 'Evaluated for empirical risk and refutability.', 340),
        sharpenedClaim: strOr(p.sharpenedClaim, claim, 340)
      }
    };
  }

  if (task === 'social_audit') {
    const scenario = strOr(input.scenario, '', 700);
    if (scenario.length < 10) {
      throw Object.assign(new Error('Describe a testimony, media, or community scenario to audit.'), { status: 400 });
    }

    const systemPrompt = [
      'You are a social epistemologist applying Thomas Reid, David Hume, Miranda Fricker (2007), and C. Thi Nguyen (2020).',
      'Diagnose whether the scenario exhibits: (a) "healthy" calibrated diverse testimony, (b) "bubble" (passive omission of outside voices, curable by exposure), (c) "echo" (Nguyen echo chamber: active pre-emptive distrust of outsiders causing contrary evidence to rebound), or (d) "injustice" (Fricker testimonial/hermeneutical injustice deflating speaker credibility via identity prejudice).',
      'Return strictly valid JSON:',
      '{',
      '  "regime": "healthy | bubble | echo | injustice",',
      '  "label": "Healthy Diverse Network | Epistemic Bubble (Passive Omission) | Echo Chamber (Pre-Emptive Distrust) | Testimonial Injustice (Credibility Deficit)",',
      '  "mechanism": "1-2 sentences explaining how testimony/evidence is processed, omitted, deflected, or muted",',
      '  "reidHumeNote": "1 concise sentence contrasting default trust vs. track-record calibration here",',
      '  "remedy": "1 concise sentence prescribing the exact epistemic repair (mere exposure vs. trust-bridging vs. anti-prejudice credibility correction)"',
      '}'
    ].join('\n');

    const llm = await invokeLLMWithFailover(
      { systemPrompt, userPrompt: `Social testimony scenario:\n${scenario}`, jsonMode: true, temperature: 0.25, maxTokens: 460, signal },
      preferredProvider
    );
    const p = extractJsonObject(llm.text);
    const rawRegime = String(p.regime || '').toLowerCase();
    const regime = ['healthy', 'bubble', 'echo', 'injustice'].includes(rawRegime) ? rawRegime : 'echo';

    return {
      ok: true,
      provider: llm.provider,
      model: llm.model,
      failoverUsed: llm.failoverUsed,
      data: {
        regime,
        label: strOr(p.label, 'Social Epistemology Diagnosis', 90),
        mechanism: strOr(p.mechanism, 'Analyzed information flow and credibility weights across speakers.', 320),
        reidHumeNote: strOr(p.reidHumeNote, 'Weighs speaker track records against social trust structure.', 240),
        remedy: strOr(p.remedy, 'Restore independent cross-checking and fair credibility attribution.', 280)
      }
    };
  }

  if (task === 'other_audit') {
    const scenario = strOr(input.scenario, '', 700);
    if (scenario.length < 10) {
      throw Object.assign(new Error('Describe an interpersonal, institutional, or relational encounter to diagnose.'), { status: 400 });
    }

    const systemPrompt = [
      'You are an epistemologist synthesizing Hegel (Anerkennung), Heidegger (Mitsein / das Man), Sartre (The Look), Levinas (The Face), Deleuze (Other-Structure), and Manuel DeLanda (Relations of Exteriority).',
      'Diagnose which intersubjective regime best captures the scenario:',
      '- "mitsein": Shared practical world / frame prior (or Tournier collapse when isolated from Others).',
      '- "look": Asymmetric second-personal exposure, Sartre\'s Look/objectification, OR Levinas\'s Face resisting totalizing stereotypes.',
      '- "recognition": Hegel\'s Master-Servant coerced impasse vs. uncoerced Common Knowledge Anerkennung.',
      '- "assemblage": DeLanda\'s relations of exteriority (detachable autonomy vs. rigid Hegelian interiority / over-territorialized das Man).',
      'Return strictly valid JSON:',
      '{',
      '  "mode": "mitsein | look | recognition | assemblage",',
      '  "encounterLens": "sartre | levinas",',
      '  "topology": "exterior | interior",',
      '  "coercionPct": 70,',
      '  "mutualSignal": false,',
      '  "territorializationPct": 45,',
      '  "headline": "Concise regime label (max 70 chars)",',
      '  "epistemicAxis": "Kind of knowing & stratum (e.g., 2nd-Personal Acquaintance · Token Encounter Update)",',
      '  "diagnosis": "2 concise sentences reconciling the thinkers involved through modern epistemology (Safety, Common Knowledge, Partial Opacity, or Capacities).",',
      '  "remedy": "1 concise sentence stating how to preserve autonomy, humility (P < 1), or symmetric warrant."',
      '}'
    ].join('\n');

    const llm = await invokeLLMWithFailover(
      { systemPrompt, userPrompt: `Interpersonal/social scenario:\n${scenario}`, jsonMode: true, temperature: 0.25, maxTokens: 480, signal },
      preferredProvider
    );
    const p = extractJsonObject(llm.text);
    const rawMode = String(p.mode || '').toLowerCase();
    const mode = ['mitsein', 'look', 'recognition', 'assemblage'].includes(rawMode) ? rawMode : 'recognition';
    return {
      ok: true,
      provider: llm.provider,
      model: llm.model,
      failoverUsed: llm.failoverUsed,
      data: {
        mode,
        encounterLens: String(p.encounterLens || '').toLowerCase() === 'levinas' ? 'levinas' : 'sartre',
        topology: String(p.topology || '').toLowerCase() === 'interior' ? 'interior' : 'exterior',
        coercionPct: clampInt(p.coercionPct, 0, 100, 60),
        mutualSignal: Boolean(p.mutualSignal),
        territorializationPct: clampInt(p.territorializationPct, 0, 100, 45),
        headline: strOr(p.headline, 'Intersubjectivity Regime Diagnosis', 85),
        epistemicAxis: strOr(p.epistemicAxis, 'Modern Epistemological Stratum', 95),
        diagnosis: strOr(p.diagnosis, 'Analyzed frame prior, second-personal address, modal equilibrium, and network topology.', 360),
        remedy: strOr(p.remedy, 'Preserve uncoerced mutual signaling, partial opacity (P < 1), and open exteriority.', 280)
      }
    };
  }

  if (task === 'grounding_compare') {
    const query = strOr(input.query, 'Compare Edmund Gettier (1963) and Alvin Goldman (1976) on why justified true belief fails.', 500);

    const ungroundedSys = [
      'Answer the epistemology question in 65–90 words using ONLY your internal parametric memory (no external corpus is attached).',
      'Cite publication years, venues, or works from memory.',
      'Return valid JSON: { "answer": "string", "confidenceNote": "1 short sentence explaining how parametric next-token prediction handled this without a source index" }'
    ].join('\n');

    const groundedSys = [
      'Answer the epistemology question in 70–100 words strictly tethered to the VERIFIED_BIBLIOGRAPHY below.',
      'Every bibliographic or historical claim MUST cite its exact [SRC-ID] tag in brackets (e.g. [SRC-GETTIER-1963], [SRC-GOLDMAN-1976]).',
      `CRITICAL HALLUCINATION GUARD: If the user asks about an author, monograph, DOI, or theorem NOT present in VERIFIED_BIBLIOGRAPHY, begin your answer with "OUTSIDE_VERIFIED_CORPUS: " followed by 2 clear sentences stating (1) that the requested author/work/DOI has zero match across the ${VERIFIED_BIBLIOGRAPHY.length} verified primary sources, and (2) naming the closest verified works checked (with their [SRC-ID] tags) rather than fabricating details.`,
      'VERIFIED_BIBLIOGRAPHY:',
      JSON.stringify(VERIFIED_BIBLIOGRAPHY.map(({ works, claim }) => ({ works, claim }))),
      'Return JSON with answer and citations. Copy each cited works record exactly into citations, including id, author, work and year. Include the corresponding [SRC-ID] in answer. Use an empty list on abstention.'
    ].join('\n');

    const [ungroundedRes, groundedRes] = await Promise.all([
      invokeLLMWithFailover(
        { systemPrompt: ungroundedSys, userPrompt: query, jsonMode: true, temperature: 0.55, maxTokens: 360, signal },
        preferredProvider
      ),
      invokeLLMWithFailover(
        { systemPrompt: groundedSys, userPrompt: query, jsonMode: true, temperature: 0.1, maxTokens: 900, signal },
        preferredProvider
      )
    ]);

    const uJson = extractJsonObject(ungroundedRes.text);
    const gJson = extractJsonObject(groundedRes.text);
    const uAnswer = strOr(uJson.answer, ungroundedRes.text, 1100);
    const gAnswer = strOr(gJson.answer, '', 1100);
    const audit = verifyCitationsAgainstCorpus(gAnswer, query, gJson.citations);

    return {
      ok: true,
      provider: groundedRes.provider,
      model: groundedRes.model,
      failoverUsed: groundedRes.failoverUsed || ungroundedRes.failoverUsed,
      data: {
        corpusSize: VERIFIED_BIBLIOGRAPHY.length,
        ungrounded: {
          answer: uAnswer,
          note: strOr(uJson.confidenceNote, 'Generated purely from parametric token weights without source retrieval.', 220),
          audit: verifyCitationsAgainstCorpus(uAnswer, query)
        },
        grounded: {
          answer: audit.cleanedDisplayAnswer,
          audit
        }
      }
    };
  }

  if (task === 'generate_case') {
    const focus = strOr(input.focus, 'mixed post-Gettier, Fake Barns, Stopped Clock, Bayesian base-rate, or Kripke common knowledge', 240);
    const avoidTitles = Array.isArray(input.avoidTitles) ? input.avoidTitles.slice(0, 14) : [];

    const systemPrompt = [
      'You author crisp, vivid 3-sentence analytical epistemology diagnostic cases (in the spirit of Gettier, Goldman, Sosa, Goodman, BonJour, Nozick/Moore Closure, Popper, and Fricker) for a university Mastery Lab.',
      'Avoid repeating any scenario theme in avoidTitles. Pick a fresh everyday domain (aviation, harbor lighthouse, museum restoration, hospital paging, mountain weather station, robotics lab, cryptography).',
      'Design 4 distinct answer choices where exactly ONE option (index 0..3) accurately diagnoses the epistemic status.',
      'Include a 1-sentence Socratic nudge (hint for a wrong 1st attempt that does NOT name the answer index) and a clear 2-sentence explanation.',
      'ZERO-BASED INDEXING FOR DEEP LINK: reviewCh MUST be 0-indexed (0=Ch 1 Kinds, 1=Ch 2 JTB, 2=Ch 3 Gettier, 3=Ch 4 Barns/Safety, 4=Ch 5 Rationalism/Empiricism, 5=Ch 6 Agrippa, 6=Ch 7 Skepticism, 7=Ch 8 Bayesian, 8=Ch 9 Popper/Kuhn, 9=Ch 10 Epistemic Logic, 10=Ch 11 Social/Testimony, 11=Ch 12 AI/Grounding, 12=Ch 13 The Other/Intersubjectivity, 13=Ch 14 Value/Stakes/Paradoxes/Pramana) and reviewBeat MUST be 0-indexed (0..3 for Steps 1..4).',
      'Return strictly valid JSON:',
      '{',
      '  "badge": "AI Case · <Topic>",',
      '  "title": "Case <Letter>: <Short Vivid Title>",',
      '  "scenario": "2-3 vivid sentences setting up belief, evidence, and actual world facts.",',
      '  "question": "Does the agent know that P? Diagnose the epistemic status:",',
      '  "options": ["Option A", "Option B", "Option C", "Option D"],',
      '  "answer": 1,',
      '  "nudge": "1-sentence Socratic hint pointing to the key condition without giving away the letter",',
      '  "explain": "2-sentence rigorous explanation of why the correct diagnosis holds.",',
      '  "reviewCh": 3,',
      '  "reviewBeat": 1',
      '}'
    ].join('\n');

    const userPrompt = JSON.stringify({ focus, avoidTitles });
    const llm = await invokeLLMWithFailover(
      { systemPrompt, userPrompt, jsonMode: true, temperature: 0.65, maxTokens: 580, signal },
      preferredProvider
    );
    const p = extractJsonObject(llm.text);
    const opts = Array.isArray(p.options) && p.options.length === 4
      ? p.options.map((o, idx) => strOr(o, `Diagnostic option ${idx + 1}`, 220))
      : [
          'Genuine knowledge — belief is true, justified, and safely tracks reality across nearby worlds',
          'Justified true belief WITHOUT knowledge — double luck / environmental luck severs warrant from truth',
          'Justified false belief — strong evidential support for a proposition that is false',
          'Mere true belief (lucky hunch) — true by coincidence without adequate evidential grounds'
        ];

    return {
      ok: true,
      provider: llm.provider,
      model: llm.model,
      failoverUsed: llm.failoverUsed,
      data: {
        badge: strOr(p.badge, 'AI Transfer Case', 48),
        title: strOr(p.title, 'AI Transfer Case: Novel Scenario', 90),
        scenario: strOr(p.scenario, 'An engineer reads a calibrated pressure gauge showing safe levels, unaware its sensor jammed an hour earlier while a backup valve independently vented pressure to that exact safe reading.', 520),
        question: strOr(p.question, 'What is the sharpest epistemological diagnosis of this belief?', 180),
        options: opts,
        answer: clampInt(p.answer, 0, 3, 1),
        nudge: strOr(p.nudge, 'Ask what the agent\'s belief-forming method would report in a nearby possible world where the backup factor had not intervened.', 260),
        explain: strOr(p.explain, 'Although the belief is both true and supported by prima facie good evidence, its truth is disconnected from the defective basis, failing post-Gettier modal safety and aptness.', 420),
        reviewCh: clampInt(p.reviewCh, 0, 13, 3),
        reviewBeat: clampInt(p.reviewBeat, 0, 3, 1)
      }
    };
  }

  if (task === 'quiz_debrief') {
    const summary = input.summary && typeof input.summary === 'object' ? input.summary : {};
    const systemPrompt = [
      'You are an encouraging, incisive epistemology seminar coach reviewing a learner\'s Mastery Lab performance and credence calibration.',
      'Use qualitative feedback only. Counts, accuracy and confidence are rendered directly by the application. Do not invent or restate numerical results.',
      'Pay exact attention to missedOrAssistedDetails (each entry gives the exact question topic/stem and its 0-based reviewCh and reviewBeat!). Do NOT confuse a Justification/Lucky-Guess miss with JTB Sufficiency.',
      'ZERO-BASED INDEXING RULE: In recommendedReviews, chapterIndex MUST be 0-indexed (0 = Ch 1 Kinds, 1 = Ch 2 JTB & Sufficiency, 2 = Ch 3 Gettier, 3 = Ch 4 Barns & Safety, 4 = Ch 5 Rationalism/Empiricism, 5 = Ch 6 Agrippa, 6 = Ch 7 Skepticism, 7 = Ch 8 Bayesian, 8 = Ch 9 Popper & Kuhn, 9 = Ch 10 Epistemic Logic, 10 = Ch 11 Social & Testimony, 11 = Ch 12 AI & Grounding, 12 = Ch 13 The Other & Intersubjectivity, 13 = Ch 14 Value, Stakes, Paradoxes & Pramana) and beatIndex MUST be 0-indexed (0 = Step 1, 1 = Step 2, 2 = Step 3, 3 = Step 4).',
      'Analyze (a) their calibration gap (comparing mean confidence % vs. 1st-try accuracy %) and (b) exact conceptual patterns across 1st-try hits vs. missed/assisted items.',
      'Return strictly valid JSON:',
      '{',
      '  "calibrationHeadline": "Short verdict on epistemic calibration (max 75 chars)",',
      '  "calibrationAnalysis": "2 concise sentences analyzing their credence % vs. actual first-try accuracy",',
      '  "strengths": ["1-2 specific conceptual strengths demonstrated"],',
      '  "blindSpots": ["1-2 specific conceptual distinctions to sharpen based on exact missed items"],',
      '  "recommendedReviews": [',
      '    { "chapterIndex": 1, "beatIndex": 1, "topic": "Justification vs. Lucky Guess", "reason": "1 short clause" }',
      '  ],',
      '  "followUpChallenge": "1 thought-provoking reflection question tailored to their profile"',
      '}'
    ].join('\n');

    const llm = await invokeLLMWithFailover(
      { systemPrompt, userPrompt: JSON.stringify(summary), jsonMode: true, temperature: 0.25, maxTokens: 540, signal },
      preferredProvider
    );
    const p = extractJsonObject(llm.text);

    // Deterministic index normalization: ensure label and 0-based (chapterIndex, beatIndex) NEVER disagree!
    const rawRecs = Array.isArray(p.recommendedReviews) ? p.recommendedReviews.slice(0, 2) : [];
    const recs = rawRecs.map(r => {
      let chIdx = clampInt(r.chapterIndex, 0, 13, 1);
      let bIdx = clampInt(r.beatIndex, 0, 3, 1);
      // If LLM included an explicit "Ch X, Step Y" in label/topic, trust the human-readable numbers (X-1, Y-1)
      const rawLabel = String(r.label || r.topic || '');
      const m = rawLabel.match(/\bCh(?:apter)?\s*(\d{1,2})\s*(?:[·,/-]\s*Step\s*(\d))?/i);
      if (m) {
        const parsedCh = Number(m[1]) - 1;
        if (parsedCh >= 0 && parsedCh <= 13) chIdx = parsedCh;
        if (m[2]) {
          const parsedStep = Number(m[2]) - 1;
          if (parsedStep >= 0 && parsedStep <= 3) bIdx = parsedStep;
        }
      }
      const cleanTopic = strOr(
        String(r.topic || r.label || '').replace(/^Ch(?:apter)?\s*\d{1,2}\s*(?:[·,:-]\s*Step\s*\d\s*[:·-]?\s*)?/i, ''),
        CHAPTER_SHORT_TITLES[chIdx].split(': ')[1] || 'Interactive Lab',
        46
      );
      return {
        chapterIndex: chIdx,
        beatIndex: bIdx,
        label: `Ch ${chIdx + 1}, Step ${bIdx + 1}: ${cleanTopic}`,
        reason: strOr(r.reason, 'Reinforce this distinction in the interactive stage.', 160)
      };
    });

    return {
      ok: true,
      provider: llm.provider,
      model: llm.model,
      failoverUsed: llm.failoverUsed,
      data: {
        calibrationHeadline: strOr(p.calibrationHeadline, 'Epistemic Calibration Summary', 100),
        calibrationAnalysis: strOr(p.calibrationAnalysis, 'Compare your stated credences against first-try accuracy across chapters.', 360),
        strengths: Array.isArray(p.strengths) ? p.strengths.map(s => strOr(s, '', 170)).filter(Boolean).slice(0, 2) : [],
        blindSpots: Array.isArray(p.blindSpots) ? p.blindSpots.map(s => strOr(s, '', 170)).filter(Boolean).slice(0, 2) : [],
        recommendedReviews: recs,
        followUpChallenge: strOr(p.followUpChallenge, 'How should a fallibilist adjust their credence after discovering an undetected defeater nearby?', 280)
      }
    };
  }

  throw Object.assign(new Error(`Unsupported AI task: "${task}"`), { status: 400 });
}

// ---------------------------------------------------------------------------
// 5. Lightweight Local Rate Limiter & HTTP Request Router
// ---------------------------------------------------------------------------
const rateWindowMs = 60000;
const maxReqPerWindow = 36;
const maxConcurrentAi = 6;
let activeAiCount = 0;
const ipTimestamps = new Map();

function checkRateLimit(ip, cost = 1) {
  const now = Date.now();
  // Prune stale IP buckets to prevent unbounded memory growth
  if (ipTimestamps.size > 64) {
    for (const [k, arr] of ipTimestamps.entries()) {
      const kept = arr.filter(ts => now - ts < rateWindowMs);
      if (kept.length === 0) ipTimestamps.delete(k);
      else ipTimestamps.set(k, kept);
    }
  }
  const list = (ipTimestamps.get(ip) || []).filter(ts => now - ts < rateWindowMs);
  if (list.length + cost > maxReqPerWindow) {
    ipTimestamps.set(ip, list);
    return false;
  }
  for (let i = 0; i < cost; i++) list.push(now);
  ipTimestamps.set(ip, list);
  return true;
}

function isAllowedOrigin(req, hosted) {
  const origin = req.headers.origin;
  if (hosted) {
    if (!origin) return req.method === 'GET';
    return !!req.headers.host && origin === 'https://' + req.headers.host;
  }
  if (!origin) return true;
  return /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin);
}

function sendJson(res, status, payload) {
  if (res.writableEnded) return;
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  });
  res.end(JSON.stringify(payload));
}

function readJsonBody(req, maxBytes = 32 * 1024) {
  return new Promise((resolve, reject) => {
    let total = 0;
    let rejected = false;
    const chunks = [];
    req.on('data', chunk => {
      total += chunk.length;
      // Drain without buffering the remainder. Closing the socket here
      // races the JSON response when the client is still uploading.
      if (rejected) return;
      if (total > maxBytes) {
        rejected = true;
        chunks.length = 0;
        reject(Object.assign(new Error('Request payload exceeds 32 KB limit.'), { status: 413 }));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (rejected) return;
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch (_) {
        reject(Object.assign(new Error('Malformed JSON body.'), { status: 400 }));
      }
    });
    req.on('error', err => {
      if (!rejected) reject(err);
    });
  });
}

export function createEpistemologyServer({ hosted = false } = {}) {
  return http.createServer(async (req, res) => {
    const urlPath = (req.url || '/').split('?')[0];

    if (urlPath === '/api/bibliography' && req.method === 'GET') {
      sendJson(res, 200, {
        ok: true,
        count: VERIFIED_BIBLIOGRAPHY.length,
        sources: VERIFIED_BIBLIOGRAPHY.map(b => ({
          id: b.id,
          author: b.author,
          year: b.year,
          work: b.work,
          works: b.works,
          claim: b.claim,
          doi: b.doi || null
        }))
      });
      return;
    }

    if (urlPath.startsWith('/api/ai/')) {
      if (!isAllowedOrigin(req, hosted)) {
        sendJson(res, 403, { ok: false, error: 'Forbidden origin.' });
        return;
      }

      if (req.method === 'OPTIONS') {
        res.writeHead(204, {
          'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type',
          'X-Content-Type-Options': 'nosniff'
        });
        res.end();
        return;
      }

      if (urlPath === '/api/ai/status' && req.method === 'GET') {
        const cfg = getProviderConfig();
        sendJson(res, 200, {
          ok: true,
          available: cfg.available,
          defaultProvider: cfg.defaultProvider,
          providers: {
            grok: { configured: Boolean(cfg.grokKey), model: cfg.grokModel },
            gemini: { configured: Boolean(cfg.geminiKey), model: cfg.geminiModel }
          }
        });
        return;
      }

      if (urlPath === '/api/ai/epistemology' && req.method === 'POST') {
        const clientIp = req.socket?.remoteAddress || 'local';
        if (activeAiCount >= maxConcurrentAi) {
          sendJson(res, 429, { ok: false, error: 'Too many concurrent AI requests in flight. Please wait for the active query.' });
          return;
        }

        const reqAbort = new AbortController();
        res.on('close', () => {
          if (!res.writableEnded) reqAbort.abort();
        });

        activeAiCount++;
        try {
          const body = await readJsonBody(req);
          const cost = body?.task === 'grounding_compare' ? 2 : 1;
          if (!checkRateLimit(clientIp, cost)) {
            sendJson(res, 429, { ok: false, error: 'Rate limit reached (max 36 upstream AI calls/minute). Please wait a moment.' });
            return;
          }
          const result = await handleEpistemologyTask(body, reqAbort.signal);
          sendJson(res, 200, result);
        } catch (err) {
          if (!reqAbort.signal.aborted) {
            const status = Number.isInteger(err.status) && err.status >= 400 && err.status < 600 ? err.status : 502;
            sendJson(res, status, {
              ok: false,
              ...(status === 413 ? { status: 'PAYLOAD_TOO_LARGE', maxBytes: 32 * 1024 } : {}),
              error: err.message || 'AI request failed.'
            });
          }
        } finally {
          activeAiCount = Math.max(0, activeAiCount - 1);
        }
        return;
      }

      sendJson(res, 404, { ok: false, error: 'Unknown API endpoint.' });
      return;
    }

    // On Vercel, only the two pages in the build output are public.
    if (hosted) return sendJson(res, 404, { ok: false, error: 'Unknown API endpoint.' });
    let decodedRel = 'index.html';
    try {
      decodedRel = urlPath === '/' ? 'index.html' : decodeURIComponent(urlPath).replace(/^\/+/, '');
    } catch (_) {
      res.writeHead(400, { 'X-Content-Type-Options': 'nosniff' });
      res.end('Bad request');
      return;
    }
    const fp = path.resolve(root, decodedRel);
    const relToRoot = path.relative(root, fp);
    const touchesDotfile = relToRoot.split(/[\\/]/).some(seg => seg.startsWith('.'));
    if (
      touchesDotfile ||
      relToRoot.startsWith('..') ||
      path.isAbsolute(relToRoot) ||
      !fs.existsSync(fp) ||
      fs.statSync(fp).isDirectory()
    ) {
      res.writeHead(404, { 'X-Content-Type-Options': 'nosniff' });
      res.end('Not found');
      return;
    }
    const ext = path.extname(fp);
    res.writeHead(200, {
      'Content-Type': mime[ext] || 'application/octet-stream',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff'
    });
    fs.createReadStream(fp).pipe(res);
  });
}

export { VERIFIED_BIBLIOGRAPHY, verifyCitationsAgainstCorpus };

const isDirectMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectMain) {
  const srv = createEpistemologyServer();
  srv.listen(port, '127.0.0.1', () => {
    const cfg = getProviderConfig();
    console.log(`Epistemology Tutorial running at http://localhost:${port}/ (AI available: ${cfg.available}, default: ${cfg.defaultProvider})`);
  });
}
