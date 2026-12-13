import { useEffect, useMemo, useRef, useState } from 'react';
import { X, AlertTriangle, ArrowRight, Eye, EyeOff, Trash2 } from 'lucide-react';
import { catalog, rooms, usePlan, type Item, type Plan, type ClearanceGuide, type Point } from './model';
import {
    arrange,
    locked,
    patternConflicts,
    repeat,
    rotate,
    selectedItems,
    translate,
    unitsOf,
    wallGap,
    type Alignment,
} from './arrange';
import { settings, severity, title, type Widths, type Issue, type Problem } from './review';
import { format, meters } from './precision';
import { axis, plus, rad } from './footprint';
import type { Selection, Translate } from './Drawing';
export type Ghost = { items: Item[]; bad: Set<string>; width: number; depth: number };
export function useLayout(p: Plan, active: boolean) {
    const [pane, open] = useState(''),
        [ghost, preview] = useState<Ghost>(),
        [issues, list] = useState<Issue[]>([]),
        [widths, measure] = useState<Widths>({}),
        [error, fail] = useState(false),
        [selected, highlight] = useState<Issue>();
    const worker = useRef<Worker | null>(null),
        seq = useRef(0);
    useEffect(() => {
        if (!active) {
            measure({});
            open('');
            list([]);
            highlight(undefined);
            return;
        }
        const w = new Worker(new URL('./review.worker.ts', import.meta.url), { type: 'module' });
        worker.current = w;
        w.onmessage = ({ data }: { data: { issues?: Issue[]; widths?: Widths; seq: number; error?: boolean } }) => {
            if (data.seq !== seq.current) return;
            fail(!!data.error);
            list(data.issues ?? []);
            measure(data.widths ?? {});
            highlight((old) => data.issues?.find((i) => i.key === old?.key));
        };
        w.onerror = () => fail(true);
        return () => {
            w.terminate();
            worker.current = null;
        };
    }, [active]);
    useEffect(() => {
        if (!active) return;
        const n = ++seq.current;
        const handle = setTimeout(
            () => worker.current?.postMessage({ seq: n, plan: { ...p, reference: undefined } }),
            70,
        );
        return () => clearTimeout(handle);
    }, [active, p]);
    const hidden = new Set(settings(p).dismissed ?? []);
    return {
        pane,
        open,
        ghost,
        preview,
        widths,
        issues,
        error,
        selected,
        highlight,
        count: issues.filter((i) => !hidden.has(i.key)).length,
    };
}
export type Layout = ReturnType<typeof useLayout>;
function Distance({
    label,
    value,
    unit,
    change,
    min = -2000,
    max = 2000,
}: {
    label: string;
    value: number;
    unit?: string;
    change: (n: number) => void;
    min?: number;
    max?: number;
}) {
    return (
        <label>
            {label}
            <input
                type="text"
                key={label + value + unit}
                defaultValue={format(value, unit)}
                onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                        e.preventDefault();
                        e.currentTarget.blur();
                    }
                }}
                onBlur={(e) => {
                    const v = meters(e.target.value, unit);
                    e.target.value = e.target.defaultValue;
                    if (v >= min && v <= max && Math.abs(v - value) > 1e-6) change(v);
                }}
            />
        </label>
    );
}
export function Position({ t, sel }: Pick<Selection, 't' | 'sel'>) {
    const { plan: p, edit } = usePlan(),
        items = selectedItems(p, sel),
        item = items.find((i) => i.id === sel[0]);
    const [wall, choose] = useState('');
    const nearest = useMemo(() => {
        if (!items.length) return;
        let best = Infinity,
            result;
        for (const a of p.walls) {
            const distance = Math.abs(wallGap(items, a).gap);
            if (distance < best) {
                result = a;
                best = distance;
            }
        }
        return result;
    }, [p, sel]);
    if (!item || locked(items)) return null;
    const w = p.walls.find((a) => a.id === wall) ?? nearest;
    const gap = w && wallGap(items, w);
    return (
        <details className="position">
            <summary>{t('Position & rotation', 'Poloha a otočení')}</summary>
            {(['x', 'y'] as const).map((k) => (
                <Distance
                    key={k}
                    label={k.toUpperCase()}
                    value={item[k]}
                    unit={p.unit}
                    change={(n) => edit((d) => translate(selectedItems(d, sel), { x: 0, y: 0, [k]: n - item[k] }))}
                />
            ))}
            <div className="row">
                {[15, 45, 90].map((n) => (
                    <button key={n} onClick={() => edit((d) => rotate(selectedItems(d, sel), n))}>
                        +{n}°
                    </button>
                ))}
            </div>
            {w && gap && (
                <>
                    <select
                        aria-label={t('Reference wall', 'Referenční stěna')}
                        value={w.id}
                        onChange={(e) => choose(e.target.value)}
                    >
                        {p.walls.map((a, j) => (
                            <option key={a.id} value={a.id}>
                                {t('Wall', 'Stěna')} {j + 1} · {format(a.a.x, p.unit)}, {format(a.a.y, p.unit)}
                            </option>
                        ))}
                    </select>
                    <Distance
                        label={t('Wall gap', 'Odstup')}
                        unit={p.unit}
                        min={0}
                        value={gap.gap}
                        change={(n) =>
                            edit((d) => translate(selectedItems(d, sel), plus({ x: 0, y: 0 }, gap.vector, n - gap.gap)))
                        }
                    />
                </>
            )}
        </details>
    );
}
export function GuideProperties({
    guide,
    t,
    close,
    erase,
}: {
    guide: ClearanceGuide;
    t: Translate;
    close: () => void;
    erase: () => void;
}) {
    const { plan, edit } = usePlan();
    const change = (patch: Partial<ClearanceGuide>) =>
        edit((p) =>
            Object.assign(
                p.clearanceGuides!.find((g) => g.id === guide.id)!,
                patch,
            ),
        );
    return (
        <aside className="inspect strip">
            <div className="row">
                <strong>{t('Clearance', 'Průchodnost')}</strong>
                <button onClick={close}>
                    <X />
                </button>
            </div>
            <input
                aria-label={t('Guide name', 'Název trasy')}
                maxLength={70}
                value={guide.name}
                onChange={(e) => change({ name: e.target.value })}
            />
            <Distance
                label={t('Target width', 'Cílová šířka')}
                unit={plan.unit}
                value={guide.width}
                min={0.05}
                max={100}
                change={(width) => change({ width })}
            />
            <small>{t('Drag the round handles to move vertices.', 'Přetáhněte kruhové body trasy.')}</small>
            <button onClick={() => change({ visible: !guide.visible })}>
                {guide.visible ? <EyeOff /> : <Eye />}
                {guide.visible ? t('Hide guide', 'Skrýt trasu') : t('Show guide', 'Zobrazit trasu')}
            </button>
            <button onClick={erase}>
                <Trash2 />
                {t('Delete', 'Smazat')}
            </button>
        </aside>
    );
}
function Repeat({ sel, select, t, layout }: Selection & { layout: Layout }) {
    const { plan: p, edit } = usePlan();
    const items = useMemo(() => selectedItems(p, sel), [p, sel]);
    const [grid, toggle] = useState(false),
        [cols, setCols] = useState(3),
        [rows, setRows] = useState(2),
        [angle, turn] = useState(String(items[0]?.angle ?? 0)),
        [along, gapX] = useState('0.50 m'),
        [across, gapY] = useState('0.90 m'),
        [reverse, flip] = useState(false);
    const ghost = useMemo(() => {
        const r = repeat(
            items,
            {
                cols,
                rows: grid ? rows : 1,
                angle: (angle.trim() ? Number(angle.replace(',', '.')) : NaN) + (reverse ? 180 : 0),
                along: meters(along, p.unit),
                across: grid ? meters(across, p.unit) : 0,
            },
            1000 - p.items.length,
        );
        if (!r) return;
        return { items: r.copies, bad: new Set(patternConflicts(p, r.copies)), width: r.width, depth: r.depth };
    }, [p, items, grid, cols, rows, angle, along, across, reverse]);
    const { preview, open } = layout;
    useEffect(() => {
        preview(ghost);
        return () => preview(undefined);
    }, [preview, ghost]);
    function apply() {
        if (!ghost) return;
        edit((d) => d.items.push(...ghost.items));
        select(ghost.items.map((i) => i.id));
        open('');
    }
    useEffect(() => {
        const enter = (e: KeyboardEvent) => {
            if (e.key === 'Enter' && !(e.target instanceof HTMLButtonElement)) {
                e.preventDefault();
                apply();
            }
        };
        window.addEventListener('keydown', enter);
        return () => window.removeEventListener('keydown', enter);
    });
    return (
        <>
            <div className="row">
                {[t('Row', 'Řada'), t('Grid', 'Mřížka')].map((s, i) => (
                    <button key={s} className={grid === !!i ? 'active' : ''} onClick={() => toggle(!!i)}>
                        {s}
                    </button>
                ))}
            </div>
            <label>
                {t('Columns', 'Sloupce')}
                <input type="number" min={1} max={1000} value={cols || ''} onChange={(e) => setCols(+e.target.value)} />
            </label>
            {grid && (
                <label>
                    {t('Rows', 'Řady')}
                    <input
                        type="number"
                        min={1}
                        max={1000}
                        value={rows || ''}
                        onChange={(e) => setRows(+e.target.value)}
                    />
                </label>
            )}
            <label>
                {t('Along gap', 'Rozestup')}
                <input type="text" value={along} onChange={(e) => gapX(e.target.value)} />
            </label>
            {grid && (
                <label>
                    {t('Row gap', 'Mezera řad')}
                    <input type="text" value={across} onChange={(e) => gapY(e.target.value)} />
                </label>
            )}
            <label>
                {t('Direction °', 'Směr °')}
                <input type="text" value={angle} onChange={(e) => turn(e.target.value)} />
            </label>
            <select
                aria-label={t('Follow wall', 'Podél stěny')}
                value=""
                onChange={(e) => {
                    const w = p.walls[+e.target.value];
                    if (w) {
                        const u = axis(w);
                        turn(String(Math.atan2(u.y, u.x) / rad));
                    }
                }}
            >
                <option value="">{t('Follow wall…', 'Podél stěny…')}</option>
                {p.walls.map((w, j) => (
                    <option value={j} key={w.id}>
                        {t('Wall', 'Stěna')} {j + 1}
                    </option>
                ))}
            </select>
            <label>
                {t('Reverse', 'Obrátit')}
                <input type="checkbox" checked={reverse} onChange={() => flip(!reverse)} />
            </label>
            {ghost ? (
                <>
                    <strong>
                        {items.length + ghost.items.length} {t('objects incl. original', 'objektů včetně původních')}
                    </strong>
                    <span>
                        {format(ghost.width, p.unit)} × {format(ghost.depth, p.unit)}
                    </span>
                    {!!ghost.bad.size && (
                        <p className="red">
                            {t('Obstructed copies', 'Kolize kopií')} · {ghost.bad.size}
                        </p>
                    )}
                </>
            ) : (
                <small>
                    {t(
                        'Check count, gaps and 1,000-object limit.',
                        'Zkontrolujte počet, odstupy a limit 1 000 objektů.',
                    )}
                </small>
            )}
            <button disabled={!ghost} className="primary" onClick={apply}>
                {t('Apply repeat', 'Vytvořit kopie')}
            </button>
        </>
    );
}
function Arrange({ t, sel }: Selection) {
    const { plan, edit } = usePlan(),
        [gap, set] = useState('0.50 m');
    const units = unitsOf(selectedItems(plan, sel)),
        value = meters(gap, plan.unit);
    function apply(k: 'x' | 'y', op: Alignment) {
        edit((d) => arrange(selectedItems(d, sel), k, op, value, sel[0]));
    }
    return (
        <>
            <small>
                {t(
                    'A locked object or the first selected object anchors alignment and spacing.',
                    'Zarovnání a odstup vychází ze zamčeného nebo prvního vybraného objektu.',
                )}
            </small>
            {(['x', 'y'] as const).map((k) => (
                <div key={k}>
                    <strong>{k === 'x' ? t('Horizontal', 'Vodorovně') : t('Vertical', 'Svisle')}</strong>
                    <div className="row">
                        {(['min', 'center', 'max'] as const).map((op, i) => (
                            <button key={op} onClick={() => apply(k, op)}>
                                {
                                    (k === 'x'
                                        ? [t('Left', 'Vlevo'), t('Center', 'Střed'), t('Right', 'Vpravo')]
                                        : [t('Top', 'Nahoře'), t('Middle', 'Střed'), t('Bottom', 'Dole')]
                                    )[i]
                                }
                            </button>
                        ))}
                    </div>
                    <button disabled={units.length < 3} onClick={() => apply(k, 'distribute')}>
                        {t('Distribute', 'Rozmístit')} {k.toUpperCase()}
                    </button>
                </div>
            ))}
            <label>
                {t('Clear gap', 'Rozestup')}
                <input type="text" value={gap} onChange={(e) => set(e.target.value)} />
            </label>
            <div className="row">
                {(['x', 'y'] as const).map((k) => (
                    <button
                        className="primary"
                        disabled={!Number.isFinite(value) || value < 0}
                        key={k}
                        onClick={() => apply(k, 'gap')}
                    >
                        {t('Set gap', 'Odstup')} {k.toUpperCase()}
                    </button>
                ))}
            </div>
        </>
    );
}
export function focusAt(points: Point[]) {
    window.dispatchEvent(new CustomEvent('focus-layout', { detail: points }));
}
function Review({ t, select, layout, draw }: Selection & { layout: Layout; draw: () => void }) {
    const { plan: p, edit } = usePlan(),
        prefs = settings(p);
    const [level, setLevel] = useState(''),
        [kind, setKind] = useState(''),
        [room, setRoom] = useState(''),
        [limit, more] = useState(60);
    const faces = useMemo(() => rooms(p.walls), [p.walls]);
    const update = (patch: Partial<typeof prefs>) =>
        edit((d) => {
            d.reviewSettings = { ...prefs, ...patch };
        });
    function pick(ids: string[]) {
        select(ids);
        layout.open('');
    }
    function entry(i: Issue) {
        const guide = p.clearanceGuides?.find((g) => g.id === i.ids[0]),
            item = p.items.find((a) => a.id === i.ids[0]);
        const secondary = p.items.find((a) => a.id === i.ids[1]);
        const name =
            (guide?.name ?? (item ? t(item.kind, catalog[item.kind][0]) : t('Door', 'Dveře'))) +
            (secondary ? ' · ' + t(secondary.kind, catalog[secondary.kind][0]) : '');
        const active = layout.selected?.key === i.key,
            off = prefs.dismissed?.includes(i.key);
        return (
            <div key={i.key} className={'problem ' + severity(i.kind) + (active ? ' focused' : '')}>
                <button
                    onClick={() => {
                        layout.highlight(i);
                        focusAt([i.at, ...i.shapes.flat()]);
                    }}
                >
                    <AlertTriangle />
                    <div>
                        {title(i.kind, t)}
                        <small>
                            {name} ·{' '}
                            {i.kind === 'narrow'
                                ? format(i.amount, p.unit) +
                                  ' / ' +
                                  format(i.target!, p.unit) +
                                  ' · ' +
                                  t('short by ', 'chybí ') +
                                  format(i.target! - i.amount, p.unit)
                                : i.amount
                                  ? format(i.amount, p.unit)
                                  : t('Check position', 'Zkontrolovat polohu')}
                        </small>
                    </div>
                </button>
                {active && (
                    <>
                        <button onClick={() => pick([i.ids[0]])}>
                            <ArrowRight />
                            {guide ? t('Edit guide', 'Upravit trasu') : t('Select', 'Vybrat')}
                        </button>
                        {p.items.some((a) => a.id === i.ids[1]) && (
                            <button onClick={() => pick([i.ids[1]])}>
                                {t('Select obstruction', 'Vybrat překážku')}
                            </button>
                        )}
                        {i.kind === 'overlap' && (
                            <button
                                onClick={() =>
                                    update({
                                        dismissed: off
                                            ? prefs.dismissed.filter((k) => k !== i.key)
                                            : [...(prefs.dismissed ?? []).slice(-999), i.key],
                                    })
                                }
                            >
                                {off
                                    ? t('Restore warning', 'Obnovit upozornění')
                                    : t('Dismiss pair', 'Ignorovat dvojici')}
                            </button>
                        )}
                    </>
                )}
            </div>
        );
    }
    const filtered = layout.issues.filter(
        (i) => (!kind || i.kind === kind) && (!level || severity(i.kind) === level) && (!room || i.room === room),
    );
    const visible = filtered.filter((i) => !prefs.dismissed?.includes(i.key)),
        hidden = filtered.filter((i) => prefs.dismissed?.includes(i.key));
    return (
        <>
            <select
                aria-label={t('Preset', 'Předvolba')}
                value={prefs.preset}
                onChange={(e) => {
                    const preset = e.target.value as typeof prefs.preset;
                    update({
                        preset,
                        defaultWidth: preset === 'home' ? 0.9 : preset === 'shop' ? 1.2 : prefs.defaultWidth,
                    });
                }}
            >
                <option value="home">{t('Home · 0.90 m', 'Byt · 0,90 m')}</option>
                <option value="shop">{t('Shop · 1.20 m', 'Obchod · 1,20 m')}</option>
                <option value="custom">{t('Custom', 'Vlastní')}</option>
            </select>
            <Distance
                label={t('New width', 'Nová šířka')}
                min={0.05}
                max={100}
                unit={p.unit}
                value={prefs.defaultWidth}
                change={(defaultWidth) => update({ defaultWidth, preset: 'custom' })}
            />
            <button className="primary" disabled={(p.clearanceGuides?.length ?? 0) >= 100} onClick={draw}>
                {t('Draw clearance', 'Nakreslit trasu')}
            </button>
            {p.clearanceGuides?.map((g) => (
                <button
                    key={g.id}
                    onClick={() => {
                        pick([g.id]);
                        focusAt(g.points);
                    }}
                >
                    {g.visible ? <Eye /> : <EyeOff />}
                    <div>
                        <span>
                            {g.name} · {format(g.width, p.unit)}
                        </span>
                        {layout.widths[g.id] && (
                            <small>
                                {t('Available', 'Volná šířka')} · {format(layout.widths[g.id].width, p.unit)}
                            </small>
                        )}
                    </div>
                </button>
            ))}
            <select aria-label={t('Severity', 'Závažnost')} value={level} onChange={(e) => setLevel(e.target.value)}>
                <option value="">{t('All severities', 'Všechny závažnosti')}</option>
                <option value="red">{t('Obstructions', 'Překážky')}</option>
                <option value="amber">{t('Review', 'Prověřit')}</option>
            </select>
            <select aria-label={t('Issue type', 'Typ problému')} value={kind} onChange={(e) => setKind(e.target.value)}>
                <option value="">{t('All issues', 'Všechny problémy')}</option>
                {(['overlap', 'wall', 'doorway', 'swing', 'outside', 'narrow'] as Problem[]).map((k) => (
                    <option key={k} value={k}>
                        {title(k, t)}
                    </option>
                ))}
            </select>
            <select
                aria-label={t('Room filter', 'Filtr místností')}
                value={room}
                onChange={(e) => setRoom(e.target.value)}
            >
                <option value="">{t('All rooms', 'Všechny místnosti')}</option>
                {faces.map((r, j) => (
                    <option value={r.id} key={r.id}>
                        {p.rooms[r.id]?.name || t('Room ', 'Místnost ') + (j + 1)}
                    </option>
                ))}
            </select>
            {layout.error ? (
                <p role="alert">{t('Review unavailable', 'Kontrola není dostupná')}</p>
            ) : !visible.length ? (
                <small>{t('No matching issues', 'Žádné odpovídající problémy')}</small>
            ) : (
                <>
                    {visible.slice(0, limit).map(entry)}
                    {visible.length > limit && (
                        <button onClick={() => more(limit + 60)}>{t('Load more', 'Další výsledky')}</button>
                    )}
                </>
            )}
            {!!hidden.length && (
                <details>
                    <summary>
                        {t('Dismissed', 'Ignorované')} ({hidden.length})
                    </summary>
                    {hidden.map(entry)}
                </details>
            )}
        </>
    );
}
export function LayoutPanel(props: Selection & { layout: Layout; draw: () => void }) {
    const { layout, t } = props;
    return (
        <aside className="inspect strip layoutTools">
            <div className="row">
                <strong>
                    {layout.pane === 'repeat'
                        ? t('Repeat', 'Opakovat')
                        : layout.pane === 'arrange'
                          ? t('Arrange', 'Uspořádat')
                          : t('Layout review', 'Kontrola návrhu')}
                </strong>
                <button
                    aria-label={t('Close', 'Zavřít')}
                    onClick={() => {
                        layout.open('');
                        layout.highlight(undefined);
                    }}
                >
                    <X />
                </button>
            </div>
            {layout.pane === 'repeat' ? (
                <Repeat {...props} />
            ) : layout.pane === 'arrange' ? (
                <Arrange {...props} />
            ) : (
                <Review {...props} />
            )}
        </aside>
    );
}
