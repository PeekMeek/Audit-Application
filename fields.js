/* Field definitions, AI prompt, positional checks and Teams card builder.
   Works in the browser (window.AAFields) and in Node (module.exports) for testing. */
(function (root) {
  'use strict';

  const REQUIRED = [
    { key: 'appName', label: 'Application Name', hint: 'a short name for the part or idea, usually a few words, e.g. "Gripper arm", "Coolant nozzle bracket"' },
    { key: 'appDesc', label: 'Application Description', hint: 'a sentence or two on what the part does or where it is used, e.g. "Grabs the part and rotates it to the correct orientation"' },
    { key: 'department', label: 'Department/area/product line', hint: 'a department, area, line, cell or product line, e.g. "Machining", "Line 2", "Battery floor", "Assembly"' },
    { key: 'issue', label: 'Current Issue/challenge', hint: 'the problem today: breaks, wears out, cracks, too slow, safety, obsolete, quality, inventory' },
    { key: 'downtime', label: 'Downtime impact', hint: 'time or production lost when it fails, e.g. "4 hrs per failure", "line down 2 days", "none"' },
    { key: 'urgency', label: 'Urgency/Importance Scale (1-10)', hint: 'a number from 1 to 10 (the first 1-10 rating on the page)', type: 'scale' },
    { key: 'partSize', label: 'Approximate part size', hint: 'dimensions or size, e.g. 3" x 2" x 0.5", 300 x 300 x 60 mm, "fits in hand"' },
    { key: 'currentMethod', label: 'Current material/manufacturing method', hint: 'today\'s material and/or how it is made, e.g. "aluminum, machined", "injection molded ABS", "steel weldment", "bought from vendor"' },
    { key: 'confidence', label: 'Confidence Scale (1-10)', hint: 'a number from 1 to 10 (the second 1-10 rating on the page)', type: 'scale' },
    { key: 'photo', label: 'Photo', hint: 'usually just a check mark or "photo" to show a photo was taken', type: 'photo' },
    { key: 'suggestedAM', label: 'Suggested AM material/process', hint: 'an additive (3D printing) process and/or material, e.g. "FDM", "SLS", "MJF", "SLA", "metal DMLS", "PETG", "CF nylon", "Bambu", "Markforged", "onsite"' }
  ].map(f => Object.assign(f, { section: 'required' }));

  const SUPPORTING = [
    { key: 'eau', label: 'EAU (Estimated Annual Usage)', hint: 'a quantity per year, e.g. "12", "500/yr", "2 per month"' },
    { key: 'partCost', label: 'Current part cost', hint: 'a price, usually with $, e.g. "$145", "$1.2k ea"' },
    { key: 'leadTime', label: 'Lead time', hint: 'how long it takes to get one, e.g. "6 wks", "3 days", "12 weeks"' },
    { key: 'eol', label: 'EOL concern', hint: 'end-of-life or obsolescence: discontinued, supplier gone, no drawings, last-time buy' },
    { key: 'safety', label: 'Safety concern', hint: 'a safety concern or "none"' },
    { key: 'customerInterest', label: 'Customer buy-in/interest', hint: 'how interested the customer is, e.g. "high", "maint. lead asked for it", "not yet discussed"' },
    { key: 'customerQuote', label: 'Customer quote/input', hint: 'something the customer said or asked, often in quotes, or a quote/price they gave' }
  ].map(f => Object.assign(f, { section: 'supporting' }));

  const ALL = REQUIRED.concat(SUPPORTING);
  const KEYS = ALL.map(f => f.key);
  const byKey = Object.fromEntries(ALL.map(f => [f.key, f]));

  /* ---------- small helpers ---------- */
  const PLACEHOLDER = /^(n\/?a|—|–|-+|✓|✔|☑|\?)$/i;
  function clean(v) {
    v = (v == null ? '' : String(v)).trim();
    return PLACEHOLDER.test(v) ? '' : v;
  }
  function scaleValue(v) {
    const m = String(v == null ? '' : v).match(/\b(10|[1-9])\b/);
    if (!m) return null;
    const n = parseInt(m[1], 10);
    return n >= 1 && n <= 10 ? n : null;
  }
  // 1 -> "!"   10 -> "!?!?!?!?"
  function confidenceMarks(n) {
    n = scaleValue(n);
    if (!n) return '';
    const full = '!?!?!?!?';
    return full.slice(0, Math.round(1 + (n - 1) * 7 / 9));
  }
  function urgencyHue(n) { return 120 * (10 - n) / 9; } // 1 green -> 10 red
  function hslToHex(h, s, l) {
    s /= 100; l /= 100;
    const k = n => (n + h / 30) % 12;
    const a = s * Math.min(l, 1 - l);
    const f = n => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
    return [f(0), f(8), f(4)].map(x => Math.round(x * 255).toString(16).padStart(2, '0')).join('').toUpperCase();
  }
  function urgencyHex(n, lightness) {
    n = scaleValue(n) || 5;
    return hslToHex(urgencyHue(n), 70, lightness == null ? 45 : lightness);
  }

  /* ---------- AI prompt ---------- */
  function buildPrompt() {
    const list = (arr, start) => arr.map((f, i) => `${start + i}. ${f.key} — ${f.label}. Usually: ${f.hint}`).join('\n');
    const shape = '{"rotateToFix":[0],"listStyle":"numbered|bulleted|mixed|unclear","fields":{' +
      KEYS.map(k => `"${k}":{"value":"","uncertain":false}`).join(',') +
      '},"notes":"","warnings":[],"extraText":""}';
    return `You are reading photos of a handwritten notebook page. The writer records one additive-manufacturing (3D printing) application idea per entry using a fixed list of fields, always in the same order. They usually do NOT write the field names; they write only the values, one per bullet point or numbered line.

The list has two sections.

REQUIRED (items 1-11, in this order):
${list(REQUIRED, 1)}

SUPPORTING (items 12-18, in this order; the numbering continues from REQUIRED):
${list(SUPPORTING, 12)}

Page orientation:
- A photo may be sideways or upside down, or the notebook may have been written in landscape. Read the text in its correct reading orientation no matter how the photo is turned.
- In "rotateToFix", give one number per photo, in order: how many degrees the photo must be turned clockwise so the handwriting reads normally (left to right, top to bottom). Use only 0, 90, 180 or 270. Use 0 when the text already reads normally.

How to read the page:
- Any mark at the start of a line starts the next field. Marks include bullets and dots (• · ●), dashes (- – —), asterisks (*), plus signs (+), check marks and crosses (✓ ✔ ☑ ✗ x), boxes (☐ □ ■), arrows (→ > ➤ -> =>), stars (★ ☆), circles (o ○), tildes (~), letters such as "a)" or "b.", and numbers (1.  1)  (1)  ①). The writer may use any of these and may mix different marks on the same page.
- A vertical bar "|" inside a line works like a new mark: the text before it belongs to the current item and the text after it starts the next item. If the "|" is followed by a number, such as "| 3." or "|3)", the text after it goes to that numbered item instead (3 is department). A "|" at the very end of a line just closes that item. Several bars on one line split it several times.
- The mark itself is not part of the value: return only the text after it.
- A line holding only a mark, or a mark followed by "N/A", "—" or "-", is a field left blank on purpose. For photo, a line with only a mark (especially a check mark) means a photo was taken: return "✓".
- The same number can appear on more than one line (for example two lines both starting "4."), and sub-numbers such as 4a, 4b, 4.1 or 4.2 belong to item 4. All of those lines belong to the same field: join their text in the order written, one per line. They count as one item, not several.
- Lines without a mark continue the previous field. If the page uses no marks at all, treat each new line as the next field unless it is clearly the wrapped continuation of the line above (it starts in lowercase or finishes the previous sentence).
- Place values by what they say, not only by where they are. Each field above lists what it usually looks like. Use the order as the starting point, but when a line clearly matches a different field than its position suggests (for example a short name like "Gripper arm" followed by a sentence like "Grabs the part and rotates it…" are the Application Name and the Application Description, even if the writer skipped or swapped lines), put it in the field it matches, keep the rest of the list in order around it, mark the moved fields uncertain and say what you moved in warnings. Written numbers and written labels outrank this: only use content to place an unnumbered, unlabeled line. When a line could fit more than one field, keep it in its position.
- If the items are numbered, use the number to place the value (7 is partSize, 12 is eau, 18 is customerQuote), even if some numbers are skipped. The writer normally keeps counting from 12 to 18 for SUPPORTING; if they restart at 1 under a "Supporting" heading instead, 1-7 there mean items 12-18. If the items use other marks, use their order.
- Headings such as "Required" or "Supporting" (or "R" / "S", or a drawn divider line) may appear. Items after the 11th belong to SUPPORTING in order, with or without a heading.
- If the writer did write a field label (for example "EAU: 500"), use the label to place the value and leave the label out of the value.
- When the text after the mark is just "N/A", "—", "-" or "x", the field was left blank on purpose: return "".
- Transcribe the handwriting as written. Invent nothing. Keep units, $ signs and abbreviations. Fix only obvious misspellings you are sure about.
- Dimensions: if a size such as 3" x 2", 3 x 2 x 0.5 in, 300mm x 300mm x 60mm or 4' x 8' is written anywhere on the page, partSize should contain it. Copy it into partSize (keep it where it was written too). If partSize already has text, add the dimensions after it.
- urgency and confidence should be numbers from 1 to 10. Return just the number when you can read one.
- If a value does not fit its field (for example words where a 1-10 number is expected), a bullet was probably skipped or added. Still place values by position, mark the affected fields uncertain, and explain in warnings.
- Mark a field uncertain when the handwriting is hard to read or its placement is doubtful.
- A line starting with "Notes:" or "Note:" (with or without a mark in front, any capitalization) is a note, not a field, and does not count as an item. Put the text after "Notes:" in "notes". Lines without a mark directly below it are part of the same note. The next marked or numbered line returns to the list where it left off.
- Put other writing that belongs to no field (dates, side notes, page titles) in extraText.
- Several photos are consecutive pages of the same entry. If more than one entry appears, read only the first and say so in warnings.

Reply with JSON only, no other text, in exactly this shape:
${shape}`;
  }

  /* ---------- part photo orientation ---------- */
  function buildPartOrientationPrompt() {
    return `This is a photo of a manufactured part, possibly lying next to a ruler or tape measure. Decide how many degrees the photo must be turned clockwise so it appears the right way up.
Judge from, in order: readable text or numbers (ruler markings, labels, stamped or printed text on the part), the direction of the ruler's numbers, the table or floor surface and background, and lighting or shadows.
If there is no clear cue (for example a plain part on a plain background), answer 0.
Reply with JSON only: {"rotateToFix":0,"confident":true} where rotateToFix is 0, 90, 180 or 270.`;
  }
  function parseOrientation(text) {
    const s = String(text || ''), a = s.indexOf('{'), b = s.lastIndexOf('}');
    if (a < 0 || b <= a) return 0;
    try {
      const o = JSON.parse(s.slice(a, b + 1));
      if (o.confident === false) return 0;
      const n = ((Math.round(Number(o.rotateToFix) / 90) * 90) % 360 + 360) % 360;
      return isNaN(n) ? 0 : n;
    } catch (e) { return 0; }
  }

  /* ---------- AI response parsing ---------- */
  function parseAIResponse(text) {
    const s = String(text || '');
    const a = s.indexOf('{'), b = s.lastIndexOf('}');
    if (a < 0 || b <= a) throw new Error('The AI reply did not contain any data.');
    let obj;
    try { obj = JSON.parse(s.slice(a, b + 1)); }
    catch (e) { throw new Error('The AI reply could not be read as data.'); }
    const fields = {}, uncertain = [];
    const src = obj.fields || {};
    for (const k of KEYS) {
      let v = src[k];
      let unc = false;
      if (v && typeof v === 'object') { unc = !!v.uncertain; v = v.value; }
      v = k === 'photo' ? String(v == null ? '' : v).trim() : clean(v);
      fields[k] = v;
      if (unc) uncertain.push(k);
    }
    return {
      listStyle: obj.listStyle || 'unclear',
      fields,
      uncertain,
      warnings: Array.isArray(obj.warnings) ? obj.warnings.map(String).filter(Boolean) : [],
      extraText: clean(obj.extraText),
      notes: String(obj.notes == null ? '' : obj.notes).trim(),
      rotateToFix: (Array.isArray(obj.rotateToFix) ? obj.rotateToFix : [obj.rotateToFix])
        .map(n => { n = ((Math.round(Number(n) / 90) * 90) % 360 + 360) % 360; return isNaN(n) ? 0 : n; })
    };
  }

  /* ---------- checks that catch a skipped bullet ---------- */
  function validate(fields) {
    const warnings = [], flagged = [];
    for (const k of ['urgency', 'confidence']) {
      const raw = (fields[k] || '').trim();
      if (raw && !scaleValue(raw)) {
        flagged.push(k);
        warnings.push(`${byKey[k].label} reads "${raw}", which isn't a 1–10 number. A bullet above it may have been skipped or added.`);
      } else if (!raw) {
        flagged.push(k);
        warnings.push(`${byKey[k].label} wasn't found. Set it with the slider.`);
      }
    }
    const needsDigit = { partCost: 'a cost', partSize: 'a size', eau: 'a quantity' };
    for (const k in needsDigit) {
      const raw = (fields[k] || '').trim();
      if (raw && !/\d/.test(raw)) {
        flagged.push(k);
        warnings.push(`${byKey[k].label} reads "${raw}", which doesn't look like ${needsDigit[k]}. Check that it's in the right slot.`);
      }
    }
    if (!(fields.appName || '').trim()) { flagged.push('appName'); warnings.push('Application Name is empty.'); }
    return { warnings, flagged };
  }

  /* ---------- dimensions → part size ---------- */
  // Finds sizes like 3" x 2", 3 x 2 x 0.5 in, 300mm x 300mm, 4' x 8', 1 1/2" x 3/4". A unit is required
  // somewhere in the match so plain counts such as "2x4 hrs" or "5 x 2 shifts" aren't mistaken for sizes.
  const DIM_NUM = '(?:\\d+\\s+\\d+/\\d+|\\d+/\\d+|\\d+(?:[.,]\\d+)?)';
  const DIM_UNIT = '(?:"|”|″|\'\'|in\\.?(?![a-z])|inch(?:es)?|mm|cm|m(?![a-z])|ft\\.?|feet|\'|’|′)';
  const DIM_PART = DIM_NUM + '\\s*' + DIM_UNIT + '?';
  const DIM_RE = new RegExp(DIM_PART + '(?:\\s*[x×X*]\\s*' + DIM_PART + '){1,2}(?:\\s*' + DIM_UNIT + ')?', 'g');
  const UNIT_RE = new RegExp(DIM_UNIT, 'i');
  function findDimensions(text) {
    const out = [];
    for (const m of String(text || '').matchAll(DIM_RE)) {
      if (UNIT_RE.test(m[0].replace(/\s*[x×X*]\s*/g, ' '))) out.push(m[0].trim());
    }
    return out;
  }
  // If any item mentions a size that part size doesn't already have, copy it into part size.
  function fillPartSize(fields) {
    const size = fields.partSize || '';
    if (findDimensions(size).length) return { fields, from: null };
    for (const f of ALL) {
      if (f.key === 'partSize' || f.type === 'scale' || f.type === 'photo') continue;
      const dims = findDimensions(fields[f.key]);
      if (dims.length) {
        const out = Object.assign({}, fields);
        out.partSize = [size.trim(), dims.join('; ')].filter(Boolean).join('; ');
        return { fields: out, from: f };
      }
    }
    return { fields, from: null };
  }

  /* ---------- fixing a shift ---------- */
  function sectionKeys(key) {
    return (byKey[key].section === 'required' ? REQUIRED : SUPPORTING).map(f => f.key);
  }
  // A bullet was skipped above `key`: move this and following values down one slot.
  function shiftDown(fields, key) {
    const ks = sectionKeys(key), i = ks.indexOf(key), out = Object.assign({}, fields);
    const last = ks.length - 1;
    const overflow = out[ks[last]];
    for (let j = last; j > i; j--) out[ks[j]] = fields[ks[j - 1]] || '';
    out[key] = '';
    if (overflow && last > i) out[ks[last]] = [out[ks[last]], overflow].filter(Boolean).join('; ');
    return out;
  }
  // This slot holds an extra line: remove it and move following values up one slot.
  function shiftUp(fields, key) {
    const ks = sectionKeys(key), i = ks.indexOf(key), out = Object.assign({}, fields);
    const removed = fields[key] || '';
    for (let j = i; j < ks.length - 1; j++) out[ks[j]] = fields[ks[j + 1]] || '';
    out[ks[ks.length - 1]] = '';
    return { fields: out, removed };
  }

  /* ---------- Excel template rows ---------- */
  function labeled(pairs) {
    return pairs.filter(p => clean(p[1])).map(p => p[0] ? `${p[0]}: ${clean(p[1])}` : clean(p[1])).join('\n');
  }
  function derive(entry) {
    const f = entry.fields || {};
    const u = scaleValue(f.urgency), c = scaleValue(f.confidence);
    return {
      originator: entry.originator || '',
      department: clean(f.department),
      workstreamOwner: entry.workstreamOwner || '',
      appName: clean(f.appName),
      appDesc: clean(f.appDesc),
      issue: labeled([['', f.issue], ['Downtime impact', f.downtime], ['EOL concern', f.eol], ['Safety concern', f.safety]]),
      partInfo: labeled([['Size', f.partSize], ['Current material/method', f.currentMethod], ['Current part cost', f.partCost], ['Lead time', f.leadTime]]),
      additiveNotes: clean(f.suggestedAM),
      customerUsage: labeled([['EAU', f.eau]]),
      urgency: u,
      confidence: c,
      confidenceText: c ? `${c}  ${confidenceMarks(c)}` : '',
      customerInput: labeled([['Buy-in/interest', f.customerInterest], ['Quote/input', f.customerQuote]])
    };
  }

  const TEMPLATE_ROWS = [
    ['originator', 'Originator', ''],
    ['department', 'Department/Area/Product Line', ''],
    ['workstreamOwner', 'Workstream Owner', ''],
    ['appName', 'Application Name', ''],
    ['appDesc', 'Application Description', ''],
    ['issue', 'Current Issue/Challenge', ' (Safety, EOL, Downtime, inventory, quality, etc.)'],
    ['partInfo', 'Part Info', ' (Size, Material, MFG Method, etc.)'],
    ['additiveNotes', 'Notes for Additive Solution', ' (Print method, material, onsite vs outsource, etc.)'],
    ['customerUsage', 'Customer Usage', ' (Frequency and/or EAU)'],
    ['urgency', 'Urgency/Importance Scale', ' (1-10)'],
    ['confidenceText', 'Confidence Scale', ' (1-10)'],
    ['customerInput', 'Customer input/interest', ''],
    ['image', 'Image', '']
  ];

  /* ---------- Teams Adaptive Card ---------- */
  function buildTeamsPayload(entry, opts) {
    opts = opts || {};
    const d = derive(entry);
    const name = entry.originator || 'Someone';
    const urgColor = !d.urgency ? 'Default' : d.urgency >= 8 ? 'Attention' : d.urgency >= 5 ? 'Warning' : 'Good';
    const tb = (text, extra) => Object.assign({ type: 'TextBlock', text: String(text), wrap: true }, extra || {});
    const md = s => String(s).split('\n').join('\n\n');
    const body = [
      tb(`**${name}** logged a new additive application`, { size: 'Medium' }),
      tb(d.appName || '(no application name)', { size: 'ExtraLarge', weight: 'Bolder', spacing: 'Small' }),
      {
        type: 'ColumnSet', spacing: 'Medium', columns: [
          { type: 'Column', width: 'stretch', items: [tb('Urgency / importance', { isSubtle: true, size: 'Small' }), tb(d.urgency ? `${d.urgency}/10` : 'Not set', { size: 'Large', weight: 'Bolder', color: urgColor, spacing: 'None' })] },
          { type: 'Column', width: 'stretch', items: [tb('Confidence', { isSubtle: true, size: 'Small' }), tb(d.confidence ? `${d.confidence}/10  ${confidenceMarks(d.confidence)}` : 'Not set', { size: 'Large', weight: 'Bolder', spacing: 'None' })] }
        ]
      }
    ];
    const facts = [['Department/area/product line', d.department], ['Workstream owner', d.workstreamOwner], ['Customer usage', d.customerUsage]]
      .filter(p => p[1]).map(p => ({ title: p[0], value: p[1] }));
    if (facts.length) body.push({ type: 'FactSet', spacing: 'Medium', facts });
    const sections = [
      ['Application description', d.appDesc],
      ['Current issue/challenge', d.issue],
      ['Part info', d.partInfo],
      ['Notes for additive solution', d.additiveNotes],
      ['Customer input/interest', d.customerInput],
      ['Notes', (entry.otherNotes || '').trim()]
    ];
    for (const [title, text] of sections) {
      const sketchHere = title === 'Notes for additive solution' && opts.sketchDataUrl;
      if (!text && !sketchHere) continue;
      body.push(tb(title, { weight: 'Bolder', spacing: 'Medium' }));
      if (text) body.push(tb(md(text), { spacing: 'None' }));
      if (sketchHere) body.push({ type: 'Image', url: opts.sketchDataUrl, altText: 'Design sketch', size: 'Large', spacing: 'Small' });
    }
    const photos = opts.photoDataUrls || (opts.thumbnailDataUrl ? [opts.thumbnailDataUrl] : []);
    if (photos.length) {
      body.push(tb(photos.length > 1 ? 'Photos' : 'Photo', { weight: 'Bolder', spacing: 'Medium' }));
      if (photos.length === 1) body.push({ type: 'Image', url: photos[0], altText: 'Part photo', size: 'Large', spacing: 'Small' });
      else body.push({ type: 'ImageSet', imageSize: 'Large', spacing: 'Small', images: photos.map((u, i) => ({ type: 'Image', url: u, altText: 'Part photo ' + (i + 1) })) });
    }
    if (opts.morePhotos) body.push(tb(`+${opts.morePhotos} more photo${opts.morePhotos > 1 ? 's' : ''} in the app`, { isSubtle: true, size: 'Small', spacing: 'Small' }));
    return {
      type: 'message',
      attachments: [{
        contentType: 'application/vnd.microsoft.card.adaptive',
        contentUrl: null,
        content: { $schema: 'http://adaptivecards.io/schemas/adaptive-card.json', type: 'AdaptiveCard', version: '1.4', msteams: { width: 'Full' }, body }
      }]
    };
  }

  function buildTestPayload(name) {
    return {
      type: 'message',
      attachments: [{
        contentType: 'application/vnd.microsoft.card.adaptive', contentUrl: null,
        content: {
          $schema: 'http://adaptivecards.io/schemas/adaptive-card.json', type: 'AdaptiveCard', version: '1.4',
          body: [{ type: 'TextBlock', wrap: true, text: `**${name || 'Someone'}** connected the Additive Applications app to this chat. New entries will appear here.` }]
        }
      }]
    };
  }

  // Part photos: entries keep a list; one of them (excelPhoto) is the one shown in Excel.
  function partPhotos(entry) {
    if (Array.isArray(entry.partPhotos)) return entry.partPhotos;
    return entry.partPhoto ? [entry.partPhoto] : [];
  }
  function featuredPhoto(entry) {
    const list = partPhotos(entry);
    return list[entry.excelPhoto] || list[0] || null;
  }
  function photoSummary(entry) {
    const list = partPhotos(entry);
    if (!list.length) return '';
    return list.length === 1 ? 'Part photo attached (see Image above)'
      : `${list.length} part photos taken; photo ${Math.min(list.length, (entry.excelPhoto || 0) + 1)} is shown in Image above`;
  }

  // Number shown next to each field: 1-11 for Required, 12-18 for Supporting.
  function fieldNumber(key) { return KEYS.indexOf(key) + 1; }

  /* ---------- data sent to the workflow for SharePoint Excel ---------- */
  function buildEntryData(entry, photo, sketch) {
    const d = derive(entry);
    const f = entry.fields || {};
    return {
      v: 1,
      id: entry.id,
      createdAt: entry.createdAt,
      updatedAt: entry.updatedAt,
      originator: entry.originator || '',
      notesFolder: (entry.notesFolder || '').trim(),
      auditSite: entry.auditSite || '',
      workstreamOwner: entry.workstreamOwner || '',
      rows: {
        originator: d.originator, department: d.department, workstreamOwner: d.workstreamOwner,
        appName: d.appName, appDesc: d.appDesc, issue: d.issue, partInfo: d.partInfo,
        additiveNotes: d.additiveNotes, customerUsage: d.customerUsage,
        urgency: d.urgency ? String(d.urgency) : '', confidenceText: d.confidenceText, customerInput: d.customerInput
      },
      urgency: d.urgency || 0,
      confidence: d.confidence || 0,
      eau: clean(f.eau),
      suggestedAM: clean(f.suggestedAM),
      details: ALL.map(x => ({ n: fieldNumber(x.key), label: x.label, value: x.key === 'photo' ? (photoSummary(entry) || f.photo || '') : (f[x.key] || '') })),
      otherNotes: entry.otherNotes || '',
      photo: photo || null,
      sketch: sketch || null
    };
  }

  const api = {
    fieldNumber, buildEntryData, partPhotos, featuredPhoto, photoSummary,
    REQUIRED, SUPPORTING, ALL, KEYS, byKey, TEMPLATE_ROWS,
    clean, scaleValue, confidenceMarks, urgencyHue, urgencyHex,
    buildPrompt, parseAIResponse, findDimensions, fillPartSize, buildPartOrientationPrompt, parseOrientation, validate, shiftDown, shiftUp, derive,
    buildTeamsPayload, buildTestPayload
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.AAFields = api;
})(typeof window !== 'undefined' ? window : globalThis);
