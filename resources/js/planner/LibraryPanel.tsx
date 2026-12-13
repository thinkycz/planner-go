import { Guide } from './Welcome';
import { useState } from 'react';
import { Hammer, Armchair, Paintbrush, FileImage, Search, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { catalog, displayName, usePlan, finish, type Coating } from './model';
import type { Translate } from './Drawing';
import type { LucideIcon } from 'lucide-react';
export const finishes: Record<string, [string, string, number, number]> = {
    Oak: ['Dub', '#d8b27f', 0.68, 0.02],
    Walnut: ['Ořech', '#916044', 0.55, 0.02],
    Parquet: ['Parkety', '#cba778', 0.5, 0.04],
    Tile: ['Keramika', '#e2e4df', 0.27, 0.05],
    Marble: ['Mramor', '#edeae3', 0.18, 0.06],
    Concrete: ['Beton', '#a7aaa6', 0.88, 0],
    Plaster: ['Omítka', '#eeeade', 0.95, 0],
    Brick: ['Cihla', '#b57459', 0.98, 0],
    Paint: ['Malba', '#b9cebe', 0.67, 0],
    Glass: ['Sklo', '#add0d5', 0.12, 0.1],
    Metal: ['Kov', '#afb3b6', 0.24, 0.91],
    Fabric: ['Textil', '#819d92', 0.98, 0],
    Leather: ['Kůže', '#a86d46', 0.54, 0.02],
};
const categories: Record<string, string> = {
    Living: 'Obývací pokoj',
    Bedroom: 'Ložnice',
    Kitchen: 'Kuchyně',
    Bathroom: 'Koupelna',
    Office: 'Kancelář',
    Retail: 'Prodejna',
    Cafe: 'Kavárna',
    Decor: 'Doplňky',
};
export function LibraryPanel({
    guide,
    t,
    tools,
    tool,
    choose,
    selected,
    tab,
    setTab,
    show,
    collapsed,
    collapse,
    paint,
    setPaint,
}: {
    t: Translate;
    guide: boolean;
    tools: ReadonlyArray<readonly [string, string, LucideIcon]>;
    tool: string;
    choose: (k: string) => void;
    selected: string;
    tab: string;
    setTab: (v: string) => void;
    show?: (s: string) => void;
    collapsed: boolean;
    collapse: (b: boolean) => void;
    paint: Coating;
    setPaint: (c: Coating) => void;
}) {
    const [favorites, star] = useState<string[]>(() => JSON.parse(localStorage.getItem('favorite-items') ?? '[]'));
    const [query, search] = useState(''),
        [category, filter] = useState(''),
        [face, side] = useState('left');
    const { plan: p, edit } = usePlan();
    const wall = p.walls.find((w) => w.id === selected),
        item = p.items.find((i) => i.id === selected),
        room =
            selected?.includes('+') ||
            (selected?.includes('-') &&
                !item &&
                !wall &&
                !p.openings.some((o) => o.id === selected) &&
                !p.clearanceGuides?.some((g) => g.id === selected));
    const current = wall
        ? face === 'right'
            ? wall.right
            : wall.left
        : (item?.coating ?? (face === 'ceiling' ? p.rooms[selected]?.ceilingFinish : p.rooms[selected]?.floorFinish));
    function apply(c: Coating) {
        setPaint(c);
        edit((d) => {
            const w = d.walls.find((v) => v.id === selected),
                i = d.items.find((v) => v.id === selected);
            if (w) w[face === 'right' ? 'right' : 'left'] = c;
            else if (i && !i.locked) {
                i.coating = c;
                i.color = c.tint ?? i.color;
            } else if (room) {
                const f = d.rooms[selected] ?? { ...finish };
                if (face === 'ceiling') {
                    f.ceilingFinish = c;
                    f.ceiling = c.tint ?? f.ceiling;
                } else {
                    f.floorFinish = c;
                    f.floor = c.tint ?? f.floor;
                }
                d.rooms[selected] = f;
            }
        });
    }
    return (
        <div className={'libraryPanel ' + (collapsed ? 'compact' : '')}>
            <div className="rail">
                {(
                    [
                        ['build', t('Build', 'Stavba'), Hammer],
                        ['furnish', t('Objects', 'Vybavení'), Armchair],
                        ['materials', t('Materials', 'Povrchy'), Paintbrush],
                        ['reference', t('Reference', 'Podklad'), FileImage],
                    ] as const
                ).map(([v, label, Icon]) => (
                    <button
                        key={v}
                        className={tab === v && !collapsed ? 'active' : ''}
                        onClick={() => {
                            collapse(false);
                            setTab(v);
                            choose('Select');
                        }}
                    >
                        <Icon />
                        {label}
                    </button>
                ))}
                <button title={t('Toggle library', 'Přepnout knihovnu')} onClick={() => collapse(!collapsed)}>
                    {collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
                </button>
            </div>
            {!collapsed && (
                <div className="pane">
                    {tab === 'build' && (
                        <>
                            {guide && <Guide compact t={t} />}
                            <h3>{t('Drawing tools', 'Kreslení')}</h3>
                            <div className="toolgrid">
                                {tools
                                    .filter(([k]) => k !== 'catalog')
                                    .map(([k, s, Icon]) => (
                                        <button
                                            key={k}
                                            className={tool === k ? 'active' : ''}
                                            title={s + (k === 'Wall' ? ' (W)' : k === 'Select' ? ' (V)' : '')}
                                            onClick={() => choose(k)}
                                        >
                                            <Icon />
                                            {s}
                                        </button>
                                    ))}
                            </div>
                            <h3>{t('Measurements', 'Měření')}</h3>
                            <label>
                                <select value={p.unit ?? 'm'} onChange={(e) => edit((d) => (d.unit = e.target.value))}>
                                    {['m', 'cm', 'mm'].map((u) => (
                                        <option key={u}>{u}</option>
                                    ))}
                                </select>
                                <select
                                    value={p.centerlines ? 'axis' : 'clear'}
                                    onChange={(e) => edit((d) => (d.centerlines = e.target.value === 'axis'))}
                                >
                                    <option value="clear">{t('Interior', 'Vnitřní')}</option>
                                    <option value="axis">{t('Centerline', 'Osy')}</option>
                                </select>
                            </label>
                            <button onClick={() => choose('floor')}>
                                {t('Ceiling height', 'Výška stropu')} · {p.height} m
                            </button>
                        </>
                    )}
                    {tab === 'furnish' && (
                        <>
                            <h3>{t('Furniture', 'Vybavení')}</h3>
                            {show && (
                                <button onClick={() => show('sets')}>{t('Furniture sets', 'Sestavy nábytku')}</button>
                            )}
                            <label>
                                <Search />
                                <input
                                    placeholder={t('Search objects', 'Hledat objekty')}
                                    value={query}
                                    onChange={(e) => search(e.target.value)}
                                />
                            </label>
                            <select value={category} onChange={(e) => filter(e.target.value)}>
                                <option value="">{t('All categories', 'Všechny kategorie')}</option>
                                <option value="stars">★ {t('Favorites', 'Oblíbené')}</option>
                                {Object.entries(categories).map(([en, cs]) => (
                                    <option key={en} value={en}>
                                        {t(en, cs)}
                                    </option>
                                ))}
                            </select>
                            <div className="catalog">
                                {Object.entries(catalog)
                                    .filter(
                                        ([k, [cs, , , , , cat]]) =>
                                            (!category ||
                                                cat === category ||
                                                (category === 'stars' && favorites.includes(k))) &&
                                            (displayName(k) + ' ' + cs).toLowerCase().includes(query.toLowerCase()),
                                    )
                                    .map(([k, [s, w, d]]) => (
                                        <button
                                            className={tool === k ? 'active' : ''}
                                            draggable
                                            onDragStart={(e) => {
                                                e.dataTransfer.setData('text/plain', k);
                                                choose(k);
                                            }}
                                            onClick={() => choose(k)}
                                            key={k}
                                        >
                                            <span
                                                role="checkbox"
                                                aria-checked={favorites.includes(k)}
                                                aria-label={t('Favorite', 'Oblíbené') + ' ' + k}
                                                tabIndex={0}
                                                className="starItem"
                                                onKeyDown={(e) => {
                                                    if (e.key === 'Enter' || e.key === ' ') {
                                                        e.preventDefault();
                                                        e.currentTarget.click();
                                                    }
                                                }}
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    const next = favorites.includes(k)
                                                        ? favorites.filter((a) => a !== k)
                                                        : [...favorites, k];
                                                    star(next);
                                                    localStorage.setItem('favorite-items', JSON.stringify(next));
                                                }}
                                            >
                                                {favorites.includes(k) ? '★' : '☆'}
                                            </span>
                                            <img src={'/catalog/v2/' + k + '.webp'} loading="lazy" alt="" />
                                            {t(displayName(k), s)}
                                            <small>
                                                {w} × {d}
                                            </small>
                                        </button>
                                    ))}
                            </div>
                        </>
                    )}
                    {tab === 'reference' && (
                        <>
                            <h3>{t('Reference', 'Podklad')}</h3>
                            {show && (
                                <button onClick={() => show('trace')}>
                                    {t('New tracing project', 'Nový projekt s podkladem')}
                                </button>
                            )}
                            {p.reference && (
                                <>
                                    <label>
                                        {t('Opacity', 'Krytí')}
                                        <input
                                            type="range"
                                            value={p.reference.opacity * 100}
                                            onChange={(e) =>
                                                edit((d) => (d.reference!.opacity = +e.target.value / 100))
                                            }
                                        />
                                    </label>
                                    <button onClick={() => choose('Scale')}>{t('Calibrate', 'Kalibrovat')}</button>
                                </>
                            )}
                        </>
                    )}
                    {tab === 'materials' && (
                        <>
                            <h3>{t('Materials', 'Povrchy')}</h3>
                            {wall || room ? (
                                <select value={face} onChange={(e) => side(e.target.value)}>
                                    {wall ? (
                                        <>
                                            <option value="left">{t('Side A', 'Strana A')}</option>
                                            <option value="right">{t('Side B', 'Strana B')}</option>
                                        </>
                                    ) : (
                                        <>
                                            <option value="floor">{t('Floor', 'Podlaha')}</option>
                                            <option value="ceiling">{t('Ceiling', 'Strop')}</option>
                                        </>
                                    )}
                                </select>
                            ) : (
                                !item && (
                                    <p>{t('Select a wall, room or object.', 'Vyberte stěnu, místnost nebo objekt.')}</p>
                                )
                            )}
                            <div className="catalog">
                                {Object.entries(finishes).map(([k, [cs, tint, roughness, metal]]) => (
                                    <button
                                        key={k}
                                        className={current?.material === k ? 'active' : ''}
                                        disabled={!wall && !item && !room}
                                        onClick={() => apply({ material: k, tint, roughness, metal })}
                                    >
                                        <i style={{ background: tint }} />
                                        {t(k, cs)}
                                    </button>
                                ))}
                            </div>
                            <button disabled={!current} onClick={() => setPaint(current!)}>
                                {t('Pick finish', 'Nabrat povrch')}
                            </button>
                            <button disabled={!paint.material || !selected} onClick={() => apply(paint)}>
                                {t('Paste finish', 'Použít povrch')}
                            </button>
                            {current && (
                                <>
                                    <input
                                        type="color"
                                        value={current.tint}
                                        onChange={(e) => apply({ ...current, tint: e.target.value })}
                                    />
                                    {(
                                        [
                                            ['repeat', t('Scale', 'Měřítko'), 0.2, 5],
                                            ['rotation', t('Angle', 'Úhel'), 0, 360],
                                            ['roughness', t('Roughness', 'Drsnost'), 0, 1],
                                            ['metal', t('Metalness', 'Kovovost'), 0, 1],
                                        ] as const
                                    ).map(([k, label, min, max]) => (
                                        <label key={k}>
                                            {label}
                                            <input
                                                type="range"
                                                min={min}
                                                max={max}
                                                step=".05"
                                                value={current[k] ?? (k === 'repeat' ? 1 : 0)}
                                                onChange={(e) => apply({ ...current, [k]: +e.target.value })}
                                            />
                                        </label>
                                    ))}
                                </>
                            )}
                        </>
                    )}
                </div>
            )}
        </div>
    );
}
