import { type Report, normalized, openingAt } from './score';
import { type Prices, type Reviews, type T, summary, price, observed, recommendations, jpeg } from './analysis';
import { rates, currency } from './Pricing';
import { pct } from './Inspect';
export function Print({
    run,
    t,
    reviews,
    prices,
    verdict,
    names,
}: {
    run: Report;
    t: T;
    reviews: Reviews;
    prices: Prices;
    verdict: string;
    names: Record<string, string>;
}) {
    const rows = run.cases,
        c = observed(rows),
        reviewed = Object.values(reviews);
    const examples = [rows.find((s) => s.metrics.usable), rows.find((s) => !s.metrics.usable)];
    return (
        <div className="printReport">
            <section>
                <div className="eyebrow">
                    Planner · {t('AI evaluation', 'Hodnocení AI')} · {run.model} · {run.created.slice(0, 10)}
                </div>
                <h1>{verdict}</h1>
                <p>
                    {run.mode === 'simulated'
                        ? t(
                              'Offline simulation with synthetic drawings. These results do not measure model performance.',
                              'Offline simulace se syntetickými výkresy. Výsledky neměří výkon modelu.',
                          )
                        : t('Live requests', 'Živé požadavky')}{' '}
                    · {t('Commercial approval pending', 'Obchodní schválení čeká')}
                </p>
                <table>
                    <thead>
                        <tr>
                            {[
                                t('Group', 'Sada'),
                                'N',
                                t('Pass', 'Úspěch'),
                                t('Rooms', 'Místnosti'),
                                t('Entry', 'Vchod'),
                                t('Walls', 'Stěny'),
                                t('Openings', 'Otvory'),
                                t('Overlap', 'Překryv'),
                                t('Time', 'Čas'),
                            ].map((v) => (
                                <th key={v}>{v}</th>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                        {['development', 'held-out', 'real', 'difficult', 'Apartment', 'Shop', 'pdf', 'scan'].map(
                            (k) => {
                                const s = summary(rows.filter((r) => [r.group, r.format, r.purpose].includes(k)));
                                return (
                                    <tr key={k}>
                                        <td>{names[k]}</td>
                                        <td>{s.n}</td>
                                        {[s.usable, s.rooms, s.entrances, s.wall, s.opening, s.footprint].map(
                                            (n, i) => (
                                                <td key={i}>{s.n ? pct(n) : '—'}</td>
                                            ),
                                        )}
                                        <td>{s.n ? s.seconds.toFixed(1) + ' s' : '—'}</td>
                                    </tr>
                                );
                            },
                        )}
                    </tbody>
                </table>
                <h2>{t('Original and recognition overlay', 'Originál a překryv rozpoznání')}</h2>
                <div className="examples">
                    {examples.map((s, i) => {
                        if (!s) return null;
                        const { p } = normalized(s),
                            r = s.truth.reference!;
                        return (
                            <div key={s.hash}>
                                <strong>
                                    #{s.id} · {names[i ? 'fail' : 'pass']}
                                </strong>
                                <div style={{ position: 'relative' }}>
                                    <img alt="" src={jpeg(s)} style={{ display: 'block', width: '100%' }} />
                                    <svg
                                        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
                                        viewBox={`0 0 ${r.width} ${r.height}`}
                                        preserveAspectRatio="none"
                                    >
                                        {p.walls.map((w) => (
                                            <line
                                                key={w.id}
                                                x1={w.a.x}
                                                y1={w.a.y}
                                                x2={w.b.x}
                                                y2={w.b.y}
                                                strokeWidth={0.08}
                                                stroke={s.metrics.extra.includes(w.id) ? '#923ca0' : '#008968'}
                                            />
                                        ))}
                                        {s.truth.openings.map((o) => {
                                            const { center } = openingAt(s.truth, o);
                                            return (
                                                <circle
                                                    key={o.id}
                                                    cx={center.x}
                                                    cy={center.y}
                                                    r={0.25}
                                                    strokeWidth={0.12}
                                                    fill="white"
                                                    stroke={
                                                        s.metrics.missingOpenings.includes(o.id) ? '#e14830' : '#008968'
                                                    }
                                                />
                                            );
                                        })}
                                    </svg>
                                </div>
                            </div>
                        );
                    })}
                </div>
                <p>
                    {t(
                        'Red circles indicate missing openings. Green lines show detected walls.',
                        'Červené kruhy označují chybějící otvory. Zelené čáry značí rozpoznané stěny.',
                    )}
                </p>
            </section>
            <section>
                <div className="eyebrow">{t('Operational evidence', 'Provozní údaje')}</div>
                <h2>{t('Performance and corrections', 'Výkon a opravy')}</h2>
                <p>
                    {c.requests} {t('calls', 'volání')} · {c.tokens} {t('tokens', 'tokenů')} · {pct(c.retry / 100)}{' '}
                    {t('retries', 'opakování')} · {currency(c.cost)} {t('spent or held', 'utraceno nebo rezervováno')}
                </p>
                <p>
                    {t('Length error before and after calibration', 'Chyba délky před kalibrací a po ní')} ·{' '}
                    {pct(summary(rows).initial)} → {pct(summary(rows).calibrated)}
                </p>
                <p>
                    {t('Editing times in seconds', 'Časy úprav v sekundách')} ·{' '}
                    {reviewed.length
                        ? reviewed
                              .map((r) => Math.round(r.elapsed))
                              .sort((a, b) => a - b)
                              .join(', ')
                        : t('No completed reviews', 'Žádná dokončená hodnocení')}
                </p>
                <h2>{t('Priorities', 'Priority')}</h2>
                {recommendations(rows, t).map(([v, n]) => (
                    <p key={v}>
                        {v} · {n}
                    </p>
                ))}
                <h2>{t('Scenario · 75% gross margin', 'Scénář · hrubá marže 75 %')}</h2>
                <p>
                    {t(
                        'Illustrative pre-tax prices per credit. Verify all inputs before setting prices.',
                        'Ilustrační ceny za kredit bez daně. Před stanovením ceny ověřte vstupy.',
                    )}
                </p>
                <table>
                    <thead>
                        <tr>
                            <th>{t('Accepted', 'Přijato')}</th>
                            <th>{t('Cost per accepted plan', 'Náklad na přijatý plán')}</th>
                            <th>1×</th>
                            <th>5×</th>
                        </tr>
                    </thead>
                    <tbody>
                        {rates.map((n) => (
                            <tr key={n}>
                                <td>{n}%</td>
                                <td>{currency(price(prices, n, 1)?.cost ?? 0)}</td>
                                {[1, 5].map((q) => {
                                    const p = price(prices, n, q);
                                    return <td key={q}>{p ? p.czk.toFixed(2) + ' Kč · €' + p.eur.toFixed(2) : '—'}</td>;
                                })}
                            </tr>
                        ))}
                    </tbody>
                </table>
                <p>
                    {prices.date} · 1 USD = {prices.czk} CZK · {prices.eur} EUR
                </p>
                <p>
                    {t('Recognition, furnishing, hosting, storage', 'Rozpoznání, vybavení, provoz, úložiště')} ·{' '}
                    {[prices.architecture, prices.furniture, prices.hosting, prices.storage].map(currency).join(' · ')}
                </p>
                <p>
                    {t('Completion, retries, furnishing', 'Dokončení, opakování, vybavení')} · {prices.completion}% ·{' '}
                    {prices.retry}% · {prices.furnish}%
                </p>
                <p>
                    {t('Payment fees', 'Poplatky za platbu')} · {prices.fee}% + {currency(prices.fixed)}
                </p>
            </section>
        </div>
    );
}
