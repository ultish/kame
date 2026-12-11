import fs from 'node:fs';

const [tmp, file, overrides] = process.argv.slice(2);
const { todayLocal, buildView, DEFAULT_INPUTS } = await import(`${tmp}/model.mjs`);
const TODAY = todayLocal();
const { paymentSplit, sensitivityGrid } = await import(`${tmp}/charts.mjs`);

const html = fs.readFileSync(file, 'utf8');
const inp = { ...DEFAULT_INPUTS, ...JSON.parse(overrides) };
const v = buildView(inp, null, TODAY);
const sp = paymentSplit(v.result);
const fail = (m) => {
  console.error(`${file}: ${m}`);
  process.exit(1);
};
const sum = (rows, k) => rows.reduce((a, r) => a + r[k], 0);

const runs = [
  ['with-offset', 'withOffset', v.result.summary.totalInterestWithOffset],
  ['without-offset', 'withoutOffset', v.result.summary.totalInterestWithoutOffset],
];
for (const [run, key, engineInterest] of runs) {
  const m = new RegExp(`data-split="${run}"[^>]*data-total-interest="([^"]*)"[^>]*data-total-principal="([^"]*)"`).exec(html);
  if (!m) fail(`no split chart for ${run}`);
  if (Math.abs(+m[1] - engineInterest) > 0.01) fail(`${run} interest ${m[1]} != engine ${engineInterest}`);
  if (Math.abs(+m[1] - sum(sp[key], 'interest')) > 0.01) fail(`${run} interest differs from stacked bars`);
  if (Math.abs(+m[2] - inp.principal) > 0.01) fail(`${run} principal ${m[2]} != ${inp.principal}`);
  const bars = (html.match(new RegExp(`data-run="${run}" data-part="interest"`, 'g')) || []).length;
  if (bars !== sp[key].length) fail(`${run} interest bars ${bars} != ${sp[key].length}`);
}

const g = sensitivityGrid(inp, TODAY);
const cells = [...html.matchAll(/data-sens-cell="" data-balance="([^"]*)" data-contribution="([^"]*)" data-payoff="([^"]*)"/g)];
if (cells.length !== g.cells.length) fail(`sensitivity cells ${cells.length} != ${g.cells.length}`);
for (const c of g.cells) {
  const m = cells.find((x) => +x[1] === c.balance && +x[2] === c.contribution);
  if (!m || m[3] !== c.payoffDate) fail(`cell ${c.balance}/${c.contribution} payoff ${m && m[3]} != ${c.payoffDate}`);
}
for (const k of g.contributions) {
  const col = cells.filter((x) => +x[2] === k).sort((a, b) => a[1] - b[1]);
  for (let i = 1; i < col.length; i++) if (col[i][3] > col[i - 1][3]) fail(`higher balance pays off later at contribution ${k}`);
}
console.log(`${file} charts ok: ${sp.withOffset.length}/${sp.withoutOffset.length} split bars, ${cells.length} cells`);
