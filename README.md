# Process Engineering Automation

A working calculator site and command-line toolkit for process and
building-services engineers. Every result shows its formula, its inputs, and
the assumptions behind it, so a number can be checked rather than trusted.


## What is in the repo

```
index.html            the site: calculators, toolkit notes, case studies
css/site.css          one stylesheet, light and dark, no framework
js/calc.js            every calculation - shared by the page and the CLI
js/app.js             page behaviour: forms, results, chart, theme
tools/pec.js          the CLI
tools/tests/          the test suite
```

## The calculators

| Calculator | Method |
|---|---|
| Line sizing | Darcy-Weisbach, Swamee-Jain friction factor, Schedule 40 true inside diameter |
| Pump duty | Hydraulic and shaft power from flow, head and efficiency |
| Air sensible heat | Q = m cp dT with standard air at 1.2 kg/m3 |
| Steam flow | Flow from heat duty and latent heat, plus make-up water from condensate return |
| Exchanger LMTD | Counter-current log mean temperature difference, with a temperature-cross check |
| Unit conversion | Pressure, flow, power, length and temperature, dimension-checked |

Pipe sizing uses true inside diameters, not nominal sizes. DN50 (2") pipe has a
60.3 mm outside diameter and a 52.5 mm inside diameter; using the nominal
number as a bore overstates the flow area by about 32 percent and understates
velocity by the same amount.

## The CLI

```bash
node tools/pec.js pipe --flow 10 --dn 50
node tools/pec.js pump --flow 36 --head 25 --eff 0.65
node tools/pec.js air --flow 2000 --dt 10
node tools/pec.js steam --duty 1000 --return 0.8
node tools/pec.js lmtd --thi 90 --tho 60 --tci 20 --tco 40
node tools/pec.js convert --value 1 --from bar --to kPa
node tools/pec.js sizes
```

Add `--json` for machine-readable output. The tool exits non-zero on bad input,
so a script can fail loudly instead of writing a wrong number into a report.

## Tests

```bash
node tools/tests/calc.test.js
```

Expected values are worked by hand from the formulas, not copied from the
implementation's own output. A wrong formula fails the suite instead of
agreeing with itself. There is no test framework; the file is plain node.

## Design notes

- **One implementation.** The page and the CLI both load `js/calc.js`. There is
  no second copy of a formula to drift out of step.
- **Colour carries meaning.** Accent for actions, and three reserved status
  colours (pass, caution, fail) that always ship with a word and an icon, so a
  state is never signalled by colour alone.
- **Chart colours are validated** for colour-vision deficiency and for contrast
  against both the light and dark surface, rather than picked by eye.
- **Accessible by default.** Keyboard focus rings, a skip link, live regions for
  results, a table view for every chart, and a dark theme that is selected
  rather than an automatic inversion.

## Limits

These are engineering estimates. They are not a substitute for a stamped
design, a manufacturer's data, or a code authority having jurisdiction. The
defaults (standard air density, atmospheric latent heat, water properties at
20 degrees) are stated on each calculator and should be replaced with project
values.
## Support

Process Engineering Automation is maintained by Darren Labs. Use [GitHub Issues](https://github.com/DarthSandD/process-engineering-automation/issues) for bugs and feature requests. For Darren Labs projects and contact routes, see [darrenlabs.pages.dev](https://darrenlabs.pages.dev/).
