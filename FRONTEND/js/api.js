// KM100 OJT Document Management Portal - API Client
// ---------------------------------------------------------------------------
// This file is the browser client for the Laravel API backed by the local
// Laragon MySQL database (ojt_db). Records are no longer stored in the browser:
// profiles, batches, trainees, requirement checklists, submissions, approvals
// and notifications are all read from and written to ojt_db through /api.
//
// The only browser-side storage left is:
//   * localStorage  - the signed-in session + bearer token (auth_token)
//   * IndexedDB     - a local preview copy of a file the user just chose,
//                     before/while it is uploaded to the server
//
// Public method names and shapes are unchanged, so index.html keeps working.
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

  const TOKEN_KEY = 'auth_token';
  const IDB_NAME = 'km100_portal_files';
  const IDB_STORE = 'files';
  const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

  // idb://id -> blob: URL, populated so a just-chosen file can be previewed.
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
      const { protocol, hostname, port, pathname } = window.location;
      const isLocalHost = hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]';
      if (protocol === 'file:') return 'http://127.0.0.1:8000';
      // Served by Laravel/Laragon (BACKEND/public or artisan serve): the API
      // lives on this same origin, so requests stay relative (/api/...).
      if (/\/BACKEND\/public(\/|$)/i.test(pathname || '')) return '';
      if (isLocalHost) return (port === '8000' || port === '8010') ? '' : 'http://127.0.0.1:8000';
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
  // OCR scan overlay (read-only)
  // -------------------------------------------------------------------------
  // A scan can be classified as a Valid ID by the OCR pipeline while the
  // requirement row is still LACKING. export-ocr-scan-index.js publishes
  // those findings as a small JSON file; applying it here only fills rows that
  // have no document yet, and is never written back to ojt_db.
  const SCAN_INDEX_URL = 'data/ocr_scan_index.json';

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

  let scanIndexPromise = null;
  const loadScanIndex = () => {
    if (!scanIndexPromise) {
      scanIndexPromise = fetch(SCAN_INDEX_URL, { cache: 'no-cache' })
        .then((response) => (response.ok ? response.json() : null))
        .then((payload) => (payload && Array.isArray(payload.scans) ? payload.scans : []))
        .catch(() => []);
    }
    return scanIndexPromise;
  };

  // Clone + decorate before the UI sees the records. The API response object
  // itself is never persisted, so this cannot leak into ojt_db.
  const applyScanOverlay = async (interns) => {
    if (!Array.isArray(interns) || interns.length === 0) return interns;
    const scans = await loadScanIndex();
    if (!scans.length) return interns;

    const byStudentId = new Map();
    interns.forEach((intern) => {
      const id = clean(intern && intern.student_id);
      if (id) byStudentId.set(id, intern);
    });

    scans.forEach((scan) => {
      const intern = byStudentId.get(clean(scan && scan.student_id));
      if (!intern) return;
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
      if (!requirement) return;
      if (requirement.status !== 'lacking' || requirement.document_url) return;

      requirement.status = 'submitted';
      requirement.document_url = scan.document_url;
      requirement.remarks = scan.remarks
        || "OCR-verified scan found in this student's document folder.";
      if (scan.scanned_at) requirement.scanned_at = scan.scanned_at;

      const submitted = requirements.filter((req) => req.status === 'submitted').length;
      const lacking = requirements.filter((req) => req.status === 'lacking').length;
      const pending = requirements.filter((req) => req.status === 'pending').length;
      intern.submitted_count = submitted;
      intern.lacking_count = lacking;
      intern.pending_count = pending;
      intern.overall_status = lacking === 0 && pending === 0
        ? 'complete'
        : (pending > 0 ? 'pending' : 'incomplete');
    });

    return interns;
  };

  // -------------------------------------------------------------------------
  // HTTP core
  // -------------------------------------------------------------------------
  const getToken = () => {
    try {
      return localStorage.getItem(TOKEN_KEY) || '';
    } catch (e) {
      return '';
    }
  };

  const setToken = (value) => {
    try {
      if (value) localStorage.setItem(TOKEN_KEY, value);
      else localStorage.removeItem(TOKEN_KEY);
    } catch (e) { }
  };

  const apiUrl = (path) => {
    const base = readApiBase();
    return `${base}/api${path.startsWith('/') ? path : `/${path}`}`;
  };

  // Every call returns the parsed JSON body. Errors come back as { error } so
  // callers keep the old `if (res && res.error)` checks.
  const request = async (path, options = {}) => {
    const headers = {
      Accept: 'application/json',
      'ngrok-skip-browser-warning': 'true',
      ...(options.headers || {}),
    };
    const token = getToken();
    if (token) headers.Authorization = `Bearer ${token}`;

    let payload;
    if (options.body instanceof FormData) {
      payload = options.body;
    } else if (options.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      payload = JSON.stringify(options.body);
    }

    let response;
    try {
      response = await fetch(apiUrl(path), {
        method: options.method || 'GET',
        headers,
        body: payload,
        cache: 'no-store',
        credentials: 'omit',
      });
    } catch (e) {
      return {
        error: 'Cannot reach the portal API. Start Laragon (Apache/MySQL) or '
          + 'run `php artisan serve` in BACKEND, then reload this page.',
      };
    }

    const text = await response.text();
    let data = null;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch (e) {
        data = { error: text.slice(0, 300) };
      }
    }

    if (!response.ok) {
      return {
        ...(data && typeof data === 'object' ? data : {}),
        error: (data && (data.error || data.message))
          || `The portal API answered HTTP ${response.status}.`,
        status: response.status,
      };
    }

    return data;
  };

  const normaliseUser = (user) => {
    const role = String((user && user.role) || '').trim().toLowerCase();
    return {
      ...(user || {}),
      role,
      name: (user && (user.name || user.full_name)) || '',
      is_admin: Boolean(user && (user.is_admin === true || role === 'admin' || role === 'super_admin')),
      is_super_admin: Boolean(user && (user.is_super_admin === true || role === 'super_admin')),
    };
  };

  // -------------------------------------------------------------------------
  // Public API (same surface the portal already calls)
  // -------------------------------------------------------------------------
  const api = {
    // Institutional catalog used by the batch modal and the course cards.
    programs: {
      nciiDepartment: NCII_PROGRAM_DEPARTMENT,
      nciiTrainerCategories: NCII_TRAINER_CATEGORIES.slice(),
      diplomaDepartments: DIPLOMA_DEPARTMENTS.slice(),
      diplomaTracks: clone(DIPLOMA_TRACKS),
      diplomaYearLevels: DIPLOMA_YEAR_LEVELS.slice(),
    },

    // Requirement template slugs, keyed by program family.
    requirements: {
      templateSlugs: {
        ncii: REQUIREMENT_TEMPLATE_SLUGS[PROGRAM_TYPE_NCII].slice(),
        diploma: REQUIREMENT_TEMPLATE_SLUGS[PROGRAM_TYPE_DIPLOMA].slice(),
      },
      defaultSlugs: {
        ncii: REQUIREMENT_DEFAULT_SLUGS[PROGRAM_TYPE_NCII].slice(),
        diploma: REQUIREMENT_DEFAULT_SLUGS[PROGRAM_TYPE_DIPLOMA].slice(),
      },
    },

    get baseUrl() { return readApiBase(); },
    get localBaseUrl() { return readApiBase(); },
    isStandalone: false,

    ready: () => Promise.resolve(true),
    storeName: () => 'Laragon MySQL (ojt_db)',

    health: () => request('/health'),

    // Catalog reader used by index.html instead of fetch("/api/...").
    fetchJson: async (path) => {
      const route = String(path || '').split('?')[0];
      if (route === '/interns') return api.listInterns();
      if (route === '/requirement-types') return request('/requirement-types');
      if (route === '/programs') return request('/programs');
      if (route === '/trainer-requirement-types') return request('/trainer-requirement-types');
      if (route === '/batches') return api.getBatches();
      if (route === '/trainers') return api.listTrainers();
      if (route === '/health') return api.health();
      console.warn(`[portal] No API route for "${route}".`);
      return null;
    },

    // ------------------------------------------------------------------ Auth
    login: async (email, password, role) => {
      const res = await request('/auth/login', {
        method: 'POST',
        body: {
          email: clean(email),
          password: String(password || ''),
          ...(role ? { role: String(role) } : {}),
        },
      });
      if (res && res.user) {
        setToken(res.token || '');
        return { ...res, user: normaliseUser(res.user) };
      }
      return res;
    },

    logout: async () => {
      setToken('');
      return { message: 'Signed out.' };
    },

    signup: (userData) => request('/auth/signup', {
      method: 'POST',
      body: {
        email: clean(userData && userData.email),
        full_name: clean(userData && userData.full_name),
        password: String((userData && userData.password) || ''),
        role: 'user',
      },
    }),

    changePassword: (userId, email, currentPassword, newPassword) => request('/auth/change-password', {
      method: 'POST',
      body: {
        user_id: userId || undefined,
        email: email || undefined,
        current_password: currentPassword || undefined,
        new_password: newPassword,
      },
    }),

    resetPassword: (email, newPassword) => request('/auth/reset-password', {
      method: 'POST',
      body: { email: clean(email), new_password: newPassword },
    }),

    // --------------------------------------------------------------- Trainees
    listInterns: async (batch = '') => {
      const query = batch ? `?batch=${encodeURIComponent(batch)}` : '';
      const res = await request(`/interns${query}`);
      if (!Array.isArray(res)) return res && res.error ? res : [];
      return applyScanOverlay(res);
    },

    searchIntern: async (batchNumber, fullName) => {
      const res = await request(
        `/interns/search?batch_number=${encodeURIComponent(clean(batchNumber))}`
        + `&name=${encodeURIComponent(clean(fullName))}`
      );
      if (res && res.found && res.data) {
        const [decorated] = await applyScanOverlay([res.data]);
        return { ...res, data: decorated };
      }
      return res;
    },

    createIntern: (internData) => request('/interns', {
      method: 'POST',
      body: internData || {},
    }),

    updateInternCredentials: (internId, updates) => request(`/interns/${encodeURIComponent(internId)}`, {
      method: 'PUT',
      body: updates || {},
    }),

    // Super Admin only: permanently delete an enrolled student record and its
    // related requirement rows (the API returns 403 for any other role).
    deleteIntern: (internId) => request(`/interns/${encodeURIComponent(internId)}`, {
      method: 'DELETE',
    }),

    // ---------------------------------------------------------- Requirements
    addRequirement: (internId, reqData) => request('/requirements', {
      method: 'POST',
      body: {
        intern_id: internId,
        requirement_type_id: (reqData && reqData.requirement_type_id) || undefined,
        requirement_name: clean(reqData && reqData.name) || undefined,
        status: (reqData && reqData.status) || 'lacking',
        remarks: (reqData && reqData.remarks) || undefined,
        document_url: (reqData && reqData.document_url) || undefined,
      },
    }),

    updateRequirement: (reqId, updates) => request(`/requirements/${encodeURIComponent(reqId)}`, {
      method: 'PUT',
      body: updates || {},
    }),

    // Super Admin only: permanently delete a requirement / submission row.
    deleteRequirement: (reqId) => request(`/requirements/${encodeURIComponent(reqId)}`, {
      method: 'DELETE',
    }),

    reviewRequirement: (reqId, decision, remarks, reviewer) => request(
      `/requirements/${encodeURIComponent(reqId)}/review`,
      {
        method: 'POST',
        body: {
          decision,
          remarks: remarks || undefined,
          reviewer: reviewer || undefined,
        },
      }
    ),

    deletePendingUpload: (reqId, actor) => request(
      `/requirements/${encodeURIComponent(reqId)}/pending-upload`,
      { method: 'DELETE', body: { actor: actor || {} } }
    ),

    // ---------------------------------------------------------- Notifications
    listNotifications: async () => {
      const res = await request('/notifications');
      return Array.isArray(res) ? res : [];
    },

    listInternNotifications: async (owner) => {
      if (!owner) return [];
      const res = await request(`/intern-notifications?owner=${encodeURIComponent(owner)}`);
      return Array.isArray(res) ? res : [];
    },

    markNotificationRead: (notificationId) => request(
      `/notifications/${encodeURIComponent(notificationId)}/read`,
      { method: 'PUT' }
    ),

    // --------------------------------------------------------------- Batches
    getBatches: () => request('/batches'),

    createBatch: (batchData) => request('/batches', {
      method: 'POST',
      body: batchData || {},
    }),

    updateBatchRequirements: (batchNumbers, requirementItems) => request('/batches/requirements', {
      method: 'PUT',
      body: {
        batch_numbers: Array.isArray(batchNumbers) ? batchNumbers : [batchNumbers],
        requirements: Array.isArray(requirementItems) ? requirementItems : [],
      },
    }),

    assignTrainer: (trainerData) => request('/trainers', {
      method: 'POST',
      body: trainerData || {},
    }),

    listTrainers: async () => {
      const res = await request('/trainers');
      return Array.isArray(res) ? res : [];
    },

    // ------------------------------------------------------------- Documents
    uploadDocument: async (file) => {
      if (!file) return { error: 'No file selected.' };
      if (file.size > MAX_UPLOAD_BYTES) {
        return { error: 'That file is larger than 25 MB. Please upload a smaller scan or photo.' };
      }

      // Keep an immediate local preview; the uploaded copy is what ojt_db
      // stores (document_url), so a different browser can open it too.
      const id = `doc-${uuid()}`;
      let previewUrl = '';
      try {
        await idbPut({
          id,
          name: file.name || id,
          type: file.type || 'application/octet-stream',
          size: file.size || 0,
          blob: file,
          created_at: nowIso(),
        });
        previewUrl = cacheBlobUrl({ id, blob: file });
      } catch (e) {
        // Preview is optional; the server upload below is what matters.
      }

      const form = new FormData();
      form.append('file', file);
      const res = await request('/uploads', { method: 'POST', body: form });

      if (!res || res.error) {
        // The file is still readable in this browser; keep the old reference
        // so the viewer can show it while the server is unavailable.
        if (previewUrl) {
          return { message: 'Saved in this browser only (the server upload failed).', url: `idb://${id}`, name: file.name || id, size: file.size || 0, type: file.type || '' };
        }
        return res || { error: 'Could not store the document.' };
      }

      return {
        message: 'Document uploaded to ojt_db.',
        url: res.url,
        name: file.name || id,
        size: file.size || 0,
        type: file.type || '',
      };
    },

    resolveDocumentUrl: (value) => {
      const ref = parseDocumentRef(value);
      if (!ref) return '';

      if (ref.kind === 'inline') return ref.url;
      if (ref.kind === 'http') {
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

      const fallback = backendDocumentUrl(ref);
      return fallback || `/documents/${encodeSegments(ref.relative)}${ref.query}${ref.fragment}`;
    },

    isStoredDocumentRef: (value) => {
      const ref = parseDocumentRef(value);
      return Boolean(ref && ref.kind === 'idb');
    },

    documentRefKind: (value) => {
      const ref = parseDocumentRef(value);
      if (!ref) return '';
      if (ref.kind === 'idb') return 'idb';
      if (ref.kind === 'inline') return 'inline';
      if (ref.kind === 'http') return 'http';
      if (ref.kind === 'storage') return 'storage';
      return 'bundled';
    },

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

    resolveDocumentCandidates: (value) => {
      const ref = parseDocumentRef(value);
      if (!ref) return [];
      return documentCandidateUrls(ref);
    },

    resolveDocumentFolder: (value) => documentFolderOf(value),
    resolveRemarksCandidates: (remarks, folder) => remarksDocumentUrls(remarks, folder),

    resolveDocumentFallbackUrl: (value) => {
      const ref = parseDocumentRef(value);
      if (!ref || ref.kind !== 'file') return '';
      return backendDocumentUrl(ref);
    },

    getApiBaseUrl: () => readApiBase(),
    probeDocumentServer: (base) => probeDocumentServer(base),
    isTunnelUrl: (value) => isTunnelUrl(value),

    setApiBaseUrl: (value) => {
      const base = normaliseBase(value);
      try {
        if (base) localStorage.setItem(API_BASE_STORAGE_KEY, base);
        else localStorage.removeItem(API_BASE_STORAGE_KEY);
      } catch (e) { }
      return base;
    },
  };

  if (typeof window !== 'undefined') {
    window.api = api;
  }

  return api;
});
