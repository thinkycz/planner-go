import { walkBlocked } from './footprint';
import { connect, usable } from './precision';
import entries from '../../../models/catalog.json' with { type: 'json' };
import { create } from 'zustand';
export type Point = { x: number; y: number };
export type Coating = {
    material?: string;
    repeat?: number;
    rotation?: number;
    roughness?: number;
    metal?: number;
    tint?: string;
};
export type Wall = {
    start?: string;
    end?: string;
    left?: Coating;
    right?: Coating;
    id: string;
    a: Point;
    b: Point;
    width: number;
    height: number;
    color: string;
};
export type Opening = {
    hinge?: boolean;
    swing?: number;
    id: string;
    wall: string;
    at: number;
    width: number;
    height: number;
    sill: number;
    kind: string;
};
export type Item = Point & {
    group?: string;
    locked?: boolean;
    variant?: string;
    coating?: Coating;
    id: string;
    kind: string;
    width: number;
    depth: number;
    height: number;
    color: string;
    angle: number;
    suggested: boolean;
};
export type Finish = {
    floorFinish?: Coating;
    ceilingFinish?: Coating;
    name: string;
    floor: string;
    ceiling: string;
    surface?: string;
};
export type ClearanceGuide = { id: string; name: string; points: Point[]; width: number; visible: boolean };
export type ReviewSettings = { preset: 'home' | 'shop' | 'custom'; defaultWidth: number; dismissed: string[] };
export type Plan = {
    diagnostics?: (Point & { id: string; kind: string; target?: Point })[];
    clearanceGuides?: ClearanceGuide[];
    reviewSettings?: ReviewSettings;
    version: 1 | 2;
    centerlines?: boolean;
    unit?: string;
    hideObjects?: boolean;
    hideDims?: boolean;
    tourStart?: string;
    tourMode?: 'Walk' | 'Interior';
    views?: { id?: string; name?: string; x: number; y: number; yaw: number; pitch: number }[];

    units: 'm';
    name: string;
    elevation: number;
    height: number;
    walls: Wall[];
    openings: Opening[];
    items: Item[];
    rooms: Record<string, Finish>;
    estimated: boolean;
    ai: boolean;
    reference?: { src: string; width: number; height: number; opacity: number };
};
export const id = () => crypto.randomUUID();
export const blank = (name: string): Plan => ({
    version: 2,
    units: 'm',
    name,
    elevation: 0,
    height: 2.8,
    walls: [],
    openings: [],
    items: [],
    rooms: {},
    estimated: false,
    ai: false,
});
export const finish: Finish = { name: '', floor: '#eadac1', ceiling: '#fffdf8' };
export const catalog = entries as unknown as Record<
    string,
    [string, number, number, number, string, string, string, boolean]
>;
export const fixed = (kind: string) => catalog[kind][7];
export const displayName = (kind: string) => kind.replace(/([a-z])([A-Z])/g, '$1 $2');
export const openings: Record<string, string> = {
    Door: 'Dveře',
    Sliding: 'Posuvné dveře',
    Double: 'Dvoukřídlé dveře',
    Window: 'Okno',
    Glazing: 'Výloha',
    Passage: 'Průchod',
};
export function furniture(kind: string, p: Point): Item {
    const [, width, depth, height, color] = catalog[kind];
    return { ...p, id: id(), kind, width, depth, height, color, angle: 0, suggested: false };
}
export const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
export const along = (w: Wall, t: number) => ({ x: w.a.x + (w.b.x - w.a.x) * t, y: w.a.y + (w.b.y - w.a.y) * t });
export function project(p: Point, w: Wall) {
    const t = Math.max(
        0,
        Math.min(1, ((p.x - w.a.x) * (w.b.x - w.a.x) + (p.y - w.a.y) * (w.b.y - w.a.y)) / (dist(w.a, w.b) ** 2 || 1)),
    );
    return { t, p: along(w, t), d: dist(p, along(w, t)), w };
}
export function fits(w: Wall, os: Opening[]) {
    const len = dist(w.a, w.b);
    return (
        len >= 0.009999 &&
        os
            .filter((o) => o.wall === w.id)
            .every(
                (o) =>
                    o.at >= o.width / 2 - 1e-6 &&
                    o.at + o.width / 2 <= len + 1e-6 &&
                    o.sill + o.height <= w.height + 1e-6 &&
                    !os.some(
                        (b) =>
                            b.wall === w.id && b.id !== o.id && Math.abs(o.at - b.at) < (o.width + b.width) / 2 - 1e-6,
                    ),
            )
    );
}
export function calibrate(p: Plan, s: number) {
    function scale(a: Point) {
        a.x *= s;
        a.y *= s;
    }
    for (const w of p.walls) {
        scale(w.a);
        scale(w.b);
        w.width *= s;
    }
    for (const o of p.openings) {
        o.at *= s;
        o.width *= s;
    }
    for (const i of p.items) scale(i);
    for (const v of p.views ?? []) scale(v);
    for (const g of p.clearanceGuides ?? []) g.points.forEach(scale);
    for (const d of p.diagnostics ?? []) {
        scale(d);
        if (d.target) scale(d.target);
    }
    if (p.reference) {
        p.reference.width *= s;
        p.reference.height *= s;
    }
    p.estimated = false;
}
export function bounds(p: Plan) {
    const pts = p.walls
        .flatMap((w) => [w.a, w.b])
        .concat(
            p.items.flatMap((i) => [-1, 1].map((n) => ({ x: i.x + (n * i.width) / 2, y: i.y + (n * i.depth) / 2 }))),
        );
    if (p.reference) pts.push({ x: 0, y: 0 }, { x: p.reference.width, y: p.reference.height });
    if (!pts.length) pts.push({ x: 0, y: 0 }, { x: 12, y: 8 });
    const xs = pts.map((a) => a.x),
        ys = pts.map((a) => a.y),
        x = Math.min(...xs),
        y = Math.min(...ys);
    return { x, y, w: Math.max(1, Math.max(...xs) - x), h: Math.max(1, Math.max(...ys) - y) };
}
export type Room = { id: string; points: Point[]; area: number; clear: number; center: Point };
export function inside(p: Point, points: Point[]) {
    let result = false;
    points.forEach((a, i) => {
        const b = points[(i + 1) % points.length];
        if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) result = !result;
    });
    return result;
}
// Split the wall graph at crossings and walk the next clockwise edge of every face.
export function rooms(walls: Wall[]): Room[] {
    type Node = Point & { edges: { to: Node; key: string; seen: boolean }[] };
    const nodes = new Map<string, Node>();
    function node(p: Point) {
        const key = p.x.toFixed(5) + ',' + p.y.toFixed(5);
        if (!nodes.has(key)) nodes.set(key, { ...p, edges: [] });
        return nodes.get(key)!;
    }
    for (const w of walls) {
        const ts = [0, 1],
            dx = w.b.x - w.a.x,
            dy = w.b.y - w.a.y;
        for (const v of walls) {
            const x = v.b.x - v.a.x,
                y = v.b.y - v.a.y,
                det = dx * y - dy * x;
            if (Math.abs(det) < 1e-9) continue;
            const a = v.a.x - w.a.x,
                b = v.a.y - w.a.y,
                t = (a * y - b * x) / det,
                u = (a * dy - b * dx) / det;
            if (t > 0 && t < 1 && u >= -1e-7 && u <= 1.0000001) ts.push(t);
        }
        ts.sort((a, b) => a - b);
        for (let i = 1; i < ts.length; i++) {
            const a = node(along(w, ts[i - 1])),
                b = node(along(w, ts[i]));
            if (a === b || a.edges.some((e) => e.to === b)) continue;
            a.edges.push({ to: b, key: w.id + '+' + i, seen: false });
            b.edges.push({ to: a, key: w.id + '-' + i, seen: false });
        }
    }
    const result: Room[] = [];
    for (const n of nodes.values()) {
        const angle = (a: Point) => Math.atan2(a.y - n.y, a.x - n.x);
        n.edges.sort((a, b) => angle(a.to) - angle(b.to));
    }
    for (const start of nodes.values())
        for (const first of start.edges) {
            let n = start,
                e = first,
                area = 0;
            const points: Point[] = [],
                keys: string[] = [];
            while (!e.seen) {
                e.seen = true;
                points.push({ x: n.x, y: n.y });
                keys.push(e.key);
                const next = e.to;
                area += (n.x * next.y - next.x * n.y) / 2;
                e = next.edges[(next.edges.findIndex((a) => a.to === n) + next.edges.length - 1) % next.edges.length];
                n = next;
            }
            if (area > 0.01) {
                const center = points.reduce(
                    (s, p) => ({ x: s.x + p.x / points.length, y: s.y + p.y / points.length }),
                    { x: 0, y: 0 },
                );
                if (!inside(center, points)) {
                    const [a, b] = points;
                    center.x = (a.x + b.x) / 2 - (b.y - a.y) * 0.01;
                    center.y = (a.y + b.y) / 2 + (b.x - a.x) * 0.01;
                }
                result.push({ points, area, clear: usable(points, walls), center, id: keys.sort().join(':') });
            }
        }
    return result;
}
export const blocked = walkBlocked;
type History = {
    plan: Plan;
    past: Plan[];
    future: Plan[];
    load: (p: Plan) => void;
    edit: (fn: (p: Plan) => void) => void;
    step: (redo: boolean) => void;
};
export const usePlan = create<History>((set) => ({
    plan: blank(''),
    past: [],
    future: [],
    load: (plan) => set({ plan, past: [], future: [] }),
    edit: (fn) =>
        set((s) => {
            const plan = structuredClone(s.plan);
            fn(plan);
            plan.version = 2;
            connect(plan);
            if (
                (plan.views?.length ?? 0) > 30 ||
                plan.views?.some(
                    (v) =>
                        ![v.x, v.y, v.pitch, v.yaw].every(Number.isFinite) ||
                        Math.max(Math.abs(v.x), Math.abs(v.y)) > 2000 ||
                        Math.abs(v.pitch) > 1.6,
                ) ||
                plan.walls.length > 500 ||
                plan.items.length > 1000 ||
                plan.items.some(
                    (i) =>
                        ![i.x, i.y, i.angle, i.width, i.height, i.depth].every(Number.isFinite) ||
                        Math.max(Math.abs(i.x), Math.abs(i.y)) > 2000 ||
                        Math.max(i.width, i.height, i.depth) > 100,
                ) ||
                (plan.clearanceGuides?.length ?? 0) > 100 ||
                plan.clearanceGuides?.some(
                    (g) =>
                        g.points.length < 2 ||
                        g.points.length > 100 ||
                        g.width < 0.05 ||
                        g.width > 100 ||
                        g.points.some(
                            (a, i) =>
                                Math.abs(a.x) > 2000 ||
                                Math.abs(a.y) > 2000 ||
                                (i > 0 && dist(a, g.points[i - 1]) < 0.001),
                        ),
                ) ||
                plan.openings.length > 1000 ||
                !plan.walls.every((w) => fits(w, plan.openings))
            ) {
                window.dispatchEvent(new Event('invalid-plan'));
                return s;
            }
            const before = rooms(s.plan.walls),
                after = rooms(plan.walls);
            for (const r of before)
                if (plan.rooms[r.id] && !after.some((a) => a.id === r.id)) {
                    const match = after.find((a) => inside(r.center, a.points) && !plan.rooms[a.id]);
                    if (match) {
                        plan.rooms[match.id] = plan.rooms[r.id];
                        delete plan.rooms[r.id];
                    }
                }

            return { plan, past: [...s.past.slice(-49), s.plan], future: [] };
        }),
    step: (redo) =>
        set((s) => {
            const stack = redo ? s.future : s.past;
            if (!stack.length) return s;
            return {
                plan: stack.at(-1)!,
                past: redo ? [...s.past, s.plan] : stack.slice(0, -1),
                future: redo ? stack.slice(0, -1) : [...s.future, s.plan],
            };
        }),
}));
