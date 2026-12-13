import { inside, rooms, type Plan, type Point, type Item, type ClearanceGuide } from './model';
import { box, center, footprint, penetration, segmentGap, solid, structure, tolerance, type Body } from './footprint';
import type { Translate } from './Drawing';
import clip, { type Polygon } from 'polygon-clipping';
export type Problem = 'overlap' | 'wall' | 'doorway' | 'swing' | 'outside' | 'narrow';
export type Issue = {
    kind: Problem;
    ids: string[];
    key: string;
    at: Point;
    amount: number;
    target?: number;
    room?: string;
    shapes: Point[][];
};
export const severity = (kind: Problem) => (['outside', 'narrow'].includes(kind) ? 'amber' : 'red');
export function title(k: Problem, t: Translate) {
    return {
        overlap: t('Furniture overlap', 'Překrytí nábytku'),
        wall: t('Wall intersection', 'Průnik stěnou'),
        doorway: t('Blocked doorway', 'Zablokovaný průchod'),
        swing: t('Door swing obstructed', 'Překážka u dveří'),
        outside: t('Outside floor plan', 'Mimo půdorys'),
        narrow: t('Narrow passage', 'Úzký průchod'),
    }[k];
}
export const settings = (p: Plan) =>
    p.reviewSettings ?? { preset: 'home' as const, defaultWidth: 0.9, dismissed: [] as string[] };
function signature(value: unknown) {
    const data = JSON.stringify(value);
    let h = 2166136261;
    for (let j = 0; j < data.length; j++) h = Math.imul(h ^ data.charCodeAt(j), 16777619);
    return (h >>> 0).toString(36);
}
export function body(i: Item): Body {
    return { kind: 'item', id: i.id, points: footprint(i) };
}
function indexed(b: Body) {
    return { ...b, bounds: box(b.points) };
}
type Indexed = ReturnType<typeof indexed>;
export class SpatialIndex {
    private cells = new Map<string, Indexed[]>();
    private large: Indexed[] = [];
    private all: Indexed[] = [];
    constructor(parts: Body[]) {
        for (const part of parts) {
            const b = indexed(part);
            this.all.push(b);
            if (
                !this.visit(b.bounds, (k) => {
                    const list = this.cells.get(k) ?? [];
                    list.push(b);
                    this.cells.set(k, list);
                })
            )
                this.large.push(b);
        }
    }
    private visit(b: ReturnType<typeof box>, fn: (k: string) => void) {
        if ((b.x.size + 2) * (b.y.size + 2) > 4096) return false;
        for (let x = Math.floor(b.x.min / 2); x <= Math.floor(b.x.max / 2); x++)
            for (let y = Math.floor(b.y.min / 2); y <= Math.floor(b.y.max / 2); y++) fn(x + ':' + y);
        return true;
    }
    near(points: Point[], padding = 0) {
        const bounds = box(points);
        for (const s of [bounds.x, bounds.y]) {
            s.min -= padding;
            s.max += padding;
            s.size += 2 * padding;
        }
        const found = new Set(this.large);
        const candidates = this.visit(bounds, (k) => this.cells.get(k)?.forEach((b) => found.add(b)))
            ? [...found]
            : this.all;
        return candidates.filter(
            (b) =>
                b.bounds.x.min <= bounds.x.max &&
                b.bounds.x.max >= bounds.x.min &&
                b.bounds.y.min <= bounds.y.max &&
                b.bounds.y.max >= bounds.y.min,
        );
    }
}
export function obstacles(p: Plan) {
    return [...structure(p), ...p.items.filter(solid).map(body)];
}
export function corridor(g: ClearanceGuide, index: SpatialIndex, radius = g.width / 2) {
    let best = { width: Infinity, at: g.points[0], other: g.points[0], id: '' };
    for (let j = 1; j < g.points.length; j++) {
        const a = g.points[j - 1],
            b = g.points[j];
        for (const part of index.near([a, b], radius)) {
            if (part.kind !== 'item' && part.kind !== 'wall') continue;
            const q = segmentGap(a, b, part.points);
            if (2 * q.distance < best.width) best = { width: 2 * q.distance, at: q.at, other: q.other, id: part.id };
        }
    }
    return best;
}
export function conflicts(a: Body, index: SpatialIndex, skip = new Set<string>()) {
    const out: Issue[] = [];
    for (const b of index.near(a.points)) {
        if (b.id === a.id || skip.has(b.id) || (a.kind === 'swing' && (b.kind !== 'wall' || b.id === a.parent)))
            continue;
        const depth = penetration(a.points, b.points);
        if (!depth) continue;
        const kind = a.kind === 'swing' ? 'swing' : b.kind === 'item' ? 'overlap' : b.kind;
        const ids = [a.id, b.id],
            shapes = [a.points, b.points];
        const at = center(a.points);
        out.push({ kind, ids, shapes, amount: depth, at, key: signature([kind, ids, shapes]) });
    }
    return out;
}
function ring(points: Point[]): Polygon {
    return [points.map((p) => [p.x, p.y])];
}
type Floor = ReturnType<typeof clip.union>;
const floors = new WeakMap<SpatialIndex, Floor>();
function floorOf(p: Plan, index: SpatialIndex, known?: ReturnType<typeof rooms>) {
    let floor = floors.get(index);
    if (!floor) {
        const faces = known ?? rooms(p.walls);
        floor = faces.length ? clip.union(ring(faces[0].points), ...faces.slice(1).map((f) => ring(f.points))) : [];
        floors.set(index, floor);
    }
    return floor;
}
function outside(a: Body, floor: Floor): Issue | undefined {
    if (!floor.length) return;
    const ext = clip.difference(ring(a.points), floor);
    if (
        !ext.some((poly) => {
            const b = box(poly[0].map(([x, y]) => ({ x, y })));
            return Math.min(b.x.size, b.y.size) > tolerance + 1e-9;
        })
    )
        return;
    return {
        kind: 'outside',
        ids: [a.id],
        shapes: [a.points],
        amount: 0,
        at: center(a.points),
        key: signature([a.id, a.points, 'outside']),
    };
}
function narrow(g: ClearanceGuide, q: ReturnType<typeof corridor>): Issue | undefined {
    if (q.width + tolerance >= g.width) return;
    return {
        kind: 'narrow',
        ids: [g.id, q.id],
        at: q.at,
        amount: q.width,
        target: g.width,
        shapes: [[q.at, q.other]],
        key: signature([g.id, q.id, q.width, g.width, g.points]),
    };
}
export function placementIssue(p: Plan, a: Body, index: SpatialIndex, skip?: Set<string>) {
    const obstruction = conflicts(a, index, skip)[0];
    if (obstruction) return obstruction;
    if (p.clearanceGuides?.length) {
        const moved = new SpatialIndex([a]);
        for (const g of p.clearanceGuides) {
            const issue = narrow(g, corridor(g, moved));
            if (issue) return issue;
        }
    }
    return outside(a, floorOf(p, index));
}
export type Widths = Record<string, ReturnType<typeof corridor>>;
export function review(p: Plan, widths?: Widths) {
    const parts = obstacles(p),
        index = new SpatialIndex(parts),
        faces = rooms(p.walls);
    const results: Issue[] = [],
        seen = new Set<string>();
    const floor = floorOf(p, index, faces);
    for (const a of parts) {
        if (a.kind !== 'item' && a.kind !== 'swing') continue;
        for (const issue of conflicts(a, index)) {
            const pair = issue.kind + ':' + issue.ids.slice().sort().join(':');
            if (!seen.has(pair)) {
                seen.add(pair);
                results.push(issue);
            }
        }
        if (a.kind === 'item') {
            const issue = outside(a, floor);
            if (issue) results.push(issue);
        }
    }
    for (const g of p.clearanceGuides ?? []) {
        const q = corridor(g, index);
        const issue = narrow(g, q);
        if (issue) results.push(issue);
        if (widths) {
            let best = q,
                radius = g.width / 2;
            while (best.width > radius * 2 && radius < 6000) {
                radius *= 2;
                best = corridor(g, index, radius);
            }
            if (Number.isFinite(best.width)) widths[g.id] = best;
        }
    }
    for (const i of results) i.room = faces.find((f) => inside(i.at, f.points))?.id;
    return results;
}
