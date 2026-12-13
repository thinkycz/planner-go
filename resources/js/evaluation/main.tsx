import { Print } from './Print';
import { createRoot } from 'react-dom/client';
import { useState, useRef, useEffect } from 'react';
import { Boxes, Download, FileUp, ChevronRight, ShieldCheck, FlaskConical } from 'lucide-react';
import { get, set as put } from 'idb-keyval';
import { Inspect, pct } from './Inspect';
import { Pricing, rates, currency } from './Pricing';
import { Trial, anonymous, sessionKey, store, clearSession, type Task } from './Trial';
import {
    decision,
    defaults,
    download,
    observed,
    prepare,
    price,
    recommendations,
    summary,
    type T,
    type Reviews,
    type Entry,
} from './analysis';
import { median, type Report, type Sample } from './score';
import './lab.css';

function shuffled<T>(a: T[]) {
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
}
const duration = (n: number) => n.toFixed(1) + ' s';
const scope = (run: Report) => run.created + '-' + run.model + '-' + run.mode + '-' + run.group;
async function batchID(run: Report) {
    const digest = await crypto.subtle.digest(
        'SHA-256',
        new TextEncoder().encode(scope(run) + run.cases.map((s) => s.hash).join('')),
    );
    return Array.from(new Uint8Array(digest), (n) => n.toString(16).padStart(2, '0')).join('');
}
function App() {
    const [cs, lang] = useState(navigator.language.startsWith('cs')),
        [runs, update] = useState<Report[]>([]),
        [index, pick] = useState(0),
        [filter, setFilter] = useState(['', '', '', '']),
        [tab, page] = useState(0),
        [selected, select] = useState<Sample>(),
        [prices, set] = useState(defaults),
        [results, record] = useState<Reviews>({}),
        [tasks, queue] = useState<Task[]>([]),
        [session, begin] = useState<Task>(),
        [batch, bundle] = useState(''),
        [error, fail] = useState(false),
        [busy, wait] = useState(false);
    const file = useRef<HTMLInputElement>(null);
    const t: T = (a, b) => (cs ? b : a);
    const run = runs[index];
    const active = batch || (run ? scope(run) : '');
    const key = (hash: string) => active + ':' + hash;
    const rows = run?.cases ?? [];
    const reviews = Object.fromEntries(rows.map((s) => [s.hash, results[key(s.hash)]]).filter(([, v]) => v)) as Reviews;
    const filtered = rows.filter((s) =>
        [s.group, s.purpose, s.format, s.metrics.usable ? 'pass' : 'fail'].every(
            (x, i) => !filter[i] || filter[i] === x,
        ),
    );
    const stats = summary(filtered),
        cost = observed(filtered);
    const reason = run ? decision(run, reviews) : 'insufficient';
    const verdict =
        reason === 'insufficient'
            ? t('Insufficient evidence', 'Nedostatek podkladů')
            : reason === 'ready'
              ? t('Ready for controlled beta', 'Připraveno na řízenou betu')
              : t('Needs improvement', 'Vyžaduje zlepšení');
    const remaining = tasks.filter((v) => !results[key(v.hash)]);
    const submitted = Object.values(reviews);
    useEffect(() => {
        document.documentElement.lang = cs ? 'cs' : 'en';
    }, [cs]);
    async function read(data: unknown) {
        const input = data as Report & {
            reviews?: Reviews;
            assumptions?: typeof defaults;
            batch?: string;
            tasks?: Task[];
            submissions?: Entry[];
        };
        if (input.version !== 2) throw Error();
        if (input.tasks && input.batch) {
            if (
                runs.length ||
                !input.tasks.length ||
                input.tasks.some(
                    (task) =>
                        !task.hash || (task.plan && !task.plan.reference?.src.startsWith('data:image/jpeg;base64,')),
                )
            )
                throw Error();
            bundle(input.batch);
            queue(input.tasks);
            return;
        }
        if (input.submissions && input.batch) {
            if (
                !run ||
                input.batch !== (await batchID(run)) ||
                input.submissions.some(
                    (e) =>
                        !rows.some((s) => s.hash === e.hash) ||
                        !['minor', 'major', 'failed'].includes(e.outcome ?? '') ||
                        !Number.isFinite(e.elapsed) ||
                        e.elapsed < 0 ||
                        (e.outcome !== 'failed' && (!e.plan || !e.elapsed)),
                )
            )
                throw Error();
            const entries = input.submissions.map((e) => [key(e.hash), { ...e, blind: true }] as const);
            await Promise.all(entries.map(([id, e]) => put(sessionKey(id), e, store)));
            record((old) => ({ ...old, ...Object.fromEntries(entries) }));
            return;
        }
        const next = prepare(input);
        if (input.reviews)
            record((old) => ({
                ...old,
                ...Object.fromEntries(
                    Object.entries(input.reviews!).map(([hash, r]) => [scope(input) + ':' + hash, r]),
                ),
            }));
        if (input.assumptions) set(input.assumptions);
        if (
            next.cases.some((s) => s.group === 'real') &&
            !confirm(
                t(
                    'Confirm each real plan is anonymized and approved for evaluation and any prior external processing.',
                    'Potvrďte anonymizaci a schválení každého skutečného plánu pro hodnocení a předchozí externí zpracování.',
                ),
            )
        )
            return;
        update((old) => [next, ...old.filter((a) => scope(a) !== scope(next))]);
        pick(0);
        page(0);
        select(undefined);
        setFilter(['', '', '', '']);
    }
    useEffect(() => {
        if (!active) return;
        let valid = true;
        void Promise.all(
            (batch ? tasks : rows).map(async (s) => {
                const id = key(s.hash);
                const entry = await get<Entry>(sessionKey(id), store);
                if (valid && entry?.outcome) record((old) => ({ ...old, [id]: entry }));
            }),
        ).catch(() => fail(true));
        return () => {
            valid = false;
        };
    }, [active, tasks]);
    function report() {
        const parts = ['development', 'held-out', 'real', 'difficult', 'Apartment', 'Shop', 'pdf', 'scan'].map(
            (group) => {
                const a = rows.filter((s) => [s.group, s.format, s.purpose].includes(group));
                return { group, ...summary(a), ...observed(a) };
            },
        );
        download('planner-evaluation', {
            ...run,
            verdict,
            commercialApproval: false,
            parts,
            reviews,
            correctionSeconds: submitted.map((r) => r.elapsed).sort((a, b) => a - b),
            outcomes: rows.map((s) => ({
                id: s.id,
                architecture: s.metrics.usable,
                success: reviews[s.hash]
                    ? s.metrics.usable && reviews[s.hash].outcome === 'minor' && reviews[s.hash].elapsed <= 300
                    : null,
            })),
            recommendations: recommendations(rows, t),
            unitCosts: observed(rows),
            assumptions: prices,
            prices: rates.map((rate) => ({ rate, one: price(prices, rate, 1), five: price(prices, rate, 5) })),
        });
    }
    function save(e: Entry) {
        record((old) => ({ ...old, [key(e.hash)]: e }));
        begin(undefined);
        if (!batch) {
            const row = rows.find((s) => s.hash === e.hash);
            select(row);
        }
    }
    if (session)
        return (
            <Trial
                task={session}
                storageID={key(session.hash)}
                cs={cs}
                t={t}
                done={save}
                exit={() => begin(undefined)}
            />
        );
    const names: Record<string, string> = {
        development: t('Development', 'Vývoj'),
        real: t('Real documents', 'Skutečné dokumenty'),
        'held-out': t('Held-out', 'Ověřovací sada'),
        difficult: t('Difficult', 'Obtížné'),
        Apartment: t('Apartment', 'Byt'),
        Shop: t('Shop', 'Prodejna'),
        pdf: 'PDF',
        scan: t('Scan', 'Sken'),
        pass: t('Passed', 'Vyhovuje'),
        fail: t('Failed', 'Nevyhovuje'),
    };
    const tabs = [
        t('Overview', 'Přehled'),
        t('Cases', 'Případy'),
        t('Blind review', 'Slepá kontrola'),
        t('Pricing', 'Ceny'),
    ];
    const recommendationsList = recommendations(filtered, t);
    const runName = (r: Report) =>
        [
            r.mode === 'live' ? t('Live', 'Živě') : t('Simulated', 'Simulace'),
            r.model,
            names[r.group] ?? r.group,
            new Date(r.created).toLocaleString(cs ? 'cs' : 'en-GB'),
        ].join(' · ');
    const overview = [
        [t('Architecture pass', 'Úspěšnost dispozice'), stats.usable, 0.9],
        [t('Room count', 'Počet místností'), stats.rooms, 0.9],
        [t('Room connections', 'Propojení místností'), stats.adjacency, null],
        [t('Main entrances', 'Hlavní vstupy'), stats.entrances, 1],
        [t('Wall F1', 'F1 stěn'), stats.wall, 0.95],
        [t('Opening F1', 'F1 otvorů'), stats.opening, 0.85],
        [t('Footprint overlap', 'Překryv plochy'), stats.footprint, 0.95],
        [t('Furniture clear', 'Vybavení bez kolizí'), stats.furnished, null],
    ] as const;
    return (
        <main className="lab">
            {run && <Print {...{ run, t, reviews, prices, verdict, names }} />}
            <header>
                <div className="wrap between">
                    <strong className="identity">
                        <Boxes /> Planner <span>/</span> {t('AI Evaluation', 'Hodnocení AI')}
                    </strong>
                    <div className="tools">
                        <small>
                            <ShieldCheck size={16} /> {t('Local only', 'Pouze lokálně')}
                        </small>
                        <button onClick={() => lang(!cs)}>{cs ? 'EN' : 'CS'}</button>
                        {!batch && (
                            <button onClick={() => file.current?.click()}>
                                <FileUp size={16} />
                                {t('Open file', 'Otevřít soubor')}
                            </button>
                        )}
                        {run && (
                            <>
                                {' '}
                                <button onClick={() => window.print()}>PDF</button>
                                <button className="solid" onClick={report}>
                                    <Download size={16} />
                                    {t('Report', 'Zpráva')}
                                </button>
                            </>
                        )}
                        <input
                            ref={file}
                            type="file"
                            accept=".json"
                            hidden
                            multiple
                            onChange={async (e) => {
                                const files = Array.from(e.target.files ?? []);
                                e.target.value = '';
                                fail(false);
                                wait(true);
                                try {
                                    for (const f of files) await read(JSON.parse(await f.text()));
                                } catch {
                                    fail(true);
                                } finally {
                                    wait(false);
                                }
                            }}
                        />
                    </div>
                </div>
            </header>
            <div className="wrap body">
                {error && (
                    <p role="alert">
                        {t(
                            'Could not read the file or local storage. Check the report version, approvals and matching run.',
                            'Soubor nebo úložiště nelze načíst. Ověřte verzi, oprávnění a správný běh.',
                        )}
                    </p>
                )}
                {busy && <p>{t('Scoring cases…', 'Vyhodnocování…')}</p>}
                {batch ? (
                    <section className="intro">
                        <h1>{tabs[2]}</h1>
                        <p>
                            {tasks.length - remaining.length} / {tasks.length} {t('submitted', 'odevzdáno')}
                        </p>
                        {remaining.length > 0 && (
                            <button className="solid" onClick={() => begin(remaining[0])}>
                                {t('Next anonymous case', 'Další anonymní případ')}
                            </button>
                        )}
                        <button
                            onClick={() =>
                                download('reviews', {
                                    version: 2,
                                    batch,
                                    submissions: tasks.map((q) => results[key(q.hash)]).filter(Boolean),
                                })
                            }
                        >
                            {t('Export submissions', 'Exportovat hodnocení')}
                        </button>
                    </section>
                ) : !run ? (
                    <section className="intro">
                        <FlaskConical size={38} />
                        <div className="eyebrow">{t('Private workspace', 'Soukromý prostor')}</div>
                        <h1>{t('Can this plan be fixed in five minutes?', 'Lze tento plán opravit za pět minut?')}</h1>
                        <p>
                            {t(
                                'Load a benchmark report or an anonymous review package. Files stay in this browser.',
                                'Otevřete výsledky testů nebo anonymní balíček pro kontrolu. Soubory zůstávají v prohlížeči.',
                            )}
                        </p>
                        <button className="solid" onClick={() => file.current?.click()}>
                            {t('Choose JSON file', 'Vybrat soubor JSON')}
                        </button>
                        <button
                            onClick={async () => {
                                wait(true);
                                try {
                                    await read(await (await fetch('/demo.json')).json());
                                    fail(false);
                                } catch {
                                    fail(true);
                                } finally {
                                    wait(false);
                                }
                            }}
                        >
                            {t('Explore offline demo', 'Otevřít ukázku offline')}
                        </button>
                    </section>
                ) : selected ? (
                    <Inspect s={selected} t={t} result={reviews[selected.hash]} back={() => select(undefined)} />
                ) : (
                    <>
                        <div className="between">
                            <div>
                                <div className="eyebrow">
                                    {t('Paid beta readiness', 'Připravenost na placenou betu')}
                                </div>
                                <h1>{verdict}</h1>
                            </div>
                            <select
                                aria-label={t('Run and model', 'Běh a model')}
                                value={index}
                                onChange={(e) => {
                                    pick(+e.target.value);
                                    setFilter(['', '', '', '']);
                                }}
                            >
                                {runs.map((r, i) => (
                                    <option value={i} key={i}>
                                        {runName(r)}
                                    </option>
                                ))}
                            </select>
                        </div>
                        {run.mode === 'simulated' && (
                            <div className="notice">
                                {t(
                                    'Simulated recognition · These scores test the pipeline. Provider accuracy, latency and cost remain unknown.',
                                    'Simulované rozpoznávání · Výsledky ověřují zpracování. Přesnost, doba a cena služby zatím nejsou známy.',
                                )}
                            </div>
                        )}
                        {run.stopped && (
                            <div className="notice">
                                {t('Budget limit reached · Partial run', 'Rozpočtový limit · Neúplný běh')}
                            </div>
                        )}
                        <nav>
                            {tabs.map((name, i) => (
                                <button className={tab === i ? 'current' : ''} key={i} onClick={() => page(i)}>
                                    {name}
                                </button>
                            ))}
                        </nav>
                        {tab < 3 && (
                            <div className="tools filters">
                                {[
                                    ['development', 'held-out', 'difficult', 'real'],
                                    ['Apartment', 'Shop'],
                                    ['pdf', 'scan'],
                                    ['pass', 'fail'],
                                ].map((options, i) => (
                                    <select
                                        key={i}
                                        aria-label={tabs[i] + ' filter'}
                                        value={filter[i]}
                                        onChange={(e) => setFilter(filter.with(i, e.target.value))}
                                    >
                                        <option value="">
                                            {
                                                [
                                                    t('All groups', 'Všechny sady'),
                                                    t('All spaces', 'Všechny prostory'),
                                                    t('All formats', 'Všechny formáty'),
                                                    t('All outcomes', 'Všechny výsledky'),
                                                ][i]
                                            }
                                        </option>
                                        {options.map((x) => (
                                            <option key={x} value={x}>
                                                {names[x]}
                                            </option>
                                        ))}
                                    </select>
                                ))}
                                <small>
                                    {filtered.length} / {rows.length}
                                </small>
                            </div>
                        )}
                        {tab < 3 && !filtered.length ? (
                            <p>{t('No matching cases', 'Žádné odpovídající případy')}</p>
                        ) : tab === 3 ? (
                            <Pricing v={prices} set={set} rows={rows} t={t} />
                        ) : tab === 0 ? (
                            <>
                                <div className="stats">
                                    {[
                                        [t('Architecture pass', 'Úspěšnost dispozice'), pct(stats.usable)],
                                        [
                                            t('Length error · initial → calibrated', 'Chyba délky · před → po'),
                                            pct(stats.initial) + ' → ' + pct(stats.calibrated),
                                        ],
                                        [t('Median duration', 'Medián trvání'), duration(stats.seconds)],
                                        [
                                            t('Provider cost / preview', 'Cena služby za náhled'),
                                            cost.requests && cost.perPreview !== null ? currency(cost.perPreview) : '—',
                                        ],
                                    ].map(([label, n]) => (
                                        <article key={label}>
                                            <small>{label}</small>
                                            <strong>{n}</strong>
                                        </article>
                                    ))}
                                </div>
                                <div className="dual">
                                    <section className="paper">
                                        <h2>{t('Quality targets', 'Cíle kvality')}</h2>
                                        {overview.map(([label, n, target]) => (
                                            <div className="track" key={label}>
                                                <div className="between">
                                                    <span>{label}</span>
                                                    <b>
                                                        {n === null ? '—' : pct(n)}{' '}
                                                        {target && <small>/ {pct(target)}</small>}
                                                    </b>
                                                </div>
                                                <div>
                                                    <i
                                                        style={{
                                                            width: pct(n ?? 0),
                                                            background:
                                                                target && n !== null && n < target
                                                                    ? '#bd632a'
                                                                    : '#147761',
                                                        }}
                                                    />
                                                </div>
                                            </div>
                                        ))}
                                    </section>
                                    <div>
                                        <section className="paper">
                                            <h2>{t('Evidence checklist', 'Podklady')}</h2>
                                            <p className="between">
                                                {t('Live held-out plans', 'Živé ověřovací plány')}
                                                <b>
                                                    {run.mode === 'live'
                                                        ? rows.filter((s) => s.group === 'held-out').length
                                                        : 0}{' '}
                                                    / 10
                                                </b>
                                            </p>
                                            <p className="between">
                                                {t('Real plans reviewed', 'Ověřené skutečné plány')}
                                                <b>
                                                    {
                                                        rows.filter((s) => s.group === 'real' && reviews[s.hash]?.blind)
                                                            .length
                                                    }{' '}
                                                    / 10
                                                </b>
                                            </p>
                                            <p>
                                                {t(
                                                    'Commercial approval requires willingness-to-pay research.',
                                                    'Obchodní schválení vyžaduje průzkum ochoty platit.',
                                                )}
                                            </p>
                                        </section>
                                        <section className="paper">
                                            <h2>{t('Review priorities', 'Priority kontroly')}</h2>
                                            {recommendationsList.length
                                                ? recommendationsList.map(([k, n]) => (
                                                      <p className="between" key={k}>
                                                          {k}
                                                          <b>{n}</b>
                                                      </p>
                                                  ))
                                                : '—'}
                                            <button onClick={() => page(1)}>
                                                {t('Inspect cases', 'Prozkoumat případy')}
                                                <ChevronRight size={16} />
                                            </button>
                                        </section>
                                    </div>
                                </div>
                                <section className="paper">
                                    <h2>{t('Request accounting', 'Přehled požadavků')}</h2>
                                    <p>
                                        {cost.requests} {t('calls', 'volání')} · {cost.tokens} {t('tokens', 'tokenů')} ·{' '}
                                        {cost.failed} {t('failed or unconfirmed', 'chyb nebo nepotvrzených')} ·{' '}
                                        {pct(cost.retry / 100)} {t('retries', 'opakování')} · {currency(cost.cost)}{' '}
                                        {t('spent or held', 'utraceno nebo rezervováno')}
                                    </p>
                                </section>
                                <section className="paper">
                                    <h2>{t('Compare runs', 'Porovnat běhy')}</h2>
                                    <p>
                                        {t(
                                            'Open additional report files to compare models.',
                                            'Pro porovnání modelů otevřete další zprávy.',
                                        )}
                                    </p>
                                    {runs.map((r) => (
                                        <p className="between" key={scope(r)}>
                                            {runName(r)}
                                            <strong>
                                                {pct(summary(r.cases).usable)} · {duration(summary(r.cases).seconds)} ·{' '}
                                                {currency(r.spent)}
                                            </strong>
                                        </p>
                                    ))}
                                </section>
                            </>
                        ) : tab === 1 ? (
                            <section className="paper tableScroll">
                                <table>
                                    <thead>
                                        <tr>
                                            {[
                                                t('Case', 'Případ'),
                                                t('Space', 'Prostor'),
                                                t('Rooms', 'Místnosti'),
                                                t('Entrance', 'Vstup'),
                                                t('Walls', 'Stěny'),
                                                t('Openings', 'Otvory'),
                                                t('Outcome', 'Výsledek'),
                                            ].map((k) => (
                                                <th key={k}>{k}</th>
                                            ))}
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {filtered.map((s) => (
                                            <tr key={s.hash} onClick={() => select(s)}>
                                                <td>
                                                    <button onClick={() => select(s)}>
                                                        #{s.id} · {names[s.format]}
                                                    </button>
                                                </td>
                                                <td>{names[s.purpose]}</td>
                                                <td>
                                                    {s.metrics.matchedRooms}/{s.polygons.length}
                                                </td>
                                                <td>{s.metrics.entrances ? '✓' : '×'}</td>
                                                <td>{pct(s.metrics.wallF1)}</td>
                                                <td>{pct(s.metrics.openingF1)}</td>
                                                <td>{names[s.metrics.usable ? 'pass' : 'fail']}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </section>
                        ) : (
                            <section className="paper">
                                <h2>{t('Anonymous editing sessions', 'Anonymní úpravy')}</h2>
                                <p>
                                    {t(
                                        'For a blind test, export the randomized package and have a reviewer open it in a fresh local workspace. Import their submissions here.',
                                        'Pro slepý test exportujte náhodně seřazený balíček. Hodnotitel jej otevře v novém místním okně. Zde načtěte jeho výsledky.',
                                    )}
                                </p>
                                <div className="tools">
                                    <button
                                        className="solid"
                                        onClick={async () =>
                                            download('blind-review', {
                                                version: 2,
                                                batch: await batchID(run),
                                                tasks: shuffled(filtered.map(anonymous)),
                                            })
                                        }
                                    >
                                        {t('Export blind package', 'Exportovat anonymní balíček')}
                                    </button>
                                    <button
                                        disabled={filtered.every((s) => reviews[s.hash] || s.group === 'real')}
                                        onClick={() =>
                                            begin(
                                                anonymous(
                                                    shuffled(
                                                        filtered.filter((s) => !reviews[s.hash] && s.group !== 'real'),
                                                    )[0],
                                                ),
                                            )
                                        }
                                    >
                                        {t('Practice locally', 'Vyzkoušet lokálně')}
                                    </button>
                                    <button
                                        onClick={async () => {
                                            if (
                                                confirm(
                                                    t(
                                                        'Delete saved reviews for this run?',
                                                        'Smazat uložené kontroly tohoto běhu?',
                                                    ),
                                                )
                                            ) {
                                                await Promise.all(rows.map((s) => clearSession(key(s.hash))));
                                                record((old) =>
                                                    Object.fromEntries(
                                                        Object.entries(old).filter(
                                                            ([id]) => !id.startsWith(active + ':'),
                                                        ),
                                                    ),
                                                );
                                            }
                                        }}
                                    >
                                        {t('Clear local reviews', 'Vymazat místní kontroly')}
                                    </button>
                                </div>
                                <p>
                                    {submitted.length} / {rows.length} · {t('Median time', 'Medián času')}{' '}
                                    {duration(median(submitted.map((r) => r.elapsed)))}
                                </p>
                                {submitted.map((r) => (
                                    <p className="between" key={r.hash}>
                                        {duration(r.elapsed)} · {duration(r.calibration)}{' '}
                                        {t('calibration', 'kalibrace')} · {r.changes} {t('changes', 'změn')} ·{' '}
                                        {r.removed} {t('removed', 'odebráno')}
                                        <b>{r.outcome === 'minor' && r.elapsed <= 300 ? names.pass : names.fail}</b>
                                    </p>
                                ))}
                            </section>
                        )}
                    </>
                )}
            </div>
        </main>
    );
}
createRoot(document.getElementById('root')!).render(<App />);
