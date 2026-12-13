import { test, expect } from '@playwright/test';
import { blank, rooms, calibrate, blocked, furniture } from '../../resources/js/planner/model';
test('split intersections, trace angled rooms and preserve real furniture dimensions', () => {
    const p = blank('test');
    p.walls = [
        [0, 0, 6, 0],
        [6, 0, 6, 4],
        [6, 4, 0, 4],
        [0, 4, 0, 0],
        [3, 0, 3, 4],
        [0, 0, 6, 4],
    ].map(([x, y, u, v], i) => ({
        id: String(i),
        a: { x, y },
        b: { x: u, y: v },
        width: 0.1,
        height: 3,
        color: '#ffffff',
    }));
    const areas = rooms(p.walls)
        .map((r) => r.area)
        .sort((a, b) => a - b);
    expect(areas).toEqual([3, 3, 9, 9]);
    p.openings.push({ id: 'door', kind: 'Door', wall: '0', at: 2, width: 1, height: 2, sill: 0 });
    expect(blocked({ x: 2, y: 0 }, p)).toBe(false);
    expect(blocked({ x: 1, y: 0 }, p)).toBe(true);
    const chair = furniture('Chair', { x: 1, y: 2 });
    p.items.push({ ...chair });
    expect(blocked(chair, p)).toBe(true);
    calibrate(p, 2);
    expect(p.items[0].width).toBe(chair.width);
    expect(p.items[0].x).toBe(2);
    expect(p.openings[0].at).toBe(4);
    expect(rooms(p.walls).reduce((sum, r) => sum + r.area, 0)).toBe(96);
});
import { migrate, meters, rectangle, clearLength, split, join } from '../../resources/js/planner/precision';
test('clear dimensions, shared endpoints, angled corners and version migration', () => {
    const plan = blank('Room');
    rectangle(plan, { x: 0, y: 0 }, meters('400 cm'), meters('5,0 m'), meters('150 mm'));
    expect(rooms(plan.walls)[0].clear).toBe(20);
    expect(clearLength(plan.walls[0], plan.walls)).toBe(4);
    plan.version = 1;
    const v2 = migrate(plan);
    expect(v2).toEqual(migrate(plan));
    expect(v2.walls[0].end).toBe(v2.walls[1].start);
    expect(v2.walls[0].a).toEqual(plan.walls[0].a);
    expect(plan.version).toBe(1);
    expect(split(v2, v2.walls[0], 1)).toBe(true);
    expect(rooms(v2.walls)[0].clear).toBeCloseTo(20);
    expect(join(v2, v2.walls[0])).toBe(true);
    expect(rooms(v2.walls)[0].clear).toBeCloseTo(20);
});
import { market } from './market';
import { fits } from '../../resources/js/planner/model';
test('the traced Jeruzalémská perimeter closes and preserves storefront openings', () => {
    const p = market(),
        faces = rooms(p.walls);
    expect(faces).toHaveLength(1);
    expect(faces[0].clear).toBeGreaterThan(80);
    expect(faces[0].clear).toBeLessThan(faces[0].area);
    expect(p.walls.every((w) => fits(w, p.openings))).toBe(true);
});
import { moveWall, wall } from '../../resources/js/planner/precision';
test('moving an exterior wall preserves partition junctions', () => {
    const p = blank('partition');
    rectangle(p, { x: 0, y: 0 }, 5, 4);
    wall(p, { x: 2, y: 0 }, { x: 2, y: 4.15 });
    const top = structuredClone(p.walls[0]);
    moveWall(p, top, { x: 0, y: -1 }, { x: 5.15, y: -1 });
    expect(p.walls[4].a.y).toBe(-1);
    expect(rooms(p.walls)).toHaveLength(2);
});
