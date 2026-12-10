'use strict';
/**
 * Rule-based document classifier for the KM100 OJT scan archive.
 *
 * Windows.Media.Ocr output is noisy (scanner skew, stamp overlays, rotated
 * pages, Filipino forms), so every rule is intentionally tolerant and scores
 * add up. A page is mapped to exactly one prescribed requirement by default;
 * only a page that explicitly carries two document titles is allowed to
 * satisfy two rows.
 *
 * The classifier only returns a category when there is positive evidence:
 * unknown pages are left unmapped instead of being force-fitted into a
 * requirement.
 */

const CATEGORY_NAMES = {
  1: 'TESDA Registration Form / Learners Profile Form (MIS 03-01)',
  2: 'Birth Certificate NSO/PSA (For Married women bring Marriage Certificate)',
  3: 'Transcript of Records / Form 137 / Diploma / ALS Certificate (High School or College)',
  4: '1pc. Passport Size Picture (White Background, with collar, no eyeglasses)',
  5: 'Valid ID (Government Issued) / Barangay Clearance / Cedula',
  6: 'Barangay Indigency / Certificate of Residency',
  7: 'Medical Certificate / Health Clearance',
};

function normalize(text) {
  return String(text || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Weighted OCR-tolerant rules. A single hit is usually enough for a strong,
 * unambiguous title (10 points); weaker layout words add supporting evidence.
 */
const RULES = [
  // 1 — TESDA Learners Profile / Registration Form (MIS 03-01)
  { cat: 1, weight: 10, patterns: [/learners? profile/, /learner s profile/, /mis 0?3 0?1/] },
  { cat: 1, weight: 6, patterns: [/registration form/, /unique learner identifier/, /uli number/, /t2mis/, /t2ws/] },
  { cat: 1, weight: 4, patterns: [/entry date/, /learner trainee student clients classification/, /trainee classification/, /4ps beneficiary/, /displaced workers/, /type of disability/, /name qualification/] },
  { cat: 1, weight: 3, patterns: [/technical education and skills development authority/, /\btesda\b/, /auto generated/] },

  // 2 — Birth certificate / PSA / marriage certificate
  { cat: 2, weight: 12, patterns: [
      /certificate of live birth/, /certif.{0,5}cate of (live|1ive|l1ve) birth/,
      /certificate of .{0,6}birth/, /cert.{0,4}c[a-z]{0,4}te of .{0,6}b[a-z ]{0,4}rth/,
      /certificate of marriage/, /marriage certificate/, /certificate of .{0,6}marriage/,
      /municipal form no 9?7/, /marriage contract/, /marriage registry/,
      /name of contracting/,
  ] },
  { cat: 2, weight: 9, patterns: [
      /live birth/, /l[i1l]ve b[a-z ]{0,4}rth/, /l[i1l]ve b1rth/,
      /civil registrar/, /civil registry/, /national statistics office/,
      /philippine statistics authority/, /\bpsa\b/, /birth certificate/,
      /delayed registration of (birth|marriage)/,
      /affidavit (of|for) (paternity|acknowledg|delayed registration)/,
  ] },
  { cat: 2, weight: 5, patterns: [
      /place of birth/, /date of birth/, /mother s name/, /father s name/,
      /maiden name/, /attendant at birth/, /informant/,
      /registry (no|number)/, /documentary stamp/,
  ] },
  { cat: 2, weight: 4, patterns: [/best possible image/, /b[a-z ]{0,2}rth/, /b1rth/, /brth/] },

  // 3 — TOR / Form 137 / Form 138 / Diploma / ALS / graduation
  { cat: 3, weight: 12, patterns: [
      /transcript of records/, /official transcript/, /transcript of record/,
      /form 13[78]/, /form 1 ?3 ?[78]/, /afmm ?1 ?3 ?8/,
      /\bdiplomas?\b/, /als certificate/, /alternative learning system/,
      /certificate of completion/, /certificate of graduation/,
  ] },
  { cat: 3, weight: 8, patterns: [
      /elementary record/, /secondary record/, /permanent record/,
      /report card/, /katibayan/, /katunayan/, /pinatutunayan/,
      /palagiang talaan/, /conferred/, /departamento ng edukasyon/,
      /kagawaran ng edukasyon/, /department of education/,
  ] },
  { cat: 3, weight: 6, patterns: [
      /general average/, /subject areas/, /school year/, /learner reference number/,
      /satisfactorily completed/, /academic track/, /academic strand/,
      /observed values/, /sangay ng lungsod/,
  ] },
  { cat: 3, weight: 4, patterns: [
      /high school/, /senior high/, /junior high/, /college/, /university/,
      /registrar/, /bachelor/, /master/, /doctor/, /graduation/,
  ] },
  { cat: 3, weight: 2, patterns: [/school/] },

  // Literacy & Numeracy Test Answer Sheet (TESDA / KM100 Skills and Training
  // Center, TNT/TLT/OLT) is part of the TESDA Registration Form / Learners
  // Profile packet (MIS 03-01). It is NOT a school transcript or a valid ID.
  { cat: 1, weight: 10, patterns: [
      /literacy and numeracy/, /literacy numeracy/, /literacy test/, /numeracy test/,
      /test answer sheet/,
  ] },

  // 4 — Passport picture (only when the page explicitly documents the photo)
  { cat: 4, weight: 10, patterns: [/passport size/, /passport picture/] },
  { cat: 4, weight: 6, patterns: [/2\s*x\s*2/, /1\s*x\s*1/, /4\s*pcs/, /nametag/, /name tag/, /white background/] },
  { cat: 4, weight: 2, patterns: [/picture/] },

  // 5 — Valid ID / Barangay clearance / Cedula
  // Only a formal Barangay Clearance, cedula or government ID belongs here.
  // Scans of Philippine IDs are frequently low-resolution photos of a card, so
  // Windows OCR drops or corrupts letters ("PAMBANSANG PAGKAKAKH.ANLAN",
  // "Olippine Card", "PHILIPPINE IDENTIFKATIM CARD"). These patterns match the
  // surviving fragments instead of requiring an exact title.
  { cat: 5, weight: 12, patterns: [
      /barangay clearance/, /cedula/, /community tax certificate/,
      /philsys/, /phil\s*sys/, /philid/, /phil\s*id/,
      /philippine (identification|identif\w*) card/,
      /(philippine|phil\w*) (national )?id/,
      /philippine card/, /national id/,
      /pambansang\s+pagka\w*/, /pambansang\s+pagka\w*\s+\w+/,
      /pagkakakilanlan/, /pagkakak\w*lan/, /pagkakak\w*an/,
      /driver\s*s?\s*license/, /drivers\s*license/, /driver license/,
      /drivers?\s+licen\w*/, /non\s*professional\s+driver/, /professional\s+driver/,
      /umid/, /unified multi purpose/,
  ] },
  { cat: 5, weight: 8, patterns: [
      /identification card/, /land transportation office/,
      /voter/, /precinct/, /sss id/, /gsis/, /social security system/,
      /philhealth/, /postal id/, /national id/, /government issued/,
      /pasaporte/, /passport/,
  ] },
  { cat: 5, weight: 5, patterns: [
      /no derogatory/, /no criminal/, /first time jobseekers/,
  ] },

  // 6 — Barangay Indigency / Certificate of Residency
  // A Barangay Certification (residency, character, good moral) is filed here.
  // "good moral" / "law abiding" are only supporting words for a barangay
  // paper; on their own they belong to school certifications, not this row.
  { cat: 6, weight: 12, patterns: [
      /indigency/, /indigent/, /certificate of residency/, /certification of residency/,
      /barangay certification/, /barangay certificate/,
  ] },
  { cat: 6, weight: 8, patterns: [/residency/, /bonafide resident/, /bona fide resident/, /financially incapable/, /low income/] },
  { cat: 6, weight: 3, patterns: [/resident of/, /residence/] },

  // 7 — Medical certificate / health clearance
  { cat: 7, weight: 12, patterns: [/medical certificate/, /health clearance/] },
  { cat: 7, weight: 8, patterns: [
      /chest x ray/, /chest pa/, /x ray/, /medical examination/, /medical exam/,
      /fit to work/, /examined and treated/, /rural health/, /health unit/,
      /physician/, /diagnostic/, /laboratory/, /ecg/, /electrocardiogram/,
      /blood pressure/, /physical examination/,
  ] },
  { cat: 7, weight: 5, patterns: [/diagnosis/, /clinic/, /nurse/, /medical/, /health/] },
];

// A statement about employment is common in legitimate clearances and
// graduation certificates. It is only "unsupported" when the page has no
// stronger signal of its own (see classify()).
const UNSUPPORTED_HARD = /(pre trip check|curriculum vitae|resume|job order)/;
// The only documents allowed in the Valid ID / Barangay Clearance / Cedula row:
// a government-issued ID, a formal Barangay Clearance, or a Cedula. A page that
// merely mentions "barangay" in an address or a requirements checklist is not
// evidence of any of those.
// A Literacy & Numeracy Test answer sheet is printed and administered by the
// TESDA training center (KM100). Such a page is the MIS 03-01 requirement and
// must never be filed as a TOR/school record or as a Valid ID.
const LITERACY_NUMERACY_TITLE = /(literacy and numeracy|literacy numeracy|literacy test|numeracy test|test answer sheet|answer sheet)/;
const LITERACY_NUMERACY_MARKERS = /(\btnt\b|\btlt\b|\bolt\b)/;
const LITERACY_NUMERACY_CONTEXT = /(km ?100|km100|skills and training center|skills training center|technical education and skills development|\btesda\b|literacy and numeracy)/;
// Documents that are legitimately the Valid ID row. Matching is deliberately
// tolerant of the OCR damage common on photographed cards: "PAMBANSANG
// PAGKAKAKH.ANLAN", "Olippine Card", "PHILIPPINE IDENTIFKATIM CARD",
// "DRIVER S LICENSE" and "Drivers License" all count.
const VALID_ID_TITLE = /(barangay clearance|cedula|community tax certificate|philsys|phil\s*sys|philid|phil\s*id|philippine (identification|identif\w*) card|philippine (national )?id|philippine card|national id|pambansang\s+pagka\w*|pagkakakilanlan|pagkakak\w*lan|pagkakak\w*an|driver\s*s?\s*license|drivers\s*license|driver license|drivers?\s+licen\w*|non\s*professional\s+driver|professional\s+driver|umid|unified multi purpose|voter|precinct|sss id|gsis|social security system|philhealth|postal id|government issued|identification card|pasaporte|passport|prc id|professional regulation commission)/;
const UNSUPPORTED_SOFT = /(application for employment|application for employment purposes)/;
const BARANGAY = /(barangay certification|barangay certificate|punong barangay|barangay captain|office of the barangay|barangay hall|barangay clearance|barangay)/;
// A page carrying one of these titles is a single barangay document, even when
// its form fields (date of birth, place of birth) also look like a birth record.
const BARANGAY_TITLE = /(barangay clearance|barangay certification|barangay certificate|barangay indigency|certificate of indigency|certificate of residency|certification of residency)/;
const RESIDENCY_TITLE = /(certificate of residency|certification of residency|barangay indigency|certificate of indigency)/;
const CLEARANCE_MARKERS = /(clearance|good moral|law abiding|no derogatory|no criminal|first time jobseekers)/;
const RESIDENCY_MARKERS = /(residency|bonafide resident|bona fide resident|resident of|resides|residence|indigency|indigent)/;

function classify(text) {
  const t = normalize(text);
  if (t.length < 4) return { cat: 0, cats: [], confidence: 0, scores: {}, reason: 'empty' };
  const scores = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0 };
  for (const rule of RULES) {
    for (const re of rule.patterns) {
      if (re.test(t)) scores[rule.cat] += rule.weight;
    }
  }

  // A long registration form frequently mentions pictures, birth dates and
  // educational attainment. Those supporting words must not outrank the form.
  if (scores[1] >= 10 && /mis 0?3 0?1|learners? profile|registration form/.test(t)) {
    scores[3] = Math.min(scores[3], 3);
    scores[4] = Math.min(scores[4], 2);
    scores[5] = Math.min(scores[5], 3);
    scores[6] = Math.min(scores[6], 3);
    scores[7] = Math.min(scores[7], 3);
  }

  // A birth/marriage certificate page may mention school or a parent's job.
  if (scores[2] >= 10 && /(certificate of live birth|marriage certificate|civil registrar)/.test(t)) {
    scores[3] = Math.min(scores[3], 4);
    scores[5] = Math.min(scores[5], 4);
    scores[6] = Math.min(scores[6], 4);
    scores[7] = Math.min(scores[7], 4);
  }

  // A diploma / TOR / graduation certificate may mention employment.
  if (scores[3] >= 10 && /(transcript of records|\bdiplomas?\b|form 13[78]|katibayan|katunayan|graduation|conferred)/.test(t)) {
    scores[2] = Math.min(scores[2], 4);
    scores[5] = Math.min(scores[5], 4);
    scores[6] = Math.min(scores[6], 4);
    scores[7] = Math.min(scores[7], 4);
  }

  // A medical certificate can contain the word "certificate" and a date of
  // birth; do not let those supporting words pull it into another row.
  if (scores[7] >= 10 && /(medical certificate|health clearance)/.test(t)) {
    scores[2] = Math.min(scores[2], 4);
    scores[3] = Math.min(scores[3], 4);
    scores[5] = Math.min(scores[5], 4);
    scores[6] = Math.min(scores[6], 4);
  }

  // Barangay papers: one page satisfies either the clearance/ID row OR the
  // indigency/residency row, never both. This is the most common source of
  // phantom submissions because a single certification usually says both
  // "bonafide resident" and "good moral character".
  if ((BARANGAY.test(t) || RESIDENCY_TITLE.test(t)) && (scores[2] < 12 || BARANGAY_TITLE.test(t))) {
    let type = 0;
    // An explicit residency/indigency title always owns row 6.
    if (RESIDENCY_TITLE.test(t)) type = 6;
    else if (/(indigency|indigent)/.test(t)) type = 6;
    // A Barangay Certification (residency, character, good moral) is the
    // Certificate of Residency/Indigency requirement (6). Only a formal
    // Barangay Clearance belongs to the Valid ID row (5).
    else if (/barangay (certification|certificate)/.test(t)) type = 6;
    else if (CLEARANCE_MARKERS.test(t)) type = 5;
    else if (RESIDENCY_MARKERS.test(t)) type = 6;
    // Otherwise the barangay word is only an address ("Barangay Taytayan") or
    // an issuing office; it is not a clearance and must stay unmapped.
    // A barangay form prints date/place of birth and school fields, so its
    // supporting words must not outscore the title and file it as a birth
    // record or a school paper.
    if (BARANGAY_TITLE.test(t) && !/(certificate of live birth|birth certificate|civil registrar)/.test(t)) {
      for (const k of [1, 2, 3, 7]) scores[k] = Math.min(scores[k], 4);
    }
    if (type === 5) {
      scores[5] = Math.max(scores[5], 12);
      scores[6] = 0;
    } else if (type === 6) {
      scores[6] = Math.max(scores[6], 12);
      scores[5] = 0;
    }
  }

  // A TESDA registration packet frequently prints the "School Requirements"
  // checklist on the same sheet. The checklist names the other six documents
  // but does not contain them, so the page remains a single TESDA form.
  if (/(school requirements|birth certificate nso psa)/.test(t) &&
      /(registration form|mis 0?3 0?1|learners? profile)/.test(t)) {
    scores[1] = Math.max(scores[1], 12);
    for (const k of [2, 3, 4, 5, 6, 7]) scores[k] = Math.min(scores[k], 3);
  }

  // Browser chrome from a Google Docs / web screenshot can read as
  // "learner's profile" even though the captured page is another document.
  // Ignore that title unless genuine registration-form fields are present.
  if (/(google docs|docs google com|https? )/.test(t) &&
      !/(mis 0?3 0?1|registration form|entry date|unique learner identifier|uli number|t2mis)/.test(t)) {
    scores[1] = 0;
  }

  // The official TESDA registration form header is unmistakable. A page that
  // carries it plus any registration-form field is the TESDA requirement, even
  // when a requirements checklist on the same sheet names other documents.
  if (/(technical educa|technical edu|pangasiwaan sa edukasyong|tesda)/.test(t) &&
      /(registration form|learners? profile|profile form|t2mis|t2ws|unique learner|entry date)/.test(t)) {
    scores[1] = Math.max(scores[1], 14);
    for (const k of [2, 3, 4, 5, 6, 7]) scores[k] = Math.min(scores[k], 4);
  }

  // Literacy & Numeracy Test Answer Sheet: force the TESDA Learners Profile row
  // exclusively. The sheet prints the TESDA / KM100 letterhead and generic
  // academic wording ("school", "qualification"), which would otherwise score
  // for TOR; zero every other row so the page can never leak into 3 or 5.
  if ((LITERACY_NUMERACY_TITLE.test(t) || LITERACY_NUMERACY_MARKERS.test(t)) &&
      LITERACY_NUMERACY_CONTEXT.test(t)) {
    scores[1] = Math.max(scores[1], 20);
    for (const k of [2, 3, 4, 5, 6, 7]) scores[k] = 0;
  }

  // Unmistakable Philippine ID signatures. OCR mangles card titles, so a
  // surviving "pambansang pagka…", "philippine … id/card" or driver's-license
  // phrase is positive proof of the Valid ID row even when the page also shows
  // a date of birth (which would otherwise score for a birth certificate).
  // Medical certificates issued by the LTO are NOT driver's licenses, so the
  // driver signature is ignored when a medical title is present.
  const NATIONAL_ID_TITLE = /(philsys|phil\s*sys|pambansang\s+pagka\w*|philippine\s+(national\s+)?id|philippine\s+(identification|identif\w*)\s*card|philippine card|national id)/;
  const DRIVER_LICENSE_TITLE = /(driver\s*s?\s*license|drivers\s*license|driver license|drivers?\s+licen\w*|non\s*professional\s+driver|professional\s+driver)/;
  const MEDICAL_TITLE = /(medical certificate|medical certification|health clearance|medical examination|medical exam)/;
  // Titles that identify a different prescribed document. An affidavit's
  // notary jurat often quotes the affiants' PhilSys numbers, and a birth
  // certificate or TOR can print an ID number in a data field; neither is a
  // Valid ID submission.
  const NON_ID_DOCUMENT_TITLE = /(affidavit|joint affidavit|subscribed and sworn|notary public|certificate of live birth|certificate of marriage|marriage certificate|civil registrar|transcript of records|official transcript|\bdiplomas?\b|form 13[78]|medical certificate|medical certification|health clearance|medical examination|medical exam|barangay (certification|certificate)|certificate of (indigency|residency)|certification of residency)/;
  // Card titles sit at the top of an ID scan. Compare the position of the ID
  // title with any competing document title so a PhilSys number in a notarial
  // footer cannot turn an affidavit into a Valid ID, while a rotated/low-quality
  // card scan whose title is still near the top is caught.
  const nationalMatch = NATIONAL_ID_TITLE.exec(t);
  const driverMatch = MEDICAL_TITLE.test(t) ? null : DRIVER_LICENSE_TITLE.exec(t);
  let idTitleIndex = -1;
  for (const m of [nationalMatch, driverMatch]) {
    if (m && (idTitleIndex < 0 || m.index < idTitleIndex)) idTitleIndex = m.index;
  }
  const otherMatch = NON_ID_DOCUMENT_TITLE.exec(t);
  const otherTitleIndex = otherMatch ? otherMatch.index : -1;
  const idTitleFirst = idTitleIndex >= 0 && idTitleIndex < 160
    && (otherTitleIndex < 0 || idTitleIndex < otherTitleIndex);
  if (idTitleFirst) {
    scores[5] = Math.max(scores[5], 20);
    for (const k of [1, 2, 3, 4, 6, 7]) scores[k] = Math.min(scores[k], 4);
  }
  if (otherTitleIndex >= 0 && !idTitleFirst) scores[5] = 0;

  // Strict Valid ID row: positive evidence of an actual government ID,
  // Barangay Clearance, or Cedula is required. Any other document type is
  // removed from this row instead of being force-filed by a weak word match.
  if (scores[5] > 0 && !VALID_ID_TITLE.test(t)) scores[5] = 0;

  // A passport-size picture line inside another form is supporting text only.
  if (scores[4] >= 10 && /(learners? profile|registration form|transcript|diploma|medical certificate)/.test(t)) {
    scores[4] = Math.min(scores[4], 4);
  }

  // Remove clearly unrelated training paperwork only when no prescribed
  // document was detected. A Barangay Clearance or graduation certificate
  // that mentions "application for employment" is still a valid submission.
  const ranked = Object.entries(scores).sort((a, b) => b[1] - a[1]);
  const bestScore = ranked[0][1];
  const bestCat = Number(ranked[0][0]);

  if (UNSUPPORTED_HARD.test(t) && bestScore < 8) {
    for (const k of Object.keys(scores)) scores[k] = Math.min(scores[k], 2);
    return { cat: 0, cats: [], confidence: 0, scores, reason: 'unsupported:' + (t.match(UNSUPPORTED_HARD) || [''])[0] };
  }
  if (UNSUPPORTED_SOFT.test(t) && bestScore < 8) {
    for (const k of Object.keys(scores)) scores[k] = Math.min(scores[k], 2);
    return { cat: 0, cats: [], confidence: 0, scores, reason: 'unsupported:' + (t.match(UNSUPPORTED_SOFT) || [''])[0] };
  }

  if (bestScore < 6) return { cat: 0, cats: [], confidence: 0, scores, reason: 'no strong signal' };

  // Explicit composite page: only allow a second category when a second
  // document title is independently present, never from supporting words.
  const explicit = {
    1: /(learners? profile|mis 0?3 0?1|learner s profile)/.test(t),
    2: /(certificate of live birth|certificate of marriage|marriage certificate|civil registrar)/.test(t),
    3: /(transcript of records|official transcript|\bdiplomas?\b|form 13[78]|katibayan|katunayan)/.test(t),
    4: /(passport size|passport picture)/.test(t),
    5: /(barangay clearance|philid|phil\s*id|philippine (identification|identif\w*) card|philippine (national )?id|pambansang\s+pagka\w*|driver\s*s?\s*license|drivers\s*license|drivers?\s+licen\w*|non\s*professional\s+driver|umid|cedula|national id)/.test(t),
    6: /(certificate of residency|certification of residency|indigency)/.test(t),
    7: /(medical certificate|health clearance)/.test(t),
  };
  const cats = [bestCat];
  for (const [cat, re] of Object.entries(explicit)) {
    const n = Number(cat);
    if (n !== bestCat && scores[n] >= 6 && re) cats.push(n);
  }
  // A single barangay page must never satisfy both 5 and 6.
  if (cats.includes(5) && cats.includes(6)) {
    if (RESIDENCY_TITLE.test(t) || /(indigency|indigent)/.test(t) ||
        /barangay (certification|certificate)/.test(t)) {
      cats.splice(cats.indexOf(5), 1);
    } else {
      cats.splice(cats.indexOf(6), 1);
    }
  }

  const confidence = Math.min(1, bestScore / 12);
  return {
    cat: bestCat,
    cats,
    confidence,
    scores,
    reason: 'matched',
  };
}

/** Fingerprint used to collapse duplicate scans of the same physical page. */
function fingerprint(text) {
  const t = normalize(text);
  if (t.length < 30) return t;
  return t.slice(0, 160);
}

function tokensOf(text) {
  return new Set(normalize(text).split(' ').filter((w) => w.length > 2));
}

function similarity(a, b) {
  if (!a.size || !b.size) return 0;
  let shared = 0;
  for (const token of a) if (b.has(token)) shared++;
  return shared / (a.size + b.size - shared);
}

/**
 * Assign classified pages to requirement buckets.
 * pages: [{file, page, text, width, height}]
 * returns { buckets: {1..7: [pageRef]}, unmapped: [pageRef], duplicates: [pageRef] }
 *
 * Each page maps to one requirement; only explicit composite pages (normally
 * a single sheet holding two documents) appear in two buckets. We never drop
 * a positively identified page just because a similar page already exists.
 */
function assignPages(pages) {
  const buckets = { 1: [], 2: [], 3: [], 4: [], 5: [], 6: [], 7: [] };
  const unmapped = [];
  const duplicates = [];

  for (const p of pages) {
    const verdict = classify(p.text);
    const ref = { ...p, verdict };
    if (!verdict.cats.length) { unmapped.push(ref); continue; }
    for (const cat of verdict.cats) buckets[cat].push(ref);
  }

  return { buckets, unmapped, duplicates };
}

module.exports = { CATEGORY_NAMES, classify, assignPages, normalize, fingerprint };
