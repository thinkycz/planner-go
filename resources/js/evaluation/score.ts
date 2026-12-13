import clip, { type Polygon, type MultiPolygon, type Pair } from 'polygon-clipping';
import {
    rooms,
    dist,
    project,
    along,
    calibrate,
    type Point,
    type Wall,
    type Plan,
    type Opening,
} from '../planner/model';
import { axis, dot } from '../planner/footprint';
import { review } from '../planner/review';

export type Labels = { polygons: Pair[][]; adjacency: number[][]; entrances: number[]; dimensions: number[] };
export type RequestLog = {
    stage: string;
    attempt: number;
    seconds: number;
    input: number;
    output: number;
    usd: number;
    status: string;
    model: string;
};
export type Sample = Labels & {
    id: number;
    hash: string;
    group: string;
    purpose: string;
    format: string;
    source: string;
    truth: Plan;
    draft: Plan | null;
    seconds: number;
    furnish: boolean;
    requests: RequestLog[];
    metrics: Metrics;
};
export type Report = {
    version: 2;
    mode: 'live' | 'simulated';
    model: string;
    created: string;
    group: string;
    cases: Sample[];
    budget: number;
    spent: number;
    stopped: boolean;
    complete: boolean;
};
export function median(values: number[]) {
    const a = values.toSorted((a, b) => a - b);
    return a.length ? (a[(a.length - 1) >> 1] + a[a.length >> 1]) / 2 : 0;
}
function area(polygons: MultiPolygon) {
    let total = 0;
    for (const poly of polygons)
        for (const [i, ring] of poly.entries()) {
            let sum = 0;
            for (const [j, [x, y]] of ring.entries()) {
                const [a, b] = ring[(j + 1) % ring.length];
                sum += x * b - y * a;
            }
            total += ((i ? -1 : 1) * Math.abs(sum)) / 2;
        }
    return total;
}
function overlap(a: MultiPolygon, b: MultiPolygon) {
    if (!a.length || !b.length) return 0;
    const shared = area(clip.intersection(a, b));
    return Math.min(1, shared / (area(a) + area(b) - shared || 1));
}
function adjacent(a: Pair[], b: Pair[]) {
    for (let i = 0; i < a.length; i++) {
        const [x, y] = a[i],
            [u, v] = a[(i + 1) % a.length],
            l = Math.hypot(u - x, v - y);
        if (l < 0.01) continue;
        const t = ([m, n]: Pair) => ((m - x) * (u - x) + (n - y) * (v - y)) / l;
        const off = ([m, n]: Pair) => Math.abs((m - x) * (v - y) - (n - y) * (u - x)) / l > 0.0001;
        for (let j = 0; j < b.length; j++) {
            const c = b[j],
                d = b[(j + 1) % b.length];
            if (!off(c) && !off(d) && Math.min(l, Math.max(t(c), t(d))) - Math.max(0, Math.min(t(c), t(d))) > 0.01)
                return true;
        }
    }
    return false;
}
function topology(expected: Labels, p: Plan) {
    const faces = rooms(p.walls).map((f) => f.points.map(({ x, y }): Pair => [x, y]));
    const union = (a: Pair[][]) => (a.length ? clip.union([a[0]], ...a.slice(1).map((r): Polygon => [r])) : []);
    const footprint = overlap(union(expected.polygons), union(faces));
    const match = new Map<number, number>();
    const candidates = expected.polygons.flatMap((r, i) => faces.map((s, j) => ({ i, j, iou: overlap([[r]], [[s]]) })));
    for (const { i, j, iou } of candidates.sort((a, b) => b.iou - a.iou)) {
        if (iou >= 0.8 && !match.has(i) && ![...match.values()].includes(j)) match.set(i, j);
    }
    let adjacency = match.size === faces.length && match.size === expected.polygons.length;
    for (const [i, a] of match)
        for (const [j, b] of match)
            if (i < j) {
                const linked = expected.adjacency.some((edge) => edge.includes(i) && edge.includes(j));
                if (linked !== adjacent(faces[a], faces[b])) adjacency = false;
            }
    return {
        footprint,
        matchedRooms: match.size,
        roomCount: faces.length,
        rooms: faces.length === expected.polygons.length,
        adjacency,
    };
}
function coverage(a: Wall[], b: Wall[]) {
    let total = 0,
        hits = 0;
    const misses: string[] = [];
    for (const w of a) {
        const n = Math.ceil(dist(w.a, w.b) / 0.05);
        const parallel = b.filter((v) => Math.abs(dot(axis(w), axis(v))) > 0.995);
        let count = 0;
        for (let k = 0; k < n; k++) {
            const sample = along(w, (k + 0.5) / n);
            if (parallel.some((v) => project(sample, v).d <= 0.1)) count++;
        }
        if (count < 0.95 * n) misses.push(w.id);
        hits += count;
        total += n;
    }
    return { fraction: hits / (total || 1), misses };
}
export function openingAt(p: Plan, o: Opening) {
    const w = p.walls.find((v) => v.id === o.wall)!;
    return { w, center: along(w, o.at / dist(w.a, w.b)) };
}
function openings(sample: Sample, p: Plan) {
    const found = new Set<string>(),
        missing: string[] = [];
    const match = sample.truth.openings.map((o) => {
        const { w, center } = openingAt(sample.truth, o);
        const hit = p.openings.find((v) => {
            if (o.kind !== v.kind || found.has(v.id)) return false;
            const other = openingAt(p, v);
            return (
                Math.abs(dot(axis(w), axis(other.w))) > 0.995 &&
                project(center, other.w).d <= 0.1 &&
                dist(center, other.center) <= 0.2
            );
        });
        if (hit) found.add(hit.id);
        else missing.push(o.id);
        return !!hit;
    });
    const count = match.length + p.openings.length;
    return {
        openingF1: count ? (2 * found.size) / count : 1,
        entrances: sample.entrances.length > 0 && sample.entrances.every((i) => match[i]),
        missingOpenings: missing,
        extraOpenings: p.openings.filter((o) => !found.has(o.id)).map((o) => o.id),
    };
}
// Reassemble split spans on the reference axis before comparing lengths.
function dimensions(s: Sample, p: Plan, factor: number) {
    return median(
        s.truth.walls.map((w, i) => {
            const unit = axis(w),
                length = s.dimensions[i];
            const pos = (q: Point) => (q.x - w.a.x) * unit.x + (q.y - w.a.y) * unit.y;
            const spans = p.walls
                .filter(
                    (v) =>
                        Math.abs(dot(axis(v), unit)) > 0.995 &&
                        Math.min(project(v.a, w).d, project(v.b, w).d, project(w.a, v).d, project(w.b, v).d) < 0.3,
                )
                .map((v) => [pos(v.a), pos(v.b)].sort((a, b) => a - b))
                .filter(([a, b]) => b > 0.01 && a < length - 0.01)
                .sort((a, b) => a[0] - b[0]);
            let total = 0,
                last = -Infinity;
            for (const [a, b] of spans) {
                total += Math.max(0, b - Math.max(a, last));
                last = Math.max(last, b);
            }
            return Math.abs(total / (factor * length) - 1);
        }),
    );
}
export function normalized(s: Sample) {
    const p = structuredClone(s.draft ?? { ...s.truth, walls: [], openings: [], items: [] });
    const factor = s.truth.reference!.width / p.reference!.width;
    calibrate(p, factor);
    return { p, factor };
}
export function evaluate(s: Sample) {
    const { p, factor } = normalized(s);
    const a = coverage(s.truth.walls, p.walls),
        b = coverage(p.walls, s.truth.walls);
    const wallF1 = (2 * a.fraction * b.fraction) / (a.fraction + b.fraction || 1);
    const geometry = topology(s, p),
        ops = openings(s, p);
    const problems = review(p).filter((v) => v.ids.some((id) => p.items.some((i) => i.id === id)));
    const layout = problems.map((v) => v.kind);
    const repairs = (p.diagnostics ?? []).filter((q) =>
        ['split', 'snapped', 'adjusted', 'duplicate'].includes(q.kind),
    ).length;
    const loose = (p.diagnostics ?? []).filter((q) => q.kind === 'loose').length;
    const dimensionError = dimensions(s, p, 1);
    return {
        ...geometry,
        ...ops,
        wallF1,
        missing: a.misses,
        extra: b.misses,
        repairs,
        loose,
        dimensionError,
        initialError: dimensions(s, p, factor),
        scaleError: s.draft ? Math.abs(1 / factor - 1) : null,
        usable:
            !!s.draft &&
            geometry.footprint >= 0.95 &&
            geometry.adjacency &&
            ops.entrances &&
            wallF1 >= 0.95 &&
            ops.openingF1 >= 0.85 &&
            dimensionError <= 0.03,
        furnished: s.furnish && p.items.length > 0 && !layout.length,
        layout,
    };
}
export type Metrics = ReturnType<typeof evaluate>;
