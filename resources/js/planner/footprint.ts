import type { Item, Plan, Point, Wall, Opening } from './model';
export const tolerance = 0.001;
export const rad = Math.PI / 180;
export const dot = (a: Point, b: Point) => a.x * b.x + a.y * b.y;
export const sub = (a: Point, b: Point) => ({ x: a.x - b.x, y: a.y - b.y });
export const plus = (a: Point, v: Point, t = 1) => ({ x: a.x + t * v.x, y: a.y + t * v.y });
export const direction = (angle: number) => ({ x: Math.cos(angle * rad), y: Math.sin(angle * rad) });
export const normal = (a: Point) => ({ x: -a.y, y: a.x });
export const length = (a: Point) => Math.hypot(a.x, a.y);
export const unit = (a: Point) => {
    const l = length(a) || 1;
    return { x: a.x / l, y: a.y / l };
};
export const axis = (w: Wall) => unit(sub(w.b, w.a));
export const solid = (i: Item) => i.kind === 'Column' || (i.kind !== 'Pendant' && i.kind !== 'Rug' && i.height >= 0.06);
export const passage = (o: Opening) =>
    o.sill === 0 && o.height > 1.75 && ['Door', 'Double', 'Sliding', 'Passage'].includes(o.kind);
export function corners(c: Point, u: Point, w: number, h: number) {
    const v = normal(u),
        a = plus(c, u, -w / 2),
        b = plus(c, u, w / 2);
    return [plus(a, v, -h / 2), plus(b, v, -h / 2), plus(b, v, h / 2), plus(a, v, h / 2)];
}
export const footprint = (i: Item) => corners(i, direction(i.angle), i.width, i.depth);
export function span(points: Point[], u: Point) {
    let min = Infinity,
        max = -Infinity;
    for (const p of points) {
        const x = dot(p, u);
        min = Math.min(min, x);
        max = Math.max(max, x);
    }
    return { min, max, size: max - min, center: (min + max) / 2 };
}
export const horizontal = { x: 1, y: 0 },
    vertical = { x: 0, y: 1 };
export function box(points: Point[]) {
    return { x: span(points, horizontal), y: span(points, vertical) };
}
export function center(points: Point[]) {
    const b = box(points);
    return { x: b.x.center, y: b.y.center };
}
export function penetration(a: Point[], b: Point[]) {
    let depth = Infinity;
    for (const polygon of [a, b]) {
        for (let j = 0; j < polygon.length; j++) {
            const edge = sub(polygon[(j + 1) % polygon.length], polygon[j]);
            if (!length(edge)) continue;
            const u = unit(normal(edge)),
                s = span(a, u),
                t = span(b, u);
            depth = Math.min(depth, s.max - t.min, t.max - s.min);
            if (depth <= tolerance + 1e-9) return 0;
        }
    }
    return depth;
}
export function closest(p: Point, a: Point, b: Point) {
    const v = sub(b, a);
    return plus(a, v, Math.min(1, Math.max(0, dot(sub(p, a), v) / (dot(v, v) || 1))));
}
function cross(a: Point, b: Point) {
    return a.x * b.y - a.y * b.x;
}
export function segmentGap(a: Point, b: Point, polygon: Point[]) {
    let distance = Infinity,
        at = a,
        other = a;
    const test = (x: Point, y: Point) => {
        const d = length(sub(x, y));
        if (d < distance) {
            distance = d;
            at = x;
            other = y;
        }
    };
    let within = true;
    const u = sub(b, a);
    for (let i = 0; i < polygon.length; i++) {
        const c = polygon[i],
            d = polygon[(i + 1) % polygon.length],
            v = sub(d, c),
            w = sub(c, a);
        if (cross(v, w) > 1e-9) within = false;
        const det = cross(u, v);
        if (det) {
            const t = cross(w, v) / det,
                s = cross(w, u) / det;
            if (t >= 0 && t <= 1 && s >= 0 && s <= 1) {
                const q = plus(a, u, t);
                return { distance: 0, at: q, other: q };
            }
        }
        test(a, closest(a, c, d));
        test(b, closest(b, c, d));
        test(closest(c, a, b), c);
    }
    return within ? { distance: 0, at: a, other: a } : { distance, at, other };
}
export function polygonGap(a: Point[], b: Point[]) {
    if (penetration(a, b)) return { at: a[0], other: a[0], distance: 0 };
    return a.map((q, i) => segmentGap(q, a[(i + 1) % a.length], b)).sort((s, t) => s.distance - t.distance)[0];
}
export type Body = { id: string; kind: 'wall' | 'doorway' | 'swing' | 'item'; points: Point[]; parent?: string };
export function structure(p: Plan) {
    const parts: Body[] = [];
    for (const w of p.walls) {
        const u = axis(w),
            v = normal(u),
            len = length(sub(w.b, w.a));
        let from = 0;
        function wall(to: number) {
            if (to > from)
                parts.push({
                    kind: 'wall',
                    id: w.id,
                    points: corners(plus(w.a, u, (to + from) / 2), u, to - from, w.width),
                });
        }
        for (const o of p.openings.filter((o) => o.wall === w.id && passage(o)).sort((a, b) => a.at - b.at)) {
            wall(o.at - o.width / 2);
            from = o.at + o.width / 2;
            parts.push({
                kind: 'doorway',
                id: o.id,
                parent: w.id,
                points: corners(plus(w.a, u, o.at), u, o.width, w.width),
            });
            if (o.kind !== 'Door' && o.kind !== 'Double') continue;
            const angle = (o.swing || 90) * rad,
                r = o.width / (o.kind === 'Double' ? 2 : 1);
            const steps = Math.max(2, Math.ceil(Math.abs(angle) / Math.sqrt(0.002 / r)));
            for (const sign of o.kind === 'Double' ? [1, -1] : [o.hinge ? -1 : 1]) {
                const root = plus(w.a, u, o.at - (sign * o.width) / 2);
                const arc = Array.from({ length: steps + 1 }, (_, i) => {
                    const a = (angle * i) / steps;
                    return plus(plus(root, u, sign * r * Math.cos(a)), v, r * Math.sin(a));
                });
                parts.push({ kind: 'swing', id: o.id, parent: w.id, points: [root, ...arc] });
            }
        }
        wall(len);
    }
    return parts;
}
function walkBox(b: Body) {
    const [a, c, d] = b.points,
        u = unit(sub(c, a)),
        v = normal(u);
    const x = span(b.points, u),
        y = span(b.points, v);
    return { id: b.id, door: b.kind === 'doorway', u, v, x, y, center: plus(a, sub(d, a), 0.5) };
}
const walkCache = new WeakMap<Plan, ReturnType<typeof walkBox>[]>();
export function walkBlocked(q: Point, p: Plan, show = true, doors?: Map<string, { open: boolean }>) {
    let parts = walkCache.get(p);
    if (!parts) {
        parts = structure(p)
            .filter((b) => b.kind !== 'swing')
            .map(walkBox);
        walkCache.set(p, parts);
    }
    if (
        parts.some((b) => {
            if (
                b.door &&
                (doors?.get(b.id)?.open ?? Math.abs(p.openings.find((o) => o.id === b.id)?.swing ?? 90) >= 45)
            )
                return false;
            const delta = sub(q, b.center);
            return Math.abs(dot(delta, b.u)) < b.x.size / 2 + 0.17 && Math.abs(dot(delta, b.v)) < b.y.size / 2 + 0.17;
        })
    )
        return true;
    return p.items.some((i) => {
        if (!solid(i) || (!show && i.kind !== 'Column')) return false;
        const delta = sub(q, i),
            u = direction(i.angle);
        return Math.abs(dot(delta, u)) < i.width / 2 + 0.17 && Math.abs(dot(delta, normal(u))) < i.depth / 2 + 0.17;
    });
}
