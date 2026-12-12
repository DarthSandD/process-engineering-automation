#!/usr/bin/env node
/**
 * pec - process engineering calculator, command line.
 *
 * Runs the same js/calc.js the website uses, so a number checked on the page
 * and a number taken from a script cannot disagree.
 *
 *   node tools/pec.js pipe    --flow 10 --dn 50 [--length 50] [--k 0]
 *   node tools/pec.js pump    --flow 36 --head 25 --eff 0.65
 *   node tools/pec.js air     --flow 2000 --dt 10
 *   node tools/pec.js steam   --duty 1000 [--hfg 2257] [--return 0.8]
 *   node tools/pec.js lmtd    --thi 90 --tho 60 --tci 20 --tco 40
 *   node tools/pec.js convert --value 1 --from bar --to kPa
 *   node tools/pec.js sizes              list the Schedule 40 table
 *
 * Add --json for machine-readable output. Exits non-zero on bad input, so a
 * script can depend on it.
 */
const path = require('path');
const calc = require(path.join(__dirname, '..', 'js', 'calc.js'));

function parse(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      if (key === 'json' || key === 'help') { out[key] = true; continue; }
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('--')) {
        throw new Error(`--${key} needs a value`);
      }
      out[key] = next;
      i++;
    } else out._.push(a);
  }
  return out;
}

const num = (v, name, { min = -Infinity, max = Infinity } = {}) => {
  const n = Number(v);
  if (v === undefined) throw new Error(`missing --${name}`);
  if (!Number.isFinite(n)) throw new Error(`--${name} must be a number, got "${v}"`);
  if (n < min || n > max) throw new Error(`--${name} must be between ${min} and ${max}`);
  return n;
};

const USAGE = `pec - process engineering calculator

  pipe     --flow M3H --dn MM [--length M] [--k N]
  pump     --flow M3H --head M --eff 0..1
  air      --flow M3H --dt K
  steam    --duty KW [--hfg KJPERKG] [--return 0..1]
  lmtd     --thi C --tho C --tci C --tco C
  convert  --value N --from UNIT --to UNIT
  sizes

  --json   machine-readable output
`;

/** Print a result: headline values, then the working. */
function show(title, result) {
  console.log(`\n${title}`);
  for (const [key, v] of Object.entries(result)) {
    if (key === 'steps') continue;
    if (v && typeof v === 'object' && 'value' in v) {
      console.log(`  ${key.padEnd(16)} ${v.value} ${v.unit}`);
    } else if (typeof v !== 'object') {
      console.log(`  ${key.padEnd(16)} ${v}`);
    }
  }
  if (result.steps) {
    console.log('  working:');
    for (const s of result.steps) console.log(`    - ${s}`);
  }
}

function main() {
  const args = parse(process.argv.slice(2));
  const cmd = args._[0];
  if (args.help || !cmd) { console.log(USAGE); return 0; }

  let title, result;
  switch (cmd) {
    case 'pipe': {
      const flow = num(args.flow, 'flow', { min: 0 });
      const dn = num(args.dn, 'dn', { min: 1 });
      result = calc.pipeHydraulics({
        flowM3h: flow,
        nominalMm: dn,
        lengthM: args.length === undefined ? 50 : num(args.length, 'length', { min: 0 }),
        fittingsK: args.k === undefined ? 0 : num(args.k, 'k', { min: 0 }),
      });
      title = `Pipe, DN${dn}, ${flow} m3/h`;
      break;
    }
    case 'pump': {
      result = calc.pumpPower({
        flowM3h: num(args.flow, 'flow', { min: 0 }),
        headM: num(args.head, 'head', { min: 0 }),
        efficiency: num(args.eff, 'eff', { min: 0.01, max: 1 }),
      });
      title = `Pump, ${args.flow} m3/h at ${args.head} m, ${args.eff} efficiency`;
      break;
    }
    case 'air': {
      result = calc.airSensibleHeat({
        flowM3h: num(args.flow, 'flow', { min: 0 }),
        deltaT: num(args.dt, 'dt'),
      });
      title = `Air, ${args.flow} m3/h, dT ${args.dt} K`;
      break;
    }
    case 'steam': {
      result = calc.steamFlowFromDuty({
        dutyKw: num(args.duty, 'duty', { min: 0 }),
        hfg: args.hfg === undefined ? 2257 : num(args.hfg, 'hfg', { min: 1 }),
        condensateReturnFraction:
          args.return === undefined ? 0 : num(args.return, 'return', { min: 0, max: 1 }),
      });
      title = `Steam for ${args.duty} kW`;
      break;
    }
    case 'lmtd': {
      result = calc.lmtd({
        thIn: num(args.thi, 'thi'),
        thOut: num(args.tho, 'tho'),
        tcIn: num(args.tci, 'tci'),
        tcOut: num(args.tco, 'tco'),
      });
      title = 'LMTD';
      break;
    }
    case 'convert': {
      result = calc.convert({
        value: num(args.value, 'value'),
        from: args.from,
        to: args.to,
      });
      title = 'Convert';
      break;
    }
    case 'sizes': {
      if (args.json) { console.log(JSON.stringify(calc.SCHED40, null, 2)); return 0; }
      console.log('DN   OD mm   ID mm   wall mm');
      for (const [dn, { od, id }] of Object.entries(calc.SCHED40)) {
        console.log(`${dn.padEnd(5)}${String(od).padEnd(9)}${String(id).padEnd(9)}${((od - id) / 2).toFixed(1)}`);
      }
      return 0;
    }
    default:
      console.error(`unknown command "${cmd}"\n`);
      console.log(USAGE);
      return 2;
  }

  if (args.json) {
    console.log(JSON.stringify({ command: cmd, title, result }, null, 2));
  } else {
    show(title, result);
  }
  return 0;
}

try {
  process.exitCode = main();
} catch (e) {
  console.error(`pec: ${e.message}`);
  process.exitCode = 1;
}
