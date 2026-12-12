/**
 * Process engineering calculations.
 *
 * Every function takes explicit SI inputs and returns { value, unit, steps }.
 * `steps` is the working, so the UI can show how a number was reached and a
 * reviewer can check the arithmetic rather than trust it.
 *
 * Conventions:
 *   flow    m3/h          head   m              power  kW
 *   length  m             diam   mm (nominal)   pressure kPa
 *   temp    degC          density kg/m3         viscosity  mPa.s
 *
 * No function reads globals or touches the DOM, so the same code runs in the
 * browser and under node in tools/tests.
 */

const G = 9.80665;              // standard gravity, m/s2
const P_SEC_PER_HOUR = 3600;

const round = (n, d = 3) => {
  const f = 10 ** d;
  return Math.round(n * f) / f;
};

/* ---------------------------------------------------------------- hydraulics */

/**
 * Schedule 40 steel pipe, mm. Keyed by nominal size (DN). Note that nominal
 * size is not a diameter: DN50 (2") pipe has a 60.3 mm outside diameter and a
 * 52.5 mm inside diameter. The inside diameter is what the hydraulics use.
 */
const SCHED40 = {
  15: { od: 21.3, id: 15.8 },    // 1/2"
  20: { od: 26.7, id: 20.9 },    // 3/4"
  25: { od: 33.4, id: 26.6 },    // 1"
  32: { od: 42.2, id: 35.1 },    // 1 1/4"
  40: { od: 48.3, id: 40.9 },    // 1 1/2"
  50: { od: 60.3, id: 52.5 },    // 2"
  65: { od: 73.0, id: 62.7 },    // 2 1/2"
  80: { od: 88.9, id: 77.9 },    // 3"
  100: { od: 114.3, id: 102.3 }, // 4"
  150: { od: 168.3, id: 154.1 }, // 6"
  200: { od: 219.1, id: 202.7 }, // 8"
  250: { od: 273.0, id: 254.5 }, // 10"
  300: { od: 323.8, id: 304.8 }, // 12"
};

/** Convenience view of Schedule 40 inside diameters, mm. */
const SCHED40_ID = Object.fromEntries(
  Object.entries(SCHED40).map(([k, v]) => [k, v.id])
);

/**
 * Pipe velocity and friction loss by Darcy-Weisbach with the Swamee-Jain
 * explicit approximation to Colebrook-White (no iteration, <1% of the implicit
 * solution over the usual turbulent range).
 */
function pipeHydraulics({ flowM3h, nominalMm, lengthM = 50, roughnessMm = 0.045, density = 998, viscosity = 1.002, fittingsK = 0 }) {
  const pipe = SCHED40[nominalMm];
  if (!pipe) throw new Error(`no Schedule 40 size for DN${nominalMm}`);
  const idMm = pipe.id;
  const d = idMm / 1000;
  const area = Math.PI * (d / 2) ** 2;
  const q = flowM3h / P_SEC_PER_HOUR;
  const v = q / area;

  const re = (density * v * d) / (viscosity / 1000);
  // Laminar below 2300: f = 64/Re. Otherwise Swamee-Jain.
  let f;
  if (re < 2300) {
    f = re > 0 ? 64 / re : 0;
  } else {
    const rr = roughnessMm / 1000 / d;
    f = 0.25 / Math.log10(rr / 3.7 + 5.74 / re ** 0.9) ** 2;
  }

  const dpFriction = f * (lengthM / d) * (density * v * v / 2);
  const dpFittings = fittingsK * (density * v * v / 2);
  const dpTotal = dpFriction + dpFittings;

  return {
    idMm,
    velocity: { value: round(v, 2), unit: 'm/s' },
    reynolds: { value: Math.round(re), unit: '' },
    regime: re < 2300 ? 'laminar' : re < 4000 ? 'transitional' : 'turbulent',
    frictionFactor: { value: round(f, 5), unit: '' },
    pressureDrop: { value: round(dpTotal / 1000, 2), unit: 'kPa' },
    headLoss: { value: round(dpTotal / (density * G), 2), unit: 'm' },
    steps: [
      `DN${nominalMm} pipe: outside ${pipe.od} mm, wall ${round((pipe.od - idMm) / 2, 1)} mm, inside ${idMm} mm`,
      `flow area = ${round(area, 6)} m2`,
      `velocity = (${round(q, 5)} m3/s) / ${round(area, 6)} m2 = ${round(v, 2)} m/s`,
      `Re = rho*v*d/mu = ${Math.round(re)} (${re < 2300 ? 'laminar' : 'turbulent'})`,
      `f = ${round(f, 5)}, then dP = f*(L/d)*(rho*v^2/2) + K*(rho*v^2/2)`,
      `dP = ${round(dpTotal, 0)} Pa = ${round(dpTotal / 1000, 2)} kPa`,
    ],
  };
}

/* ------------------------------------------------------------------- pumps */

/** Shaft power for a pump moving flowM3h against headM at efficiency eff. */
function pumpPower({ flowM3h, headM, efficiency, density = 998 }) {
  if (!(efficiency > 0 && efficiency <= 1)) throw new Error('efficiency must be (0,1]');
  const q = flowM3h / P_SEC_PER_HOUR;
  const hydraulic = density * G * q * headM; // W
  const shaft = hydraulic / efficiency;
  return {
    hydraulicPower: { value: round(hydraulic / 1000, 2), unit: 'kW' },
    shaftPower: { value: round(shaft / 1000, 2), unit: 'kW' },
    steps: [
      `Q = ${round(q, 5)} m3/s, H = ${headM} m, rho = ${density} kg/m3`,
      `P_hyd = rho*g*Q*H = ${round(hydraulic / 1000, 2)} kW`,
      `P_shaft = P_hyd / ${efficiency} = ${round(shaft / 1000, 2)} kW`,
    ],
  };
}

/* ---------------------------------------------------------------- airflow */

/**
 * Sensible heat carried by an air flow, and the airflow needed for a duty.
 * cp = 1.005 kJ/kg.K, standard air density 1.2 kg/m3 at 20 degC, sea level.
 */
function airSensibleHeat({ flowM3h, deltaT, density = 1.2, cp = 1.005 }) {
  const massFlow = flowM3h * density; // kg/h
  const kw = (massFlow / P_SEC_PER_HOUR) * cp * deltaT;
  return {
    massFlow: { value: round(massFlow, 1), unit: 'kg/h' },
    heat: { value: round(kw, 2), unit: 'kW' },
    steps: [
      `mass flow = ${flowM3h} m3/h x ${density} kg/m3 = ${round(massFlow, 1)} kg/h`,
      `Q = m_dot*cp*dT = (${round(massFlow / P_SEC_PER_HOUR, 4)} kg/s)(1.005)(${deltaT}) = ${round(kw, 3)} kW`,
    ],
  };
}

/* ------------------------------------------------------------------ sizing */

/**
 * Steam flow by heat duty. Uses latent heat hfg at the given pressure
 * (atmospheric approximation 2257 kJ/kg; pass hfg for other pressures).
 */
function steamFlowFromDuty({ dutyKw, hfg = 2257, condensateReturnFraction = 0 }) {
  const kgS = dutyKw / hfg;
  const makeUp = kgS * (1 - condensateReturnFraction);
  return {
    steam: { value: round(kgS * 3600, 1), unit: 'kg/h' },
    makeUpWater: { value: round(makeUp * 3600, 1), unit: 'kg/h' },
    steps: [
      `m_dot = Q / hfg = ${dutyKw} kW / ${hfg} kJ/kg = ${round(kgS, 6)} kg/s`,
      `= ${round(kgS * 3600, 1)} kg/h`,
    ],
  };
}

/* ----------------------------------------------------------- heat transfer */

/** LMTD for counter-current exchangers. Temperatures in degC. */
function lmtd({ thIn, thOut, tcIn, tcOut }) {
  const d1 = thIn - tcOut;
  const d2 = thOut - tcIn;
  // Both approaches must be positive AND the hot stream must actually start
  // hotter than the cold stream ends. Checking only the two approaches lets a
  // reversed specification through: hot 50->20, cold 10->40 gives positive
  // approaches at both ends but a hot stream that ends below the cold stream,
  // which is a temperature cross and not a counter-current exchanger.
  if (!(thIn > thOut)) throw new Error('hot stream must cool down: hot inlet must exceed hot outlet');
  if (!(tcOut > tcIn)) throw new Error('cold stream must warm up: cold outlet must exceed cold inlet');
  if (d1 <= 0 || d2 <= 0) throw new Error('temperature cross: the streams converge past each other');
  const value = Math.abs(d1 - d2) < 1e-9 ? d1 : (d1 - d2) / Math.log(d1 / d2);
  return {
    lmtd: { value: round(value, 2), unit: 'K' },
    steps: [
      `dT1 = ${thIn} - ${tcOut} = ${round(d1, 2)} K`,
      `dT2 = ${thOut} - ${tcIn} = ${round(d2, 2)} K`,
      `LMTD = (dT1 - dT2) / ln(dT1/dT2) = ${round(value, 2)} K`,
    ],
  };
}

/* ------------------------------------------------------------------ extras */

/** Convert between common process units. factor is to the SI base unit. */
const CONVERSIONS = {
  'bar': { base: 'kPa', factor: 100 },
  'psi': { base: 'kPa', factor: 6.894757 },
  'atm': { base: 'kPa', factor: 101.325 },
  'kPa': { base: 'kPa', factor: 1 },
  'MPa': { base: 'kPa', factor: 1000 },
  'm3/h': { base: 'L/s', factor: 0.2777778 },
  'L/s': { base: 'L/s', factor: 1 },
  'US gpm': { base: 'L/s', factor: 0.0630902 },
  'kW': { base: 'kW', factor: 1 },
  'hp': { base: 'kW', factor: 0.7456999 },
  'BTU/h': { base: 'kW', factor: 0.000293071 },
  'mm': { base: 'mm', factor: 1 },
  'in': { base: 'mm', factor: 25.4 },
  'degC': { base: 'K', offset: 273.15, factor: 1 },
  'degF': { base: 'K', offset: 255.372222, factor: 5 / 9 },
};

function convert({ value, from, to }) {
  const a = CONVERSIONS[from];
  const b = CONVERSIONS[to];
  if (!a || !b) throw new Error(`unknown unit: ${!a ? from : to}`);
  if (a.base !== b.base) throw new Error(`${from} and ${to} are not the same quantity`);
  const base = value * a.factor + (a.offset ?? 0);
  const out = (base - (b.offset ?? 0)) / b.factor;
  return { value: round(out, 4), unit: to, steps: [`${value} ${from} -> ${round(out, 4)} ${to}`] };
}

/** Recommended velocity bands, used for the pass/warn state on results. */
const VELOCITY_LIMITS = {
  liquidPumpSuction: [0.6, 2.4],
  liquidPumpDischarge: [1.2, 3.0],
  steamSaturated: [15, 40],
  airDuct: [3, 8],
};

const API = {
  pipeHydraulics, pumpPower, airSensibleHeat, steamFlowFromDuty,
  lmtd, convert, SCHED40, SCHED40_ID, VELOCITY_LIMITS, CONVERSIONS,
};

/* Works as an ES module and as a plain script (the /tools CLI loads it by path). */
if (typeof module !== 'undefined' && module.exports) module.exports = API;
if (typeof window !== 'undefined') window.ProcCalc = API;
