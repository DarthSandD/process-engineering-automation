/**
 * Page behaviour: calculator forms, results, the chart, and the theme toggle.
 *
 * All arithmetic lives in calc.js. This file only reads inputs, calls one
 * calc function, and renders what comes back. Nothing here decides a number.
 */
(function () {
  'use strict';

  const C = window.ProcCalc;
  const $ = (sel, root = document) => root.querySelector(sel);

  /* ------------------------------------------------------------- definitions
   * Each calculator declares its inputs, the calc function, the headline
   * result, and an optional band. A band turns the headline number into a
   * pass/caution state with a written reason - never colour alone.
   */
  const CALCULATORS = [
    {
      id: 'pipe',
      name: 'Line sizing',
      tag: 'hydraulics',
      title: 'Line sizing',
      unit: 'm/s',
      headline: (r) => r.velocity.value,
      inputs: [
        { key: 'flowM3h', label: 'Flow', unit: 'm³/h', type: 'number', value: 10, min: 0.01, step: 0.1 },
        { key: 'nominalMm', label: 'Nominal size', unit: 'DN', type: 'select',
          options: Object.keys(C.SCHED40).map((dn) => ({ value: Number(dn), label: `DN${dn} (${C.SCHED40[dn].od} mm OD)` })),
          value: 50 },
        { key: 'lengthM', label: 'Straight length', unit: 'm', type: 'number', value: 50, min: 0, step: 1 },
        { key: 'fittingsK', label: 'Fittings, sum of K', unit: '', type: 'number', value: 0, min: 0, step: 0.1 },
      ],
      run: (v) => C.pipeHydraulics({
        flowM3h: v.flowM3h, nominalMm: v.nominalMm, lengthM: v.lengthM, fittingsK: v.fittingsK,
      }),
      rows: (r) => [
        ['Inside diameter', r.idMm, 'mm'],
        ['Velocity', r.velocity.value, 'm/s'],
        ['Reynolds number', r.reynolds.value, ''],
        ['Flow regime', r.regime, ''],
        ['Friction factor', r.frictionFactor.value, ''],
        ['Pressure drop', r.pressureDrop.value, 'kPa'],
        ['Head loss', r.headLoss.value, 'm'],
      ],
      band: (r) => {
        const [lo, hi] = C.VELOCITY_LIMITS.liquidPumpDischarge;
        if (r.velocity.value < lo) return { state: 'warning', text: 'slower than ' + lo + ' m/s: sediment can settle' };
        if (r.velocity.value > hi) return { state: 'warning', text: 'faster than ' + hi + ' m/s: erosion and noise risk' };
        return { state: 'good', text: 'inside the ' + lo + '-' + hi + ' m/s pump-discharge band' };
      },
      heroLabel: 'Velocity',
    },
    {
      id: 'pump',
      name: 'Pump duty',
      tag: 'rotating equipment',
      title: 'Pump duty',
      unit: 'kW',
      headline: (r) => r.shaftPower.value,
      inputs: [
        { key: 'flowM3h', label: 'Flow', unit: 'm³/h', type: 'number', value: 36, min: 0.01, step: 0.1 },
        { key: 'headM', label: 'Total head', unit: 'm', type: 'number', value: 25, min: 0, step: 0.5 },
        { key: 'efficiency', label: 'Pump efficiency', unit: '', type: 'number', value: 0.65, min: 0.05, max: 1, step: 0.01 },
      ],
      run: (v) => C.pumpPower({ flowM3h: v.flowM3h, headM: v.headM, efficiency: v.efficiency }),
      rows: (r) => [
        ['Hydraulic power', r.hydraulicPower.value, 'kW'],
        ['Shaft power', r.shaftPower.value, 'kW'],
      ],
      band: (r, v) => {
        if (v.efficiency < 0.5) return { state: 'warning', text: 'below 50% efficiency: check the selection point' };
        return { state: 'good', text: 'efficiency ' + Math.round(v.efficiency * 100) + '%' };
      },
      heroLabel: 'Shaft power',
    },
    {
      id: 'air',
      name: 'Air sensible heat',
      tag: 'airflow',
      title: 'Air sensible heat',
      unit: 'kW',
      headline: (r) => r.heat.value,
      inputs: [
        { key: 'flowM3h', label: 'Air flow', unit: 'm³/h', type: 'number', value: 2000, min: 0, step: 10 },
        { key: 'deltaT', label: 'Temperature change', unit: 'K', type: 'number', value: 10, step: 0.5 },
      ],
      run: (v) => C.airSensibleHeat({ flowM3h: v.flowM3h, deltaT: v.deltaT }),
      rows: (r) => [
        ['Mass flow', r.massFlow.value, 'kg/h'],
        ['Sensible heat', r.heat.value, 'kW'],
      ],
      heroLabel: 'Heat duty',
      note: 'Standard air: 1.2 kg/m³, cp 1.005 kJ/kg·K. Correct the density for altitude and temperature.',
    },
    {
      id: 'steam',
      name: 'Steam flow',
      tag: 'utilities',
      title: 'Steam flow from duty',
      unit: 'kg/h',
      headline: (r) => r.steam.value,
      inputs: [
        { key: 'dutyKw', label: 'Heat duty', unit: 'kW', type: 'number', value: 1000, min: 0, step: 10 },
        { key: 'hfg', label: 'Latent heat', unit: 'kJ/kg', type: 'number', value: 2257, min: 1, step: 1 },
        { key: 'condensateReturnFraction', label: 'Condensate returned', unit: '0-1', type: 'number', value: 0.8, min: 0, max: 1, step: 0.05 },
      ],
      run: (v) => C.steamFlowFromDuty({
        dutyKw: v.dutyKw,
        hfg: v.hfg,
        condensateReturnFraction: v.condensateReturnFraction,
      }),
      rows: (r) => [
        ['Steam flow', r.steam.value, 'kg/h'],
        ['Make-up water', r.makeUpWater.value, 'kg/h'],
      ],
      heroLabel: 'Steam flow',
      note: 'The default 2257 kJ/kg is latent heat at atmospheric pressure. Enter the value at your header pressure for a real design.',
    },
    {
      id: 'lmtd',
      name: 'Exchanger LMTD',
      tag: 'heat transfer',
      title: 'Counter-current LMTD',
      unit: 'K',
      headline: (r) => r.lmtd.value,
      inputs: [
        { key: 'thIn', label: 'Hot in', unit: '°C', type: 'number', value: 90, step: 1 },
        { key: 'thOut', label: 'Hot out', unit: '°C', type: 'number', value: 60, step: 1 },
        { key: 'tcIn', label: 'Cold in', unit: '°C', type: 'number', value: 20, step: 1 },
        { key: 'tcOut', label: 'Cold out', unit: '°C', type: 'number', value: 40, step: 1 },
      ],
      run: (v) => C.lmtd({ thIn: v.thIn, thOut: v.thOut, tcIn: v.tcIn, tcOut: v.tcOut }),
      rows: (r) => [['LMTD', r.lmtd.value, 'K']],
      heroLabel: 'LMTD',
      band: (r) => (r.lmtd.value < 5
        ? { state: 'warning', text: 'below 5 K: the area required grows sharply' }
        : { state: 'good', text: 'workable approach' }),
    },
    {
      id: 'convert',
      name: 'Unit conversion',
      tag: 'reference',
      title: 'Unit conversion',
      unit: '',
      headline: (r) => r.value,
      inputs: [
        { key: 'value', label: 'Value', unit: '', type: 'number', value: 1, step: 'any' },
        { key: 'from', label: 'From', unit: '', type: 'select',
          options: Object.keys(C.CONVERSIONS).map((u) => ({ value: u, label: u })), value: 'bar' },
        { key: 'to', label: 'To', unit: '', type: 'select',
          options: Object.keys(C.CONVERSIONS).map((u) => ({ value: u, label: u })), value: 'psi' },
      ],
      run: (v) => C.convert({ value: v.value, from: v.from, to: v.to }),
      rows: (r) => [['Result', r.value, r.unit]],
      heroLabel: 'Converted value',
      unitFromResult: true,
    },
  ];

  let current = CALCULATORS[0];

  /* ------------------------------------------------------------- validation
   * Inputs declare min/max, but a typed value can still fall outside them
   * (min/max only constrain the spinner). Check explicitly so the page says
   * what is wrong instead of printing NaN or a nonsense number.
   */
  function validate(values, raw) {
    for (const inp of current.inputs) {
      const v = values[inp.key];
      if (inp.type === 'select') continue;
      // An empty field has no value to bound-check; say what to do instead of
      // naming a limit the reader never approached.
      if (raw[inp.key] === '') return `${inp.label}: enter a value`;
      // Check NaN before min, or NaN fails every comparison and reports
      // whatever bound happens to be tested first.
      if (!Number.isFinite(v)) return `${inp.label} must be a number`;
      if (inp.min !== undefined && v < inp.min) {
        return `${inp.label} must be at least ${inp.min}${inp.unit ? ' ' + inp.unit : ''}`;
      }
      if (inp.max !== undefined && v > inp.max) {
        return `${inp.label} must be at most ${inp.max}`;
      }
    }
    return null;
  }

  /* ------------------------------------------------------------------ theme */
  const THEME_KEY = 'pea-theme';
  function applyTheme(mode) {
    const root = document.documentElement;
    if (mode === 'light' || mode === 'dark') root.setAttribute('data-theme', mode);
    else root.removeAttribute('data-theme');
    const icon = $('#theme-icon');
    const label = $('#theme-label');
    const effective = mode || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    if (icon) icon.textContent = effective === 'dark' ? '☀' : '☾';
    if (label) label.textContent = effective === 'dark' ? 'Light' : 'Dark';
    document.querySelectorAll('#theme-toggle').forEach((b) => {
      b.setAttribute('aria-label', 'Switch to ' + (effective === 'dark' ? 'light' : 'dark') + ' theme');
    });
    // The chart reads its colours from CSS, so it must be redrawn on change.
    // Skipped on the initial call, before the form exists.
    if ($('#calc-form') && $('#calc-form').children.length) render();
  }
  // Paint the toggle's label on load even when nothing is saved, so it always
  // names the theme it will switch to rather than saying "Theme".
  let savedTheme = null;
  try { savedTheme = localStorage.getItem(THEME_KEY); } catch (e) { /* storage can be blocked */ }
  applyTheme(savedTheme);

  document.addEventListener('click', (e) => {
    const btn = e.target.closest('#theme-toggle');
    if (!btn) return;
    const root = document.documentElement;
    const now = root.getAttribute('data-theme')
      || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    const next = now === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    try { localStorage.setItem(THEME_KEY, next); } catch (err) { /* ignore */ }
  });

  /* ------------------------------------------------------------- calculator */
  function buildList() {
    const list = $('#calc-list');
    list.innerHTML = '';
    CALCULATORS.forEach((c, i) => {
      const li = document.createElement('li');
      const b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-selected', String(c.id === current.id));
      b.dataset.id = c.id;
      // The sheet number is a real index of the set, not decoration.
      b.innerHTML = '<span class="no" aria-hidden="true">' + (i + 1) + '.0</span>'
        + '<span>' + c.name + '</span>'
        + '<span class="tag">' + c.tag + '</span>';
      b.addEventListener('click', () => select(c.id));
      li.appendChild(b);
      list.appendChild(li);
    });
  }

  function select(id) {
    current = CALCULATORS.find((c) => c.id === id) || CALCULATORS[0];
    document.querySelectorAll('#calc-list button').forEach((b) => {
      b.setAttribute('aria-selected', String(b.dataset.id === current.id));
    });
    $('#calc-title').textContent = current.title;
    const idx = CALCULATORS.indexOf(current) + 1;
    const no = $('#calc-no');
    if (no) no.textContent = 'PEA-01.' + idx;
    buildForm();
    render(true);
  }

  function buildForm() {
    const form = $('#calc-form');
    form.innerHTML = '';
    current.inputs.forEach((inp) => {
      const wrap = document.createElement('div');
      wrap.className = 'field';

      const label = document.createElement('label');
      const id = 'in-' + inp.key;
      label.setAttribute('for', id);
      label.textContent = inp.label;
      wrap.appendChild(label);

      const row = document.createElement('div');
      row.className = 'field__line';

      let el;
      if (inp.type === 'select') {
        el = document.createElement('select');
        inp.options.forEach((o) => {
          const opt = document.createElement('option');
          opt.value = o.value;
          opt.textContent = o.label;
          if (String(o.value) === String(inp.value)) opt.selected = true;
          el.appendChild(opt);
        });
      } else {
        el = document.createElement('input');
        el.type = 'number';
        el.inputMode = 'decimal';
        el.value = inp.value;
        if (inp.min !== undefined) el.min = inp.min;
        if (inp.max !== undefined) el.max = inp.max;
        el.step = inp.step === undefined ? 'any' : inp.step;
      }
      el.id = id;
      el.name = inp.key;
      el.addEventListener('input', () => render());
      el.addEventListener('change', () => render());
      row.appendChild(el);

      if (inp.unit) {
        const u = document.createElement('span');
        u.className = 'field__unit';
        u.textContent = inp.unit;
        row.appendChild(u);
      }
      wrap.appendChild(row);
      form.appendChild(wrap);
    });
  }

  /** Raw strings as typed, so an empty field can be told apart from zero. */
  function readRaw() {
    const raw = {};
    current.inputs.forEach((inp) => {
      const el = document.getElementById('in-' + inp.key);
      raw[inp.key] = el ? el.value : '';
    });
    return raw;
  }

  function readInputs() {
    const v = {};
    current.inputs.forEach((inp) => {
      const el = document.getElementById('in-' + inp.key);
      v[inp.key] = inp.type === 'select' && typeof inp.value === 'number'
        ? Number(el.value)
        : Number(el.value);
      if (inp.type === 'select' && isNaN(v[inp.key])) v[inp.key] = el.value;
    });
    return v;
  }

  /* --------------------------------------------------------------- rendering */
  function esc(s) {
    return String(s).replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  }

  function statusBadge(band) {
    if (!band) return '';
    // Colour never carries the state alone: a mark and a word ship with it.
    const marks = { good: 'OK', warning: '!', critical: 'X' };
    const words = { good: 'within band', warning: 'check', critical: 'fails' };
    return `<span class="check check--${band.state}">`
      + `<span class="check__mark" aria-hidden="true">${marks[band.state]}</span>`
      + `${esc(words[band.state])}: ${esc(band.text)}</span>`;
  }

  function render() {
    const out = $('#calc-output');
    const values = readInputs();

    // Invalid input is a distinct state with its own message (R-27).
    const invalid = validate(values, readRaw());
    if (invalid) {
      out.innerHTML = `<div class="state">
        <h4>Check the inputs</h4>
        <p>${esc(invalid)}</p>
      </div>`;
      return;
    }

    let result;
    try {
      result = current.run(values);
    } catch (err) {
      out.innerHTML = `<div class="state state--error">
        <h4>This combination cannot be computed</h4>
        <p>${esc(err.message)}</p>
      </div>`;
      return;
    }

    const heroUnit = current.unitFromResult ? (result.unit || '') : current.unit;
    const hero = current.headline(result);
    const band = current.band ? current.band(result, values) : null;

    const rows = current.rows(result).map(([label, value, u]) => {
      const shown = typeof value === 'number' && !Number.isInteger(value)
        ? (Math.abs(value) < 1 ? value.toPrecision(3)
          : Number(value).toLocaleString(undefined, { maximumSignificantDigits: 5 }))
        : value;
      return `<tr><th scope="row">${esc(label)}</th><td>${esc(shown)}</td><td class="u">${esc(u || '')}</td></tr>`;
    }).join('');

    const steps = (result.steps || []).map((s) => `<li>${esc(s)}</li>`).join('');

    out.innerHTML = `
      <div class="readout">
        <div class="readout__head">
          <div>
            <span class="readout__label">${esc(current.heroLabel)}</span>
            <div class="readout__value">
              <span class="readout__num">${esc(hero)}</span>
              <span class="readout__unit">${esc(heroUnit)}</span>
            </div>
          </div>
          ${band ? statusBadge(band) : ''}
        </div>
        <table class="schedule"><tbody>${rows}</tbody></table>
        ${steps ? `<details class="working"><summary>Show the working</summary><ol>${steps}</ol></details>` : ''}
      </div>
      ${current.note ? `<p class="muted" style="font-size:.79rem;margin:.6rem 0 0;max-width:62ch">${esc(current.note)}</p>` : ''}
      <figure class="figure" id="figure"></figure>
    `;

    drawChart(result, values);

    // The figure is the input: flow drives the stream in the 3D vessel.
    // Normalised against 36 m3/h, which is the pump calculator's default, so
    // the two sheets agree on what "full" looks like.
    if (window.VesselScene && (current.id === 'pipe' || current.id === 'pump')) {
      window.VesselScene.setFlow(values.flowM3h / 36);
    }
  }

  /* ------------------------------------------------------------------ chart */
  /**
   * Line sizing gets a friction-loss curve against flow, with the current
   * operating point marked. One series, so no legend: the axis says what it is
   * and the point is direct-labelled with its value.
   */
  function drawChart(result, values) {
    const wrap = $('#figure');
    if (!wrap) return;
    const css = getComputedStyle(document.documentElement);
    const ink = css.getPropertyValue('--ink').trim() || '#1a1a1a';
    const ink2 = css.getPropertyValue('--ink-2').trim() || '#4a4d52';
    const muted = css.getPropertyValue('--ink-muted').trim() || '#6b6f76';
    const rule = css.getPropertyValue('--rule').trim() || '#d9d5cd';
    const s1 = css.getPropertyValue('--series-1').trim() || '#1d4ed8';
    const s2 = css.getPropertyValue('--series-2').trim() || '#c2410c';
    const s3 = css.getPropertyValue('--series-3').trim() || '#0d9488';
    const sheet = css.getPropertyValue('--sheet-raised').trim() || '#ffffff';

    // Figure 1: friction loss against flow, with the operating point marked.
    if (current.id === 'pipe') {
      const dn = values.nominalMm;
      const qNow = values.flowM3h;
      const qMax = Math.max(qNow * 1.8, 5);
      const N = 48;
      const pts = [];
      for (let i = 1; i <= N; i++) {
        const q = (qMax * i) / N;
        const r = C.pipeHydraulics({
          flowM3h: q, nominalMm: dn,
          lengthM: values.lengthM, fittingsK: values.fittingsK,
        });
        pts.push([q, r.pressureDrop.value]);
      }
      const yMax = Math.max(...pts.map((p) => p[1])) * 1.12;
      const W = 660, H = 292, L = 62, R = 20, T = 34, B = 42;
      const x = (q) => L + (q / qMax) * (W - L - R);
      const y = (d) => H - B - (d / yMax) * (H - T - B);
      const path = pts.map((p, i) => (i ? 'L' : 'M') + x(p[0]).toFixed(1) + ' ' + y(p[1]).toFixed(1)).join(' ');

      const xt = [0, .25, .5, .75, 1].map((f) => f * qMax);
      const yt = [0, .25, .5, .75, 1].map((f) => f * yMax);
      const px = x(qNow), py = y(result.pressureDrop.value);

      // A vertical rule from the baseline to the operating point: the drafting
      // gesture that says "this is the measured distance".

      wrap.style.display = '';
      wrap.innerHTML = `
        <div class="legend"><span><i style="background:${esc(s1)}"></i>Friction loss over the run</span>
        <span><i style="background:${esc(s2)}"></i>Operating point</span></div>
        <svg viewBox="0 0 ${W} ${H}" role="img"
             aria-label="Pressure drop against flow for DN${esc(dn)}, rising with roughly the square of flow. Operating point ${esc(result.pressureDrop.value)} kilopascals at ${esc(qNow)} cubic metres per hour.">
          <line x1="${L}" y1="${T}" x2="${L}" y2="${H - B}" stroke="${esc(rule)}" stroke-width="1"/>
          <line x1="${L}" y1="${H - B}" x2="${W - R}" y2="${H - B}" stroke="${esc(rule)}" stroke-width="1"/>
          ${yt.map((v) => `<line x1="${L - 4}" x2="${L}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" stroke="${esc(rule)}" stroke-width="1"/>
            <text x="${L - 8}" y="${(y(v) + 3.5).toFixed(1)}" text-anchor="end" font-size="10.5" font-family="ui-monospace,monospace" fill="${esc(muted)}">${Math.round(v)}</text>`).join('')}
          ${xt.map((v) => `<line x1="${x(v).toFixed(1)}" x2="${x(v).toFixed(1)}" y1="${H - B}" y2="${H - B + 4}" stroke="${esc(rule)}" stroke-width="1"/>
            <text x="${x(v).toFixed(1)}" y="${H - B + 17}" text-anchor="middle" font-size="10.5" font-family="ui-monospace,monospace" fill="${esc(muted)}">${Number(v.toFixed(1))}</text>`).join('')}
          <text x="${L}" y="${T - 14}" text-anchor="start" font-size="10" font-family="ui-monospace,monospace" fill="${esc(muted)}">pressure drop, kPa</text>
          <text x="${(L + (W - R)) / 2}" y="${H - 6}" text-anchor="middle" font-size="10.5" font-family="ui-monospace,monospace" fill="${esc(muted)}">flow, m3/h</text>
          <path d="${path}" fill="none" stroke="${esc(s1)}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
          <line x1="${px.toFixed(1)}" y1="${H - B}" x2="${px.toFixed(1)}" y2="${py.toFixed(1)}" stroke="${esc(s2)}" stroke-width="1" stroke-dasharray="2 3"/>
          <circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="4.5" fill="${esc(s2)}" stroke="${esc(sheet)}" stroke-width="2"/>
          <text x="${(px - 8).toFixed(1)}" y="${(py - 10).toFixed(1)}" text-anchor="end" font-size="10.5" font-family="ui-monospace,monospace"
                font-weight="600" fill="${esc(ink)}">${result.pressureDrop.value} kPa</text>
          <text x="${(px - 8).toFixed(1)}" y="${(py + 4).toFixed(1)}" text-anchor="end" font-size="10.5" font-family="ui-monospace,monospace"
                fill="${esc(muted)}">at ${Number(qNow)} m3/h</text>
        </svg>
        <figcaption>
          <b>Fig. 1.</b> Friction loss over the selected length of DN${esc(dn)}, against flow.
          The curve rises with roughly the square of flow, so doubling the rate multiplies the
          loss by about four. The marked point is the current input, and the vertical rule carries
          it down to the flow axis.
        </figcaption>
      `;
      return;
    }

    // Figure 2: where the shaft power goes.
    if (current.id === 'pump') {
      const shaft = result.shaftPower.value || 1;
      const hyd = result.hydraulicPower.value;
      const loss = Math.max(shaft - hyd, 0);
      const hydPct = (hyd / shaft) * 100;
      const lossPct = (loss / shaft) * 100;
      const W = 660, H = 104;
      const PAD = 6;                 // keeps labels inside the viewBox
      const barY = 20, barH = 30;
      const plotW = W - PAD * 2;
      const hydW = Math.max(plotW * (hyd / shaft), 0);
      wrap.style.display = '';
      wrap.innerHTML = `
        <div class="legend">
          <span><i style="background:${esc(s1)}"></i>Hydraulic work ${hydPct.toFixed(1)}%</span>
          <span><i style="background:${esc(s3)}"></i>Losses ${lossPct.toFixed(1)}%</span>
        </div>
        <svg viewBox="0 0 ${W} ${H}" role="img"
             aria-label="Of ${esc(shaft)} kilowatts of shaft power, ${esc(hyd)} kilowatts reaches the fluid and ${loss.toFixed(2)} kilowatts is lost.">
          <rect x="${PAD}" y="${barY}" width="${plotW}" height="${barH}" fill="${esc(s3)}"/>
          <rect x="${PAD}" y="${barY}" width="${hydW.toFixed(1)}" height="${barH}" fill="${esc(s1)}"/>
          <line x1="${PAD}" y1="${barY + barH + 5}" x2="${W - PAD}" y2="${barY + barH + 5}" stroke="${esc(rule)}" stroke-width="1"/>
          <text x="${PAD}" y="${barY + barH + 22}" font-size="10.5" font-family="ui-monospace,monospace" fill="${esc(ink2)}">${hyd.toFixed(2)} kW delivered</text>
          <text x="${W - PAD}" y="${barY + barH + 22}" text-anchor="end" font-size="10.5" font-family="ui-monospace,monospace" fill="${esc(ink2)}">${loss.toFixed(2)} kW lost</text>
        </svg>
        <figcaption>
          <b>Fig. 2.</b> Shaft power split into the work the fluid receives and what the pump
          loses to friction and recirculation. Raising efficiency moves the dividing line, not
          the hydraulic demand itself.
        </figcaption>
      `;
      return;
    }

    // Every other calculation: no figure. A chart with no question to answer
    // is texture, and an empty figure element would be a lie. Blank the
    // element rather than removing it, because render() recreates the figure
    // for every calculation and removing it would leave a stale node behind.
    wrap.innerHTML = '';
    wrap.style.display = 'none';
  }

  /* -------------------------------------------------------------------- init */
  function init() {
    const form = $('#calc-form');
    if (!form || !C) return;
    buildList();
    select(current.id);
    const t = $('#tile-calcs');
    if (t) t.textContent = CALCULATORS.length;
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else init();
})();
