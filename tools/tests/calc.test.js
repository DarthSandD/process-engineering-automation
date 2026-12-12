/**
 * Tests for js/calc.js. Run: node tools/tests/calc.test.js
 *
 * Expected values are worked by hand from the formulas, not copied from the
 * implementation's output, so a wrong formula fails rather than agreeing with
 * itself.
 */
const path = require('path');
const calc = require(path.join(__dirname, '..', '..', 'js', 'calc.js'));

let pass = 0;
const failures = [];

function check(name, actual, expected, tol = 0.02) {
  const ok = Math.abs(actual - expected) <= tol;
  if (ok) pass++;
  else failures.push(`${name}: got ${actual}, expected ${expected} (tol ${tol})`);
  return ok;
}

function throws(name, fn, pattern) {
  try {
    fn();
    failures.push(`${name}: expected a throw, got none`);
  } catch (e) {
    if (pattern && !pattern.test(e.message)) {
      failures.push(`${name}: wrong message "${e.message}"`);
    } else pass++;
  }
}

/* pump ---------------------------------------------------------------- */
// 36 m3/h = 0.01 m3/s. P_hyd = 998*9.80665*0.01*25 = 2446.9 W = 2.447 kW
// P_shaft = 2.447/0.65 = 3.764 kW
{
  const r = calc.pumpPower({ flowM3h: 36, headM: 25, efficiency: 0.65 });
  check('pump hydraulic power', r.hydraulicPower.value, 2.447, 0.01);
  check('pump shaft power', r.shaftPower.value, 3.764, 0.01);
}
// 100% efficiency: shaft == hydraulic
{
  const r = calc.pumpPower({ flowM3h: 36, headM: 25, efficiency: 1 });
  check('pump at 100% eff', r.shaftPower.value, 2.447, 0.01);
}
throws('pump rejects zero efficiency', () => calc.pumpPower({ flowM3h: 10, headM: 10, efficiency: 0 }));
throws('pump rejects efficiency > 1', () => calc.pumpPower({ flowM3h: 10, headM: 10, efficiency: 1.5 }));

/* pipe ---------------------------------------------------------------- */
// DN50 sched40: ID 52.5 mm -> area 2.1646e-3 m2. 10 m3/h = 2.7778e-3 m3/s
// v = 1.2833 m/s. Re = 998*1.2833*0.0525/0.001002 = 67056 (turbulent).
{
  const r = calc.pipeHydraulics({ flowM3h: 10, nominalMm: 50, lengthM: 50 });
  check('DN50 velocity', r.velocity.value, 1.28, 0.01);
  check('DN50 reynolds', r.reynolds.value, 67056, 600);
  if (r.regime !== 'turbulent') failures.push(`DN50 regime: got ${r.regime}`);
  else pass++;
  // Swamee-Jain gives f ~ 0.0228; dP over 50 m ~ 17.9 kPa
  check('DN50 friction factor', r.frictionFactor.value, 0.0228, 0.0012);
  check('DN50 pressure drop', r.pressureDrop.value, 17.9, 0.9);
}
// Laminar: 0.2 m3/h in DN100 -> v = 0.00674 m/s, Re ~ 704
{
  const r = calc.pipeHydraulics({ flowM3h: 0.2, nominalMm: 100, lengthM: 10 });
  if (r.regime !== 'laminar') failures.push(`DN100 lam regime: got ${r.regime}`);
  else pass++;
  check('laminar f = 64/Re', r.frictionFactor.value, 64 / r.reynolds.value, 0.004);
}
// Doubling flow roughly quadruples friction loss in the turbulent region
{
  const a = calc.pipeHydraulics({ flowM3h: 20, nominalMm: 50, lengthM: 50 });
  const b = calc.pipeHydraulics({ flowM3h: 40, nominalMm: 50, lengthM: 50 });
  const ratio = b.pressureDrop.value / a.pressureDrop.value;
  if (ratio < 3.4 || ratio > 4.2) failures.push(`flow^2 scaling: ratio ${ratio}`);
  else pass++;
}
// Fittings K adds on top
{
  const bare = calc.pipeHydraulics({ flowM3h: 10, nominalMm: 50, lengthM: 50 });
  const fit = calc.pipeHydraulics({ flowM3h: 10, nominalMm: 50, lengthM: 50, fittingsK: 2 });
  if (!(fit.pressureDrop.value > bare.pressureDrop.value)) {
    failures.push('fittings should increase pressure drop');
  } else pass++;
}
throws('unknown nominal size', () => calc.pipeHydraulics({ flowM3h: 10, nominalMm: 999 }));

/* air ----------------------------------------------------------------- */
// 2000 m3/h * 1.2 = 2400 kg/h. (2400/3600)*1.005*10 = 6.7 kW
{
  const r = calc.airSensibleHeat({ flowM3h: 2000, deltaT: 10 });
  check('air mass flow', r.massFlow.value, 2400, 0.5);
  check('air sensible heat', r.heat.value, 6.7, 0.01);
}
// Cooling (negative dT) mirrors heating
{
  const h = calc.airSensibleHeat({ flowM3h: 2000, deltaT: 10 });
  const c = calc.airSensibleHeat({ flowM3h: 2000, deltaT: -10 });
  check('cooling is symmetric', c.heat.value, -h.heat.value, 0.001);
}

/* steam --------------------------------------------------------------- */
// 1000 kW / 2257 kJ/kg = 0.4431 kg/s = 1595.0 kg/h
{
  const r = calc.steamFlowFromDuty({ dutyKw: 1000 });
  check('steam flow', r.steam.value, 1595.0, 2);
}
// 80% condensate return -> make-up is 20% of steam
{
  const r = calc.steamFlowFromDuty({ dutyKw: 1000, condensateReturnFraction: 0.8 });
  check('make-up water', r.makeUpWater.value, 1595.0 * 0.2, 2);
}

/* LMTD ---------------------------------------------------------------- */
// Equal approach: LMTD equals both approaches (no divide by zero)
{
  const r = calc.lmtd({ thIn: 90, thOut: 60, tcIn: 20, tcOut: 50 });
  check('LMTD equal approach', r.lmtd.value, 40, 0.01);
}
// Unequal: dT1=50, dT2=40 -> 10/ln(1.25) = 44.814
{
  const r = calc.lmtd({ thIn: 90, thOut: 60, tcIn: 20, tcOut: 40 });
  check('LMTD unequal approach', r.lmtd.value, 44.81, 0.02);
}
throws('LMTD rejects a converging pair',
  () => calc.lmtd({ thIn: 80, thOut: 40, tcIn: 50, tcOut: 60 }), /temperature cross/);
// A genuine cross: at the hot end the cold outlet is hotter than the hot inlet.
throws('LMTD rejects a cross at the hot end',
  () => calc.lmtd({ thIn: 50, thOut: 20, tcIn: 30, tcOut: 60 }), /temperature cross/);
// Counter-current with equal approaches at both ends is legal, not a cross:
// hot 50->20 against cold 10->40 gives 10 K at both ends.
{
  const r = calc.lmtd({ thIn: 50, thOut: 20, tcIn: 10, tcOut: 40 });
  check('equal-approach counter-current is legal', r.lmtd.value, 10, 0.01);
}
throws('LMTD rejects a hot stream that heats up',
  () => calc.lmtd({ thIn: 60, thOut: 70, tcIn: 10, tcOut: 40 }), /hot stream/);
throws('LMTD rejects a cold stream that cools down',
  () => calc.lmtd({ thIn: 90, thOut: 60, tcIn: 40, tcOut: 20 }), /cold stream/);
// A legitimate counter-current case still works.
{
  // d1 = 90-50 = 40, d2 = 60-30 = 30; LMTD = 10/ln(40/30) = 34.758
  const ok = calc.lmtd({ thIn: 90, thOut: 60, tcIn: 30, tcOut: 50 });
  check('valid counter-current still computes', ok.lmtd.value, 34.76, 0.02);
}

/* conversion ---------------------------------------------------------- */
{
  check('1 bar to kPa', calc.convert({ value: 1, from: 'bar', to: 'kPa' }).value, 100, 0.01);
  check('14.5038 psi to kPa',
    calc.convert({ value: 14.5038, from: 'psi', to: 'kPa' }).value, 100, 0.05);
  check('100 degC to degF',
    calc.convert({ value: 100, from: 'degC', to: 'degF' }).value, 212, 0.01);
  check('32 degF to degC',
    calc.convert({ value: 32, from: 'degF', to: 'degC' }).value, 0, 0.01);
  check('-40 degC to degF',
    calc.convert({ value: -40, from: 'degC', to: 'degF' }).value, -40, 0.01);
  check('1 US gpm to L/s',
    calc.convert({ value: 1, from: 'US gpm', to: 'L/s' }).value, 0.06309, 0.0005);
  check('1 hp to kW', calc.convert({ value: 1, from: 'hp', to: 'kW' }).value, 0.7457, 0.001);
  check('1 in to mm', calc.convert({ value: 1, from: 'in', to: 'mm' }).value, 25.4, 0.001);
}
throws('mismatched dimensions are rejected',
  () => calc.convert({ value: 1, from: 'bar', to: 'm3/h' }), /not the same quantity/);

/* Sch40 table sanity --------------------------------------------------- */
{
  const ids = Object.values(calc.SCHED40_ID);
  const ascending = ids.every((v, i) => i === 0 || v > ids[i - 1]);
  if (!ascending) failures.push('SCHED40_ID must increase with nominal size');
  else pass++;

  // Nominal size is a label, not a diameter: DN50 is 2" pipe with a 60.3 mm
  // outside diameter. So the checks are that the bore sits within a plausible
  // band around the DN label (it runs slightly under for DN65 and DN80, whose
  // labels are rounded metric conveniences rather than the inch converted),
  // that OD exceeds ID, and that the wall thickness is real. This catches a
  // table pasted in as OD, or an entry with OD and ID swapped.
  for (const [nom, { od, id }] of Object.entries(calc.SCHED40)) {
    const n = Number(nom);
    if (!(od > id)) failures.push(`DN${nom}: OD ${od} must exceed ID ${id}`);
    if (!(id > n * 0.7 && id < n * 1.3)) {
      failures.push(`DN${nom}: ID ${id} is implausible for a DN${n} label`);
    }
    if (!(id < od)) failures.push(`DN${nom}: ID must be below OD`);
    const wall = (od - id) / 2;
    if (wall < 1.5 || wall > 20) failures.push(`DN${nom}: implausible wall ${wall.toFixed(2)} mm`);
  }
  // 2" Schedule 40 is the canonical reference point: 60.3 OD, 52.5 ID.
  check('DN50 OD', calc.SCHED40[50].od, 60.3, 0.01);
  check('DN50 ID', calc.SCHED40[50].id, 52.5, 0.01);
  check('DN100 OD', calc.SCHED40[100].od, 114.3, 0.01);
}

/* results ------------------------------------------------------------- */
console.log(`\n${pass} passed, ${failures.length} failed`);
if (failures.length) {
  for (const f of failures) console.log('  FAIL ' + f);
  process.exit(1);
}
console.log('calc.js: all checks pass');
