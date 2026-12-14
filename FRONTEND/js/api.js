// KM100 OJT Document Management Portal - Standalone Data Service
// ---------------------------------------------------------------------------
// This portal is deployed as a 100% static site (Vercel). There is no PHP
// backend and no MySQL server in production, so this file is the whole server:
//
//   * FRONTEND/data/portal_seed.json  - read-only snapshot exported from the
//                                       local Laragon database (ojt_db).
//   * localStorage                    - the live editable copy of that data
//                                       (students, requirements, batches, users).
//   * IndexedDB                       - uploaded document previews (images/PDFs).
//
// Every public method keeps the exact shape the existing UI expects
// (window.api.login, searchIntern, updateRequirement, ...), so no page logic
// had to be rewritten. Data never leaves the browser. The scans referenced by
// document_url ship with the portal under FRONTEND/documents and are read from
// /documents/... by resolveDocumentUrl(); the Laravel backend copy is only a
// fallback (resolveDocumentFallbackUrl).
// ---------------------------------------------------------------------------
(function (root, factory) {
  if (typeof define === 'function' && define.amd) {
    define([], factory);
  } else if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.api = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {

  const DB_KEY = 'km100_portal_db_v1';
  const TOKEN_KEY = 'auth_token';
  const IDB_NAME = 'km100_portal_files';
  const IDB_STORE = 'files';
  const SEED_URL = 'data/portal_seed.json';
  // Read-only overlay built from the OCR classifications. It lets a scan that
  // the OCR pipeline already proved is a Valid ID fill a "lacking" row without
  // changing ojt_db or the exported seed.
  const SCAN_INDEX_URL = 'data/ocr_scan_index.json';
  const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
  const TRAINER_PASSWORD = 'trainer123';

  // In-memory database (a clone of the seed on first run).
  let db = null;
  let initPromise = null;
  // idb://id -> blob: URL, populated on boot so stored scans can be previewed.
  const documentUrls = new Map();

  // -------------------------------------------------------------------------
  // Small helpers
  // -------------------------------------------------------------------------
  const clone = (value) => JSON.parse(JSON.stringify(value));

  const uuid = () => {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (char) => {
      const rand = Math.random() * 16 | 0;
      const value = char === 'x' ? rand : ((rand & 0x3) | 0x8);
      return value.toString(16);
    });
  };

  const nowIso = () => new Date().toISOString();

  const todayLabel = () => new Date().toLocaleDateString('en-US', {
    month: 'short',
    day: '2-digit',
    year: 'numeric',
  });

  const normaliseEmail = (value) => String(value || '').trim().toLowerCase();
  const clean = (value) => String(value === null || value === undefined ? '' : value).trim();

  // -------------------------------------------------------------------------
  // Institutional program catalog (frontend only)
  // -------------------------------------------------------------------------
  // The 3-year diploma tracks are grouped by department so diploma students,
  // batches and trainers never mix with the NC II / short-course TVET ones.
  // This is deliberately a client-side catalog: ojt_db keeps its existing
  // `department` + `school_year` columns, and the extra program keys below are
  // written only to the browser snapshot (portal_seed.json stays untouched).
  const PROGRAM_TYPE_NCII = 'ncii';
  const PROGRAM_TYPE_DIPLOMA = 'diploma';
  const NCII_PROGRAM_DEPARTMENT = 'Technical Vocational / TVET';

  const DIPLOMA_TRACKS = [
    { code: 'DROT', name: 'Diploma in Restaurant Operations Technology', department: 'Hospitality, Culinary & Tourism' },
    { code: 'DCAT', name: 'Diploma in Culinary Arts Technology', department: 'Hospitality, Culinary & Tourism' },
    { code: 'DHT', name: 'Diploma in Hospitality Technology', department: 'Hospitality, Culinary & Tourism' },
    { code: 'DTT', name: 'Diploma in Tourism Technology', department: 'Hospitality, Culinary & Tourism' },
    { code: 'DEET', name: 'Diploma in Electrical Engineering Technology', department: 'Engineering Technology' },
    { code: 'DECET', name: 'Diploma in Electronics Engineering Technology', department: 'Engineering Technology' },
    { code: 'DCET', name: 'Diploma in Computer Engineering Technology', department: 'Engineering Technology' },
  ];
  const DIPLOMA_DEPARTMENTS = ['Hospitality, Culinary & Tourism', 'Engineering Technology'];
  const DIPLOMA_YEAR_LEVELS = ['1st Year', '2nd Year', '3rd Year'];

  // NC II trainer batches are limited to the four TWSP qualifications the
  // centre actually runs, so a trainer roster can never be filed under a
  // diploma track or an off-catalog programme. Student NC II batches keep the
  // free-text qualification, these four are only the trainer-batch catalog.
  const NCII_TRAINER_CATEGORIES = [
    'TSWP - BPP NC II',
    'TSWP - Driving NC II',
    'TSWP - SMAW NC II',
    'TSWP - CSS NC II',
  ];

  const nciiTrainerCategoryOf = (value) => {
    const wanted = clean(value).toLowerCase();
    return NCII_TRAINER_CATEGORIES.find((category) => category.toLowerCase() === wanted) || null;
  };

  // Requirement checklists per program type, referenced by the catalog slug so
  // a renamed requirement in ojt_db still resolves. Diploma students take the
  // institutional core documents only: the TESDA MIS 03-01 learners profile and
  // the Barangay Indigency certificate are NC II / TWSP scholarship documents.
  // These are only defaults for a new batch (the admin can still tick or add
  // anything), and they are never written back to ojt_db.
  const REQUIREMENT_TEMPLATE_SLUGS = {
    [PROGRAM_TYPE_NCII]: ['tesda', 'birth', 'tor', 'picture', 'valid-id', 'indigency', 'medical'],
    [PROGRAM_TYPE_DIPLOMA]: ['birth', 'tor', 'picture', 'valid-id', 'medical'],
  };

  // Documents a brand-new batch starts with. NC II keeps the seven TVET
  // documents ticked by default. A 3-Year Diploma batch starts with an EMPTY
  // checklist: its setup is School Year + Student ID + Course, and documents
  // are added later (from the catalog or as custom rows) only when needed.
  const REQUIREMENT_DEFAULT_SLUGS = {
    [PROGRAM_TYPE_NCII]: REQUIREMENT_TEMPLATE_SLUGS[PROGRAM_TYPE_NCII].slice(),
    [PROGRAM_TYPE_DIPLOMA]: [],
  };

  const diplomaTrackOf = (code) => {
    const wanted = clean(code).toUpperCase();
    return DIPLOMA_TRACKS.find((track) => track.code === wanted) || null;
  };

  const isDiplomaYearLevel = (value) => DIPLOMA_YEAR_LEVELS.indexOf(clean(value)) !== -1;

  const isDiplomaProgram = (value) => clean(value).toLowerCase() === PROGRAM_TYPE_DIPLOMA;

  // Human-readable qualification saved in `department` (which ojt_db already
  // has), e.g. "DROT - Diploma in Restaurant Operations Technology".
  const diplomaProgramLabel = (track) => `${track.code} - ${track.name}`;

  const errorMessage = (value, fallback) => {
    if (value === null || value === undefined || value === '') return fallback;
    if (typeof value === 'string') return value;
    if (typeof value === 'object') return value.message || value.error || fallback;
    return String(value);
  };

  const emptyDatabase = () => ({
    meta: {
      version: 1,
      source: 'standalone (no seed loaded)',
      generated_at: nowIso(),
      data_version: 1,
      counts: {},
    },
    requirement_types: [],
    trainer_requirement_types: [],
    batches: [],
    interns: [],
    profiles: [],
    trainers: [],
    trainer_requirements: [],
    batch_requirements: [],
    trainer_batch_requirements: [],
    notifications: [],
  });

  // -------------------------------------------------------------------------
  // Document server (Laravel backend that streams the stored scans)
  // -------------------------------------------------------------------------
  // Precedence: ?backend=... (remembered) > localhost (http://127.0.0.1:8000,
  // or same origin on port 8000) > saved setting > build-time API_BASE_URL.
  const API_BASE_STORAGE_KEY = 'km100_api_base_url';

  const normaliseBase = (value) => {
    let raw = clean(value);
    if (!raw) return '';
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) raw = `https://${raw}`;
    if (!/^https?:\/\//i.test(raw)) return '';
    // Accept "https://host", "https://host/" and the older "https://host/api".
    return raw.replace(/\/+$/, '').replace(/\/api$/i, '');
  };

  const readApiBase = () => {
    try {
      const params = new URLSearchParams(window.location.search);
      const fromQuery = normaliseBase(params.get('backend'));
      if (fromQuery) {
        localStorage.setItem(API_BASE_STORAGE_KEY, fromQuery);
        return fromQuery;
      }
    } catch (e) { }

    // Local development always talks to the local Laravel server. A tunnel URL
    // saved earlier in localStorage (or a stale build-time value) must not win
    // here, because it is usually slow or already offline.
    try {
      const { protocol, hostname, port } = window.location;
      const isLocalHost = hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]';
      if (protocol === 'file:') return 'http://127.0.0.1:8000';
      if (isLocalHost) return port === '8000' ? '' : 'http://127.0.0.1:8000';
    } catch (e) { }

    try {
      const saved = normaliseBase(localStorage.getItem(API_BASE_STORAGE_KEY));
      if (saved) return saved;
    } catch (e) { }

    try {
      const configured = normaliseBase(window.__APP_CONFIG__ && window.__APP_CONFIG__.API_BASE_URL);
      if (configured) return configured;
    } catch (e) { }

    return '';
  };

  // ojt_db stores URL-encoded names (e.g. "ANDO%20ALYSSA%20FAITH"); decode and
  // re-encode every segment so both encoded and raw names produce a safe URL.
  const encodeSegments = (value) => String(value)
    .split('/')
    .filter((segment) => segment !== '' && segment !== '.')
    .map((segment) => {
      let decoded = segment;
      try {
        decoded = decodeURIComponent(segment);
      } catch (e) { }
      return encodeURIComponent(decoded);
    })
    .join('/');

  // Splits a stored document reference ("documents/Batch-X/NAME/Image_1.pdf#page=2",
  // a bare file name, a full http(s) URL, an idb:// upload) into the pieces the
  // viewer needs to build a request.
  const parseDocumentRef = (value) => {
    const raw = clean(value);
    if (!raw) return null;

    // Direct http(s) URLs: re-encode every path segment so spaces, '&', unicode,
    // etc. survive intact, while preserving the query string and fragment. The
    // document part of the path is kept as well: a saved tunnel URL
    // (https://xxxx.ngrok-free.dev/api/documents/Batch-.../Image_1.jpg) usually
    // outlives its tunnel, while the same scan ships with the portal.
    if (/^https?:/i.test(raw)) {
      try {
        const parsed = new URL(raw);
        const pathname = parsed.pathname
          .split('/')
          .map((segment) => {
            let decoded = segment;
            try { decoded = decodeURIComponent(segment); } catch (e) { }
            return encodeURIComponent(decoded);
          })
          .join('/');
        const documentMatch = /\/(?:api\/documents|documents)\/(.+)$/i.exec(parsed.pathname);
        let relative = '';
        if (documentMatch) {
          try {
            relative = decodeURIComponent(documentMatch[1]);
          } catch (e) {
            relative = documentMatch[1];
          }
        }
        return {
          kind: 'http',
          url: `${parsed.protocol}//${parsed.host}${pathname}${parsed.search}${parsed.hash}`,
          relative,
          fragment: parsed.hash,
        };
      } catch (e) {
        return { kind: 'http', url: raw, relative: '', fragment: '' };
      }
    }
    if (/^(data:|blob:)/i.test(raw)) return { kind: 'inline', url: raw };
    if (raw.startsWith('idb://')) return { kind: 'idb', id: raw.slice('idb://'.length) };

    const hashIndex = raw.indexOf('#');
    const fragment = hashIndex >= 0 ? raw.slice(hashIndex) : '';
    const withoutHash = hashIndex >= 0 ? raw.slice(0, hashIndex) : raw;
    const queryIndex = withoutHash.indexOf('?');
    const query = queryIndex >= 0 ? withoutHash.slice(queryIndex) : '';
    let filePath = queryIndex >= 0 ? withoutHash.slice(0, queryIndex) : withoutHash;

    filePath = filePath.replace(/^(\.\/|\/|\.\.\/)+/, '');

    if (/^storage\//i.test(filePath)) {
      return { kind: 'storage', relative: filePath.replace(/^storage\//i, ''), query, fragment };
    }

    // uploads/ lives under documents/uploads/ in the scan folders.
    const relative = filePath
      .replace(/^api\/documents\//i, '')
      .replace(/^documents\//i, '')
      .replace(/^scans\//i, '')
      .replace(/^uploads\//i, 'uploads/');

    if (!relative) return null;
    return { kind: 'file', relative, query, fragment };
  };

  // Backend copy of a scan (<API_BASE>/api/documents/<path>). Empty when no
  // backend is configured, so callers know there is nothing left to retry.
  const backendDocumentUrl = (ref) => {
    const base = readApiBase();
    if (!base) return '';
    return `${base}/api/documents/${encodeSegments(ref.relative)}${ref.query}${ref.fragment}`;
  };

  // -------------------------------------------------------------------------
  // Where the portal's own scans live
  // -------------------------------------------------------------------------
  // The scans ship in FRONTEND/documents, which is served next to index.html.
  // A portal opened at http://localhost/OJT/FRONTEND/ must therefore request
  // http://localhost/OJT/FRONTEND/documents/... . The old hard-coded root
  // /documents/... resolves to http://localhost/documents/... and 404s even
  // though the exact file exists. Build the base from the current page so the
  // same code works at the site root, under /OJT/FRONTEND/, or on Vercel.
  const documentsBaseUrl = () => {
    try {
      if (window.location.protocol === 'file:') return '';
      const { origin, pathname } = window.location;
      // `/OJT/FRONTEND` (no trailing slash, no file extension) is a directory
      // route; without this the URL below would resolve to `/OJT/documents`.
      const last = String(pathname || '/').split('/').pop();
      const dir = (!pathname || pathname.endsWith('/') || last.includes('.'))
        ? pathname
        : `${pathname}/`;
      const url = new URL('documents/', `${origin}${dir || '/'}`);
      url.search = '';
      url.hash = '';
      return url.href.replace(/\/+$/, '');
    } catch (e) {
      return '';
    }
  };

  // Server-root copy, kept as a fallback for Laravel's static host where
  // BACKEND/public/documents is exposed at /documents.
  const serverRootDocumentsUrl = () => {
    try {
      if (window.location.protocol === 'file:') return '';
      return `${window.location.origin}/documents`;
    } catch (e) {
      return '';
    }
  };

  // Every place this site may serve one relative scan path, in order: the
  // documents folder next to index.html first, then the server root. When both
  // bases are the same (e.g. https://host/documents) the URL is deduplicated.
  const siteDocumentUrls = (relative, suffix = '') => {
    const encoded = encodeSegments(relative);
    const urls = [];
    [documentsBaseUrl(), serverRootDocumentsUrl()].forEach((base) => {
      if (!base) return;
      const url = `${base}/${encoded}${suffix}`;
      if (!urls.includes(url)) urls.push(url);
    });
    return urls;
  };

  // -------------------------------------------------------------------------
  // Document server liveness
  // -------------------------------------------------------------------------
  // A tunnel URL saved last month keeps answering, but with the provider's own
  // error page: ngrok retires free tunnel domains once the agent stops, so the
  // host still resolves while every scan returns its 404 page. That makes one
  // missing picture look like a broken portal. Probing /api/health separates
  // "the tunnel is offline" from "this file is missing", which is the only
  // thing the viewer's error message really needs to say.
  const TUNNEL_HOST_PATTERN = /(\.ngrok(-free)?\.(dev|app|io)|\.loca\.lt|\.trycloudflare\.com)$/i;
  const PROBE_TTL_MS = 30 * 1000;
  let lastProbe = { base: '', at: 0, result: null };

  const hostOf = (value) => {
    try {
      return new URL(value).hostname.toLowerCase();
    } catch (e) {
      return '';
    }
  };

  const isTunnelUrl = (value) => TUNNEL_HOST_PATTERN.test(hostOf(normaliseBase(value)));

  const probeDocumentServer = async (override) => {
    const base = normaliseBase(override || readApiBase());
    if (!base) {
      return { ok: false, base: '', status: 0, tunnel: false, detail: 'No document server is configured.' };
    }

    const now = Date.now();
    if (lastProbe.base === base && lastProbe.result && now - lastProbe.at < PROBE_TTL_MS) {
      return lastProbe.result;
    }

    const tunnel = isTunnelUrl(base);
    let result;
    try {
      const response = await fetch(`${base}/api/health`, {
        method: 'GET',
        mode: 'cors',
        credentials: 'omit',
        cache: 'no-store',
        headers: { 'ngrok-skip-browser-warning': 'true' },
      });
      const type = (response.headers.get('content-type') || '').toLowerCase();

      if (!response.ok) {
        result = {
          ok: false, base, status: response.status, tunnel,
          detail: `The document server answered HTTP ${response.status}` +
            (tunnel ? ' (ngrok has no tunnel on that domain any more).' : '.'),
        };
      } else if (!type.includes('json')) {
        result = {
          ok: false, base, status: response.status, tunnel,
          detail: 'The document server answered with a web page, not the API ' +
            '(the tunnel is showing an error or warning page).',
        };
      } else {
        const payload = await response.json().catch(() => null);
        const ok = Boolean(payload && (payload.status === 'ok' || payload.ok));
        result = {
          ok, base, status: response.status, tunnel,
          detail: ok
            ? (payload.database || 'The document server is reachable.')
            : 'The document server answered but reported a problem.',
        };
      }
    } catch (e) {
      result = {
        ok: false, base, status: 0, tunnel,
        detail: tunnel
          ? 'The tunnel did not respond: it is offline, and its old ngrok domain no longer points at the backend. Restart ngrok and save the new URL.'
          : 'The document server did not respond (it is offline, or it blocks requests from this site).',
      };
    }

    lastProbe = { base, at: now, result };
    return result;
  };

  // The scanned folders were exported over time with different extensions for
  // the same page number (Batch-RQM49-0019 keeps Image_00001.jpg, while
  // Batch-RQM49-0021/CARABUENA ALMA keeps Image_00001.pdf). A document_url that
  // was saved against one export can therefore point at an extension the file on
  // disk no longer has. Expanding the stem across every extension the viewer can
  // render lets the <img>/<iframe> fall back to the file that is actually there.
  // The stored path is always tried first, so a correct reference costs nothing.
  const DOCUMENT_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp', 'pdf'];

  // The same page can also be saved with different casing than the file on
  // disk ("HORTELANO CHINIE" vs "Hortelano Chinie"): names reach ojt_db from
  // exports, manual uploads and OCR folders, none of which agree on casing.
  // Windows and the Laravel realpath() lookup ignore case, a case-sensitive
  // host does not, so the exact path is tried first (free when it matches) and
  // then the whole path upper-cased and lower-cased. Only the stored path is
  // re-cased, never every extension variant, so the list stays short.
  const documentCaseVariants = (relative) => {
    const variants = [relative];
    [relative.toUpperCase(), relative.toLowerCase()].forEach((candidate) => {
      if (candidate !== relative && !variants.includes(candidate)) variants.push(candidate);
    });
    return variants;
  };

  // Exports also disagree on spacing ("CARABUENA  ALMA" vs "CARABUENA ALMA",
  // or a trailing space on a folder name). Collapsing runs of spaces and
  // trimming each segment is cheap and lets the same scan be found in every
  // batch without changing the stored path or the file on disk.
  const collapseSpaces = (relative) => String(relative)
    .split('/')
    .map((segment) => segment.replace(/\s+/g, ' ').trim())
    .join('/');

  const documentPathVariants = (relative) => {
    const variants = [];
    const push = (candidate) => {
      if (candidate && !variants.includes(candidate)) variants.push(candidate);
    };

    // Try the exact path first, then the same path with spacing collapsed.
    const bases = [relative];
    const spaced = collapseSpaces(relative);
    if (spaced !== relative) bases.push(spaced);

    bases.forEach((base) => {
      push(base);
      const match = /^(.*)\.([a-z0-9]+)$/i.exec(base);
      const stem = match ? match[1] : base;
      const current = match ? match[2].toLowerCase() : '';
      DOCUMENT_EXTENSIONS.forEach((extension) => {
        if (extension !== current) push(`${stem}.${extension}`);
      });
    });

    // Casing can differ on any of the paths above (folder, page number or
    // extension), so case variants are generated last for every candidate.
    variants.slice().forEach((candidate) => {
      documentCaseVariants(candidate).forEach(push);
    });
    return variants;
  };

  // One document_url holds either a single reference or a JSON array of them
  // ("[\"documents/.../Image_00001.pdf\",\"documents/.../Image_00006.pdf\"]").
  const documentValueList = (value) => {
    if (Array.isArray(value)) return value.map((item) => clean(item)).filter(Boolean);
    const raw = clean(value);
    if (!raw) return [];
    if (raw.startsWith('[')) {
      try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed.map((item) => clean(item)).filter(Boolean);
      } catch (e) { }
    }
    return [raw];
  };

  // Folder that holds one candidate's scans, taken from any path that already
  // points inside it:
  //   "documents/Batch-RQM49-0021/CARABUENA ALMA/Image_00001.pdf"
  //     -> "Batch-RQM49-0021/CARABUENA ALMA"
  // uploads/<date>/ keeps camera uploads by UUID, not by student, so it is not
  // treated as a student folder.
  const documentFolderOf = (value) => {
    const values = documentValueList(value);
    for (let i = 0; i < values.length; i += 1) {
      const ref = parseDocumentRef(values[i]);
      if (!ref || ref.kind !== 'file') continue;
      const segments = String(ref.relative).split('/').filter(Boolean);
      if (segments.length < 2) continue;
      const folder = segments.slice(0, -1).join('/');
      if (/^uploads(\/|$)/i.test(folder)) continue;
      // ojt_db stores URL-encoded names; show and re-encode them decoded so the
      // folder reads "Batch-RQM49-0021/CARABUENA ALMA" in messages.
      try {
        return decodeURIComponent(folder);
      } catch (e) {
        return folder;
      }
    }
    return '';
  };

  // Remarks name the pages that were scanned ("OCR-verified ... (Image_00006.pdf)").
  // When document_url points at a deleted upload or a retired tunnel, those names
  // are the only remaining hint to the scan that is actually on disk.
  const DOCUMENT_FILE_TOKEN = /[A-Za-z0-9][A-Za-z0-9_.-]*\.(?:jpe?g|png|webp|gif|bmp|tiff?|pdf)\b/gi;

  const documentFileNamesIn = (text) => {
    const raw = clean(text);
    if (!raw) return [];
    const names = [];
    (raw.match(DOCUMENT_FILE_TOKEN) || []).forEach((token) => {
      const name = token.replace(/^[.-]+/, '');
      if (name && !names.includes(name)) names.push(name);
    });
    return names;
  };

  // Every /documents/... URL named by a requirement's Remarks, inside the
  // student's own folder. Returns [] when the remarks mention no file name.
  const remarksDocumentUrls = (remarks, folder) => {
    const names = documentFileNamesIn(remarks);
    if (!names.length) return [];
    const base = clean(folder).replace(/^documents\//i, '').replace(/^\/+|\/+$/g, '');
    const urls = [];
    const push = (url) => {
      if (url && !urls.includes(url)) urls.push(url);
    };
    names.forEach((name) => {
      const relative = base ? `${base}/${name}` : name;
      documentPathVariants(relative).forEach((variant) => {
        siteDocumentUrls(variant).forEach(push);
      });
    });
    return urls;
  };

  // Every URL worth trying for one stored reference, in order: this site's copy
  // of each extension variant (/documents/...), then the same list on the
  // configured Laravel document server. Uploaded (idb) and direct URLs have a
  // single known location and are returned as-is.
  const documentCandidateUrls = (ref) => {
    if (ref.kind === 'inline') return [ref.url];
    if (ref.kind === 'idb') {
      const url = documentUrls.get(ref.id);
      return url ? [url] : [];
    }

    const urls = [];
    const push = (url) => {
      if (url && !urls.includes(url)) urls.push(url);
    };

    // A saved http(s) link (usually a retired ngrok tunnel) is the last resort:
    // when its path names a document, this site's own copy is tried first, so an
    // offline tunnel no longer hides a scan that ships with the portal.
    if (ref.kind === 'http') {
      if (ref.relative) {
        documentPathVariants(ref.relative).forEach((relative) => {
          siteDocumentUrls(relative, ref.fragment || '').forEach(push);
        });
      }
      push(ref.url);
      return urls;
    }

    const variants = documentPathVariants(ref.relative);
    const base = readApiBase();

    if (ref.kind === 'storage') {
      variants.forEach((relative) => {
        push(`${base}/storage/${encodeSegments(relative)}${ref.query}${ref.fragment}`);
      });
      return urls;
    }

    let openedFromDisk = false;
    try {
      openedFromDisk = window.location.protocol === 'file:';
    } catch (e) { }

    // Opened straight from disk there is no /documents on this origin, so the
    // document server (if any) is the only source.
    if (openedFromDisk) {
      variants.forEach((relative) => {
        push(backendDocumentUrl({ ...ref, relative }));
      });
      return urls;
    }

    variants.forEach((relative) => {
      siteDocumentUrls(relative, `${ref.query}${ref.fragment}`).forEach(push);
    });
    variants.forEach((relative) => {
      push(backendDocumentUrl({ ...ref, relative }));
    });

    return urls;
  };

  // -------------------------------------------------------------------------
  // Persistence
  // -------------------------------------------------------------------------
  const readStored = () => {
    try {
      const raw = localStorage.getItem(DB_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      console.warn('[portal] Could not read saved portal data:', e);
      return null;
    }
  };

  const persist = () => {
    const payload = clone(db);
    payload.meta = payload.meta || {};
    payload.meta.data_version = (payload.meta.data_version || 1) + 1;
    payload.meta.saved_at = nowIso();
    payload.meta.counts = computeCounts(payload);
    localStorage.setItem(DB_KEY, JSON.stringify(payload));
    db = payload;
  };

  const computeCounts = (data) => ({
    batches: (data.batches || []).length,
    interns: (data.interns || []).length,
    requirements: (data.interns || []).reduce((total, intern) => total + (intern.requirements || []).length, 0),
    profiles: (data.profiles || []).length,
    requirement_types: (data.requirement_types || []).length,
    trainer_requirement_types: (data.trainer_requirement_types || []).length,
    trainers: (data.trainers || []).length,
  });

  const loadSeed = async () => {
    try {
      const response = await fetch(SEED_URL, { cache: 'no-cache' });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const seed = await response.json();
      if (!seed || !Array.isArray(seed.interns) || !Array.isArray(seed.batches)) {
        throw new Error('seed file is not in the expected format');
      }
      return seed;
    } catch (e) {
      console.warn(
        `[portal] Could not load ${SEED_URL} (${e.message}). ` +
        'Serve the FRONTEND folder over HTTP (Laragon/Live Server) so the seed can be read.'
      );
      return null;
    }
  };

  // -------------------------------------------------------------------------
  // OCR scan overlay
  // -------------------------------------------------------------------------
  // portal_seed.json is a snapshot of ojt_db. A scan can be sitting in the
  // student's document folder (and be classified as a Valid ID by the OCR
  // pipeline) while the exported row is still "lacking". The static portal
  // cannot list folders, so export-ocr-scan-index.js publishes those findings
  // as a small JSON file. Applying it is a read-only, in-browser fill: rows
  // that already have a document or a status are never touched.
  const REQUIREMENT_CATEGORY_RULES = [
    [5, /(valid\s*id|barangay clearance|cedula)/i],
    [1, /(tesda|learners?\s*profile|mis\s*03-01)/i],
    [2, /(birth certificate|nso\s*\/?\s*psa|marriage certificate)/i],
    [3, /(transcript of records|\btor\b)/i],
    [4, /(passport size picture|passport picture|\b[24]\s*x\s*[24]\b)/i],
    [6, /(barangay indigency|indigency)/i],
    [7, /(medical certificate|medical certification)/i],
  ];

  const requirementCategory = (name) => {
    const text = clean(name);
    if (!text) return 0;
    for (const [category, pattern] of REQUIREMENT_CATEGORY_RULES) {
      if (pattern.test(text)) return category;
    }
    return 0;
  };

  const loadScanIndex = async () => {
    try {
      const response = await fetch(SCAN_INDEX_URL, { cache: 'no-cache' });
      if (!response.ok) return [];
      const payload = await response.json();
      return payload && Array.isArray(payload.scans) ? payload.scans : [];
    } catch (e) {
      // Optional file: older deployments simply have no overlay.
      return [];
    }
  };

  const applyScanOverlay = (scans) => {
    if (!db || !Array.isArray(scans) || scans.length === 0) return 0;
    const byStudentId = new Map();
    for (const intern of db.interns || []) {
      const id = clean(intern && intern.student_id);
      if (id) byStudentId.set(id, intern);
    }

    let filled = 0;
    for (const scan of scans) {
      const intern = byStudentId.get(clean(scan && scan.student_id));
      if (!intern) continue;
      const requirements = Array.isArray(intern.requirements) ? intern.requirements : [];
      const wantedCategory = requirementCategory(scan.requirement_name);
      let requirement = requirements.find(
        (req) => clean(req.name) === clean(scan.requirement_name)
      );
      if (!requirement && wantedCategory) {
        requirement = requirements.find(
          (req) => requirementCategory(req.name) === wantedCategory
        );
      }
      if (!requirement) continue;
      // Never overwrite a real status or an uploaded document.
      if (requirement.status !== 'lacking' || requirement.document_url) continue;

      requirement.status = 'submitted';
      requirement.document_url = scan.document_url;
      requirement.remarks = scan.remarks
        || "OCR-verified scan found in this student's document folder.";
      if (scan.scanned_at) requirement.scanned_at = scan.scanned_at;
      refreshIntern(intern);
      filled += 1;
    }
    return filled;
  };

  const ensureDb = () => {
    if (db) return Promise.resolve(db);
    if (initPromise) return initPromise;

    initPromise = (async () => {
      const seed = await loadSeed();
      const stored = readStored();
      const seedVersion = seed && seed.meta ? seed.meta.version : null;
      const storedVersion = stored && stored.meta ? stored.meta.seed_version : null;

      // A saved copy wins as long as it came from the same seed generation;
      // otherwise the freshly exported snapshot replaces it.
      if (stored && Array.isArray(stored.interns) && Array.isArray(stored.batches)
        && (seedVersion === null || storedVersion === seedVersion)) {
        db = stored;
      } else if (seed) {
        db = clone(seed);
        db.meta.seed_version = seedVersion;
        try {
          persist();
        } catch (e) {
          console.warn('[portal] Could not cache the seed in localStorage:', e);
          db = clone(seed);
        }
      } else {
        db = emptyDatabase();
      }

      // Older saved copies and the exported seed have no notifications bucket.
      if (!Array.isArray(db.notifications)) db.notifications = [];

      // Fill "lacking" rows from OCR-classified scans that the exported seed
      // predates. This runs on the in-memory copy only; MySQL is untouched.
      const scans = await loadScanIndex();
      const filled = applyScanOverlay(scans);
      if (filled > 0) {
        try {
          persist();
        } catch (e) {
          console.warn('[portal] Could not cache OCR scan overlay:', e);
        }
      }

      await hydrateDocuments();
      return db;
    })();

    return initPromise;
  };

  // Recompute derived counters so imported/edited data is always consistent.
  const refreshIntern = (intern) => {
    if (!intern) return intern;
    const requirements = Array.isArray(intern.requirements) ? intern.requirements : [];
    intern.lacking_count = requirements.filter((req) => req.status === 'lacking').length;
    intern.pending_count = requirements.filter((req) => req.status === 'pending').length;
    intern.submitted_count = requirements.filter((req) => req.status === 'submitted').length;
    intern.overall_status = intern.lacking_count === 0 ? 'complete' : 'incomplete';
    return intern;
  };

  const findIntern = (id) => (db.interns || []).find((intern) => intern.id === id);
  const findRequirement = (id) => {
    for (const intern of db.interns || []) {
      const match = (intern.requirements || []).find((req) => req.id === id);
      if (match) return { requirement: match, intern };
    }
    for (const trainer of db.trainers || []) {
      const match = (trainer.requirements || []).find((req) => req.id === id);
      if (match) return { requirement: match, trainer };
    }
    return null;
  };

  const requirementName = (requirement) => {
    if (requirement.name) return requirement.name;
    const type = (db.requirement_types || []).find(
      (item) => String(item.id) === String(requirement.requirement_type_id)
    );
    return (type && type.name) || requirement.requirement_name || 'Requirement';
  };

  // Admin/Super Admin inbox entry. Notifications live in the browser store
  // (localStorage) beside the rest of the portal data, so ojt_db is never
  // written to by this workflow.
  const addNotificationEntry = (payload) => {
    if (!db) return null;
    if (!Array.isArray(db.notifications)) db.notifications = [];
    const entry = { ...(payload || {}) };
    entry.id = entry.id || uuid();
    entry.type = entry.type || 'requirement_upload';
    entry.read = false;
    entry.created_at = entry.created_at || nowIso();
    db.notifications.push(entry);
    return entry;
  };

  // Approval notification for the affected student/trainee. Admin inbox
  // entries (type 'requirement_upload') are closed when reviewed; this
  // separate entry tells the owner that their PENDING upload was approved
  // and is now SUBMITTED.
  const addOwnerApprovalNotification = (owner, requirement, by) => {
    if (!db || !owner || !requirement) return null;
    const ownerId = clean(owner.id) || clean(owner.email) || null;
    const ownerName = clean(owner.full_name) || clean(owner.name) || 'Trainee';
    const reqName = requirementName(requirement);
    return addNotificationEntry({
      type: 'requirement_approved',
      student_id: ownerId,
      student_name: ownerName,
      batch_number: clean(owner.batch_number) || null,
      requirement_id: requirement.id,
      requirement_name: reqName,
      message: `Requirement "${reqName}" was approved and is now SUBMITTED.`,
      decision: 'approved',
      reviewed_by: by || 'Administrator',
    });
  };

  const internPayload = (intern) => {
    refreshIntern(intern);
    const order = new Map(
      (db.requirement_types || []).map((type) => [String(type.id), type.sort_order])
    );
    const requirements = (intern.requirements || [])
      .map((req) => ({
        id: req.id,
        requirement_type_id: req.requirement_type_id,
        name: requirementName(req),
        status: req.status,
        remarks: req.remarks,
        document_url: req.document_url,
        scanned_at: req.scanned_at || null,
      }))
      .sort((a, b) => {
        const left = order.has(String(a.requirement_type_id)) ? order.get(String(a.requirement_type_id)) : 99;
        const right = order.has(String(b.requirement_type_id)) ? order.get(String(b.requirement_type_id)) : 99;
        return left - right;
      });

    return {
      id: intern.id,
      full_name: intern.full_name,
      batch_number: intern.batch_number,
      school_year: intern.school_year,
      student_id: intern.student_id,
      email: intern.email,
      department: intern.department,
      program_type: intern.program_type || null,
      program_code: intern.program_code || null,
      program_name: intern.program_name || null,
      program_department: intern.program_department || null,
      year_level: intern.year_level || null,
      overall_status: intern.overall_status,
      lacking_count: intern.lacking_count,
      pending_count: intern.pending_count,
      submitted_count: intern.submitted_count,
      requirements,
    };
  };

  const batchPayload = (batch) => ({
    batch_number: batch.batch_number,
    school_year: batch.school_year || null,
    batch_type: batch.batch_type || 'student',
    batch_name: batch.batch_name || batch.batch_number,
    department: batch.department || null,
    program_type: batch.program_type || null,
    program_code: batch.program_code || null,
    program_name: batch.program_name || null,
    program_department: batch.program_department || null,
    year_level: batch.year_level || null,
    schedule_status: batch.schedule_status || null,
    assigned_trainer: batch.assigned_trainer || null,
    total_students: (db.interns || []).filter((intern) => intern.batch_number === batch.batch_number).length,
    total_trainers: (db.trainers || []).filter((trainer) => trainer.batch_number === batch.batch_number).length,
    requirements: (db.batch_requirements || []).filter((req) => req.batch_number === batch.batch_number),
    trainer_requirements: (db.trainer_batch_requirements || []).filter((req) => req.batch_number === batch.batch_number),
  });

  // -------------------------------------------------------------------------
  // IndexedDB document store (uploaded previews / photos)
  // -------------------------------------------------------------------------
  const openFilesDb = () => new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('This browser does not support IndexedDB.'));
      return;
    }
    const request = indexedDB.open(IDB_NAME, 1);
    request.onupgradeneeded = () => {
      const store = request.result;
      if (!store.objectStoreNames.contains(IDB_STORE)) {
        store.createObjectStore(IDB_STORE, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Could not open IndexedDB.'));
  });

  const withFiles = async (mode, run) => {
    const store = await openFilesDb();
    return new Promise((resolve, reject) => {
      const transaction = store.transaction(IDB_STORE, mode);
      const objectStore = transaction.objectStore(IDB_STORE);
      let result;
      try {
        result = run(objectStore);
      } catch (e) {
        reject(e);
        return;
      }
      transaction.oncomplete = () => {
        store.close();
        resolve(result);
      };
      transaction.onerror = () => {
        store.close();
        reject(transaction.error || new Error('IndexedDB transaction failed.'));
      };
    });
  };

  const idbPut = (record) => withFiles('readwrite', (store) => store.put(record));
  const idbGet = (id) => new Promise((resolve, reject) => {
    withFiles('readonly', (store) => {
      const request = store.get(id);
      request.onsuccess = () => resolve(request.result || null);
      request.onerror = () => reject(request.error);
    }).catch(reject);
  });
  const idbAll = () => new Promise((resolve, reject) => {
    withFiles('readonly', (store) => {
      const request = store.getAll();
      request.onsuccess = () => resolve(request.result || []);
      request.onerror = () => reject(request.error);
    }).catch(reject);
  });
  const idbDelete = (id) => withFiles('readwrite', (store) => store.delete(id));
  const idbClear = () => withFiles('readwrite', (store) => store.clear());

  const cacheBlobUrl = (record) => {
    if (!record || !record.blob) return '';
    const existing = documentUrls.get(record.id);
    if (existing) return existing;
    try {
      const url = URL.createObjectURL(record.blob);
      documentUrls.set(record.id, url);
      return url;
    } catch (e) {
      return '';
    }
  };

  // Drop the preview URL cached for a deleted upload so a stale blob: URL can
  // never keep showing a file the student already removed.
  const forgetCachedDocument = (id) => {
    const url = documentUrls.get(id);
    if (url) {
      try { URL.revokeObjectURL(url); } catch (e) { }
      documentUrls.delete(id);
    }
  };

  const hydrateDocuments = async () => {
    try {
      const records = await idbAll();
      records.forEach(cacheBlobUrl);
    } catch (e) {
      console.warn('[portal] Could not hydrate stored documents:', e);
    }
  };

  // Read one uploaded file straight from IndexedDB and mint a brand-new blob:
  // URL for it. Blob URLs only live as long as the page that created them, so
  // the one cached at boot (or by an earlier viewer) can already be revoked by
  // the time the modal reopens. Re-reading the bytes guarantees the viewer
  // always gets a URL that belongs to the current document.
  const loadDocumentRecord = async (id) => {
    const record = await idbGet(id);
    if (!record || !record.blob) return null;

    const previous = documentUrls.get(id);
    if (previous) {
      try { URL.revokeObjectURL(previous); } catch (e) { }
      documentUrls.delete(id);
    }

    const url = URL.createObjectURL(record.blob);
    documentUrls.set(id, url);

    return {
      url,
      id,
      name: record.name || id,
      type: record.type || record.blob.type || '',
      size: record.size || record.blob.size || 0,
    };
  };

  const blobToDataUrl = (blob) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error || new Error('Could not read file.'));
    reader.readAsDataURL(blob);
  });

  const dataUrlToBlob = async (dataUrl) => {
    const response = await fetch(dataUrl);
    return response.blob();
  };

  // -------------------------------------------------------------------------
  // Requirement definitions used by batch creation
  // -------------------------------------------------------------------------
  // The catalog slice one program type starts from, in template order. Falls
  // back to the whole catalog if the slugs are missing (older seed export), so
  // an older store still produces a usable checklist instead of an empty one.
  const requirementTemplateTypes = (programType, catalog) => {
    const types = catalog || [];
    if (!types.length) return [];
    const slugs = REQUIREMENT_DEFAULT_SLUGS[
      isDiplomaProgram(programType) ? PROGRAM_TYPE_DIPLOMA : PROGRAM_TYPE_NCII
    ] || [];
    // Diploma batches have no preset checklist at all; NC II keeps the seven
    // TESDA/TVET rows and only falls back to the whole catalog on an older
    // seed export that no longer resolves the slugs.
    if (!slugs.length) return [];
    const matched = slugs
      .map((slug) => types.find((type) => String(type.slug || '').toLowerCase() === slug))
      .filter(Boolean);
    return matched.length ? matched : types.slice();
  };

  const resolveDefinitions = (items, catalog, idKey, defaultTypes) => {
    if (items === undefined || items === null) {
      const source = (defaultTypes && defaultTypes.length) ? defaultTypes : catalog;
      return source.map((type) => ({
        [idKey]: type.id,
        name: type.name,
        is_custom: false,
        remarks: type.default_remarks || null,
      }));
    }

    const resolved = [];
    const seen = new Set();

    items.forEach((item) => {
      const entry = typeof item === 'string' ? { name: item } : item;
      if (!entry) return;

      const typeId = entry[idKey];
      if (typeId) {
        const type = catalog.find((candidate) => String(candidate.id) === String(typeId));
        if (!type) return;
        const key = `type:${type.id}`;
        if (seen.has(key)) return;
        seen.add(key);
        resolved.push({
          [idKey]: type.id,
          name: type.name,
          is_custom: false,
          remarks: type.default_remarks || null,
        });
        return;
      }

      const name = clean(entry.name);
      if (!name) return;
      const key = `name:${name.toLowerCase()}`;
      if (seen.has(key)) return;
      seen.add(key);
      resolved.push({ [idKey]: null, name, is_custom: true, remarks: entry.remarks || null });
    });

    return resolved;
  };

  const storeBatchDefinitions = (batchNumber, definitions, kind) => {
    const collection = kind === 'trainer' ? 'trainer_batch_requirements' : 'batch_requirements';
    const idKey = kind === 'trainer' ? 'trainer_requirement_type_id' : 'requirement_type_id';
    definitions.forEach((definition, index) => {
      const exists = db[collection].some(
        (row) => row.batch_number === batchNumber && row.name === definition.name
      );
      if (exists) return;
      db[collection].push({
        id: uuid(),
        batch_number: batchNumber,
        [idKey]: definition[idKey] || null,
        name: definition.name,
        is_custom: Boolean(definition.is_custom),
        sort_order: index + 1,
      });
    });
  };

  const seedInternRequirements = (intern, definitions) => {
    definitions.forEach((definition) => {
      intern.requirements.push({
        id: uuid(),
        requirement_type_id: definition.requirement_type_id || null,
        name: definition.name,
        status: 'lacking',
        remarks: definition.remarks || null,
        document_url: null,
        scanned_at: null,
      });
    });
    refreshIntern(intern);
  };

  const seedTrainerRequirements = (trainer, definitions) => {
    definitions.forEach((definition) => {
      trainer.requirements.push({
        id: uuid(),
        trainer_requirement_type_id: definition.trainer_requirement_type_id || null,
        name: definition.name,
        status: 'lacking',
        remarks: definition.remarks || null,
        document_url: null,
        scanned_at: null,
      });
    });
  };

  // `batch` (when known) tags the trainer with the program/track they handle,
  // so roster suggestions can keep diploma and NC II trainers separate.
  const attachTrainer = (input, batchNumber, definitions, batch) => {
    const email = input.email ? normaliseEmail(input.email) : null;
    let profileId = null;
    let account = null;

    if (email) {
      const existing = db.profiles.find((profile) => profile.email === email);
      if (existing) {
        profileId = existing.id;
      } else {
        const profile = {
          id: uuid(),
          email,
          full_name: clean(input.full_name),
          password: TRAINER_PASSWORD,
          role: 'trainer',
          created_at: nowIso(),
        };
        db.profiles.push(profile);
        profileId = profile.id;
        account = { email, full_name: profile.full_name };
      }
    }

    const trainer = {
      id: uuid(),
      profile_id: profileId,
      full_name: clean(input.full_name),
      email,
      specialization: input.specialization || null,
      batch_number: batchNumber,
      program_type: (batch && batch.program_type) || null,
      program_code: (batch && batch.program_code) || null,
      program_name: (batch && batch.program_name) || null,
      program_department: (batch && batch.program_department) || null,
      requirements: [],
    };
    db.trainers.push(trainer);
    seedTrainerRequirements(trainer, definitions);

    return { trainer, account };
  };

  // -------------------------------------------------------------------------
  // Public API (same surface as the old Laravel client)
  // -------------------------------------------------------------------------
  const api = {
    // Institutional program catalog shared with index.html, so the batch modal
    // and this data layer always agree on the seven diploma tracks, their
    // department grouping and the 1st–3rd Year levels.
    programs: {
      nciiDepartment: NCII_PROGRAM_DEPARTMENT,
      nciiTrainerCategories: NCII_TRAINER_CATEGORIES.slice(),
      diplomaDepartments: DIPLOMA_DEPARTMENTS.slice(),
      diplomaTracks: clone(DIPLOMA_TRACKS),
      diplomaYearLevels: DIPLOMA_YEAR_LEVELS.slice(),
    },

    // Requirement template slugs, so the batch modal can tick the right default
    // checklist when the program category is switched.
    requirements: {
      templateSlugs: {
        ncii: REQUIREMENT_TEMPLATE_SLUGS[PROGRAM_TYPE_NCII].slice(),
        diploma: REQUIREMENT_TEMPLATE_SLUGS[PROGRAM_TYPE_DIPLOMA].slice(),
      },
      // Rows a new batch starts ticked: the seven NC II documents, and none
      // for a 3-Year Diploma batch.
      defaultSlugs: {
        ncii: REQUIREMENT_DEFAULT_SLUGS[PROGRAM_TYPE_NCII].slice(),
        diploma: REQUIREMENT_DEFAULT_SLUGS[PROGRAM_TYPE_DIPLOMA].slice(),
      },
    },

    // Kept for the (now informational) backend status panel.
    baseUrl: 'standalone',
    localBaseUrl: 'standalone',
    isStandalone: true,

    // Resolved once so callers can await boot if they want to.
    ready: () => ensureDb(),

    storeName: () => DB_KEY,

    health: async () => {
      await ensureDb();
      return {
        status: 'ok',
        backend: 'Standalone browser storage',
        database: `portal_seed.json + localStorage (${(db.interns || []).length} trainees)`,
        counts: computeCounts(db),
      };
    },

    // Catalog reader used by the page instead of fetch("/api/...").
    fetchJson: async (path) => {
      await ensureDb();
      const route = String(path || '').split('?')[0];
      if (route === '/interns') return api.listInterns();
      if (route === '/requirement-types') return clone(db.requirement_types || []);
      if (route === '/trainer-requirement-types') return clone(db.trainer_requirement_types || []);
      if (route === '/batches') return api.getBatches();
      if (route === '/trainers') return api.listTrainers();
      if (route === '/health') return api.health();
      console.warn(`[portal] No local handler for "${route}".`);
      return null;
    },

    // ----------------------------------------------------------------- Auth
    login: async (email, password) => {
      await ensureDb();
      const emailClean = normaliseEmail(email);
      const pass = clean(password);

      if (!emailClean || !pass) return { error: 'Email and password are required.' };

      const profile = db.profiles.find((item) => normaliseEmail(item.email) === emailClean);
      if (!profile || String(profile.password) !== pass) {
        return { error: 'Invalid credentials.' };
      }

      const isAdmin = profile.role === 'admin' || profile.role === 'super_admin';
      const token = `local-${uuid()}`;
      try {
        localStorage.setItem(TOKEN_KEY, token);
      } catch (e) { /* private mode */ }

      return {
        message: 'Login successful',
        token,
        user: {
          id: profile.id,
          email: profile.email,
          full_name: profile.full_name,
          role: profile.role,
          is_admin: isAdmin,
          is_super_admin: profile.role === 'super_admin',
        },
      };
    },

    logout: async () => {
      try {
        localStorage.removeItem(TOKEN_KEY);
      } catch (e) { }
      return { message: 'Logged out.' };
    },

    signup: async (userData) => {
      await ensureDb();
      const email = normaliseEmail(userData && userData.email);
      const fullName = clean(userData && userData.full_name);
      const password = clean(userData && userData.password);
      const role = userData && userData.role === 'admin' ? 'admin' : 'user';

      if (!email || !fullName) return { error: 'Full name and email address are required.' };
      if (password.length < 4) return { error: 'Password must be at least 4 characters.' };
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: 'Enter a valid email address.' };

      let profile = db.profiles.find((item) => normaliseEmail(item.email) === email);
      try {
        if (profile) {
          // Existing accounts keep their role; only the profile details change.
          profile.full_name = fullName;
          profile.password = password;
        } else {
          profile = {
            id: uuid(),
            email,
            full_name: fullName,
            password,
            role,
            created_at: nowIso(),
          };
          db.profiles.push(profile);
        }
        persist();
      } catch (e) {
        return { error: `Could not save the account: ${e.message}` };
      }

      return {
        message: 'Account registered successfully',
        user: {
          id: profile.id,
          email: profile.email,
          full_name: profile.full_name,
          role: profile.role,
        },
      };
    },

    changePassword: async (userId, email, currentPassword, newPassword) => {
      await ensureDb();
      const next = clean(newPassword);
      if (!next) return { error: 'New password cannot be empty.' };

      const profile = (userId && db.profiles.find((item) => item.id === userId))
        || (email && db.profiles.find((item) => normaliseEmail(item.email) === normaliseEmail(email)));

      if (!profile) return { error: 'User profile not found.' };
      if (currentPassword && String(profile.password) !== String(currentPassword)) {
        return { error: 'Current password does not match.' };
      }

      try {
        profile.password = next;
        persist();
      } catch (e) {
        return { error: `Could not save the new password: ${e.message}` };
      }
      return { message: 'Password updated successfully.' };
    },

    resetPassword: async (email, newPassword) => {
      await ensureDb();
      const emailClean = normaliseEmail(email);
      const next = clean(newPassword);
      if (!emailClean) return { error: 'Registered email is required.' };
      if (next.length < 4) return { error: 'New password must be at least 4 characters.' };

      let profile = db.profiles.find((item) => normaliseEmail(item.email) === emailClean);

      // Trainees whose account was never created can still reset by email.
      if (!profile) {
        const intern = db.interns.find((item) => normaliseEmail(item.email) === emailClean);
        if (!intern) return { error: 'No account found matching this email address.' };
        profile = {
          id: uuid(),
          email: emailClean,
          full_name: intern.full_name,
          password: next,
          role: 'user',
          created_at: nowIso(),
        };
        db.profiles.push(profile);
      }

      try {
        profile.password = next;
        persist();
      } catch (e) {
        return { error: `Could not reset the password: ${e.message}` };
      }

      return {
        message: 'Password reset successful! You can now sign in with your new password.',
        email: profile.email,
        full_name: profile.full_name,
      };
    },

    // ------------------------------------------------------------- Trainees
    listInterns: async (batch = '') => {
      await ensureDb();
      const filter = clean(batch).toLowerCase();
      return (db.interns || [])
        .filter((intern) => !filter || String(intern.batch_number || '').toLowerCase().includes(filter))
        .map(internPayload);
    },

    searchIntern: async (batchNumber, fullName) => {
      await ensureDb();
      const batch = clean(batchNumber);
      const name = clean(fullName);

      if (!batch || !name) {
        return { found: false, error: 'Batch and full name query parameters are required.' };
      }

      const batchLower = batch.toLowerCase();
      const batchNoPrefix = batchLower.replace(/^batch-/, '');
      const batchWithPrefix = `batch-${batchNoPrefix}`;
      const nameLower = name.toLowerCase();

      const matchesBatch = (value) => {
        const candidate = String(value || '').toLowerCase();
        const bare = candidate.replace(/^batch-/, '');
        return candidate.includes(batchLower)
          || bare.includes(batchNoPrefix)
          || candidate.includes(batchWithPrefix)
          || batchNoPrefix.includes(bare);
      };

      const match = (db.interns || []).find(
        (intern) => matchesBatch(intern.batch_number)
          && String(intern.full_name || '').toLowerCase().includes(nameLower)
      );

      if (!match) {
        return {
          found: false,
          message: 'No student found for the given batch and name.',
          search: { batch, name },
        };
      }

      return { found: true, data: internPayload(match) };
    },

    createIntern: async (internData) => {
      await ensureDb();
      const fullName = clean(internData && internData.full_name);
      const batchNumber = clean(internData && internData.batch_number);

      if (!fullName || !batchNumber) {
        return { error: 'Full name and batch number are required.' };
      }

      // One trainee per name per batch. Signing up again with a name that is
      // already enrolled in the same batch would otherwise append a second
      // clearance record instead of opening the existing one.
      const nameKey = (value) => String(value || '').toLowerCase().replace(/\s+/g, ' ').trim();
      const duplicate = (db.interns || []).find(
        (intern) => intern.batch_number === batchNumber
          && nameKey(intern.full_name) === nameKey(fullName)
      );
      if (duplicate) {
        return {
          error: `${fullName} is already enrolled in ${batchNumber}. Open that trainee's existing clearance instead of creating a duplicate record.`,
        };
      }

      // The batch decides the program context when the caller does not send it
      // (plain signup only knows the batch number), so a diploma enrollee is
      // never filed under a generic NC II programme.
      const batch = (db.batches || []).find((item) => item.batch_number === batchNumber) || null;
      const batchProgramType = (batch && batch.program_type)
        || clean(internData.program_type)
        || PROGRAM_TYPE_NCII;

      const intern = {
        id: uuid(),
        full_name: fullName,
        batch_number: batchNumber,
        school_year: clean(internData.school_year) || (batch && batch.school_year) || null,
        student_id: clean(internData.student_id) || null,
        email: normaliseEmail(internData.email) || null,
        department: clean(internData.department) || (batch && batch.department) || null,
        program_type: clean(internData.program_type) || (batch && batch.program_type) || null,
        program_code: clean(internData.program_code) || (batch && batch.program_code) || null,
        program_name: clean(internData.program_name) || (batch && batch.program_name) || null,
        program_department: clean(internData.program_department) || (batch && batch.program_department) || null,
        year_level: clean(internData.year_level) || (batch && batch.year_level) || null,
        overall_status: 'incomplete',
        requirements: [],
      };

      const definitions = (db.batch_requirements || []).filter((req) => req.batch_number === batchNumber);
      const catalog = db.requirement_types || [];
      // The batch's own definitions win. Otherwise the record starts from the
      // preset checklist for its program type: the seven NC II documents, or
      // NOTHING for a 3-Years Diploma batch (an empty array must not fall back
      // to the whole catalog).
      const resolved = definitions.length
        ? definitions.map((req) => ({
          requirement_type_id: req.requirement_type_id,
          name: req.name,
          remarks: null,
        }))
        : requirementTemplateTypes(batchProgramType, catalog).map((type) => ({
          requirement_type_id: type.id,
          name: type.name,
          remarks: type.default_remarks || null,
        }));

      db.interns.push(intern);
      seedInternRequirements(intern, resolved);

      try {
        persist();
      } catch (e) {
        return { error: `Could not save the trainee: ${e.message}` };
      }

      return { message: 'Intern registered successfully.', intern: internPayload(intern) };
    },

    updateInternCredentials: async (internId, updates) => {
      await ensureDb();
      const intern = findIntern(internId);
      if (!intern) return { error: 'Intern not found' };

      const next = updates || {};
      if (next.full_name !== undefined) intern.full_name = clean(next.full_name);
      if (next.batch_number !== undefined) intern.batch_number = clean(next.batch_number);
      if (next.school_year !== undefined) intern.school_year = clean(next.school_year) || null;
      if (next.student_id !== undefined) intern.student_id = clean(next.student_id) || null;
      if (next.department !== undefined) intern.department = clean(next.department) || null;
      if (next.program_type !== undefined) intern.program_type = clean(next.program_type) || null;
      if (next.program_code !== undefined) intern.program_code = clean(next.program_code) || null;
      if (next.program_name !== undefined) intern.program_name = clean(next.program_name) || null;
      if (next.program_department !== undefined) intern.program_department = clean(next.program_department) || null;
      if (next.year_level !== undefined) intern.year_level = clean(next.year_level) || null;
      if (next.email !== undefined) intern.email = normaliseEmail(next.email) || null;
      if (next.overall_status !== undefined) intern.overall_status = next.overall_status;

      if (intern.email) {
        const profile = db.profiles.find((item) => normaliseEmail(item.email) === intern.email);
        if (profile) profile.full_name = intern.full_name;
      }

      try {
        persist();
      } catch (e) {
        return { error: `Could not save the trainee: ${e.message}` };
      }

      return { message: 'Intern credentials updated successfully.', intern: internPayload(intern) };
    },

    // --------------------------------------------------------- Requirements
    addRequirement: async (internId, reqData) => {
      await ensureDb();
      const intern = findIntern(internId);
      if (!intern) return { error: 'Intern not found' };

      const type = (db.requirement_types || []).find(
        (item) => String(item.id) === String(reqData && reqData.requirement_type_id)
      );
      if (!type) return { error: 'Please choose one of the prescribed requirement types.' };

      const duplicate = (intern.requirements || []).some(
        (req) => requirementName(req).toLowerCase() === type.name.toLowerCase()
      );
      if (duplicate) return { error: 'That requirement is already on this trainee checklist.' };

      const requirement = {
        id: uuid(),
        requirement_type_id: type.id,
        name: type.name,
        status: reqData.status || 'lacking',
        remarks: clean(reqData.remarks) || type.default_remarks || '',
        document_url: reqData.document_url || null,
        scanned_at: reqData.status === 'submitted' ? todayLabel() : null,
      };

      intern.requirements.push(requirement);
      refreshIntern(intern);

      try {
        persist();
      } catch (e) {
        return { error: `Could not save the requirement: ${e.message}` };
      }

      return { message: 'Requirement added.', requirement: clone(requirement) };
    },

    updateRequirement: async (reqId, updates) => {
      await ensureDb();
      const found = findRequirement(reqId);
      if (!found) return { error: 'Requirement not found.' };

      const next = updates || {};
      const requirement = found.requirement;
      const prevStatus = requirement.status;

      if (next.status !== undefined) {
        requirement.status = next.status;
        if ((next.status === 'submitted' || next.status === 'pending')
          && !next.scanned_at && !requirement.scanned_at) {
          requirement.scanned_at = todayLabel();
        }
      }
      if (next.remarks !== undefined) requirement.remarks = clean(next.remarks);
      if (next.document_url !== undefined) {
        requirement.document_url = next.document_url;
        // Attaching a scan is proof of submission. Only auto-promote a still
        // "lacking" row when the caller did not send an explicit status, so an
        // admin can still attach a file while choosing another status.
        const attached = documentValueList(next.document_url).length > 0;
        if (attached && next.status === undefined && requirement.status === 'lacking') {
          requirement.status = 'submitted';
          if (!requirement.scanned_at) requirement.scanned_at = todayLabel();
        }
      }
      if (next.scanned_at !== undefined) requirement.scanned_at = next.scanned_at;

      // A student upload passes a `notification` payload so the Admin / Super
      // Admin inbox and the requirement update are saved in one persist().
      if (next.notification && typeof next.notification === 'object') {
        addNotificationEntry({
          ...next.notification,
          type: next.notification.type || 'requirement_upload',
          requirement_id: requirement.id,
          requirement_name: requirementName(requirement),
          document_url: requirement.document_url || null,
          requirement_status: requirement.status,
        });
      }

      // A status change made through the generic admin editor (rather than the
      // Approve / Return buttons) still closes the matching inbox entry.
      if (requirement.status !== 'pending') {
        const decided = requirement.status === 'submitted' ? 'approved' : 'returned';
        (db.notifications || []).forEach((entry) => {
          if (entry.requirement_id === requirement.id && entry.read !== true && entry.type === 'requirement_upload') {
            entry.read = true;
            entry.decision = decided;
            entry.reviewed_at = nowIso();
            entry.reviewed_by = 'Requirement update';
          }
        });
      }

      if (found.intern) refreshIntern(found.intern);

      // A pending upload approved through the generic editor notifies the
      // affected student/trainee.
      if (prevStatus === 'pending' && requirement.status === 'submitted') {
        const owner = found.intern || found.trainer || null;
        if (owner) addOwnerApprovalNotification(owner, requirement, 'Requirement update');
      }

      try {
        persist();
      } catch (e) {
        return { error: `Could not save the requirement: ${e.message}` };
      }

      return { message: 'Requirement updated.', requirement: clone(requirement) };
    },

    // ------------------------------------------------------- Admin inbox
    listNotifications: async () => {
      await ensureDb();
      const notifications = Array.isArray(db.notifications) ? db.notifications : [];
      return clone(
        notifications
          .slice()
          .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')))
      );
    },

    markNotificationRead: async (notificationId) => {
      await ensureDb();
      const entry = (db.notifications || []).find((item) => item.id === notificationId);
      if (!entry) return { error: 'Notification not found.' };
      entry.read = true;
      try {
        persist();
      } catch (e) {
        return { error: `Could not update the notification: ${e.message}` };
      }
      return { message: 'Notification marked as read.', notification: clone(entry) };
    },

    // Notifications addressed to a specific student/trainee (approval
    // notices created when an Admin / Super Admin approves their PENDING
    // upload). The owner can be passed as the intern/trainer id or email.
    listInternNotifications: async (owner) => {
      await ensureDb();
      const list = Array.isArray(db.notifications) ? db.notifications : [];
      const ownerId = clean(owner);
      let ownerMatch = null;
      if (ownerId) {
        ownerMatch = (db.interns || []).find((item) => clean(item.id) === clean(ownerId) || clean(item.email) === clean(ownerId))
          || (db.trainers || []).find((item) => clean(item.id) === clean(ownerId) || clean(item.email) === clean(ownerId));
      }
      if (!ownerMatch) return [];
      return clone(
        list.filter((entry) => clean(entry.student_id) === clean(ownerMatch.id) || clean(entry.student_id) === clean(ownerMatch.email))
      );
    },

    // Admin / Super Admin decision on a student upload.
    //   decision: 'approve' -> SUBMITTED
    //             'reject'  -> LACKING (returned with remarks)
    reviewRequirement: async (reqId, decision, remarks, reviewer) => {
      await ensureDb();
      const found = findRequirement(reqId);
      if (!found) return { error: 'Requirement not found.' };
      const requirement = found.requirement;
      if (requirement.status !== 'pending') {
        return { error: 'Only requirements waiting for review can be approved or returned.' };
      }

      const verdict = clean(decision).toLowerCase();
      const note = clean(remarks);
      const by = reviewer && (reviewer.name || reviewer.email)
        ? `${reviewer.name || reviewer.email}${reviewer.role ? ` (${reviewer.role})` : ''}`
        : 'Administrator';

      if (verdict === 'approve' || verdict === 'approved') {
        requirement.status = 'submitted';
        requirement.remarks = note || `Approved by ${by}. Uploaded scan verified.`;
        if (!requirement.scanned_at) requirement.scanned_at = todayLabel();
      } else if (verdict === 'reject' || verdict === 'return' || verdict === 'returned') {
        requirement.status = 'lacking';
        requirement.remarks = note || `Returned by ${by}. Please upload a clearer copy.`;
      } else {
        return { error: 'Decision must be approve or reject.' };
      }

      // Close the matching Admin / Super Admin notifications.
      const reviewedAt = nowIso();
      (db.notifications || []).forEach((entry) => {
        if (entry.requirement_id === requirement.id && entry.read !== true && entry.type === 'requirement_upload') {
          entry.read = true;
          entry.decision = verdict === 'approve' || verdict === 'approved' ? 'approved' : 'returned';
          entry.reviewed_at = reviewedAt;
          entry.reviewed_by = by;
        }
      });

      // The affected student/trainee also gets an approval notification.
      if ((verdict === 'approve' || verdict === 'approved')) {
        const owner = found.intern || found.trainer || null;
        if (owner) addOwnerApprovalNotification(owner, requirement, by);
      }

      if (found.intern) refreshIntern(found.intern);

      try {
        persist();
      } catch (e) {
        return { error: `Could not save the review decision: ${e.message}` };
      }

      return {
        message: requirement.status === 'submitted'
          ? 'Upload approved and marked SUBMITTED.'
          : 'Upload returned to the student as LACKING.',
        requirement: clone(requirement),
        intern: found.intern ? clone(found.intern) : null,
      };
    },

    // A student can withdraw a mistaken upload while it is still PENDING.
    // Confirmed (SUBMITTED) scans are intentionally locked; an Admin must
    // return them first. This only removes browser-side uploads (IndexedDB /
    // data URLs) and never deletes files from FRONTEND/documents or ojt_db.
    deletePendingUpload: async (reqId, actor) => {
      await ensureDb();
      const found = findRequirement(reqId);
      if (!found) return { error: 'Requirement not found.' };
      const requirement = found.requirement;
      if (requirement.status !== 'pending') {
        return { error: 'Only uploads still waiting for review can be deleted.' };
      }

      const refs = documentValueList(requirement.document_url)
        .map((value) => parseDocumentRef(value))
        .filter(Boolean);
      const removable = refs.filter((ref) => ref.kind === 'idb' || ref.kind === 'inline');
      if (removable.length === 0) {
        return { error: 'This requirement has no student-uploaded file to delete.' };
      }

      // Remove the uploaded bytes from IndexedDB and revoke cached preview URLs.
      for (const ref of removable) {
        if (ref.kind !== 'idb' || !ref.id) continue;
        try {
          await idbDelete(ref.id);
        } catch (e) {
          // The record may already be gone; the requirement is still cleared.
        }
        forgetCachedDocument(ref.id);
      }

      requirement.status = 'lacking';
      requirement.document_url = null;
      requirement.scanned_at = null;
      requirement.remarks = 'Uploaded file deleted by the student. Please upload the correct document.';

      // Close the Admin / Super Admin inbox entry for this withdrawn upload.
      const withdrawnAt = nowIso();
      const by = actor && (actor.name || actor.email) ? (actor.name || actor.email) : 'Student';
      (db.notifications || []).forEach((entry) => {
        if (entry.requirement_id === requirement.id && entry.read !== true && entry.type === 'requirement_upload') {
          entry.read = true;
          entry.decision = 'withdrawn';
          entry.reviewed_at = withdrawnAt;
          entry.reviewed_by = by;
        }
      });

      if (found.intern) refreshIntern(found.intern);

      try {
        persist();
      } catch (e) {
        return { error: `Could not delete the uploaded file: ${e.message}` };
      }

      return {
        message: 'Uploaded file deleted. The requirement is LACKING again.',
        requirement: clone(requirement),
        intern: found.intern ? clone(found.intern) : null,
      };
    },

    deleteRequirement: async (reqId) => {
      await ensureDb();
      const found = findRequirement(reqId);
      if (!found) return { error: 'Requirement not found.' };

      const owner = found.intern || found.trainer;
      owner.requirements = owner.requirements.filter((req) => req.id !== reqId);
      if (found.intern) refreshIntern(found.intern);

      try {
        persist();
      } catch (e) {
        return { error: `Could not delete the requirement: ${e.message}` };
      }

      return { message: 'Requirement deleted.' };
    },

    // Issue / update the prescribed checklist for one or more batches after
    // creation. Every trainee already enrolled in a targeted batch is synced:
    // new documents are added as LACKING, and a removed document is only taken
    // off a trainee while it is still untouched (no upload, no review), so
    // submitted evidence is never silently deleted.
    updateBatchRequirements: async (batchNumbers, requirementItems) => {
      await ensureDb();
      const targets = (Array.isArray(batchNumbers) ? batchNumbers : [batchNumbers])
        .map((value) => clean(value))
        .filter(Boolean);
      if (!targets.length) return { error: 'Choose the batch to update.' };

      const unknown = targets.filter(
        (batchNumber) => !(db.batches || []).some((batch) => batch.batch_number === batchNumber)
      );
      if (unknown.length) return { error: `Batch not found: ${unknown.join(', ')}.` };

      const definitions = resolveDefinitions(
        Array.isArray(requirementItems) ? requirementItems : [],
        db.requirement_types || [],
        'requirement_type_id',
        []
      );

      try {
        let added = 0;
        let removed = 0;
        let studentsTouched = 0;

        targets.forEach((batchNumber) => {
          db.batch_requirements = (db.batch_requirements || [])
            .filter((row) => row.batch_number !== batchNumber);
          storeBatchDefinitions(batchNumber, definitions, 'student');

          const definitionNames = new Set(
            definitions.map((definition) => definition.name.toLowerCase())
          );

          (db.interns || [])
            .filter((intern) => intern.batch_number === batchNumber)
            .forEach((intern) => {
              studentsTouched += 1;
              intern.requirements = (intern.requirements || []).filter((req) => {
                if (definitionNames.has(requirementName(req).toLowerCase())) return true;
                const untouched = String(req.status || 'lacking') === 'lacking'
                  && documentValueList(req.document_url).length === 0;
                if (untouched) {
                  removed += 1;
                  return false;
                }
                return true;
              });

              const existingNames = new Set(
                (intern.requirements || []).map((req) => requirementName(req).toLowerCase())
              );
              definitions.forEach((definition) => {
                if (existingNames.has(definition.name.toLowerCase())) return;
                intern.requirements.push({
                  id: uuid(),
                  requirement_type_id: definition.requirement_type_id || null,
                  name: definition.name,
                  status: 'lacking',
                  remarks: definition.remarks || null,
                  document_url: null,
                  scanned_at: null,
                });
                added += 1;
              });

              refreshIntern(intern);
            });
        });

        persist();
        return {
          message: `${targets.length === 1 ? 'Batch' : `${targets.length} batches`} updated: ${definitions.length} prescribed document(s), ${studentsTouched} trainee(s) synced (${added} added, ${removed} removed).`,
          batches: targets.slice(),
        };
      } catch (e) {
        db = readStored() || db;
        return { error: `Could not update the batch requirements: ${e.message}` };
      }
    },

    // ------------------------------------------------------------- Batches
    getBatches: async () => {
      await ensureDb();
      return { batches: (db.batches || []).map(batchPayload) };
    },

    createBatch: async (batchData) => {
      await ensureDb();
      const payload = batchData || {};
      const batchNumber = clean(payload.batch_number);
      const requestedDepartment = clean(payload.department);

      if (!batchNumber) return { error: 'Batch number is required.' };
      if ((db.batches || []).some((batch) => batch.batch_number.toLowerCase() === batchNumber.toLowerCase())) {
        return { error: 'That batch already exists. Pick a different batch number, or add people to the existing batch.' };
      }

      const students = Array.isArray(payload.students)
        ? payload.students.filter((student) => clean(student.full_name))
        : [];
      const trainers = Array.isArray(payload.trainers)
        ? payload.trainers.filter((trainer) => clean(trainer.full_name))
        : [];
      const batchType = payload.batch_type
        || (students.length === 0 && trainers.length > 0 ? 'trainer' : 'student');
      const schoolYear = clean(payload.school_year) || null;

      // Program resolution. A diploma batch must name one of the seven
      // institutional tracks plus its 1st–3rd Year level, so it can never be
      // saved as a nameless/NC II programme. Trainer batches are always NC II
      // rosters and must use one of the four TWSP categories; student NC II
      // batches keep the existing free-text qualification untouched.
      const isTrainerRoster = batchType === 'trainer';
      const programType = !isTrainerRoster && isDiplomaProgram(payload.program_type)
        ? PROGRAM_TYPE_DIPLOMA
        : PROGRAM_TYPE_NCII;
      const trainerCategory = isTrainerRoster ? nciiTrainerCategoryOf(requestedDepartment) : null;

      if (isTrainerRoster && !trainerCategory) {
        return {
          error: `Choose one of the four NC II trainer batch categories: ${NCII_TRAINER_CATEGORIES.join(', ')}.`,
        };
      }

      const track = programType === PROGRAM_TYPE_DIPLOMA ? diplomaTrackOf(payload.program_code) : null;
      const yearLevel = programType === PROGRAM_TYPE_DIPLOMA ? clean(payload.year_level) : null;

      if (programType === PROGRAM_TYPE_DIPLOMA) {
        if (!track) return { error: 'Choose one of the seven 3-year diploma tracks for this batch.' };
        if (!isDiplomaYearLevel(yearLevel)) {
          return { error: 'Choose the year level (1st, 2nd or 3rd Year) for this diploma batch.' };
        }
      }

      const department = track
        ? diplomaProgramLabel(track)
        : (trainerCategory || requestedDepartment || 'General TVET');
      const programCode = track ? track.code : (clean(payload.program_code) || null);
      const programName = track ? track.name : (clean(payload.program_name) || department);
      const programDepartment = track
        ? track.department
        : (clean(payload.program_department) || NCII_PROGRAM_DEPARTMENT);

      // A new batch starts from the checklist for its own program type, never
      // from the whole catalog, so diploma and NC II requirements stay apart.
      // An explicit (possibly empty) payload wins; otherwise the program preset
      // applies, which is empty for a 3-Years Diploma batch.
      const studentDefinitions = Array.isArray(payload.requirements)
        ? resolveDefinitions(
          payload.requirements,
          db.requirement_types || [],
          'requirement_type_id',
          []
        )
        : requirementTemplateTypes(programType, db.requirement_types || []).map((type) => ({
          requirement_type_id: type.id,
          name: type.name,
          is_custom: false,
          remarks: type.default_remarks || null,
        }));
      const trainerDefinitions = resolveDefinitions(
        payload.trainer_requirements,
        db.trainer_requirement_types || [],
        'trainer_requirement_type_id',
        []
      );

      const batch = {
        batch_number: batchNumber,
        school_year: schoolYear,
        batch_type: batchType,
        batch_name: clean(payload.batch_name) || batchNumber,
        department,
        program_type: programType,
        program_code: programCode,
        program_name: programName,
        program_department: programDepartment,
        year_level: yearLevel,
        schedule_status: clean(payload.schedule_status) || null,
        assigned_trainer: clean(payload.assigned_trainer) || null,
        created_at: nowIso(),
      };
      db.batches.push(batch);

      try {
        if (students.length) storeBatchDefinitions(batchNumber, studentDefinitions, 'student');

        students.forEach((student) => {
          const intern = {
            id: uuid(),
            full_name: clean(student.full_name),
            batch_number: batchNumber,
            school_year: clean(student.school_year) || schoolYear,
            student_id: clean(student.student_id) || null,
            email: normaliseEmail(student.email) || null,
            department: track ? department : (clean(student.department) || department),
            program_type: programType,
            program_code: programCode,
            program_name: programName,
            program_department: programDepartment,
            year_level: clean(student.year_level) || yearLevel,
            overall_status: 'incomplete',
            requirements: [],
          };
          db.interns.push(intern);
          seedInternRequirements(intern, studentDefinitions);
        });

        if (trainers.length) storeBatchDefinitions(batchNumber, trainerDefinitions, 'trainer');

        const createdAccounts = [];
        trainers.forEach((trainer) => {
          const result = attachTrainer(trainer, batchNumber, trainerDefinitions, batch);
          if (result.account) createdAccounts.push(result.account);
        });

        persist();
        return {
          message: 'Batch created and saved in this browser.',
          batch: batchPayload(batch),
          created_trainer_logins: createdAccounts,
        };
      } catch (e) {
        // Roll the in-memory picture back to what is actually persisted.
        db = readStored() || db;
        return { error: `Could not save the batch: ${e.message}` };
      }
    },

    // ------------------------------------------------------------ Trainers
    assignTrainer: async (trainerData) => {
      await ensureDb();
      const input = trainerData || {};
      const batchNumber = clean(input.batch_number);
      const fullName = clean(input.full_name);
      if (!batchNumber || !fullName) return { error: 'Batch number and trainer name are required.' };

      const batch = (db.batches || []).find((item) => item.batch_number === batchNumber);
      if (!batch) return { error: 'Batch not found.' };

      const batchDefinitions = (db.trainer_batch_requirements || [])
        .filter((req) => req.batch_number === batchNumber)
        .map((req) => ({
          trainer_requirement_type_id: req.trainer_requirement_type_id,
          name: req.name,
        }));

      const definitions = Array.isArray(input.trainer_requirements)
        ? resolveDefinitions(input.trainer_requirements, db.trainer_requirement_types || [], 'trainer_requirement_type_id', [])
        : (batchDefinitions.length
          ? batchDefinitions
          : resolveDefinitions(null, db.trainer_requirement_types || [], 'trainer_requirement_type_id', []));

      try {
        storeBatchDefinitions(batchNumber, definitions, 'trainer');
        const result = attachTrainer({ ...input, full_name: fullName }, batchNumber, definitions, batch);
        if (!batch.assigned_trainer) batch.assigned_trainer = fullName;
        persist();

        return {
          message: 'Trainer assigned to the batch.',
          trainer: { ...result.trainer, requirements: clone(result.trainer.requirements) },
          created_trainer_login: result.account,
        };
      } catch (e) {
        db = readStored() || db;
        return { error: `Could not assign the trainer: ${e.message}` };
      }
    },

    listTrainers: async () => {
      await ensureDb();
      return (db.trainers || []).map((trainer) => ({
        id: trainer.id,
        profile_id: trainer.profile_id,
        full_name: trainer.full_name,
        email: trainer.email,
        specialization: trainer.specialization,
        batch_number: trainer.batch_number,
        program_type: trainer.program_type || null,
        program_code: trainer.program_code || null,
        program_name: trainer.program_name || null,
        program_department: trainer.program_department || null,
        requirements: clone(trainer.requirements || []),
      }));
    },

    // ------------------------------------------------------------ Documents
    uploadDocument: async (file) => {
      if (!file) return { error: 'No file selected.' };
      if (file.size > MAX_UPLOAD_BYTES) {
        return { error: 'That file is larger than 25 MB. Please upload a smaller scan or photo.' };
      }

      const id = `doc-${uuid()}`;
      try {
        await idbPut({
          id,
          name: file.name || id,
          type: file.type || 'application/octet-stream',
          size: file.size || 0,
          blob: file,
          created_at: nowIso(),
        });
      } catch (e) {
        return { error: `Could not store the document in this browser: ${e.message}` };
      }

      cacheBlobUrl({ id, blob: file });

      return {
        message: 'Document stored in this browser.',
        url: `idb://${id}`,
        name: file.name || id,
        size: file.size || 0,
        type: file.type || '',
      };
    },

    // The scans ship with the portal (FRONTEND/documents), so the viewer reads
    // them from the documents folder next to index.html first — under
    // /OJT/FRONTEND/ that is /OJT/FRONTEND/documents/<path>, not the 404-ing
    // root /documents/<path>. No tunnel, no ngrok warning interstitial, no
    // extra latency. Files that are missing from the deployed copy can be
    // retried on the Laravel backend through resolveDocumentFallbackUrl().
    // Uploaded files resolve to their IndexedDB blob URL.
    resolveDocumentUrl: (value) => {
      const ref = parseDocumentRef(value);
      if (!ref) return '';

      if (ref.kind === 'inline') return ref.url;
      if (ref.kind === 'http') {
        // A live backend link still works, but these scans ship with the portal,
        // so the copy on this host wins — a dead ngrok-free.dev URL then never
        // shows up as "the tunnel is offline" while the copy has the file.
        let openedFromDisk = false;
        try {
          openedFromDisk = window.location.protocol === 'file:';
        } catch (e) { }
        if (ref.relative && !openedFromDisk) {
          const local = siteDocumentUrls(ref.relative, ref.fragment || '');
          if (local.length) return local[0];
        }
        return ref.url;
      }
      if (ref.kind === 'idb') return documentUrls.get(ref.id) || '';

      const base = readApiBase();

      if (ref.kind === 'storage') {
        return `${base}/storage/${encodeSegments(ref.relative)}${ref.query}${ref.fragment}`;
      }

      const local = siteDocumentUrls(ref.relative, `${ref.query}${ref.fragment}`);
      if (local.length) return local[0];

      // Opened straight from disk there is no site to serve the scans, so use
      // the configured backend in that one case.
      const fallback = backendDocumentUrl(ref);
      return fallback || `/documents/${encodeSegments(ref.relative)}${ref.query}${ref.fragment}`;
    },

    // True when document_url is an uploaded file saved in this browser as
    // idb://<id> rather than a scanned path that exists under /documents.
    isStoredDocumentRef: (value) => {
      const ref = parseDocumentRef(value);
      return Boolean(ref && ref.kind === 'idb');
    },

    // One classification for every batch and student:
    //   'idb'      - browser upload, re-read from IndexedDB
    //   'inline'   - data:/blob: value stored in the record
    //   'http'     - absolute link (e.g. a retired tunnel or an external host)
    //   'storage'  - Laravel storage/ path
    //   'bundled'  - path served from this site under /documents/...
    // Returns '' for an empty value.
    documentRefKind: (value) => {
      const ref = parseDocumentRef(value);
      if (!ref) return '';
      if (ref.kind === 'idb') return 'idb';
      if (ref.kind === 'inline') return 'inline';
      if (ref.kind === 'http') return 'http';
      if (ref.kind === 'storage') return 'storage';
      return 'bundled';
    },

    // Re-read an uploaded file from IndexedDB and return a fresh blob: URL plus
    // its real MIME type. Async on purpose: the viewer calls this every time it
    // opens so it never reuses a blob: URL that the browser has already revoked,
    // and so an uploaded PDF still renders as a PDF even when its stored name
    // (or the original file name) has no extension.
    loadDocumentBlob: async (value) => {
      const ref = parseDocumentRef(value);
      if (!ref || ref.kind !== 'idb') return null;
      try {
        const record = await loadDocumentRecord(ref.id);
        return record || { error: 'missing' };
      } catch (e) {
        return { error: e && e.message ? e.message : 'IndexedDB is unavailable.' };
      }
    },

    // Ordered list of URLs the viewer can try for one stored reference: the
    // path as saved, then the same file with every renderable extension, on this
    // site and then on the document server. Used to fall back when the exported
    // copy kept a different extension than the one saved in ojt_db.
    resolveDocumentCandidates: (value) => {
      const ref = parseDocumentRef(value);
      if (!ref) return [];
      return documentCandidateUrls(ref);
    },

    // Folder that already holds this candidate's scans, e.g.
    // "Batch-RQM49-0021/CARABUENA ALMA". Empty when the reference is not a
    // student scan path (camera uploads, direct links).
    resolveDocumentFolder: (value) => documentFolderOf(value),

    // URLs for the page names a requirement's Remarks mention
    // ("... (Image_00006.pdf)"), resolved inside the student's folder so the
    // fallback works in every batch and when document_url is stale or 404.
    resolveRemarksCandidates: (remarks, folder) => remarksDocumentUrls(remarks, folder),

    // Backend copy of the same scan. Empty when no document server is set, i.e.
    // when the site copy is the only source.
    resolveDocumentFallbackUrl: (value) => {
      const ref = parseDocumentRef(value);
      if (!ref || ref.kind !== 'file') return '';
      return backendDocumentUrl(ref);
    },

    getApiBaseUrl: () => readApiBase(),

    // Whether the configured document server is actually alive. Used by the
    // viewer to tell "the tunnel is offline" apart from "this one scan is
    // missing", and to avoid blaming the portal for a retired tunnel URL.
    probeDocumentServer: (base) => probeDocumentServer(base),

    // True for hosts whose free URLs are recycled (ngrok, localtunnel, cloudflare).
    isTunnelUrl: (value) => isTunnelUrl(value),

    setApiBaseUrl: (value) => {
      const base = normaliseBase(value);
      try {
        if (base) localStorage.setItem(API_BASE_STORAGE_KEY, base);
        else localStorage.removeItem(API_BASE_STORAGE_KEY);
      } catch (e) { }
      return base;
    },

    // --------------------------------------------------------- Backup / restore
    exportBackup: async () => {
      await ensureDb();
      let files = [];
      try {
        const records = await idbAll();
        files = await Promise.all(records.map(async (record) => ({
          id: record.id,
          name: record.name,
          type: record.type,
          size: record.size,
          created_at: record.created_at,
          data_url: record.blob ? await blobToDataUrl(record.blob) : null,
        })));
      } catch (e) {
        console.warn('[portal] Exporting without stored documents:', e);
      }

      return JSON.stringify({
        format: 'km100-portal-backup',
        version: 1,
        exported_at: nowIso(),
        counts: computeCounts(db),
        data: db,
        documents: files,
      }, null, 2);
    },

    importBackup: async (input) => {
      await ensureDb();
      let backup = input;
      if (typeof input === 'string') {
        try {
          backup = JSON.parse(input);
        } catch (e) {
          return { error: 'That file is not valid JSON.' };
        }
      }

      const data = backup && (backup.data || backup);
      if (!data || !Array.isArray(data.interns) || !Array.isArray(data.batches)) {
        return { error: 'This backup file does not contain portal data (interns/batches).' };
      }

      const next = {
        ...emptyDatabase(),
        ...data,
        meta: {
          ...(data.meta || {}),
          seed_version: (db.meta && db.meta.seed_version) || null,
          imported_at: nowIso(),
          source: data.meta && data.meta.source ? data.meta.source : 'imported backup',
        },
      };
      next.requirement_types = Array.isArray(next.requirement_types) ? next.requirement_types : [];
      next.trainer_requirement_types = Array.isArray(next.trainer_requirement_types) ? next.trainer_requirement_types : [];
      next.profiles = Array.isArray(next.profiles) ? next.profiles : [];
      next.trainers = Array.isArray(next.trainers) ? next.trainers : [];
      next.trainer_requirements = Array.isArray(next.trainer_requirements) ? next.trainer_requirements : [];
      next.batch_requirements = Array.isArray(next.batch_requirements) ? next.batch_requirements : [];
      next.trainer_batch_requirements = Array.isArray(next.trainer_batch_requirements) ? next.trainer_batch_requirements : [];

      (next.interns || []).forEach(refreshIntern);

      try {
        if (Array.isArray(backup.documents) && backup.documents.length) {
          await idbClear();
          for (const document of backup.documents) {
            if (!document || !document.data_url) continue;
            const blob = await dataUrlToBlob(document.data_url);
            await idbPut({
              id: document.id,
              name: document.name || document.id,
              type: document.type || blob.type,
              size: document.size || blob.size,
              blob,
              created_at: document.created_at || nowIso(),
            });
          }
          documentUrls.clear();
          await hydrateDocuments();
        }

        db = next;
        persist();
      } catch (e) {
        return { error: `Could not import the backup: ${e.message}` };
      }

      return {
        message: 'Backup imported. Reloading the portal...',
        counts: computeCounts(db),
      };
    },

    // Wipes this browser's edits and reloads the original ojt_db snapshot.
    resetToSeed: async () => {
      try {
        localStorage.removeItem(DB_KEY);
      } catch (e) { }
      db = null;
      initPromise = null;
      await ensureDb();
      return { message: 'Portal data reset to the original ojt_db snapshot.' };
    },
  };

  if (typeof window !== 'undefined') {
    window.api = api;
    // Boot immediately so the first catalog load is instant.
    api.ready().catch((error) => console.warn('[portal] Initialisation failed:', error));
  }

  return api;
});
