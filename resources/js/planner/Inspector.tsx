import { Position, GuideProperties } from './LayoutTools';
import { rotate, selectedItems } from './arrange';
import { Copy, Trash2, X } from 'lucide-react';
import { moveWall, meters, format, clearLength, split, join } from './precision';
import { fixed, catalog, dist, finish, openings, rooms, usePlan } from './model';
import type { Selection } from './Drawing';
export default function Inspector({
    sel,
    select,
    t,
    duplicate,
    erase,
}: { duplicate: () => void; erase: () => void } & Selection) {
    const { plan: p, edit } = usePlan();
    const key = sel[0],
        item = p.items.find((i) => i.id === key),
        wall = p.walls.find((w) => w.id === key),
        opening = p.openings.find((o) => o.id === key),
        room = rooms(p.walls).find((r) => r.id === key);
    const guide = p.clearanceGuides?.find((g) => g.id === key);
    if (guide) return <GuideProperties guide={guide} t={t} close={() => select([])} erase={erase} />;
    const f = p.rooms[key] ?? finish;
    const name = item
        ? t(item.kind, catalog[item.kind][0])
        : opening
          ? t(opening.kind, openings[opening.kind])
          : wall
            ? t('Wall', 'Stěna')
            : room
              ? t('Room', 'Místnost')
              : t('Floor', 'Podlaží');
    function num(label: string, v: number, change: (n: number) => void, min = 0.01, max = 100) {
        return (
            <label>
                {label}
                <input
                    type="text"
                    disabled={item?.locked}
                    key={key + label + v + p.unit}
                    defaultValue={label.includes('°') ? String(+v.toFixed(3)) : format(v, p.unit)}
                    onKeyDown={(e) => {
                        if (e.key === 'Enter') e.currentTarget.blur();
                    }}
                    onBlur={(e) => {
                        const n = label.includes('°')
                            ? Number(e.target.value.replace(',', '.'))
                            : meters(e.target.value, p.unit);
                        e.target.value = e.target.defaultValue;
                        if (n >= min && n <= max && n !== v) {
                            if (item && fixed(item.kind) && !label.includes('°'))
                                edit((d) => {
                                    const i = d.items.find((a) => a.id === key)!,
                                        s = n / v;
                                    i.width *= s;
                                    i.height *= s;
                                    i.depth *= s;
                                });
                            else change(n);
                        }
                    }}
                />
            </label>
        );
    }
    function color(label: string, v: string, change: (c: string) => void) {
        return (
            <label>
                {label}
                <input disabled={item?.locked} type="color" value={v} onChange={(e) => change(e.target.value)} />
            </label>
        );
    }
    return (
        <aside className="inspect strip">
            <div className="row">
                <strong>{name}</strong>
                <button onClick={() => select([])}>
                    <X />
                </button>
            </div>
            {room ? (
                <>
                    <input
                        value={f.name}
                        placeholder={t('Room name', 'Název místnosti')}
                        onChange={(e) => edit((d) => (d.rooms[key] = { ...f, name: e.target.value }))}
                    />
                    <p>{(p.centerlines ? room.area : room.clear).toFixed(2)} m²</p>
                    <label>
                        {t('Surface', 'Materiál')}
                        <select
                            value={f.surface ?? 'wood'}
                            onChange={(e) =>
                                edit((d) => (d.rooms[key] = { ...f, floorFinish: undefined, surface: e.target.value }))
                            }
                        >
                            <option value="wood">{t('Wood', 'Dřevo')}</option>
                            <option value="tile">{t('Tile', 'Dlaždice')}</option>
                            <option value="smooth">{t('Smooth', 'Hladký')}</option>
                        </select>
                    </label>
                    {color(t('Floor', 'Podlaha'), f.floor, (c) =>
                        edit(
                            (d) =>
                                (d.rooms[key] = {
                                    ...f,
                                    floorFinish: f.floorFinish && { ...f.floorFinish, tint: c },
                                    floor: c,
                                }),
                        ),
                    )}
                    {color(t('Ceiling', 'Strop'), f.ceiling, (c) =>
                        edit(
                            (d) =>
                                (d.rooms[key] = {
                                    ...f,
                                    ceilingFinish: f.ceilingFinish && { ...f.ceilingFinish, tint: c },
                                    ceiling: c,
                                }),
                        ),
                    )}
                </>
            ) : (
                <>
                    {wall &&
                        num(
                            t('Length', 'Délka'),
                            p.centerlines ? dist(wall.a, wall.b) : clearLength(wall, p.walls),
                            (n) =>
                                edit((d) => {
                                    const s =
                                        (n + (p.centerlines ? 0 : dist(wall.a, wall.b) - clearLength(wall, p.walls))) /
                                        dist(wall.a, wall.b);
                                    moveWall(d, wall, wall.a, {
                                        x: wall.a.x + s * (wall.b.x - wall.a.x),
                                        y: wall.a.y + s * (wall.b.y - wall.a.y),
                                    });
                                }),
                        )}
                    {wall &&
                        num(
                            t('Angle °', 'Úhel °'),
                            (Math.atan2(wall.b.y - wall.a.y, wall.b.x - wall.a.x) * 180) / Math.PI,
                            (n) =>
                                edit((d) => {
                                    const angle = (n * Math.PI) / 180,
                                        l = dist(wall.a, wall.b);
                                    moveWall(d, wall, wall.a, {
                                        x: wall.a.x + Math.cos(angle) * l,
                                        y: wall.a.y + Math.sin(angle) * l,
                                    });
                                }),
                            -360,
                            360,
                        )}
                    {wall && (
                        <div className="row">
                            {(
                                [
                                    ['Split', 'Rozdělit'],
                                    ['Join', 'Spojit'],
                                ] as const
                            ).map(([en, cs]) => (
                                <button
                                    key={en}
                                    onClick={() =>
                                        edit((d) => {
                                            const w = d.walls.find((v) => v.id === key)!;
                                            if (!(en === 'Split' ? split(d, w, dist(w.a, w.b) / 2) : join(d, w)))
                                                window.alert(
                                                    t(
                                                        'Split needs an unobstructed midpoint. Join needs a matching straight continuation.',
                                                        'Pro rozdělení musí být střed volný. Pro spojení je nutné rovné pokračování.',
                                                    ),
                                                );
                                        })
                                    }
                                >
                                    {t(en, cs)}
                                </button>
                            ))}
                        </div>
                    )}
                    {opening && ['Door', 'Double', 'Sliding'].includes(opening.kind) && (
                        <>
                            <label>
                                {t('Reverse hinge', 'Otočit závěs')}
                                <input
                                    type="checkbox"
                                    checked={!!opening.hinge}
                                    onChange={() =>
                                        edit((d) => (d.openings.find((o) => o.id === key)!.hinge = !opening.hinge))
                                    }
                                />
                            </label>
                            {num(
                                t('Swing °', 'Otevření °'),
                                opening.swing ?? 90,
                                (n) => edit((d) => (d.openings.find((o) => o.id === key)!.swing = n)),
                                -180,
                                180,
                            )}
                        </>
                    )}
                    {item && <Position key={key} t={t} sel={sel} />}
                    {item && fixed(item.kind) && (
                        <label>
                            {t('Size', 'Velikost')}
                            <select
                                value={item.variant ?? 'standard'}
                                disabled={item.locked}
                                onChange={(e) =>
                                    edit((d) => {
                                        const v = d.items.find((i) => i.id === key)!,
                                            s =
                                                e.target.value === 'small'
                                                    ? 0.85
                                                    : e.target.value === 'large'
                                                      ? 1.15
                                                      : 1;
                                        const [, w, h, z] = catalog[item.kind];
                                        Object.assign(v, {
                                            width: w * s,
                                            depth: h * s,
                                            height: z * s,
                                            variant: e.target.value,
                                        });
                                    })
                                }
                            >
                                {['small', 'standard', 'large'].map((k, i) => (
                                    <option key={k} value={k}>
                                        {t(k, ['Malá', 'Standardní', 'Velká'][i])}
                                    </option>
                                ))}
                            </select>
                        </label>
                    )}
                    {(wall || item || opening) && (
                        <>
                            {num(
                                wall ? t('Thickness', 'Tloušťka') : t('Width', 'Šířka'),
                                (wall ?? item ?? opening)!.width,
                                (n) =>
                                    edit(
                                        (d) =>
                                            ([...d.walls, ...d.items, ...d.openings].find((a) => a.id === key)!.width =
                                                n),
                                    ),
                                0.01,
                                wall ? 10 : 100,
                            )}
                            {num(
                                t('Height', 'Výška'),
                                (wall ?? item ?? opening)!.height,
                                (n) =>
                                    edit(
                                        (d) =>
                                            ([...d.walls, ...d.items, ...d.openings].find((a) => a.id === key)!.height =
                                                n),
                                    ),
                                0.01,
                                30,
                            )}
                        </>
                    )}
                    {opening && (
                        <>
                            {num(t('Position', 'Poloha'), opening.at, (n) =>
                                edit((d) => (d.openings.find((a) => a.id === key)!.at = n)),
                            )}
                            {num(
                                t('Sill', 'Parapet'),
                                opening.sill,
                                (n) => edit((d) => (d.openings.find((a) => a.id === key)!.sill = n)),
                                0,
                            )}
                        </>
                    )}
                    {item && (
                        <>
                            {num(t('Depth', 'Hloubka'), item.depth, (n) =>
                                edit((d) => (d.items.find((a) => a.id === key)!.depth = n)),
                            )}
                            {num(
                                t('Rotation °', 'Otočení °'),
                                item.angle,
                                (n) => edit((d) => rotate(selectedItems(d, sel), n - item.angle)),
                                -360,
                                360,
                            )}
                        </>
                    )}
                    {(wall || item) &&
                        color(t('Finish', 'Povrch'), (wall ?? item)!.color, (c) =>
                            edit((d) => ([...d.walls, ...d.items].find((a) => a.id === key)!.color = c)),
                        )}
                    {key === 'floor' ? (
                        num(
                            t('Ceiling height', 'Výška stropu'),
                            p.height,
                            (n) =>
                                edit((d) => {
                                    for (const w of d.walls) if (w.height === d.height) w.height = n;
                                    d.height = n;
                                }),
                            1,
                            30,
                        )
                    ) : (
                        <div className="row">
                            {item && (
                                <button onClick={duplicate}>
                                    <Copy />
                                    {t('Duplicate', 'Kopírovat')}
                                </button>
                            )}
                            <button onClick={erase}>
                                <Trash2 />
                                {t('Delete', 'Smazat')}
                            </button>
                        </div>
                    )}
                </>
            )}
            <small>{t('Enter m, cm or mm', 'Zadejte m, cm nebo mm')}</small>
        </aside>
    );
}
