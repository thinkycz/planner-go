import { PDFDocument, rgb } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import fontURL from 'dejavu-fonts-ttf/ttf/DejaVuSans.ttf?url';
import { rooms, dist, type Plan, type Point } from './model';
import { clearSpan, format } from './precision';

export const scales = [20, 25, 50, 75, 100, 200];
export type Options = {
    paper: string;
    orientation: string;
    scale: number;
    dimensions: string;
    color: boolean;
    labels: boolean;
    objects: boolean;
};
const mm = 72 / 25.4;
const ink = rgb(0.13, 0.16, 0.17),
    gray = rgb(0.36, 0.39, 0.39),
    white = rgb(1, 1, 1);
const hex = (s: string) =>
    rgb(...([1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16) / 255) as [number, number, number]));
function local(p: Point, a: number) {
    const c = Math.cos(a),
        s = Math.sin(a);
    return (x: number, y: number) => ({ x: p.x + x * c - y * s, y: p.y + x * s + y * c });
}
type Shape = { points: Point[]; fill?: string; line: number; closed?: boolean };
function geometry(p: Plan, o: Options) {
    const shapes: Shape[] = [];
    function rect(at: ReturnType<typeof local>, x: number, y: number, w: number, h: number, fill: string, line = 0) {
        shapes.push({ points: [at(x, y), at(x + w, y), at(x + w, y + h), at(x, y + h)], fill, line, closed: true });
    }
    for (const i of p.items.toSorted((a, b) => a.height - b.height)) {
        const column = i.kind === 'Column';
        if (!column && !o.objects) continue;
        rect(
            local(i, (i.angle * Math.PI) / 180),
            -i.width / 2,
            -i.depth / 2,
            i.width,
            i.depth,
            column ? '#404647' : o.color ? i.color : '#f1f1f1',
            0.5,
        );
    }
    for (const w of p.walls) {
        const at = local(w.a, Math.atan2(w.b.y - w.a.y, w.b.x - w.a.x));
        rect(
            at,
            -w.width / 2,
            -w.width / 2,
            dist(w.a, w.b) + w.width,
            w.width,
            o.color ? w.color : '#24292b',
            o.color ? 0.6 : 0,
        );
    }
    for (const op of p.openings) {
        const w = p.walls.find((a) => a.id === op.wall);
        if (!w) continue;
        const at = local(w.a, Math.atan2(w.b.y - w.a.y, w.b.x - w.a.x)),
            x = op.at - op.width / 2;
        const glass = ['Window', 'Glazing'].includes(op.kind);
        rect(at, x, -w.width / 2, op.width, w.width, glass && o.color ? '#abe1ed' : '#ffffff', 0.45);
        if (glass || op.kind === 'Sliding')
            shapes.push({ points: [at(x, 0), at(x + op.width, 0)], line: op.kind === 'Glazing' ? 1.4 : 0.6 });
        if (['Door', 'Double'].includes(op.kind)) {
            const radius = op.kind === 'Double' ? op.width / 2 : op.width;
            for (const sign of op.kind === 'Double' ? [1, -1] : [op.hinge ? -1 : 1]) {
                const hinge = op.at - (sign * op.width) / 2;
                const curve = Array.from({ length: 25 }, (_, j) => {
                    const a = ((op.swing ?? 90) * Math.PI * j) / (180 * 24);
                    return at(hinge + sign * radius * Math.cos(a), radius * Math.sin(a));
                });
                shapes.push({ points: curve, line: 0.35 }, { points: [at(hinge, 0), curve[24]], line: 0.9 });
            }
        }
    }
    return shapes;
}
export function layout(p: Plan, o: Options) {
    const shapes = geometry(p, o);
    const pts = shapes.flatMap((s) => s.points);
    if (!pts.length) pts.push({ x: 0, y: 0 }, { x: 1, y: 1 });
    const xs = pts.map((a) => a.x),
        ys = pts.map((a) => a.y),
        x = Math.min(...xs),
        y = Math.min(...ys),
        w = Math.max(0.01, Math.max(...xs) - x),
        h = Math.max(0.01, Math.max(...ys) - y);
    const [short, long] = o.paper === 'A4' ? [210, 297] : [297, 420];
    const fit = (a: number, b: number) => Math.min((a - 46) / w, (b - 70) / h);
    const landscape =
        o.orientation === 'landscape' || (o.orientation === 'auto' && fit(long, short) > fit(short, long));
    const width = landscape ? long : short,
        height = landscape ? short : long,
        capacity = fit(width, height);
    const best = scales.find((n) => 1000 / n <= capacity) ?? 0;
    const scale = p.estimated ? 0 : o.scale === -1 ? best : o.scale;
    const factor = scale ? 1000 / scale : capacity;
    return { width, height, scale, best, valid: factor <= capacity, shapes, factor, x: x + w / 2, y: y + h / 2 };
}
let fontData: Promise<ArrayBuffer> | undefined;
export async function sheet(p: Plan, o: Options, cs: boolean) {
    const spec = layout(p, o);
    if (!spec.valid) throw Error('size');
    const doc = await PDFDocument.create();
    doc.registerFontkit(fontkit);
    fontData ??= fetch(fontURL)
        .then((r) => r.arrayBuffer())
        .catch((e) => {
            fontData = undefined;
            throw e;
        });
    const font = await doc.embedFont(await fontData, { subset: true });
    const W = spec.width * mm,
        H = spec.height * mm,
        page = doc.addPage([W, H]),
        s = spec.factor * mm;
    const t = (en: string, cz: string) => (cs ? cz : en);
    function point(q: Point) {
        return { x: W / 2 + (q.x - spec.x) * s, y: H / 2 + 12 * mm - (q.y - spec.y) * s };
    }
    function line(a: Point, b: Point, thickness = 0.5) {
        page.drawLine({ start: a, end: b, thickness, color: ink });
    }
    function text(value: string, x: number, y: number, size: number, max: number, center = false) {
        const str = value.replace(/[\r\n\t]/g, ' ');
        const width = font.widthOfTextAtSize(str, size);
        const actual = Math.min(width, max);
        page.drawText(str, {
            font,
            x: center ? x - actual / 2 : x,
            y,
            size: (size * actual) / Math.max(width, 0.01),
            color: ink,
        });
    }
    function polygon(pts: Point[], fill: string) {
        page.drawSvgPath(
            pts
                .map((q, j) => {
                    const a = point(q);
                    return (j ? 'L' : 'M') + a.x + ' ' + -a.y;
                })
                .join(' ') + ' Z',
            { color: hex(fill) },
        );
    }
    const faces = rooms(p.walls);
    if (o.color) for (const r of faces) polygon(r.points, p.rooms[r.id]?.floor ?? '#f6f2ec');
    for (const shape of spec.shapes) {
        if (shape.fill) polygon(shape.points, shape.fill);
        if (shape.line) {
            const path = shape.points.map(point);
            if (shape.closed) path.push(path[0]);
            for (let j = 1; j < path.length; j++) line(path[j - 1], path[j], shape.line);
        }
    }
    const occupied: { x: number; y: number; w: number; h: number }[] = [];
    function label(q: Point, lines: string[], size: number) {
        const w = Math.min(110, Math.max(...lines.map((a) => font.widthOfTextAtSize(a, size)))) + 5,
            h = (size + 2) * lines.length + 2;
        for (let j = 0; j < 500; j++) {
            const angle = j * 2.4,
                radius = 5 * Math.sqrt(j),
                x = Math.min(W - 13 * mm - w / 2, Math.max(13 * mm + w / 2, q.x + radius * Math.cos(angle))),
                y = Math.min(H - 13 * mm - h / 2, Math.max(37 * mm + h / 2, q.y + radius * Math.sin(angle)));
            if (occupied.some((b) => Math.abs(b.x - x) < (b.w + w) / 2 && Math.abs(b.y - y) < (b.h + h) / 2)) continue;
            occupied.push({ x, y, w, h });
            if (Math.hypot(x - q.x, y - q.y) > 6) line(q, { x, y }, 0.3);
            page.drawRectangle({ x: x - w / 2, y: y - h / 2, width: w, height: h, color: white, opacity: 0.94 });
            lines.forEach((v, i) => text(v, x, y + h / 2 - (i + 1) * (size + 2) + 1, size, w - 4, true));
            return;
        }
        throw Error('crowded');
    }
    if (o.labels)
        faces.forEach((r, i) =>
            label(
                point(r.center),
                [
                    p.rooms[r.id]?.name || t('Room ', 'Místnost ') + (i + 1),
                    (o.dimensions === 'axis' ? r.area : r.clear).toFixed(2) + ' m²',
                ],
                8,
            ),
        );
    if (o.dimensions !== 'none')
        for (const w of p.walls) {
            const len = dist(w.a, w.b),
                at = local(w.a, Math.atan2(w.b.y - w.a.y, w.b.x - w.a.x)),
                d = -w.width / 2 - (5 * mm) / s;
            const { start, end } = o.dimensions === 'axis' ? { start: 0, end: len } : clearSpan(w, p.walls);
            const measured = end - start;
            if (measured <= 0) continue;
            line(point(at(start, d)), point(at(end, d)), 0.35);
            for (const x of [start, end]) line(point(at(x, d - 3 / s)), point(at(x, d + 3 / s)), 0.5);
            label(point(at((start + end) / 2, d)), [format(measured, p.unit)], 7);
        }
    const margin = 12 * mm;
    page.drawRectangle({
        x: margin,
        y: margin,
        width: W - 2 * margin,
        height: H - 2 * margin,
        borderWidth: 0.6,
        borderColor: gray,
    });
    line({ x: margin, y: 35 * mm }, { x: W - margin, y: 35 * mm });
    text(p.name || t('Untitled', 'Bez názvu'), 16 * mm, 28 * mm, 12, W - 103 * mm);
    const total = faces.reduce((sum, r) => sum + r.clear, 0);
    text(
        t('Usable area', 'Užitná plocha') +
            '  ' +
            total.toFixed(2) +
            ' m²   ·   ' +
            new Date().toLocaleDateString(cs ? 'cs-CZ' : 'en-GB'),
        16 * mm,
        22 * mm,
        9,
        W - 105 * mm,
    );
    const note = p.estimated
        ? t('ESTIMATED DIMENSIONS · PREVIEW ONLY', 'ODHADOVANÉ ROZMĚRY · POUZE NÁHLED')
        : spec.scale
          ? t('Print at actual size (100%)', 'Tisk ve skutečné velikosti (100 %)')
          : t('UNSCALED PREVIEW', 'NÁHLED BEZ MĚŘÍTKA');
    text(note, 16 * mm, 16 * mm, p.estimated ? 10 : 8, W - 102 * mm);
    const bx = W - 80 * mm;
    text(
        o.paper + '   ·   ' + (spec.scale ? '1:' + spec.scale : t('Not to scale', 'Bez měřítka')),
        bx,
        28 * mm,
        10,
        64 * mm,
    );
    if (spec.scale) {
        const metres = spec.scale / 20,
            b = metres * s;
        line({ x: bx, y: 20 * mm }, { x: bx + b, y: 20 * mm }, 1.6);
        for (let j = 0; j <= 5; j++) line({ x: bx + (b * j) / 5, y: 19 * mm }, { x: bx + (b * j) / 5, y: 21 * mm });
        text('0', bx, 16 * mm, 7, 30);
        text(metres + ' m', bx + b, 16 * mm, 7, 42, true);
    }
    return doc.save();
}
