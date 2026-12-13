import { id, type Plan, type Point, type Item, type Wall } from './model';
import {
    axis,
    box,
    center,
    direction,
    dot,
    footprint,
    horizontal,
    length,
    normal,
    plus,
    polygonGap,
    solid,
    span,
    sub,
    vertical,
} from './footprint';
import { body, placementIssue, obstacles, SpatialIndex } from './review';

export const pointsOf = (items: Item[]) => items.flatMap(footprint);
export const locked = (items: Item[]) => items.some((i) => i.locked);
export function selectedItems(p: Plan, ids: string[]) {
    const chosen = new Set(ids),
        groups = new Set(p.items.filter((i) => i.group && chosen.has(i.id)).map((i) => i.group));
    return p.items.filter((i) => chosen.has(i.id) || (i.group && groups.has(i.group)));
}
export function unitsOf(items: Item[]) {
    const groups = new Map<string, Item[]>();
    for (const i of items) {
        const key = i.group ? 'g:' + i.group : i.id;
        const list = groups.get(key) ?? [];
        list.push(i);
        groups.set(key, list);
    }
    return [...groups.values()];
}
export function translate(items: Item[], delta: Point) {
    if (locked(items)) return;
    for (const i of items) Object.assign(i, plus(i, delta));
}
export function rotate(items: Item[], degrees: number) {
    if (!items.length || locked(items)) return;
    const c = center(pointsOf(items)),
        u = direction(degrees),
        v = normal(u);
    for (const i of items) {
        const d = sub(i, c);
        Object.assign(i, plus(plus(c, u, d.x), v, d.y));
        i.angle = (i.angle + degrees) % 360;
    }
}
export function wallGap(items: Item[], w: Wall) {
    const u = normal(axis(w)),
        s = span(pointsOf(items), u),
        at = dot(w.a, u),
        sign = s.center >= at ? 1 : -1;
    return { gap: sign * (s.center - at) - s.size / 2 - w.width / 2, vector: plus({ x: 0, y: 0 }, u, sign) };
}
export type Alignment = 'min' | 'center' | 'max' | 'distribute' | 'gap';
export function arrange(items: Item[], axis: 'x' | 'y', op: Alignment, gap = 0, anchor?: string) {
    const units = unitsOf(items)
        .map((list) => ({ list, ...box(pointsOf(list))[axis] }))
        .sort((a, b) => a.center - b.center);
    if (units.length < 2) return;
    const fixed =
        units.find((g) => locked(g.list)) ?? units.find((g) => g.list.some((i) => i.id === anchor)) ?? units[0];
    function shift(g: typeof fixed, n: number) {
        translate(g.list, { x: axis === 'x' ? n : 0, y: axis === 'y' ? n : 0 });
    }
    if (op === 'gap') {
        const at = units.indexOf(fixed);
        for (const sign of [-1, 1]) {
            let edge = sign === 1 ? fixed.max : fixed.min;
            for (let j = at + sign; units[j]; j += sign) {
                const g = units[j],
                    delta = edge + sign * gap - (sign === 1 ? g.min : g.max);
                shift(g, delta);
                edge = (sign === 1 ? g.max : g.min) + (locked(g.list) ? 0 : delta);
            }
        }
    } else if (op === 'distribute') {
        let first = 0;
        for (let j = 1; j < units.length; j++) {
            if (j < units.length - 1 && !locked(units[j].list)) continue;
            const inner = units.slice(first + 1, j),
                space = (units[j].min - units[first].max - inner.reduce((n, g) => n + g.size, 0)) / (j - first);
            let edge = units[first].max;
            for (const g of inner) {
                shift(g, edge + space - g.min);
                edge += space + g.size;
            }
            first = j;
        }
    } else for (const g of units) shift(g, fixed[op] - g[op]);
}
export type Pattern = { cols: number; rows: number; along: number; across: number; angle: number };
export function repeat(items: Item[], pattern: Pattern, remaining = 1000 - items.length) {
    const { cols, rows, along, across, angle } = pattern;
    if (
        !items.length ||
        !Number.isInteger(cols) ||
        !Number.isInteger(rows) ||
        cols < 1 ||
        rows < 1 ||
        rows * cols < 2 ||
        items.length * (cols * rows - 1) > remaining ||
        ![along, across, angle].every(Number.isFinite) ||
        along < 0 ||
        across < 0
    )
        return;
    const u = direction(angle),
        v = normal(u),
        points = pointsOf(items);
    const dx = span(points, u).size + along,
        dy = span(points, v).size + across,
        copies: Item[] = [];
    for (let r = 0; r < rows; r++)
        for (let c = 0; c < cols; c++) {
            if (!r && !c) continue;
            const groups = new Map<string, string>();
            for (const i of items) {
                if (i.group && !groups.has(i.group)) groups.set(i.group, id());
                const at = plus(plus(i, u, dx * c), v, dy * r);
                if (Math.max(Math.abs(at.x), Math.abs(at.y)) > 2000) return;
                copies.push({
                    ...structuredClone(i),
                    ...at,
                    id: id(),
                    group: i.group ? groups.get(i.group) : undefined,
                });
            }
        }
    return { copies, width: dx * cols - along, depth: dy * rows - across };
}
export function patternConflicts(p: Plan, copies: Item[]) {
    const index = new SpatialIndex(obstacles({ ...p, items: [...p.items, ...copies] }));
    return copies
        .filter(solid)
        .filter((i) => placementIssue(p, body(i), index))
        .map((i) => i.id);
}
export type GuideLine = { from: Point; to: Point };
export function placement(
    p: Plan,
    items: Item[],
    source: Item,
    q: Point,
    tol: number,
    shift: boolean,
    index: SpatialIndex,
) {
    let delta = sub(q, source);
    const constrained = shift ? (Math.abs(delta.x) >= Math.abs(delta.y) ? 'y' : 'x') : undefined;
    if (constrained) delta[constrained] = 0;
    const original = pointsOf(items),
        points = original.map((pt) => plus(pt, delta));
    const skip = new Set(items.map((i) => i.id));
    const nearby = index.near(points, Math.max(3, tol));
    let wall: { d: number; u: Point; at: Point } | undefined;
    const lines: GuideLine[] = [];
    for (const w of p.walls) {
        const along = axis(w),
            u = normal(along),
            range = span(points, along),
            a = dot(w.a, along);
        if (range.max < a || range.min > a + length(sub(w.b, w.a))) continue;
        const s = span(points, u),
            at = dot(w.a, u),
            sign = s.center > at ? 1 : -1;
        const d = at + sign * (w.width / 2 + s.size / 2) - s.center;
        if (Math.abs(d) < Math.abs(wall?.d ?? tol) && (!constrained || Math.abs(u[constrained]) < 1e-8))
            wall = { d, u, at: plus(w.a, u, (sign * w.width) / 2) };
    }
    if (wall) {
        delta = plus(delta, wall.u, wall.d);
        const v = normal(wall.u);
        lines.push({ from: plus(wall.at, v, -3000), to: plus(wall.at, v, 3000) });
    }
    for (const k of ['x', 'y'] as const) {
        if (k === constrained || (wall && Math.abs(wall.u[k]) > 1e-8)) continue;
        const u = k === 'x' ? horizontal : vertical,
            s = span(points, u);
        let best = tol,
            amount = 0,
            target = 0;
        for (const b of nearby) {
            if (b.kind !== 'item' || skip.has(b.id)) continue;
            const other = b.bounds[k];
            for (const [a, z] of [
                [s.center, other.center],
                [s.min, other.min],
                [s.max, other.max],
                [s.min, other.max],
                [s.max, other.min],
            ]) {
                if (Math.abs(z - a) < best) {
                    best = Math.abs(z - a);
                    amount = z - a;
                    target = z;
                }
            }
        }
        if (best < tol) {
            delta[k] += amount;
            const v = normal(u),
                c = plus({ x: 0, y: 0 }, u, target);
            lines.push({ from: plus(c, v, -3000), to: plus(c, v, 3000) });
        }
    }
    const moved = items.map((i) => ({ ...i, ...plus(i, delta) }));
    let warning;
    for (const i of moved)
        if (solid(i)) {
            warning = placementIssue(p, body(i), index, skip);
            if (warning) break;
        }
    const gaps = new Map<string, ReturnType<typeof polygonGap>>();
    for (const b of nearby) {
        if (skip.has(b.id) || !(b.kind === 'item' || b.kind === 'wall')) continue;
        for (const i of moved) {
            const d = polygonGap(footprint(i), b.points);
            if (d.distance < (gaps.get(b.kind)?.distance ?? Infinity)) gaps.set(b.kind, d);
        }
    }
    return { pos: plus(source, delta), delta, lines, moved, warning, gaps: [...gaps.values()] };
}
