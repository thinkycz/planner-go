import clip, { type Polygon } from 'polygon-clipping';
import { dist, id, project, along, type Point, type Plan, type Wall } from './model';
export const units: Record<string, number> = { m: 1, cm: 100, mm: 1000 };
export function meters(raw: string, unit = 'm') {
    const match = raw
        .trim()
        .toLowerCase()
        .replace(',', '.')
        .match(/^([+-]?(?:\d*\.)?\d+)\s*(mm|cm|m)?$/);
    return match ? Number(match[1]) / units[match[2] || unit] : NaN;
}
export const format = (v: number, unit = 'm') => Number((v * units[unit]).toFixed(3)) + ' ' + unit;
export const round = (n: number) => Math.round(n * 1e6) / 1e6;
function slab(w: Wall): Polygon {
    const len = dist(w.a, w.b),
        dx = (((w.b.x - w.a.x) / len) * w.width) / 2,
        dy = (((w.b.y - w.a.y) / len) * w.width) / 2;
    return [
        [
            [w.a.x - dy, w.a.y + dx],
            [w.b.x - dy, w.b.y + dx],
            [w.b.x + dy, w.b.y - dx],
            [w.a.x + dy, w.a.y - dx],
        ],
    ];
}
export function usable(points: Point[], walls: Wall[]) {
    const region: Polygon = [points.map((a) => [a.x, a.y])];
    const parts = clip.difference(region, ...walls.map(slab));
    let area = 0;
    for (const poly of parts)
        for (const ring of poly)
            for (let i = 1; i < ring.length; i++)
                area += (ring[i - 1][0] * ring[i][1] - ring[i][0] * ring[i - 1][1]) / 2;
    return round(Math.max(0, area));
}
export function clearSpan(w: Wall, walls: Wall[]) {
    const length = dist(w.a, w.b);
    const [start, tail] = [w.a, w.b].map((q) => {
        let trim = 0;
        for (const v of walls) {
            if (v.id === w.id || project(q, v).d > 0.00001) continue;
            const sin =
                Math.abs((w.b.x - w.a.x) * (v.b.y - v.a.y) - (w.b.y - w.a.y) * (v.b.x - v.a.x)) /
                (length * dist(v.a, v.b));
            if (sin > 0.001) trim = Math.max(trim, v.width / (2 * sin));
        }
        return trim;
    });
    return { start, end: length - tail };
}
export function clearLength(w: Wall, walls: Wall[]) {
    const { start, end } = clearSpan(w, walls);
    return round(Math.max(0, end - start));
}
export function connect(p: Plan) {
    const nodes = new Map<string, string>();
    const used = new Set<string>();
    for (const w of p.walls)
        for (const k of ['a', 'b'] as const) {
            const pt = w[k],
                key = round(pt.x) + ',' + round(pt.y),
                side = k === 'a' ? 'start' : 'end';
            if (!nodes.has(key)) {
                let node = w[side],
                    i = nodes.size;
                while (!node || used.has(node)) node = 'n' + i++ + '_' + w.id.slice(0, 48);
                used.add(node);
                nodes.set(key, node);
            }
            w[side] = nodes.get(key);
        }
}
export function migrate(p: Plan): Plan {
    const next = structuredClone(p);
    next.version = 2;
    for (const v of next.views ?? []) v.id ??= id();
    connect(next);
    return next;
}
export function wall(p: Plan, a: Point, b: Point, width = 0.15) {
    if (
        dist(a, b) < 0.009999 ||
        p.walls.some(
            (w) => (dist(w.a, a) < 1e-5 && dist(w.b, b) < 1e-5) || (dist(w.a, b) < 1e-5 && dist(w.b, a) < 1e-5),
        )
    )
        return;
    p.walls.push({ id: id(), a: { ...a }, b: { ...b }, width, height: p.height, color: '#f2eee7' });
}
export function rectangle(p: Plan, a: Point, x: number, y: number, width = 0.15) {
    if (Math.min(Math.abs(x), Math.abs(y)) < 0.1) return;
    const b = {
        x: a.x + x + (p.centerlines ? 0 : Math.sign(x) * width),
        y: a.y + y + (p.centerlines ? 0 : Math.sign(y) * width),
    };
    const pts = [a, { x: b.x, y: a.y }, b, { x: a.x, y: b.y }];
    pts.forEach((v, i) => wall(p, v, pts[(i + 1) % 4], width));
}
export function split(p: Plan, w: Wall, at: number) {
    if (
        at < 0.009999 ||
        at > dist(w.a, w.b) - 0.009999 ||
        p.openings.some((o) => o.wall === w.id && Math.abs(o.at - at) < o.width / 2)
    )
        return false;
    const pt = along(w, at / dist(w.a, w.b)),
        other = { ...w, id: id(), a: pt, start: id() };
    p.walls.push(other);
    w.b = { ...pt };
    w.end = other.start;
    for (const o of p.openings)
        if (o.wall === w.id && o.at > at) {
            o.wall = other.id;
            o.at -= at;
        }
    return true;
}
export function join(p: Plan, w: Wall) {
    const v = p.walls.find(
        (a) =>
            a.id !== w.id &&
            dist(a.a, w.b) < 1e-5 &&
            Math.abs(dist(w.a, a.b) - dist(w.a, w.b) - dist(a.a, a.b)) < 1e-5 &&
            a.width === w.width &&
            a.height === w.height,
    );
    if (!v) return false;
    for (const o of p.openings)
        if (o.wall === v.id) {
            o.wall = w.id;
            o.at += dist(w.a, w.b);
        }
    w.b = v.b;
    w.end = v.end;
    p.walls = p.walls.filter((a) => a.id !== v.id);
    return true;
}
export function directional(start: Point, q: Point, walls: Wall[], tolerance: number) {
    const angle = Math.atan2(q.y - start.y, q.x - start.x),
        length = dist(q, start);
    let best = tolerance,
        out = q;
    for (const w of [undefined, ...walls]) {
        const axis = w ? Math.atan2(w.b.y - w.a.y, w.b.x - w.a.x) : 0;
        const a = axis + (Math.round((angle - axis) / (Math.PI / 2)) * Math.PI) / 2;
        const b = { x: start.x + length * Math.cos(a), y: start.y + length * Math.sin(a) };
        if (dist(b, q) < best) {
            best = dist(b, q);
            out = { x: round(b.x), y: round(b.y) };
        }
    }
    return out;
}
// Preserve endpoint incidences, including a partition meeting the middle of a wall.
export function moveWall(plan: Plan, source: Wall, a: Point, b: Point) {
    const endpoints = plan.walls.flatMap((w) => [w.a, w.b]);
    for (const pt of endpoints) {
        const hit = project(pt, source);
        if (hit.d > 0.00001) continue;
        pt.x = a.x + (b.x - a.x) * hit.t;
        pt.y = a.y + (b.y - a.y) * hit.t;
    }
}
