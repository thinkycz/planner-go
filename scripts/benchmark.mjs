// Synthetic data only. No user-supplied path or URL is read.
import { PDFDocument, rgb } from 'pdf-lib';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { createCanvas } from '@napi-rs/canvas';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { writeFile, readFile } from 'node:fs/promises';
const fonts = fileURLToPath(new URL('../node_modules/pdfjs-dist/standard_fonts/', import.meta.url));
const hashes = [];
for (let n = 0; n < 50; n++) {
    const k = n % 10,
        shop = Math.floor(n / 10) % 2 === 1,
        difficult = n >= 40;
    const width = (shop ? 14 : 9) + k * 0.5,
        height = 7 + (n % 4),
        x = 2 + width,
        y = height + 2,
        divide = 3 + width * (0.23 + 0.07 * (k % 5));
    const walls = [],
        openings = [];
    const line = (x1, y1, x2, y2) => walls.push({ x1, y1, x2, y2, thickness: k % 2 ? 0.15 : 0.19 }) - 1;
    const opening = (wall, kind, at, width) => openings.push({ wall, kind, at, width });
    const inset = k % 3 === 1 ? 2 : 0;
    line(2, 2, x - inset, 2);
    if (inset) line(x - inset, 2, x, 4);
    line(x, 2 + inset, x, y);
    line(x, y, 2, y);
    line(2, y, 2, 2);
    const span = width - inset,
        partitioned = !shop || k % 2;
    const seam = partitioned ? divide - 2 : 0;
    const start = span - seam > seam ? seam : 0,
        end = start ? span : seam || span;
    opening(0, shop ? 'Glazing' : 'Window', (start + end) / 2, Math.min(shop ? 4 : 1.6, end - start - 0.4));
    opening(walls.length - 2, shop ? 'Double' : 'Door', 1.8, shop ? 1.6 : 0.9);
    opening(walls.length - 1, 'Window', height - 2, 1.3);
    if (!shop || k % 2) opening(line(divide, 2, divide, y), 'Door', height * 0.4, 0.9);
    if (!shop && k % 3) opening(line(2, y - 2.7, divide, y - 2.7), 'Passage', 1.5, 1.1);
    if (k % 2 === 0) opening(line(x, 5, x - 2.5, 5), 'Door', 1.3, 0.85);
    // Reference faces are defined from the drawing dimensions, independently of recognition and repairs.
    const partition = !shop || k % 2,
        lower = !shop && k % 3;
    const west = partition ? divide : 2;
    const polygons = [[[west, 2], [x - inset, 2], ...(inset ? [[x, 4]] : []), [x, y], [west, y]]];
    const adjacency = [];
    if (partition) {
        const cut = lower ? y - 2.7 : y;
        polygons.push([
            [2, 2],
            [divide, 2],
            [divide, cut],
            [2, cut],
        ]);
        adjacency.push([0, 1]);
        if (lower) {
            polygons.push([
                [2, cut],
                [divide, cut],
                [divide, y],
                [2, y],
            ]);
            adjacency.push([1, 2], [0, 2]);
        }
    }
    const entrances = [1];
    if (k === 5 || k === 8) {
        const cut = y - 2.1;
        opening(line(west, cut, x, cut), 'Door', (x - west) / 2, 0.85);
        const bottom = polygons.length;
        polygons[0].at(-1)[1] = cut;
        polygons[0].at(-2)[1] = cut;
        polygons.push([
            [west, cut],
            [x, cut],
            [x, y],
            [west, y],
        ]);
        adjacency.push([0, bottom]);
        if (partition) adjacency.push([lower ? 2 : 1, bottom]);
    }
    const doc = await PDFDocument.create(),
        u = 50,
        W = (x + 2) * u,
        H = (y + 2) * u;
    const sheet = doc.addPage([W, H]);
    const point = (x, y) => ({ x: x * u, y: H - y * u });
    const stroke = (a, b, thickness, color) =>
        sheet.drawLine({ start: point(...a), end: point(...b), thickness, color });
    const ink = rgb(0.08, 0.11, k % 2 ? 0.25 : 0.12),
        white = rgb(1, 1, 1);
    for (const w of walls) stroke([w.x1, w.y1], [w.x2, w.y2], w.thickness * u, ink);
    for (const o of openings) {
        const w = walls[o.wall],
            r = Math.atan2(w.y2 - w.y1, w.x2 - w.x1);
        const pos = (d, h = 0) => [w.x1 + Math.cos(r) * d - Math.sin(r) * h, w.y1 + Math.sin(r) * d + Math.cos(r) * h];
        const a = o.at - o.width / 2,
            b = o.at + o.width / 2;
        stroke(pos(a), pos(b), 12, white);
        if (['Window', 'Glazing'].includes(o.kind)) {
            for (const h of [-0.045, 0.045]) stroke(pos(a, h), pos(b, h), 1.3, ink);
        }
        if (o.kind.includes('Door') || o.kind === 'Double') {
            const len = o.kind === 'Double' ? o.width / 2 : o.width;
            for (const sign of o.kind === 'Double' ? [1, -1] : [1]) {
                const hinge = sign === 1 ? a : b;
                stroke(pos(hinge), pos(hinge, len), 1.7, ink);
                const arc = (j) =>
                    pos(hinge + sign * len * Math.cos((j * Math.PI) / 32), len * Math.sin((j * Math.PI) / 32));
                for (let i = 0; i < 16; i++) stroke(arc(i), arc(i + 1), 0.6, ink);
            }
        }
    }
    if (!difficult || k < 4) {
        for (const [a, b] of [
            [
                [2, 1],
                [x - inset, 1],
            ],
            [
                [1, 2],
                [1, y],
            ],
        ]) {
            stroke(a, b, 0.8, ink);
            for (const [x, y] of [a, b]) stroke([x - 0.1, y + 0.1], [x + 0.1, y - 0.1], 1, ink);
            const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
            sheet.drawText(k % 2 ? d.toFixed(2) + ' m' : String(Math.round(d * 1000)), {
                ...point((a[0] + b[0]) / 2 - 0.45, (a[1] + b[1]) / 2 - 0.15),
                size: 11,
            });
        }
    }
    if (k % 2 === 0) sheet.drawText(shop ? 'SHOP  /  01' : 'UNIT  /  01', { ...point(2, y + 1), size: 12 });
    if (k % 3 === 2) sheet.drawText('A', { ...point(x - 1.6, y - 1), size: 16 });
    const pdf = await doc.save(),
        scan = n >= 20;
    const task = getDocument({ data: pdf.slice(), standardFontDataUrl: fonts, verbosity: 0 });
    const page = await (await task.promise).getPage(1);
    const viewport = page.getViewport({ scale: scan ? 1 : 1.6 });
    const c = createCanvas(Math.round(viewport.width), Math.round(viewport.height)),
        ctx = c.getContext('2d');
    await page.render({ canvas: c, canvasContext: ctx, viewport }).promise;
    await task.destroy();
    if (scan) {
        const d = ctx.getImageData(0, 0, c.width, c.height);
        for (let i = 0; i < d.data.length; i += 4) {
            const gray = Math.floor(0.93 * d.data[i] + ((i * 31) % 23) * 0.68);
            d.data.fill(gray, i, i + 3);
        }
        ctx.putImageData(d, 0, 0);
    }
    if (difficult && k % 2) {
        ctx.translate(c.width, c.height);
        ctx.rotate(Math.PI);
        ctx.drawImage(c, 0, 0);
        for (const poly of polygons)
            for (const v of poly) {
                v[0] = x + 2 - v[0];
                v[1] = y + 2 - v[1];
            }
        for (const w of walls) {
            w.x1 = x + 2 - w.x1;
            w.x2 = x + 2 - w.x2;
            w.y1 = y + 2 - w.y1;
            w.y2 = y + 2 - w.y2;
        }
    }
    if (difficult && k >= 7) {
        ctx.fillStyle = '#eee';
        ctx.fillRect(100, 50, 175, 160);
    }
    const jpeg = c.toBuffer('image/jpeg', scan ? 78 : 95);
    const label = {
        id: n,
        format: scan ? 'scan' : 'pdf',
        polygons,
        adjacency,
        entrances,
        dimensions: walls.map((w) => Math.hypot(w.x2 - w.x1, w.y2 - w.y1)),
        group: difficult ? 'difficult' : k >= 8 || n === 7 || n === 17 ? 'held-out' : 'development',
        purpose: shop ? 'Shop' : 'Apartment',
        width: x + 2,
        walls,
        openings,
    };
    const hash = createHash('sha256').update(JSON.stringify(label)).update(jpeg).digest('hex');
    hashes.push(hash);
    label.hash = hash;
    if (process.argv[2] && process.argv[2] !== '--freeze') {
        const path = process.argv[2] + '/' + n;
        await writeFile(path + '.json', JSON.stringify(label));
        await writeFile(path + (scan ? '.jpg' : '.pdf'), scan ? jpeg : pdf);
    }
    if (process.argv[2] !== '--freeze') console.log(JSON.stringify({ ...label, data: jpeg.toString('base64') }));
}

const manifest = new URL('./benchmark.sha256', import.meta.url),
    digest = hashes.join('\n') + '\n';
if (process.argv[2] === '--freeze') await writeFile(manifest, digest);
else if ((await readFile(manifest, 'utf8')) !== digest)
    throw new Error('Fixture drift. Review the renderer, labels and source images before updating the manifest.');
