import { placement, pointsOf, selectedItems, translate, locked } from './arrange';
import { box } from './footprint';
import { obstacles, SpatialIndex, title, settings, severity } from './review';
import type { Layout } from './LayoutTools';
import { useImperativeHandle, useMemo, useEffect, useRef, useState } from 'react';
import { moveWall, rectangle, wall, directional, clearLength, format, meters } from './precision';
import { Transformer, Stage, Layer, Group, Line, Rect, Text, Circle, Image as Picture, Arc } from 'react-konva';
import type Konva from 'konva';
import {
    inside,
    blocked,
    bounds,
    calibrate,
    catalog,
    dist,
    finish,
    furniture,
    fixed,
    id,
    openings,
    project,
    rooms,
    usePlan,
    type Point,
} from './model';
export type Translate = (en: string, cs: string) => string;
export type Selection = { sel: string[]; select: (s: string[]) => void; t: Translate };
export default function Drawing({
    sel,
    select,
    t,
    tool,
    choose,
    dims,
    objects,
    readonly,
    zoom,
    setZoom,
    reset,
    grid: showGrid,
    snap: magnet,
    menu,
    layout,
    kit,
}: Selection & {
    kit?: import('./model').Item[];
    layout: Layout;
    tool: string;
    choose: (k: string) => void;
    dims: boolean;
    objects: boolean;
    readonly: boolean;
    zoom: number;
    setZoom: (z: number) => void;
    reset: number;
    grid: boolean;
    snap: boolean;
    menu: (pt: Point) => void;
}) {
    const { plan: p, edit } = usePlan();
    const index = useMemo(() => new SpatialIndex(obstacles(p)), [p]);
    const faces = useMemo(() => rooms(p.walls), [p.walls]);
    const alt = useRef(false);
    const chosen = useMemo(() => selectedItems(p, sel), [p, sel]);
    const ghost = layout.ghost;
    const ref = useRef<HTMLDivElement>(null);
    const [size, resize] = useState({ width: 0, height: 0 }),
        [pos, move] = useState({ x: 0, y: 0 }),
        [start, begin] = useState<Point>(),
        [cursor, hover] = useState<Point>(),
        [img, image] = useState<HTMLImageElement>();
    const [frame, reframe] = useState(() => bounds(p));
    const [polygon, path] = useState<Point[]>([]),
        [marquee, mark] = useState<Point>();
    const overlayRef = useRef<((g?: DragGuide) => void) | null>(null),
        dragHint = useRef<DragGuide | undefined>(undefined);
    function guideSet(g?: DragGuide) {
        dragHint.current = g;
        overlayRef.current?.(g);
    }
    const middle = useRef<Point | undefined>(undefined),
        skip = useRef(false),
        transform = useRef<Konva.Transformer>(null);
    const dragging = useRef(false),
        pinch = useRef(0);
    const scale = Math.min(size.width / (frame.w + 2), size.height / (frame.h + 2)) * zoom || 1;
    const labelCenters = useMemo(
        () =>
            faces.map((r) => {
                let center = r.center;
                for (let j = 0; j < 150; j++) {
                    const a = j * 2.4,
                        l = Math.sqrt(j) * 0.16;
                    const q = { x: r.center.x + Math.cos(a) * l, y: r.center.y + Math.sin(a) * l };
                    if (
                        [-1, 0, 1].every((dx) =>
                            [-1, 1].every((dy) => {
                                const sample = { x: q.x + (dx * 40) / scale, y: q.y + (dy * 13) / scale };
                                return inside(sample, r.points) && !blocked(sample, p, objects);
                            }),
                        )
                    ) {
                        center = q;
                        break;
                    }
                }
                return center;
            }),
        [p, faces, scale, objects],
    );
    useEffect(() => {
        const obs = new ResizeObserver(([e]) => resize({ width: e.contentRect.width, height: e.contentRect.height }));
        obs.observe(ref.current!);
        return () => obs.disconnect();
    }, []);
    useEffect(() => {
        move({ x: 0, y: 0 });
    }, [reset]);
    useEffect(() => {
        begin(undefined);
        path([]);
        guideSet(undefined);
        hover(undefined);
    }, [tool]);
    const src = p.reference?.src;
    useEffect(() => {
        if (!src) {
            image(undefined);
            return;
        }
        const a = new Image();
        a.onload = () => image(a);
        a.src = src;
        return () => {
            a.onload = null;
        };
    }, [src]);
    const ox = size.width / 2 - (frame.x + frame.w / 2) * scale + pos.x,
        oy = size.height / 2 - (frame.y + frame.h / 2) * scale + pos.y;
    function snap(a: Point, ignore = '') {
        if (!magnet || alt.current) return a;
        const points = [...polygon, ...p.walls.flatMap((w) => [w.a, w.b])];
        const pt = points.filter((b) => dist(a, b) < 10 / scale).sort((u, v) => dist(a, u) - dist(a, v))[0];
        if (pt) return { ...pt };
        const hit = p.walls
            .filter((w) => w.id !== ignore)
            .map((w) => project(a, w))
            .sort((a, b) => a.d - b.d)[0];
        if (hit && hit.d < 8 / scale) return hit.p;
        const v = { x: Math.round(a.x * 100) / 100, y: Math.round(a.y * 100) / 100 };
        for (const k of ['x', 'y'] as const) {
            const guide = points
                .filter((pt) => Math.abs(pt[k] - v[k]) < 5 / scale)
                .sort((a, b) => Math.abs(a[k] - v[k]) - Math.abs(b[k] - v[k]))[0];
            if (guide) v[k] = guide[k];
        }
        return start ? directional(start, v, p.walls, 8 / scale) : v;
    }
    function point(stage: Konva.Stage) {
        const q = stage.getPointerPosition()!;
        const a = { x: (q.x - ox) / scale, y: (q.y - oy) / scale };
        return ['Wall', 'Polygon', 'Rectangle', 'Measure'].includes(tool) ? snap(a) : a;
    }
    function previewSet(items: NonNullable<typeof kit>, a: Point, altKey: boolean) {
        return placement(p, items, { ...items[0], x: 0, y: 0 }, a, magnet && !altKey ? 8 / scale : 0, false, index);
    }
    function place(k: string, a: Point) {
        const i = furniture(k, a);
        Object.assign(i, placement(p, [i], i, a, magnet && !alt.current ? 8 / scale : 0, false, index).pos);
        edit((d) => d.items.push(i));
        select([i.id]);
        choose('Select');
    }
    function members(k: string) {
        const g = p.items.find((i) => i.id === k)?.group;
        return g ? p.items.filter((i) => i.group === g).map((i) => i.id) : [k];
    }
    const selected = p.items.find((i) => i.id === sel[0]);
    useEffect(() => {
        const tr = transform.current;
        if (tr) {
            const target = tr.getStage()?.findOne('.chosen');
            tr.nodes(target ? [target] : []);
            tr.getLayer()?.batchDraw();
        }
    }, [sel, p, tool, objects]);
    useEffect(() => {
        const focus = () => {
            const items = p.items.filter((i) => sel.includes(i.id));
            const walls = p.walls.filter(
                (w) => sel.includes(w.id) || p.openings.some((o) => o.wall === w.id && sel.includes(o.id)),
            );
            if (!items.length && !walls.length) return;
            reframe(bounds({ ...p, walls, reference: undefined, items }));
            move({ x: 0, y: 0 });
            setZoom(1);
        };
        window.addEventListener('focus-selection', focus);
        return () => window.removeEventListener('focus-selection', focus);
    }, [p, sel, setZoom]);
    function finishRoute() {
        if (polygon.length < 2 || (p.clearanceGuides?.length ?? 0) >= 100) return;
        const key = id();
        edit((d) => {
            const guides = (d.clearanceGuides ??= []);
            guides.push({
                id: key,
                name: t('Passage ', 'Trasa ') + (guides.length + 1),
                points: polygon,
                width: settings(p).defaultWidth,
                visible: true,
            });
        });
        choose('Select');
        select([key]);
        path([]);
    }
    useEffect(() => {
        const finish = (e: KeyboardEvent) => {
            if (
                tool === 'Clearance' &&
                e.key === 'Enter' &&
                !(e.target instanceof HTMLInputElement || e.target instanceof HTMLButtonElement)
            ) {
                e.preventDefault();
                finishRoute();
            }
        };
        window.addEventListener('keydown', finish);
        return () => window.removeEventListener('keydown', finish);
    });
    function framePoints(points: Point[]) {
        if (!points.length) return;
        const b = box(points);
        reframe({ x: b.x.min - 0.3, y: b.y.min - 0.3, w: b.x.size + 0.6, h: b.y.size + 0.6 });
        move({ x: 0, y: 0 });
        setZoom(1);
    }
    useEffect(() => {
        const focus = (event: Event) => framePoints((event as CustomEvent<Point[]>).detail);
        window.addEventListener('focus-layout', focus);
        return () => window.removeEventListener('focus-layout', focus);
    }, [setZoom]);
    useEffect(() => {
        if (ghost) framePoints(pointsOf([...chosen, ...ghost.items]));
    }, [ghost]);
    function draw(a: Point) {
        if (tool === 'Polygon') {
            if (polygon.length >= 3 && dist(a, polygon[0]) < 12 / scale) {
                edit((d) => polygon.forEach((v, n) => wall(d, v, polygon[(n + 1) % polygon.length])));
                path([]);
                choose('Select');
                begin(undefined);
                return;
            }
            path([...polygon, a]);
            begin(a);
            return;
        }
        if (!start) {
            begin(a);
            return;
        }
        if (tool === 'Rectangle') {
            edit((d) => rectangle(d, start, a.x - start.x, a.y - start.y));
            choose('Select');
            begin(undefined);
        } else {
            edit((d) => wall(d, start, a));
            begin(a);
        }
    }
    function click(e: Konva.KonvaEventObject<Event>) {
        if (
            readonly ||
            layout.pane === 'repeat' ||
            dragging.current ||
            skip.current ||
            ('button' in e.evt && e.evt.button !== 0)
        )
            return;
        alt.current = 'altKey' in e.evt && !!e.evt.altKey;
        const a = point(e.target.getStage()!);
        if (tool === 'Clearance') {
            if (polygon.length < 100 && (!polygon.length || dist(polygon.at(-1)!, a) > 0.001)) path([...polygon, a]);
            return;
        }
        if (tool === 'Select') {
            const k = e.target.id();
            if (layout.pane === 'review' && k) {
                layout.open('');
                layout.highlight(undefined);
            }
            select(
                !k
                    ? []
                    : 'shiftKey' in e.evt && e.evt.shiftKey
                      ? sel.includes(k)
                          ? sel.filter((i) => !members(k).includes(i))
                          : [...new Set([...sel, ...members(k)])]
                      : members(k),
            );
            return;
        }
        if (['Wall', 'Rectangle', 'Polygon'].includes(tool)) {
            draw(a);
            return;
        }
        if (['Measure', 'Scale'].includes(tool)) {
            if (!start) {
                begin(a);
                return;
            }
            const len = dist(start, a);
            if (len < 0.05) return;
            if (tool === 'Scale') {
                const length = Number(prompt(t('Known length (m)', 'Skutečná délka (m)'))?.replace(',', '.'));
                if (length > 0 && length < 1000) {
                    edit((d) => calibrate(d, length / len));
                    reframe(bounds(usePlan.getState().plan));
                    move({ x: 0, y: 0 });
                    setZoom(1);
                    choose('Select');
                }
                begin(undefined);
            } else {
                hover(a);
                begin(undefined);
                window.alert(len.toFixed(2) + ' m');
            }
            return;
        }
        if (Object.hasOwn(openings, tool)) {
            const h = p.walls.map((w) => project(a, w)).sort((a, b) => a.d - b.d)[0];
            if (!h || h.d > 0.4) return;
            const width =
                    tool === 'Double' || tool === 'Sliding'
                        ? 1.8
                        : tool === 'Glazing'
                          ? 2
                          : tool === 'Window'
                            ? 1.3
                            : 0.95,
                key = id();
            const at = Math.max(width / 2, Math.min(dist(h.w.a, h.w.b) - width / 2, h.t * dist(h.w.a, h.w.b)));
            edit((d) =>
                d.openings.push({
                    id: key,
                    wall: h.w.id,
                    at,
                    width,
                    kind: tool,
                    height: tool === 'Window' ? 1.4 : 2.1,
                    sill: tool === 'Window' ? 0.85 : 0,
                }),
            );
            if (!usePlan.getState().plan.openings.some((o) => o.id === key)) return;
            select([key]);
            choose('Select');
        } else if (tool === 'Set' && kit) {
            const placed = previewSet(kit, a, alt.current).moved.map((i) => ({ ...i, id: id() }));
            edit((d) => d.items.push(...placed));
            select(placed.map((i) => i.id));
            choose('Select');
        } else if (Object.hasOwn(catalog, tool)) {
            place(tool, a);
        }
    }
    const can = tool === 'Select' && !readonly && layout.pane !== 'repeat';
    const active = '#097c67';
    const grid = scale * (scale < 28 ? 1 : scale < 65 ? 0.5 : 0.2);
    return (
        <div
            ref={ref}
            className="drawing"
            onDragOver={(e) => {
                if (readonly) return;
                e.preventDefault();
                const b = e.currentTarget.getBoundingClientRect();
                const a = { x: (e.clientX - b.left - ox) / scale, y: (e.clientY - b.top - oy) / scale };
                if (catalog[tool]) {
                    const i = furniture(tool, a);
                    guideSet(placement(p, [i], i, a, magnet && !e.altKey ? 8 / scale : 0, false, index));
                }
            }}
            onDrop={(e) => {
                e.preventDefault();
                const k = e.dataTransfer.getData('text/plain');
                const b = e.currentTarget.getBoundingClientRect();
                if (!readonly && Object.hasOwn(catalog, k))
                    place(k, { x: (e.clientX - b.left - ox) / scale, y: (e.clientY - b.top - oy) / scale });
            }}
            onPointerLeave={() => {
                if (!dragging.current && (catalog[tool] || tool === 'Set')) guideSet();
            }}
            onPointerDown={(e) => {
                alt.current = e.altKey;
                if (e.button === 1) {
                    e.preventDefault();
                    middle.current = { x: e.clientX - pos.x, y: e.clientY - pos.y };
                    e.currentTarget.setPointerCapture(e.pointerId);
                }
            }}
            onPointerMove={(e) => {
                alt.current = e.altKey;
                if (middle.current) move({ x: e.clientX - middle.current.x, y: e.clientY - middle.current.y });
            }}
            onPointerUp={() => (middle.current = undefined)}

            style={{
                cursor: tool === 'Pan' ? 'grab' : tool === 'Select' ? 'default' : 'crosshair',
                backgroundImage: showGrid ? undefined : 'none',
                backgroundSize: grid + 'px ' + grid + 'px',
                backgroundPosition: ox - grid / 2 + 'px ' + (oy - grid / 2) + 'px',
            }}
        >
            {['Wall', 'Rectangle', 'Polygon'].includes(tool) && (
                <form
                    key={tool}
                    className="precise strip"
                    onSubmit={(e) => {
                        e.preventDefault();
                        const data = new FormData(e.currentTarget),
                            a = start ?? { x: frame.x + 1, y: frame.y + 1 },
                            x = meters(data.get('length') as string, p.unit),
                            y = meters((data.get('depth') ?? '') as string, p.unit);
                        if (!(x >= 0.01 && x <= 1000)) return;
                        if (tool === 'Rectangle') {
                            if (!(y >= 0.1 && y <= 1000)) return;
                            edit((d) => rectangle(d, a, x, y));
                            choose('Select');
                            reframe(bounds(usePlan.getState().plan));
                            move({ x: 0, y: 0 });
                            setZoom(1);
                        } else {
                            const angle = (Number(data.get('angle') || 0) * Math.PI) / 180;
                            const end = { x: a.x + x * Math.cos(angle), y: a.y + x * Math.sin(angle) };
                            if (tool === 'Polygon') {
                                path([...(polygon.length ? polygon : [a]), end]);
                            } else edit((d) => wall(d, a, end));
                            begin(end);
                            e.currentTarget.reset();
                        }
                    }}
                >
                    <input
                        name="length"
                        aria-label={t('Length', 'Délka')}
                        placeholder={t('Length', 'Délka') + ' ' + (p.unit ?? 'm')}
                        required
                    />
                    {tool === 'Rectangle' ? (
                        <input
                            aria-label={t('Depth', 'Hloubka')}
                            name="depth"
                            placeholder={t('Depth', 'Hloubka') + ' ' + (p.unit ?? 'm')}
                            required
                        />
                    ) : (
                        <input name="angle" aria-label={t('Angle', 'Úhel')} placeholder="0°" type="number" step="any" />
                    )}
                    <button className="primary">{t('Draw', 'Kreslit')}</button>
                </form>
            )}
            {tool === 'Clearance' && (
                <div className="precise strip">
                    <span>
                        {format(settings(p).defaultWidth, p.unit)} · {polygon.length}/100
                    </span>
                    <button
                        className="primary"
                        disabled={polygon.length < 2 || (p.clearanceGuides?.length ?? 0) >= 100}
                        onClick={finishRoute}
                    >
                        {t('Finish guide', 'Dokončit trasu')}
                    </button>
                </div>
            )}
            <Stage
                {...size}
                draggable={tool === 'Pan' || readonly}
                onContextMenu={(e) => {
                    e.evt.preventDefault();
                    if (!can) return;
                    const k = e.target.id();
                    if (k) {
                        select(members(k));
                        const a = e.target.getStage()!.getPointerPosition()!;
                        menu({ x: Math.min(size.width - 260, a.x) + ref.current!.offsetLeft, y: a.y });
                    }
                }}
                onMouseDown={(e) => {
                    skip.current = false;
                    if (can && e.evt.button === 0 && (e.target === e.target.getStage() || e.target.id().includes(':')))
                        mark(point(e.target.getStage()!));
                }}
                onMouseUp={(e) => {
                    if (!marquee) return;
                    const end = point(e.target.getStage()!);
                    mark(undefined);
                    if (dist(end, marquee) > 5 / scale) {
                        skip.current = true;
                        select(
                            selectedItems(
                                p,
                                p.items
                                    .filter(
                                        (i) =>
                                            (i.x - end.x) * (i.x - marquee.x) <= 0 &&
                                            (i.y - end.y) * (i.y - marquee.y) <= 0,
                                    )
                                    .map((i) => i.id),
                            ).map((i) => i.id),
                        );
                        setTimeout(() => (skip.current = false), 0);
                    }
                }}
                onDragStart={() => {
                    dragging.current = true;
                }}
                onDragEnd={(e) => {
                    if (e.target === e.target.getStage()) {
                        move({ x: pos.x + e.target.x(), y: pos.y + e.target.y() });
                        e.target.position({ x: 0, y: 0 });
                    }
                    dragging.current = false;
                }}
                onTouchMove={(e) => {
                    const touches = e.evt.touches;
                    if (touches.length !== 2) return;
                    e.evt.preventDefault();
                    const d = Math.hypot(
                        touches[0].clientX - touches[1].clientX,
                        touches[0].clientY - touches[1].clientY,
                    );
                    if (pinch.current) setZoom((zoom * d) / pinch.current);
                    pinch.current = d;
                }}
                onTouchEnd={() => (pinch.current = 0)}
                onWheel={(e) => {
                    e.evt.preventDefault();
                    const z = Math.min(12, Math.max(0.15, zoom * Math.exp(-e.evt.deltaY * 0.0015))),
                        q = e.target.getStage()!.getPointerPosition()!;
                    move({
                        x: pos.x + (q.x - size.width / 2 - pos.x) * (1 - z / zoom),
                        y: pos.y + (q.y - size.height / 2 - pos.y) * (1 - z / zoom),
                    });
                    setZoom(z);
                }}
                onClick={click}
                onTap={click}
                onMouseMove={(e) => {
                    if (
                        ['Wall', 'Rectangle', 'Polygon'].includes(tool) ||
                        start ||
                        marquee ||
                        catalog[tool] ||
                        tool === 'Set' ||
                        tool === 'Clearance'
                    ) {
                        const a = point(e.target.getStage()!);
                        if (tool === 'Set' && kit) guideSet(previewSet(kit, a, e.evt.altKey));
                        else if (!catalog[tool]) hover(a);
                        if (catalog[tool]) {
                            const i = furniture(tool, a);
                            guideSet(placement(p, [i], i, a, magnet && !e.evt.altKey ? 8 / scale : 0, false, index));
                        }
                    }
                }}
            >
                <Layer x={ox} y={oy} scaleX={scale} scaleY={scale}>
                    {img && p.reference && (
                        <Picture
                            image={img}
                            width={p.reference.width}
                            height={p.reference.height}
                            opacity={p.reference.opacity}
                            listening={false}
                        />
                    )}
                    {faces.map((r, i) => {
                        const f = p.rooms[r.id] ?? finish;
                        const center = labelCenters[i];
                        return (
                            <Group key={r.id}>
                                <Line
                                    id={r.id}
                                    points={r.points.flatMap((a) => [a.x, a.y])}
                                    closed
                                    fill={f.floor}
                                    opacity={(p.reference?.opacity ?? 0) > 0 ? 0.36 : 0.92}
                                    stroke={sel.includes(r.id) ? active : undefined}
                                    strokeWidth={0.08}
                                />
                                <Text
                                    listening={false}
                                    x={center.x - 100 / scale}
                                    y={center.y - 12 / scale}
                                    width={200 / scale}
                                    align="center"
                                    fontSize={13 / scale}
                                    fontStyle="bold"
                                    fill="#374342"
                                    text={
                                        (f.name || t('Room ', 'Místnost ') + (i + 1)) +
                                        (dims ? '\n' + (p.centerlines ? r.area : r.clear).toFixed(2) + ' m²' : '')
                                    }
                                    lineHeight={1.4}
                                />
                            </Group>
                        );
                    })}
                    {p.walls.map((w) => {
                        const len = dist(w.a, w.b),
                            angle = (Math.atan2(w.b.y - w.a.y, w.b.x - w.a.x) * 180) / Math.PI;
                        return (
                            <Group
                                key={w.id}
                                {...w.a}
                                rotation={angle}
                                draggable={can}
                                onDragEnd={(e) => {
                                    if (e.target !== e.currentTarget) return;
                                    const dx = Math.round((e.target.x() - w.a.x) * 100) / 100,
                                        dy = Math.round((e.target.y() - w.a.y) * 100) / 100;
                                    e.target.position(w.a);
                                    edit((d) => {
                                        moveWall(
                                            d,
                                            w,
                                            { x: w.a.x + dx, y: w.a.y + dy },
                                            { x: w.b.x + dx, y: w.b.y + dy },
                                        );
                                    });
                                    select([w.id]);
                                }}
                            >
                                <Line
                                    id={w.id}
                                    points={[0, 0, len, 0]}
                                    stroke={sel.includes(w.id) ? active : '#303c40'}
                                    strokeWidth={w.width}
                                    hitStrokeWidth={Math.max(w.width, 12 / scale)}
                                    lineCap="square"
                                />
                                {dims && (
                                    <Text
                                        rotation={Math.abs(angle) > 90 ? 180 : 0}
                                        x={len / 2}
                                        y={-0.22}
                                        offsetX={45 / scale}
                                        offsetY={6 / scale}
                                        width={90 / scale}
                                        align="center"
                                        fontSize={11 / scale}
                                        fill="#52615d"
                                        text={format(p.centerlines ? len : clearLength(w, p.walls), p.unit)}
                                        listening={false}
                                    />
                                )}
                                {p.openings
                                    .filter((o) => o.wall === w.id)
                                    .map((o) => (
                                        <Group
                                            key={o.id}
                                            x={o.at}
                                            draggable={can}
                                            onDragMove={(e) => e.target.y(0)}
                                            onDragEnd={(e) => {
                                                const at = e.target.x();
                                                e.target.x(o.at);
                                                edit((d) => (d.openings.find((v) => v.id === o.id)!.at = at));
                                                select([o.id]);
                                            }}
                                        >
                                            <Rect
                                                id={o.id}
                                                x={-o.width / 2}
                                                y={-w.width / 2}
                                                width={o.width}
                                                height={w.width}
                                                fill={o.sill || o.kind === 'Glazing' ? '#9dcdd8' : '#fff'}
                                                stroke={sel.includes(o.id) ? active : '#536469'}
                                                strokeWidth={sel.includes(o.id) ? 0.055 : 0.018}
                                            />
                                            {o.kind === 'Double' && (
                                                <Arc
                                                    x={o.hinge ? -o.width / 2 : o.width / 2}
                                                    scaleX={o.hinge ? 1 : -1}
                                                    scaleY={(o.swing ?? 90) < 0 ? -1 : 1}
                                                    innerRadius={0}
                                                    outerRadius={o.width / 2}
                                                    angle={Math.abs(o.swing ?? 90)}
                                                    stroke="#777b72"
                                                    strokeWidth={0.02}
                                                    listening={false}
                                                />
                                            )}
                                            {o.kind === 'Sliding' && (
                                                <Line
                                                    points={[-o.width / 2, 0, o.width / 2, 0]}
                                                    stroke="#436762"
                                                    strokeWidth={0.04}
                                                    dash={[0.12, 0.04]}
                                                    listening={false}
                                                />
                                            )}
                                            {['Door', 'Double'].includes(o.kind) && (
                                                <Arc
                                                    x={o.hinge ? o.width / 2 : -o.width / 2}
                                                    scaleX={o.hinge ? -1 : 1}
                                                    scaleY={(o.swing ?? 90) < 0 ? -1 : 1}
                                                    innerRadius={0}
                                                    outerRadius={o.kind === 'Double' ? o.width / 2 : o.width}
                                                    angle={Math.abs(o.swing ?? 90)}
                                                    stroke="#777b72"
                                                    strokeWidth={0.02}
                                                    listening={false}
                                                />
                                            )}
                                        </Group>
                                    ))}
                            </Group>
                        );
                    })}
                    {p.items
                        .filter((i) => objects || i.kind === 'Column')
                        .toSorted((a, b) => a.height - b.height)
                        .map((i) => {
                            const x = -i.width / 2,
                                y = -i.depth / 2;
                            return (
                                <Group
                                    key={i.id}
                                    x={i.x}
                                    y={i.y}
                                    rotation={i.angle}
                                    name={sel[0] === i.id ? 'chosen' : ''}
                                    draggable={
                                        can &&
                                        !i.locked &&
                                        (!i.group || !p.items.some((v) => v.group === i.group && v.locked)) &&
                                        (!sel.includes(i.id) || !locked(chosen))
                                    }
                                    onTransformEnd={(e) => {
                                        const n = e.target,
                                            sx = n.scaleX(),
                                            sy = n.scaleY(),
                                            a = n.rotation(),
                                            q = n.position();
                                        n.scale({ x: 1, y: 1 });
                                        n.position(i);
                                        n.rotation(i.angle);
                                        edit((d) => {
                                            const v = d.items.find((v) => v.id === i.id)!;
                                            Object.assign(v, q, {
                                                width: i.width * sx,
                                                depth: i.depth * sy,
                                                height: fixed(i.kind) ? i.height * sx : i.height,
                                                angle: a,
                                            });
                                        });
                                    }}
                                    dragBoundFunc={(absolute, event) => {
                                        const q = { x: (absolute.x - ox) / scale, y: (absolute.y - oy) / scale };
                                        const moving = sel.includes(i.id) ? chosen : selectedItems(p, [i.id]);
                                        guideSet(
                                            placement(
                                                p,
                                                moving,
                                                i,
                                                q,
                                                magnet && !alt.current ? 8 / scale : 0,
                                                !!event?.shiftKey,
                                                index,
                                            ),
                                        );
                                        return { x: i.x * scale + ox, y: i.y * scale + oy };
                                    }}
                                    onDragEnd={() => {
                                        const delta = dragHint.current?.delta,
                                            keys = sel.includes(i.id) ? sel : members(i.id);
                                        guideSet();
                                        if (delta) edit((d) => translate(selectedItems(d, keys), delta));
                                        select(keys);
                                    }}
                                >
                                    <Rect
                                        id={i.id}
                                        x={x}
                                        y={y}
                                        width={i.width}
                                        height={i.depth}
                                        cornerRadius={i.kind === 'Plant' ? 1 : 0.05}
                                        fill={i.color}
                                        stroke={sel.includes(i.id) ? active : '#524a4166'}
                                        strokeWidth={sel.includes(i.id) ? 0.06 : 0.018}
                                        shadowColor="#30271c"
                                        shadowEnabled={p.items.length < 90}
                                        shadowBlur={5}
                                        shadowOpacity={0.16}
                                        shadowOffsetY={3}
                                    />
                                    {['Sofa', 'Bed', 'Chair', 'Shelf', 'Gondola', 'Bath'].includes(
                                        catalog[i.kind][6],
                                    ) &&
                                        [0, 1].map((n) => (
                                            <Rect
                                                key={n}
                                                x={x + 0.05 + (n * i.width) / 2}
                                                y={y + 0.05}
                                                width={Math.max(0.05, i.width / 2 - 0.1)}
                                                height={i.depth * (i.kind === 'Bed' ? 0.22 : 0.65)}
                                                cornerRadius={0.04}
                                                fill="#ffffff55"
                                                listening={false}
                                            />
                                        ))}
                                </Group>
                            );
                        })}
                    {can &&
                        p.walls
                            .filter((w) => sel.includes(w.id))
                            .flatMap((w) =>
                                [w.a, w.b].map((a, i) => (
                                    <Circle
                                        key={w.id + i}
                                        {...a}
                                        radius={7 / scale}
                                        fill="white"
                                        stroke={active}
                                        strokeWidth={2 / scale}
                                        draggable
                                        onDragEnd={(e) => {
                                            const b = snap(e.target.position(), w.id);
                                            e.target.position(a);
                                            edit((d) => moveWall(d, w, i === 0 ? b : w.a, i === 1 ? b : w.b));
                                        }}
                                    />
                                )),
                            )}
                    {can && sel.length === 1 && selected && !selected.locked && (
                        <Transformer
                            ref={transform}
                            flipEnabled={false}
                            anchorSize={8}
                            borderStroke={active}
                            anchorStroke={active}
                            rotationSnaps={[0, 45, 90, 135, 180, 225, 270, 315]}
                            keepRatio={fixed(selected.kind)}
                            enabledAnchors={
                                fixed(selected.kind)
                                    ? ['top-left', 'top-right', 'bottom-left', 'bottom-right']
                                    : undefined
                            }
                            boundBoxFunc={(old, next) =>
                                Math.min(next.width, next.height) < 5 || Math.max(next.width, next.height) > scale * 40
                                    ? old
                                    : next
                            }
                        />
                    )}
                    {!readonly &&
                        p.clearanceGuides
                            ?.filter((g) => g.visible)
                            .map((g) => {
                                const minimum = layout.widths[g.id],
                                    issue = layout.issues.find((i) => i.kind === 'narrow' && i.ids[0] === g.id),
                                    color = issue ? '#c16b12' : active,
                                    points = g.points.flatMap((q) => [q.x, q.y]);
                                return (
                                    <Group key={g.id}>
                                        <Line
                                            points={points}
                                            stroke={color}
                                            lineCap="round"
                                            lineJoin="round"
                                            opacity={0.18}
                                            strokeWidth={g.width}
                                            listening={false}
                                        />
                                        <Line
                                            id={g.id}
                                            points={points}
                                            stroke={color}
                                            dash={[7 / scale, 4 / scale]}
                                            strokeWidth={2 / scale}
                                            hitStrokeWidth={12 / scale}
                                            listening={can}
                                        />
                                        <Text
                                            {...g.points[0]}
                                            offsetY={22 / scale}
                                            text={g.name + ' · ' + format(g.width, p.unit)}
                                            fontSize={13 / scale}
                                            fill={color}
                                            listening={false}
                                        />
                                        {minimum && (
                                            <Group listening={false}>
                                                <Circle {...minimum.at} radius={5 / scale} fill={color} />
                                                <Line
                                                    stroke={color}
                                                    strokeWidth={2 / scale}
                                                    points={[
                                                        minimum.at.x,
                                                        minimum.at.y,
                                                        minimum.other.x,
                                                        minimum.other.y,
                                                    ]}
                                                />
                                                <Text
                                                    {...minimum.at}
                                                    offsetY={-8 / scale}
                                                    text={format(minimum.width, p.unit)}
                                                    fontSize={13 / scale}
                                                    fill={color}
                                                    stroke="white"
                                                    strokeWidth={3 / scale}
                                                    fillAfterStrokeEnabled
                                                />
                                            </Group>
                                        )}
                                        {sel.includes(g.id) &&
                                            can &&
                                            g.points.map((q, j) => (
                                                <Circle
                                                    id={g.id}
                                                    key={j}
                                                    {...q}
                                                    radius={7 / scale}
                                                    stroke={color}
                                                    fill="white"
                                                    draggable
                                                    strokeWidth={2 / scale}
                                                    onDragEnd={(e) => {
                                                        const target = e.target.position();
                                                        e.target.position(q);
                                                        edit((d) => {
                                                            d.clearanceGuides!.find((v) => v.id === g.id)!.points[j] =
                                                                target;
                                                        });
                                                    }}
                                                />
                                            ))}
                                    </Group>
                                );
                            })}
                    {!readonly && layout.selected && (
                        <Group listening={false}>
                            {layout.selected.shapes.map((shape, j) => (
                                <Line
                                    key={j}
                                    points={shape.flatMap((pt) => [pt.x, pt.y])}
                                    closed={shape.length > 2}
                                    fill="#ea633926"
                                    stroke={severity(layout.selected!.kind) === 'red' ? '#d64126' : '#c77d1c'}
                                    strokeWidth={3 / scale}
                                />
                            ))}
                            <Circle {...layout.selected.at} radius={6 / scale} fill="#d64126" />
                        </Group>
                    )}
                    {ghost && !readonly && (
                        <Group listening={false}>
                            {ghost.items.map((i) => (
                                <Rect
                                    key={i.id}
                                    {...{ x: i.x, y: i.y }}
                                    rotation={i.angle}
                                    width={i.width}
                                    height={i.depth}
                                    offsetX={i.width / 2}
                                    offsetY={i.depth / 2}
                                    opacity={0.65}
                                    fill={ghost.bad.has(i.id) ? '#df553d' : i.color}
                                    stroke={ghost.bad.has(i.id) ? '#b32519' : active}
                                    strokeWidth={2 / scale}
                                />
                            ))}
                        </Group>
                    )}
                    {tool === 'Clearance' && polygon.length > 0 && (
                        <Line
                            points={[...polygon, ...(cursor ? [cursor] : [])].flatMap((a) => [a.x, a.y])}
                            stroke={active}
                            strokeWidth={settings(p).defaultWidth}
                            opacity={0.2}
                            lineCap="round"
                            lineJoin="round"
                            listening={false}
                        />
                    )}
                    {polygon.length > 0 && (
                        <Line
                            points={polygon.flatMap((pt) => [pt.x, pt.y])}
                            stroke={active}
                            strokeWidth={tool === 'Clearance' ? 2 / scale : 0.15}
                            listening={false}
                        />
                    )}
                    {marquee && cursor && (
                        <Rect
                            {...marquee}
                            width={cursor.x - marquee.x}
                            height={cursor.y - marquee.y}
                            fill="#107b6326"
                            stroke={active}
                            strokeWidth={1 / scale}
                            listening={false}
                        />
                    )}
                    {cursor && magnet && !alt.current && ['Wall', 'Rectangle', 'Polygon'].includes(tool) && (
                        <Group listening={false}>
                            {(['x', 'y'] as const).map((axis) => {
                                const at = p.walls
                                    .flatMap((w) => [w.a, w.b])
                                    .find(
                                        (pt) => Math.abs(pt[axis] - cursor[axis]) < 0.0001 && dist(pt, cursor) > 0.01,
                                    );
                                return (
                                    at && (
                                        <Line
                                            key={axis}
                                            points={[cursor.x, cursor.y, at.x, at.y]}
                                            stroke={active}
                                            dash={[5 / scale, 4 / scale]}
                                            strokeWidth={1 / scale}
                                        />
                                    )
                                );
                            })}
                            <Circle
                                {...cursor}
                                radius={5 / scale}
                                fill="white"
                                stroke={active}
                                strokeWidth={2 / scale}
                            />
                        </Group>
                    )}
                    {start && cursor && tool === 'Rectangle' && (
                        <Rect
                            {...start}
                            width={cursor.x - start.x}
                            height={cursor.y - start.y}
                            stroke={active}
                            strokeWidth={0.15}
                            listening={false}
                        />
                    )}
                    {start && cursor && (
                        <Group listening={false}>
                            <Line
                                points={[start.x, start.y, cursor.x, cursor.y]}
                                stroke={active}
                                strokeWidth={tool === 'Wall' ? 0.14 : 2 / scale}
                            />
                            <Text
                                {...cursor}
                                offsetY={24 / scale}
                                fontSize={14 / scale}
                                text={
                                    tool === 'Rectangle'
                                        ? format(Math.abs(start.x - cursor.x), p.unit) +
                                          ' × ' +
                                          format(Math.abs(start.y - cursor.y), p.unit)
                                        : format(dist(start, cursor), p.unit) +
                                          (tool === 'Wall' || tool === 'Polygon'
                                              ? ' · ' +
                                                (
                                                    (Math.atan2(cursor.y - start.y, cursor.x - start.x) * 180) /
                                                    Math.PI
                                                ).toFixed(1) +
                                                '°'
                                              : '')
                                }
                                fill={active}
                            />
                        </Group>
                    )}
                </Layer>
                <Layer x={ox} y={oy} scaleX={scale} scaleY={scale} listening={false}>
                    <PlacementOverlay {...{ scale, t, active, unit: p.unit, overlayRef }} />
                </Layer>
            </Stage>
        </div>
    );
}

type DragGuide = ReturnType<typeof placement>;
function PlacementOverlay({
    scale,
    t,
    active,
    unit,
    overlayRef,
}: {
    scale: number;
    t: Translate;
    active: string;
    unit?: string;
    overlayRef: React.RefObject<((g?: DragGuide) => void) | null>;
}) {
    const [guide, set] = useState<DragGuide>();
    useImperativeHandle(overlayRef, () => set, [set]);
    return (
        <>
            {guide && (
                <Group listening={false}>
                    {guide.moved.map((i) => (
                        <Rect
                            key={i.id}
                            x={i.x}
                            y={i.y}
                            rotation={i.angle}
                            width={i.width}
                            height={i.depth}
                            offsetX={i.width / 2}
                            offsetY={i.depth / 2}
                            opacity={0.55}
                            fill={guide.warning ? '#e46550' : i.color}
                            stroke={active}
                            strokeWidth={2 / scale}
                        />
                    ))}
                    {guide.lines.map(({ from, to }, j) => (
                        <Line
                            key={j}
                            points={[from.x, from.y, to.x, to.y]}
                            stroke={active}
                            dash={[6 / scale, 3 / scale]}
                            strokeWidth={1 / scale}
                        />
                    ))}
                    {guide.gaps.map(({ at, other, distance }, j) => (
                        <Group key={j}>
                            <Line points={[at.x, at.y, other.x, other.y]} stroke={active} strokeWidth={2 / scale} />
                            <Text
                                x={(at.x + other.x) / 2}
                                y={(at.y + other.y) / 2}
                                text={format(distance, unit)}
                                fontSize={13 / scale}
                                fill={active}
                                stroke="white"
                                strokeWidth={3 / scale}
                                fillAfterStrokeEnabled
                            />
                        </Group>
                    ))}
                    {guide.warning && (
                        <Text
                            {...guide.pos}
                            offsetY={32 / scale}
                            text={
                                title(guide.warning.kind, t) +
                                (guide.warning.kind === 'narrow'
                                    ? ' · ' +
                                      format(guide.warning.amount, unit) +
                                      ' / ' +
                                      format(guide.warning.target!, unit)
                                    : '')
                            }
                            fill="#bc3322"
                            stroke="white"
                            strokeWidth={3 / scale}
                            fillAfterStrokeEnabled
                            fontSize={14 / scale}
                        />
                    )}
                </Group>
            )}
        </>
    );
}
