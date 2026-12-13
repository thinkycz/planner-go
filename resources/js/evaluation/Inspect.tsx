import { useEffect, useRef, useState } from 'react';
import { normalized, openingAt, type Sample } from './score';
import { jpeg, type T, type Entry } from './analysis';
import View from '../planner/View';
import { usePlan, type Plan } from '../planner/model';
import { currency } from './Pricing';
import { title } from '../planner/review';

function Scene({ plan, t }: { plan: Plan; t: T }) {
    const capture = useRef<((size: number) => Promise<Blob>) | null>(null);
    const [ready, set] = useState(false);
    useEffect(() => {
        usePlan.getState().load(plan);
        set(true);
    }, [plan]);
    return (
        <div className="planner">
            <div className="stage">
                {ready && <View mode="3D" objects reset={0} readonly capture={capture} t={t} />}
            </div>
        </div>
    );
}
export function Inspect({ s, t, result, back }: { s: Sample; t: T; result?: Entry; back: () => void }) {
    const [zoom, set] = useState(1),
        [opacity, fade] = useState(0.22),
        [three, view] = useState(false);
    const panes = useRef<(HTMLDivElement | null)[]>([]),
        drag = useRef([0, 0]);
    const { p } = normalized(s),
        m = s.metrics,
        r = s.truth.reference!;
    const segment = (plan: Plan, ids: string[], ops: string[], color: string, matched = false) => (
        <g fill="none" stroke={color}>
            {plan.walls
                .filter((w) => ids.includes(w.id) !== matched)
                .map((w) => (
                    <line
                        key={w.id}
                        x1={w.a.x}
                        y1={w.a.y}
                        x2={w.b.x}
                        y2={w.b.y}
                        strokeWidth={Math.max(w.width, 0.07)}
                    />
                ))}
            {plan.openings
                .filter((o) => ops.includes(o.id) !== matched)
                .map((o) => {
                    const { center } = openingAt(plan, o);
                    return <circle key={o.id} cx={center.x} cy={center.y} r={0.18} fill="white" strokeWidth={0.095} />;
                })}
        </g>
    );
    return (
        <>
            <div className="between">
                <button onClick={back}>← {t('Cases', 'Případy')}</button>
                <strong>
                    #{s.id} · {s.purpose === 'Shop' ? t('Shop', 'Prodejna') : t('Apartment', 'Byt')}
                </strong>
                <button disabled={!s.draft} onClick={() => view(!three)}>
                    {three ? t('Compare', 'Porovnat') : '3D'}
                </button>
            </div>
            <section className="paper">
                {three && s.draft ? (
                    <Scene plan={s.draft} t={t} />
                ) : (
                    <>
                        <div className="tools">
                            <span style={{ color: '#11725a' }}>● {t('Matched', 'Shoda')}</span>
                            <span style={{ color: '#bd3929' }}>● {t('Missing', 'Chybí')}</span>
                            <span style={{ color: '#7847ae' }}>● {t('Extra', 'Navíc')}</span>
                            <label>
                                {t('Overlay', 'Překrytí')}
                                <input
                                    type="range"
                                    min={0}
                                    max={1}
                                    step=".01"
                                    value={opacity}
                                    onChange={(e) => fade(+e.target.value)}
                                />
                            </label>
                            <button onClick={() => set(Math.max(1, zoom - 0.5))}>−</button>
                            {zoom * 100}%<button onClick={() => set(Math.min(6, zoom + 0.5))}>+</button>
                        </div>
                        <div className="dual">
                            {[0, 1].map((i) => (
                                <div key={i}>
                                    <h3>
                                        {i
                                            ? t('Calibrated result', 'Výsledek po kalibraci')
                                            : t('Original crop', 'Původní výřez')}
                                    </h3>
                                    <div
                                        className="pan"
                                        ref={(el) => {
                                            panes.current[i] = el;
                                        }}
                                        onScroll={(e) =>
                                            panes.current[1 - i]?.scrollTo(
                                                e.currentTarget.scrollLeft,
                                                e.currentTarget.scrollTop,
                                            )
                                        }
                                        onPointerDown={(e) => {
                                            e.currentTarget.setPointerCapture(e.pointerId);
                                            drag.current = [
                                                e.clientX + e.currentTarget.scrollLeft,
                                                e.clientY + e.currentTarget.scrollTop,
                                            ];
                                        }}
                                        onPointerMove={(e) => {
                                            if (e.currentTarget.hasPointerCapture(e.pointerId))
                                                e.currentTarget.scrollTo(
                                                    drag.current[0] - e.clientX,
                                                    drag.current[1] - e.clientY,
                                                );
                                        }}
                                    >
                                        <div
                                            style={{
                                                position: 'relative',
                                                width: zoom * 100 + '%',
                                                maxWidth:
                                                    'calc(var(--pane-height) * ' + (zoom * r.width) / r.height + ')',
                                                margin: '0 auto',
                                            }}
                                        >
                                            <img
                                                draggable={false}
                                                src={jpeg(s)}
                                                alt={t('Floor plan', 'Půdorys')}
                                                style={{ width: '100%', display: 'block', opacity: i ? opacity : 1 }}
                                            />
                                            {!!i && (
                                                <svg
                                                    style={{
                                                        position: 'absolute',
                                                        inset: 0,
                                                        width: '100%',
                                                        height: '100%',
                                                    }}
                                                    viewBox={`0 0 ${r.width} ${r.height}`}
                                                    preserveAspectRatio="none"
                                                >
                                                    {segment(p, m.extra, m.extraOpenings, '#11725a', true)}
                                                    {segment(s.truth, m.missing, m.missingOpenings, '#e24835')}
                                                    {segment(p, m.extra, m.extraOpenings, '#8147b5')}
                                                    {p.items.map((o) => (
                                                        <rect
                                                            key={o.id}
                                                            x={o.x - o.width / 2}
                                                            y={o.y - o.depth / 2}
                                                            width={o.width}
                                                            height={o.depth}
                                                            fill="#e1c49b"
                                                            transform={`rotate(${o.angle} ${o.x} ${o.y})`}
                                                        />
                                                    ))}
                                                </svg>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </>
                )}
            </section>
            <div className="dual">
                <section className="paper">
                    <h2>{t('Geometry', 'Geometrie')}</h2>
                    {[
                        [t('Matched rooms', 'Shodné místnosti'), m.matchedRooms + '/' + s.polygons.length],
                        [t('Room connections', 'Propojení místností'), m.adjacency ? '✓' : '×'],
                        [t('Main entrances', 'Hlavní vchody'), m.entrances ? '✓' : '×'],
                        [t('Footprint overlap', 'Překryv plochy'), pct(m.footprint)],
                        [t('Initial length error', 'Počáteční chyba délek'), pct(m.initialError)],
                        [t('Calibrated error', 'Chyba po kalibraci'), pct(m.dimensionError)],
                        [t('Loose endpoints', 'Volné konce'), m.loose],
                    ].map(([k, v]) => (
                        <p className="between" key={k}>
                            {k}
                            <b>{v}</b>
                        </p>
                    ))}
                    <h3>
                        {t('Checks and repairs', 'Kontroly a opravy')} · {m.repairs}
                    </h3>
                    {p.diagnostics?.map((q, i) => (
                        <small key={i}>
                            {q.id} ·{' '}
                            {t(
                                q.kind,
                                (
                                    {
                                        split: 'rozděleno',
                                        adjusted: 'upraveno',
                                        snapped: 'spojeno',
                                        duplicate: 'duplicita',
                                        omitted: 'vynecháno',
                                        loose: 'volný konec',
                                        uncertain: 'nejisté',
                                        unfurnished: 'bez vybavení',
                                    } as Record<string, string>
                                )[q.kind] ?? q.kind,
                            )}{' '}
                            · {q.x.toFixed(2)}, {q.y.toFixed(2)} m<br />
                        </small>
                    ))}
                </section>
                <section className="paper">
                    <h2>{t('Requests', 'Požadavky')}</h2>
                    {!s.requests.length && <p>{t('No paid requests', 'Bez placených požadavků')}</p>}
                    {s.requests.map((q, i) => (
                        <p key={i}>
                            <b>
                                {q.stage === 'architecture'
                                    ? t('Architecture', 'Architektura')
                                    : t('Furniture', 'Vybavení')}{' '}
                                #{q.attempt} · {q.status === 'ok' ? '✓' : q.status === 'unknown' ? '?' : '×'}
                            </b>
                            <br />
                            {q.model} · {q.input} → {q.output} · {q.seconds.toFixed(1)} s · {currency(q.usd)}
                        </p>
                    ))}
                    <h3>{t('Furniture checks', 'Kontrola vybavení')}</h3>
                    {s.furnish
                        ? m.furnished
                            ? '✓'
                            : m.layout.map((k) => title(k, t)).join(', ') || t('No items', 'Žádné položky')
                        : '—'}
                    {result && (
                        <>
                            <h3>{t('Review', 'Kontrola')}</h3>
                            <p>
                                {result.elapsed.toFixed(1)} s · {result.changes} {t('changes', 'změn')} ·{' '}
                                {result.removed} {t('items removed', 'odebraných položek')}
                            </p>
                            <p>{result.note}</p>
                        </>
                    )}
                </section>
            </div>
        </>
    );
}
export const pct = (n: number) => (n * 100).toFixed(1) + '%';
