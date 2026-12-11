import { useEffect, useMemo, useRef, useState } from 'react';
import { EcosystemBar } from './NavBar';
import { Chart } from './Chart';
import { Compare } from './Compare';
import { compareScenarios, type SavedScenario } from './compareModel';
import { SensitivityChart } from './SensitivityChart';
import { RecyclingCharts } from './RecyclingCharts';
import { SplitChart } from './SplitChart';
import { paymentSplit, sensitivityGrid } from './charts';
import { buildView, DEFAULT_INPUTS, todayLocal, DEFAULT_RECYCLING, type FormInputs, type RecyclingParams } from './model';
import { recyclingFromStrategy, type TanukiImport } from './tanukiImport';
import { DEFAULT_WORKING_STATE, parseWorkingState, serializeWorkingState, type PickedStrategy, type WorkingState } from './workingState';
import type { Frequency } from '../engine';

const AUTOSAVE_MS = 400;

const FREQUENCIES: Frequency[] = ['weekly', 'fortnightly', 'monthly'];
const NUMERIC = ['principal', 'ratePct', 'termYears', 'offsetStart', 'offsetContribution'] as const;

function initialInputs(): FormInputs {
  const next = { ...DEFAULT_INPUTS };
  if (typeof window === 'undefined') return next;
  const q = new URLSearchParams(window.location.search);
  for (const k of NUMERIC) {
    const v = q.get(k);
    if (v !== null && v.trim() !== '' && Number.isFinite(Number(v))) next[k] = Number(v);
  }
  const f = q.get('frequency');
  if (FREQUENCIES.includes(f as Frequency)) next.frequency = f as Frequency;
  return next;
}

type Scenario = SavedScenario;

function Scenarios({ inputs, onLoad, saved, setSaved }: { inputs: FormInputs; onLoad: (i: FormInputs) => void; saved: Scenario[]; setSaved: (l: Scenario[]) => void }) {
  const [name, setName] = useState('');
  const [selected, setSelected] = useState('');
  const [status, setStatus] = useState('');

  const refresh = () =>
    fetch('/api/scenarios')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((list: Scenario[]) => setSaved(list))
      .catch(() => setStatus('Could not reach saved scenarios.'));
  useEffect(() => {
    void refresh();
  }, []);

  const save = async () => {
    const trimmed = name.trim();
    if (!trimmed) return setStatus('Name the scenario first.');
    const existing = saved.find((s) => s.name === trimmed);
    const res = await fetch(existing ? `/api/scenarios/${existing.id}` : '/api/scenarios', {
      method: existing ? 'PUT' : 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: trimmed, inputs }),
    });
    if (!res.ok) return setStatus('Save failed.');
    const s: Scenario = await res.json();
    setSelected(String(s.id));
    setStatus(existing ? `Updated "${s.name}".` : `Saved "${s.name}".`);
    await refresh();
  };

  const load = () => {
    const s = saved.find((x) => String(x.id) === selected);
    if (!s) return setStatus('Pick a saved scenario.');
    onLoad(s.inputs);
    setName(s.name);
    setStatus(`Loaded "${s.name}".`);
  };

  const remove = async () => {
    const s = saved.find((x) => String(x.id) === selected);
    if (!s) return setStatus('Pick a saved scenario.');
    const res = await fetch(`/api/scenarios/${s.id}`, { method: 'DELETE' });
    if (!res.ok) return setStatus('Delete failed.');
    setSelected('');
    setStatus(`Deleted "${s.name}".`);
    await refresh();
  };

  return (
    <section className="scenarios" aria-label="Saved scenarios">
      <label>
        <span>Scenario name</span>
        <input type="text" name="scenarioName" data-scenario="name" value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <button type="button" data-scenario="save" onClick={() => void save()}>Save inputs</button>
      <label>
        <span>Saved scenarios</span>
        <select data-scenario="select" value={selected} onChange={(e) => setSelected(e.target.value)}>
          <option value="">Choose…</option>
          {saved.map((s) => (
            <option key={s.id} value={s.id}>{s.name}</option>
          ))}
        </select>
      </label>
      <button type="button" data-scenario="load" onClick={load}>Load</button>
      <button type="button" data-scenario="delete" onClick={() => void remove()}>Delete</button>
      <p role="status" className="status">{status}</p>
    </section>
  );
}

type TanukiData = Extract<TanukiImport, { available: true }>;

function TanukiPanel({ onImport, onPick }: { onImport: (d: TanukiData) => void; onPick: (id: string) => void }) {
  const [available, setAvailable] = useState(false);
  const [data, setData] = useState<TanukiData | null>(null);
  useEffect(() => {
    fetch('/api/tanuki/status')
      .then((r) => (r.ok ? r.json() : { available: false }))
      .then((s: { available: boolean }) => setAvailable(s.available === true))
      .catch(() => setAvailable(false));
  }, []);
  if (!available) return null;
  const run = async () => {
    try {
      const res = await fetch('/api/tanuki/import');
      if (!res.ok) return setAvailable(false);
      const d: TanukiImport = await res.json();
      if (!d.available) return setAvailable(false);
      setData(d);
      onImport(d);
    } catch {
      setAvailable(false);
    }
  };
  return (
    <section className="tanuki" data-tanuki-panel aria-label="Import from tanuki">
      <button type="button" data-tanuki="import" onClick={() => void run()}>Import from tanuki</button>
      {data && data.strategies.length > 0 && (
        <ul className="tanuki-strategies" aria-label="Tanuki strategies">
          {data.strategies.map((s) => (
            <li key={s.id} data-tanuki-strategy={s.id}>
              <span>{s.label}</span>
              {s.isDebtRecycling && <button type="button" onClick={() => onPick(s.id)}>Use recycling</button>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Field({ label, name, value, step, onChange }: { label: string; name: (typeof NUMERIC)[number]; value: number; step: number; onChange: (v: number) => void }) {
  return (
    <label>
      <span>{label}</span>
      <input type="number" name={name} inputMode="decimal" min={0} step={step} value={value} onChange={(e) => onChange(e.target.valueAsNumber)} />
    </label>
  );
}

function RecycleField({ label, name, value, step, onChange }: { label: string; name: keyof RecyclingParams; value: number; step: number; onChange: (v: number) => void }) {
  return (
    <label>
      <span>{label}</span>
      <input type="number" name={name} data-recycling={name} inputMode="decimal" min={0} step={step} value={value} onChange={(e) => onChange(e.target.valueAsNumber)} />
    </label>
  );
}

function ComparePanel({ saved, startDate }: { saved: Scenario[]; startDate: string }) {
  const [picked, setPicked] = useState<number[]>([]);
  const rows = useMemo(() => compareScenarios(saved.filter((s) => picked.includes(s.id)), startDate), [saved, picked, startDate]);
  if (saved.length === 0) return null;
  return (
    <section className="compare-panel" aria-label="Compare scenarios">
      <fieldset>
        <legend>Compare saved scenarios</legend>
        {saved.map((s) => (
          <label key={s.id} className="pick">
            <input
              type="checkbox"
              data-compare-pick={s.name}
              checked={picked.includes(s.id)}
              onChange={(e) => setPicked((p) => (e.target.checked ? [...p, s.id] : p.filter((id) => id !== s.id)))}
            />
            <span>{s.name}</span>
          </label>
        ))}
      </fieldset>
      <Compare rows={rows} />
    </section>
  );
}

/** `today` is injectable so tests never read the real clock. */
export function App({ today }: { today?: string } = {}) {
  const [startDate] = useState(() => today ?? todayLocal());
  const [inputs, setInputs] = useState(initialInputs);
  const [saved, setSaved] = useState<Scenario[]>([]);
  const [recycleOn, setRecycleOn] = useState(false);
  const [recycle, setRecycle] = useState<RecyclingParams>(DEFAULT_RECYCLING);
  const setR = (k: keyof RecyclingParams, v: number) => setRecycle((r) => ({ ...r, [k]: v }));
  const set = <K extends keyof FormInputs>(k: K, v: FormInputs[K]) => setInputs((s) => ({ ...s, [k]: v }));

  const [strategies, setStrategies] = useState<TanukiData['strategies']>([]);
  const [picked, setPicked] = useState<PickedStrategy | null>(null);
  const [restored, setRestored] = useState(false);
  const lastSaved = useRef<string | null>(serializeWorkingState(DEFAULT_WORKING_STATE));
  const saveNow = useRef(false);
  const generation = useRef(0);

  const apply = (w: WorkingState) => {
    setInputs(w.inputs);
    setRecycleOn(w.recycleOn);
    setRecycle(w.recycle);
    setPicked(w.strategy);
  };

  useEffect(() => {
    const hasQuery = new URLSearchParams(window.location.search).size > 0;
    fetch('/api/working-state')
      .then((r) => (r.ok ? r.json() : null))
      .then((body) => {
        const w = parseWorkingState(body);
        if (w && !hasQuery) {
          lastSaved.current = serializeWorkingState(w);
          apply(w);
        }
      })
      .catch(() => {})
      .finally(() => setRestored(true));
  }, []);

  useEffect(() => {
    if (!restored) return;
    const body = serializeWorkingState({ inputs, recycleOn, recycle, strategy: picked });
    if (body === null || body === lastSaved.current) return;
    const mine = ++generation.current;
    const send = () => {
      if (mine !== generation.current) return;
      lastSaved.current = body;
      void fetch('/api/working-state', { method: 'PUT', headers: { 'content-type': 'application/json' }, body }).catch(() => {
        lastSaved.current = null;
      });
    };
    if (saveNow.current) {
      saveNow.current = false;
      send();
      return;
    }
    const t = setTimeout(send, AUTOSAVE_MS);
    return () => clearTimeout(t);
  }, [restored, inputs, recycleOn, recycle, picked]);

  const resetToDefaults = async () => {
    generation.current++;
    const res = await fetch('/api/working-state', { method: 'DELETE' }).catch(() => null);
    if (!res || !res.ok) return;
    lastSaved.current = serializeWorkingState(DEFAULT_WORKING_STATE);
    setStrategies([]);
    apply(DEFAULT_WORKING_STATE);
  };

  const importTanuki = (d: TanukiData) => {
    saveNow.current = true;
    setInputs(d.inputs);
    setStrategies(d.strategies);
  };
  const pickStrategy = (id: string) => {
    const s = strategies.find((x) => x.id === id);
    const next = s && recyclingFromStrategy(s, inputs.frequency, recycle);
    if (s && next) {
      saveNow.current = true;
      setRecycle(next);
      setPicked({ id: s.id, label: s.label });
    }
  };

  const valid =
    inputs.principal > 0 && inputs.termYears >= 1 / 12 && inputs.ratePct >= 0 && inputs.offsetStart >= 0 && inputs.offsetContribution >= 0 &&
    (!recycleOn || (recycle.amountPerPeriod >= 0 && recycle.investmentReturn >= 0 && recycle.taxRate >= 0 && recycle.taxRate <= 100));
  const view = useMemo(() => {
    if (!valid) return null;
    try {
      return buildView(inputs, recycleOn ? recycle : null, startDate);
    } catch {
      return null;
    }
  }, [inputs, valid, recycleOn, recycle, startDate]);

  const split = useMemo(() => (view ? paymentSplit(view.result) : null), [view]);
  const { principal, ratePct, termYears, frequency } = inputs;
  const grid = useMemo(() => {
    if (!view) return null;
    try {
      return sensitivityGrid({ ...DEFAULT_INPUTS, principal, ratePct, termYears, frequency }, startDate);
    } catch {
      return null;
    }
  }, [view !== null, principal, ratePct, termYears, frequency, startDate]);

  return (
    <>
    <EcosystemBar />
    <main data-restoring={restored ? undefined : ''}>
      <header className="brand">
        <img data-brand="turtle" src="/favicon.svg" alt="" width="44" height="44" />
        <h1>kame</h1>
      </header>
      <p className="lede">How much an offset account saves on a mortgage.</p>
      <TanukiPanel onImport={importTanuki} onPick={pickStrategy} />
      {picked && <p className="picked-strategy" data-tanuki-picked={picked.id}>Using tanuki strategy: {picked.label}</p>}
      <form onSubmit={(e) => e.preventDefault()} aria-label="Loan and offset inputs">
        <Field label="Loan amount ($)" name="principal" value={inputs.principal} step={1000} onChange={(v) => set('principal', v)} />
        <Field label="Interest rate (% a year)" name="ratePct" value={inputs.ratePct} step={0.05} onChange={(v) => set('ratePct', v)} />
        <Field label="Term (years)" name="termYears" value={inputs.termYears} step={1} onChange={(v) => set('termYears', v)} />
        <label>
          <span>Repayment frequency</span>
          <select name="frequency" value={inputs.frequency} onChange={(e) => set('frequency', e.target.value as Frequency)}>
            {FREQUENCIES.map((f) => (
              <option key={f} value={f}>{f}</option>
            ))}
          </select>
        </label>
        <Field label="Offset balance ($)" name="offsetStart" value={inputs.offsetStart} step={1000} onChange={(v) => set('offsetStart', v)} />
        <Field label="Added to offset each repayment ($)" name="offsetContribution" value={inputs.offsetContribution} step={50} onChange={(v) => set('offsetContribution', v)} />
      </form>
      <fieldset className="recycling" aria-label="Debt recycling">
        <label className="toggle">
          <input type="checkbox" data-recycling="toggle" checked={recycleOn} onChange={(e) => setRecycleOn(e.target.checked)} />
          <span>Debt recycling</span>
        </label>
        {recycleOn && (
          <>
            <RecycleField label="Recycled each repayment ($)" name="amountPerPeriod" value={recycle.amountPerPeriod} step={100} onChange={(v) => setR('amountPerPeriod', v)} />
            <RecycleField label="Investment return (% a year)" name="investmentReturn" value={recycle.investmentReturn} step={0.5} onChange={(v) => setR('investmentReturn', v)} />
            <RecycleField label="Tax rate (%)" name="taxRate" value={recycle.taxRate} step={1} onChange={(v) => setR('taxRate', v)} />
          </>
        )}
      </fieldset>
      <button type="button" className="reset" data-working-state="reset" onClick={() => void resetToDefaults()}>Reset to defaults</button>
      <Scenarios inputs={inputs} onLoad={setInputs} saved={saved} setSaved={setSaved} />
      <ComparePanel saved={saved} startDate={startDate} />
      {view ? (
        <>
          <dl className="cards" aria-label="Headline results">
            <div className="card">
              <dt>Payoff date</dt>
              <dd data-card="payoff-date">{view.cards.payoffDate}</dd>
              <small>{view.cards.payoffDateWithoutOffset} without offset</small>
            </div>
            <div className="card">
              <dt>Years saved</dt>
              <dd data-card="years-saved">{view.cards.yearsSaved}</dd>
            </div>
            <div className="card">
              <dt>Interest saved</dt>
              <dd data-card="interest-saved">{view.cards.interestSaved}</dd>
            </div>
            {view.recycling && (
              <>
                <div className="card">
                  <dt>Portfolio at payoff</dt>
                  <dd data-card="portfolio">{view.recycling.portfolioValue}</dd>
                  <small>{view.recycling.investmentLoan} investment loan left</small>
                </div>
                <div className="card">
                  <dt>Tax refunds</dt>
                  <dd data-card="tax-refunds">{view.recycling.taxRefunds}</dd>
                </div>
                <div className="card">
                  <dt>Investment loan interest</dt>
                  <dd data-card="investment-interest">{view.recycling.investmentInterest}</dd>
                </div>
                <div className="card">
                  <dt>Net position at payoff</dt>
                  <dd data-card="net-position">{view.recycling.netPosition}</dd>
                  <small>portfolio − investment loan + tax refunds</small>
                </div>
              </>
            )}
          </dl>
          <Chart points={view.points} recycling={recycleOn} />
          {view.recyclingSeries && <RecyclingCharts series={view.recyclingSeries} />}
          <SplitChart split={split!} />
          {grid && <SensitivityChart grid={grid} />}
        </>
      ) : (
        <p role="alert" className="invalid">Enter a positive loan amount and term, and non-negative rate and offset amounts.</p>
      )}
    </main>
    </>
  );
}
