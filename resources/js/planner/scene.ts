import * as T from 'three';
import clip, { type Polygon } from 'polygon-clipping';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { planks, tiles, texture } from './surfaces';
import { fixed, catalog, type Coating, bounds, dist, finish, rooms, type Plan, type Item } from './model';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
export function build(p: Plan) {
    const scene = new T.Scene(),
        roof = new T.Group(),
        walls = new T.Group(),
        items = new T.Group(),
        outside = new T.Group();
    scene.add(roof, walls, items, outside);
    scene.background = new T.Color('#eef0eb');
    const materials = new Map<string, T.MeshStandardMaterial>();
    const cube = new T.BoxGeometry();
    function mat(color: string) {
        if (!materials.has(color))
            materials.set(
                color,
                new T.MeshStandardMaterial({
                    color: color === 'glass' ? '#87c5d5' : color,
                    roughness: color === 'glass' ? 0.13 : 0.72,
                    depthWrite: color !== 'glass',
                    side: T.DoubleSide,
                    transparent: color === 'glass',
                    opacity: color === 'glass' ? 0.3 : 1,
                }),
            );
        const m = materials.get(color)!;
        if (color === 'glass') m.color.set('#87c5d5');
        return m;
    }
    const maps = new Set<T.Texture>();
    const doors = new Map<string, { set: (angle: number) => void; open: boolean; angle: number }>();
    const tasks: Promise<void>[] = [];
    const assets = new Map<string, Promise<T.Group>>();
    const loader = new GLTFLoader();
    let disposed = false;
    function surface(c: Coating | undefined, color: string, w = 1, h = 1) {
        if (!c?.material) return mat(color);
        const key = JSON.stringify([c, w, h]);
        if (!materials.has(key)) {
            const map = texture(c.material);
            map.repeat.multiply(new T.Vector2(w / (c.repeat || 1), h / (c.repeat || 1)));
            map.rotation = ((c.rotation ?? 0) * Math.PI) / 180;
            maps.add(map);
            const glass = c.material === 'Glass';
            materials.set(
                key,
                new T.MeshStandardMaterial({
                    map,
                    color: c.tint || color,
                    bumpMap: glass ? null : map,
                    bumpScale: c.material === 'Fabric' ? 0.004 : 0.012,
                    metalness: c.metal ?? 0,
                    roughness: c.roughness ?? 0.6,
                    side: T.DoubleSide,
                    transparent: glass,
                    depthWrite: !glass,
                    opacity: glass ? 0.38 : 1,
                }),
            );
        }
        return materials.get(key)!;
    }
    function box(
        g: T.Object3D,
        x: number,
        y: number,
        z: number,
        w: number,
        h: number,
        d: number,
        color: string,
        round = false,
    ) {
        const mesh = new T.Mesh(round ? new RoundedBoxGeometry(w, h, d, 2, 0.045) : cube, mat(color));
        if (!round) mesh.scale.set(w, h, d);
        mesh.position.set(x, y, z);
        mesh.receiveShadow = true;
        mesh.castShadow = color !== 'glass';
        g.add(mesh);
        return mesh;
    }
    const boards = planks(),
        tile = tiles();
    const outlines: Polygon[] = [];
    for (const r of rooms(p.walls)) {
        const f = p.rooms[r.id] ?? finish;
        outlines.push([r.points.map((pt) => [pt.x, -pt.y])]);
        const geo = new T.ShapeGeometry(new T.Shape(r.points.map((a) => new T.Vector2(a.x, -a.y))));
        for (const ceiling of [false, true]) {
            const material = ceiling ? mat(f.ceiling) : mat(f.floor).clone();
            if (!ceiling) {
                material.map = f.surface === 'smooth' ? null : f.surface === 'tile' ? tile : boards;
                materials.set('floor' + r.id, material);
            }
            const m = new T.Mesh(
                geo,
                ceiling && f.ceilingFinish
                    ? surface(f.ceilingFinish, f.ceiling)
                    : !ceiling && f.floorFinish
                      ? surface(f.floorFinish, f.floor)
                      : material,
            );
            m.rotation.x = -Math.PI / 2;
            m.position.y = ceiling ? p.height : 0;
            m.receiveShadow = true;
            (ceiling ? roof : scene).add(m);
        }
    }
    if (outlines.length) {
        const combined = clip.union(outlines[0], ...outlines.slice(1));
        for (const [ring, ...holes] of combined) {
            const shape = new T.Shape(ring.map(([x, y]) => new T.Vector2(x, y)));
            shape.holes = holes.map((h) => new T.Path(h.map(([x, y]) => new T.Vector2(x, y))));
            const cap = new T.Mesh(new T.ExtrudeGeometry(shape, { depth: 0.13, bevelEnabled: false }), mat('#666c6d'));
            cap.rotation.x = -Math.PI / 2;
            cap.position.y = p.height + 0.001;
            cap.receiveShadow = true;
            roof.add(cap);
        }
    }
    for (const wall of p.walls) {
        const { a, b, width: d, height: h, color } = wall,
            len = dist(a, b);
        const g = new T.Group();
        g.position.set(a.x, 0, a.y);
        g.rotation.y = -Math.atan2(b.y - a.y, b.x - a.x);
        walls.add(g);
        const base = new T.Group();
        base.position.copy(g.position);
        base.rotation.copy(g.rotation);
        scene.add(base);
        g.userData.mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        g.userData.axis = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
        function block(l: number, r: number, bottom = 0, top = h) {
            if (r > l && top > bottom) {
                if (bottom === 0) box(base, (l + r) / 2, 0.046, 0, r - l, 0.092, d + 0.004, '#7d807b');
                const blockMesh = box(g, (l + r) / 2, (bottom + top) / 2, 0, r - l, top - bottom, d, color) as T.Mesh;
                if (wall.left || wall.right)
                    blockMesh.material = [
                        mat(color),
                        mat(color),
                        mat(color),
                        mat(color),
                        surface(wall.left, color, r - l, top - bottom),
                        surface(wall.right, color, r - l, top - bottom),
                    ];
                if (!bottom) box(g, (l + r) / 2, 0.045, 0, r - l, 0.09, d + 0.025, '#ded6c9');
            }
        }
        let last = -d / 2;
        for (const o of p.openings.filter((o) => o.wall === wall.id).sort((a, b) => a.at - b.at)) {
            const l = o.at - o.width / 2,
                r = l + o.width,
                top = o.height + o.sill;
            block(last, l);
            block(l, r, 0, o.sill);
            block(l, r, top);
            last = r;
            if (o.kind === 'Passage') continue;
            const glass = ['Window', 'Glazing'].includes(o.kind),
                trim = glass ? '#374549' : '#b89b78';
            for (const x of [l, r]) box(g, x, o.sill + o.height / 2, 0, 0.055, o.height, d + 0.035, trim);
            box(g, o.at, top, 0, o.width, 0.06, d + 0.04, trim);
            if (glass) {
                box(g, o.at, o.sill + o.height / 2, 0, o.width, o.height, 0.015, 'glass');
                const panes = Math.max(1, Math.ceil(o.width / 1.35));
                for (let i = 1; i < panes; i++)
                    box(g, l + (i * o.width) / panes, o.sill + o.height / 2, 0, 0.038, o.height, 0.072, trim);
                if (o.kind === 'Glazing' && o.height > 2.25) box(g, o.at, top - 0.42, 0, o.width, 0.042, 0.08, trim);
                if (o.kind === 'Window' && o.sill > 0.1)
                    box(g, o.at, o.sill - 0.035, 0, o.width + 0.1, 0.045, d + 0.17, '#ddd7c9');
                box(g, o.at, o.sill, 0, o.width, 0.05, d + 0.09, trim);
            } else {
                const count = o.kind === 'Double' ? 2 : 1,
                    leafWidth = o.width / count;
                const set: ((a: number) => void)[] = [];
                for (let j = 0; j < count; j++) {
                    const pivot = new T.Group(),
                        reverse = j === 0 ? o.hinge : !o.hinge,
                        sign = reverse ? -1 : 1;
                    pivot.position.x = reverse ? r : l;
                    g.add(pivot);
                    const leaf = box(pivot, (sign * leafWidth) / 2, o.height / 2, 0, leafWidth, o.height, 0.046, trim);
                    leaf.userData.door = o.id;
                    box(pivot, sign * (leafWidth - 0.09), 1, 0, 0.065, 0.044, 0.16, '#424648');
                    set.push((deg) => {
                        if (o.kind === 'Sliding') {
                            pivot.position.x = (reverse ? r : l) - sign * leafWidth * Math.min(1, Math.abs(deg) / 90);
                            pivot.position.z = d / 2 + 0.03;
                        } else pivot.rotation.y = (-sign * deg * Math.PI) / 180;
                    });
                }
                const angle = o.swing ?? 90;
                set.forEach((fn) => fn(angle));
                doors.set(o.id, {
                    angle: angle || 90,
                    open: Math.abs(angle) >= 45,
                    set: (v) => set.forEach((fn) => fn(v)),
                });
            }
        }
        block(last, len + d / 2);
    }
    function furnish(i: Item) {
        const { width: w, depth: d, height: h, color: c } = i,
            k = catalog[i.kind][6];
        const g = new T.Group();
        g.position.set(i.x, i.kind === 'Pendant' ? p.height - h : i.kind === 'MirrorCabinet' ? 1.1 : 0, i.y);
        g.rotation.y = (-i.angle * Math.PI) / 180;
        g.name = i.kind;
        (k === 'Column' ? scene : items).add(g);
        if (fixed(i.kind)) {
            const url = '/catalog/v2/' + i.kind + '.glb';
            if (!assets.has(url))
                assets.set(
                    url,
                    loader.loadAsync(url).then((a) => a.scene),
                );
            tasks.push(
                assets
                    .get(url)!
                    .then((template) => {
                        if (disposed) return;
                        const model = template.clone();
                        const bbox = new T.Box3().setFromObject(model),
                            sz = bbox.getSize(new T.Vector3()),
                            center = bbox.getCenter(new T.Vector3());
                        model.scale.set(w / sz.x, h / sz.y, d / sz.z);
                        model.position.set(
                            -center.x * model.scale.x,
                            -bbox.min.y * model.scale.y,
                            -center.z * model.scale.z,
                        );
                        model.traverse((o) => {
                            if (o instanceof T.Mesh) {
                                const material = o.material as T.MeshStandardMaterial;
                                if (material.name === 'fabric') o.material = surface(i.coating, c);
                                o.castShadow = true;
                                o.receiveShadow = true;
                            }
                        });
                        g.children.forEach((child) => {
                            if (child instanceof T.Mesh && child.geometry !== cube)
                                (child.geometry as T.BufferGeometry).dispose();
                        });
                        g.clear();
                        g.add(model);
                    })
                    .catch(() => undefined),
            );
        }
        function part(x: number, y: number, z: number, a: number, b: number, e: number, color = c, soft = false) {
            const mesh = box(g, x * w, y * h, z * d, w * a, h * b, d * e, color, soft);
            if (color === c && i.coating) mesh.material = surface(i.coating, c, w * a, h * b);
            return mesh;
        }
        const oak = '#ab8059',
            cream = '#faf3e6',
            dark = '#34424a';
        if (i.kind === 'QueueBarrier') {
            for (const x of [-0.4, 0.4]) {
                part(x, 0.03, 0, 0.2, 0.06, 1, dark, true);
                part(x, 0.51, 0, 0.04, 0.98, 0.2, dark);
            }
            part(0, 0.87, 0, 0.8, 0.075, 0.05);
            return;
        }
        if (i.kind === 'MenuBoard' || i.kind === 'Whiteboard') {
            const frame = i.kind === 'MenuBoard' ? oak : dark;
            for (const x of [-0.47, 0.47]) {
                part(x, 0.52, 0, 0.04, 0.96, 0.08, frame);
                part(x, 0.025, 0, 0.055, 0.05, 1, frame);
            }
            part(0, 0.64, 0, 0.93, 0.69, 0.07);
            for (const y of [0.29, 0.99]) part(0, y, 0, 1, 0.02, 0.12, frame);
            if (i.kind === 'MenuBoard')
                for (let j = 0; j < 6; j++)
                    part(-0.05, 0.86 - j * 0.085, 0.042, j % 2 ? 0.54 : 0.69, 0.012, 0.01, cream);
            return;
        }
        if (i.kind === 'RetailBin') {
            for (const x of [-0.47, 0.47]) for (const z of [-0.45, 0.45]) part(x, 0.5, z, 0.055, 1, 0.065, dark);
            part(0, 0.59, 0, 1, 0.04, 1);
            for (const side of [-0.48, 0.48])
                for (const y of [0.69, 0.89]) {
                    part(0, y, side, 1, 0.17, 0.04);
                    part(side, y, 0, 0.04, 0.17, 1);
                }
            for (let j = 0; j < 12; j++)
                part(
                    ((j % 4) - 1.5) * 0.216,
                    0.76,
                    (Math.floor(j / 4) - 1) * 0.29,
                    0.19,
                    0.28,
                    0.24,
                    j % 3 ? '#cec28a' : '#d18b53',
                    true,
                );
            return;
        }
        if (i.kind === 'ShoeRack' || i.kind === 'KitchenCart') {
            for (const x of [-0.46, 0.46]) for (const z of [-0.42, 0.42]) part(x, 0.5, z, 0.06, 1, 0.1, dark);
            for (const y of [0.11, 0.54, 0.96]) part(0, y, 0, 1, 0.08, 1, y > 0.9 ? oak : c);
            return;
        }
        if (i.kind === 'PrinterStand' || i.kind === 'Sideboard') {
            const top = i.kind === 'PrinterStand' ? 0.65 : 1;
            part(0, top * 0.52, 0, 0.98, top * 0.92, 0.93);
            part(0, top * 0.96, 0, 1, top * 0.08, 1, oak);
            for (const x of [-0.33, 0, 0.33]) {
                part(x, top * 0.49, 0.48, 0.317, top * 0.82, 0.03);
                part(x, top * 0.76, 0.497, 0.104, 0.026, 0.006, dark);
            }
            if (top < 1) {
                part(0, 0.812, 0, 0.73, 0.32, 0.74, cream, true);
                part(0, 0.82, 0.38, 0.55, 0.09, 0.02, dark);
                part(0, 0.98, 0, 0.69, 0.04, 0.65, dark);
            }
            return;
        }
        if (i.kind === 'Partition') {
            part(0, 0.5, 0, 1, 1, 1);
            return;
        }
        if (i.kind === 'Ottoman') {
            part(0, 0.5, 0, 1, 1, 1, c, true);
            return;
        }
        if (i.kind === 'ServiceBar') {
            part(0, 0.46, 0, 0.98, 0.92, 0.95);
            for (let j = 0; j < Math.ceil(w / 0.08); j++)
                part(-0.48 + (j * 0.08) / w, 0.48, 0.485, 0.02 / w, 0.87, 0.04, '#c59b72');
            part(0, 0.96, 0, 1, 0.08, 1, '#e1caaa');
            return;
        }
        if (i.kind === 'Shower') {
            part(0, 0.035, 0, 1, 0.07, 1, '#eeeae1');
            for (const x of [-0.49, 0.49]) part(x, 0.5, 0, 0.015, 1, 1, 'glass');
            part(0, 0.5, -0.49, 1, 1, 0.02, 'glass');
            part(0, 0.5, 0.49, 0.5, 1, 0.02, 'glass');
            return;
        }
        if (i.kind === 'Workstation') {
            part(0, 0.68, 0, 1, 0.08, 1);
            for (const x of [-0.45, 0.45]) part(x, 0.32, 0, 0.06, 0.64, 0.9);
            part(0, 0.85, -0.46, 1, 0.3, 0.06, '#709682');
            return;
        }
        if (['Table', 'Chair', 'Sofa', 'Bed'].includes(k)) {
            for (const x of [-0.42, 0.42])
                for (const z of [-0.4, 0.4])
                    part(x, k === 'Table' ? 0.46 : 0.24, z, 0.07, k === 'Table' ? 0.92 : 0.48, 0.08, oak);
            if (k === 'Table') {
                part(0, 0.95, 0, 1, 0.1, 1, c, true);
                return;
            }
            part(0, 0.45, 0, 1, 0.21, 1, c, true);
            part(0, 0.76, -0.44, 1, 0.48, 0.12, c, true);
            if (k === 'Chair') return;
            for (const x of [-0.24, 0.24]) {
                if (k === 'Sofa') {
                    part(x, 0.65, 0.065, 0.445, 0.23, 0.8, c, true);
                    part(x, 0.84, -0.31, 0.445, 0.31, 0.2, c, true);
                    part(x * 1.9, 0.68, 0, 0.09, 0.38, 1, c, true);
                } else part(x, 0.86, -0.27, 0.42, 0.18, 0.23, cream, true);
            }
            if (k === 'Bed') {
                part(0, 0.67, 0, 0.99, 0.24, 0.94, cream, true);
                part(0, 0.79, 0.19, 1, 0.12, 0.6, c, true);
            }
        } else if (['Gondola', 'Shelf', 'Bakery', 'Chiller', 'Produce', 'Showcase'].includes(k)) {
            const n = k === 'Produce' ? 1 : 4;
            part(0, 0.49, k === 'Gondola' ? 0 : -0.48, 1, 0.98, 0.04);
            for (let row = 0; row < n; row++) {
                const y = 0.08 + row * 0.23;
                part(0, y, 0, 1, 0.045, 1);
                for (let j = 0; j < 7; j++)
                    for (const z of [-0.23, 0.23])
                        part(
                            (j - 3) * 0.131,
                            y + 0.103,
                            z,
                            0.11,
                            0.155,
                            0.31,
                            (k === 'Produce'
                                ? ['#d65630', '#8caa48', '#e7b848']
                                : k === 'Bakery'
                                  ? ['#d6994c', '#edc783', '#c28548']
                                  : [cream, '#ac593c', '#779083']
                            )[(j + row) % 3],
                        );
            }
            if (['Chiller', 'Showcase'].includes(k)) part(0, 0.5, 0.49, 1, 0.99, 0.02, 'glass');
        } else if (k === 'Plant' || k === 'Lamp') {
            part(0, 0.18, 0, 0.49, 0.36, 0.49, cream, true);
            part(0, 0.55, 0, 0.055, 0.78, 0.055, oak);
            if (k === 'Lamp') part(0, 0.88, 0, 1, 0.24, 1, c, true);
            else
                for (let j = 0; j < 10; j++) {
                    const a = j * 2.4;
                    const leaf = part(
                        Math.cos(a) * 0.23,
                        0.55 + j * 0.028,
                        Math.sin(a) * 0.23,
                        0.24,
                        0.45,
                        0.18,
                        j % 2 ? c : '#759255',
                        true,
                    );
                    leaf.rotation.set(Math.sin(a), a, -Math.cos(a));
                }
        } else if (k === 'Sign') {
            part(0, 0.45, 0, 0.08, 0.9, 0.8, dark);
            part(0, 0.85, 0, 1, 0.3, 1);
        } else if (['Sink', 'Bath', 'Toilet'].includes(k)) {
            part(0, 0.35, 0, 0.92, 0.7, 0.95, c, true);
            part(0, 0.72, 0, 0.76, 0.05, 0.74, '#b5ced0', true);
            part(0, 0.85, -0.43, 0.2, 0.3, 0.14, k === 'Toilet' ? c : dark);
        } else {
            part(0, 0.49, 0, 1, 0.98, 1);
            if (['Rug', 'Column'].includes(k)) return;
            part(0, 0.99, 0, 1, 0.02, 1, cream);
            if (k === 'Checkout') {
                part(0.25, 1.14, 0, 0.23, 0.28, 0.13, dark);
                return;
            }
            if (k === 'Stove')
                for (const x of [-0.22, 0.22])
                    for (const z of [-0.22, 0.22]) part(x, 1.01, z, 0.32, 0.02, 0.32, dark, true);
            for (const x of [-0.25, 0.25]) {
                part(x, 0.5, 0.5, 0.49, 0.95, 0.03);
                part(x * 0.3, 0.56, 0.54, 0.04, 0.16, 0.04, dark);
            }
        }
    }
    p.items.forEach(furnish);
    // Batch repeated shelf stock and cabinet parts by material.
    const batches = new Map<T.Material, T.Mesh[]>();
    items.updateMatrixWorld(true);
    items.traverse((o) => {
        if (o instanceof T.Mesh && o.geometry === cube && !Array.isArray(o.material)) {
            const material = o.material as T.Material;
            const batch = batches.get(material) ?? [];
            batch.push(o);
            batches.set(material, batch);
        }
    });
    for (const [m, batch] of batches) {
        if (batch.length < 12) continue;
        const valid = batch.filter((mesh) => !fixed(mesh.parent!.name || 'Column'));
        if (valid.length < 12) continue;
        const instances = new T.InstancedMesh(cube, m, valid.length);
        valid.forEach((mesh, j) => {
            instances.setMatrixAt(j, mesh.matrixWorld);
            mesh.removeFromParent();
        });
        instances.castShadow = true;
        instances.receiveShadow = true;
        items.add(instances);
    }
    const indoor = new T.Group();
    scene.add(indoor);
    for (const r of rooms(p.walls).slice(0, 6)) {
        const lamp = new T.PointLight('#ffdfaa', 3, 7);
        lamp.position.set(r.center.x, p.height - 0.22, r.center.y);
        indoor.add(lamp);
    }

    const b = bounds(p),
        cx = b.x + b.w / 2,
        cz = b.y + b.h / 2;
    box(outside, cx, -0.12, cz, Math.max(500, b.w * 4), 0.15, Math.max(500, b.h * 4), '#a1b785');
    box(outside, cx, -0.06, cz, b.w + 2, 0.095, b.h + 2, '#d3cbbb');
    const crown = new T.IcosahedronGeometry(1, 1);
    for (let n = 0; n < 16; n++) {
        const a = (n * Math.PI) / 8,
            x = cx + Math.cos(a) * (b.w + 6),
            z = cz + Math.sin(a) * (b.h + 6);
        const h = 2.1 + ((n * 5) % 7) * 0.28;
        box(outside, x, h / 2, z, 0.24, h, 0.24, '#7c664c');
        const mesh = new T.Mesh(crown, mat(n % 2 ? '#688d59' : '#799d64'));
        mesh.position.set(x, h, z);
        mesh.scale.set(1.45, h * 0.6, 1.45);
        mesh.castShadow = true;
        outside.add(mesh);
    }
    const sun = new T.DirectionalLight('#fff1da', 2.2),
        sky = new T.HemisphereLight('#fffaf1', '#d1c1ae', 2);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.normalBias = 0.018;
    sun.shadow.radius = 3;
    sun.shadow.bias = -0.00015;
    scene.add(sun, sky, sun.target);
    return {
        scene,
        doors,
        indoor,
        ready: Promise.all(tasks),
        roof,
        walls,
        items,
        outside,
        sun,
        sky,
        dispose(this: void) {
            disposed = true;
            maps.forEach((m) => m.dispose());
            for (const asset of assets.values())
                void asset
                    .then((template) =>
                        template.traverse((o) => {
                            if (o instanceof T.Mesh) {
                                (o.geometry as T.BufferGeometry).dispose();
                                (o.material as T.Material).dispose();
                            }
                        }),
                    )
                    .catch(() => undefined);
            scene.traverse((o) => {
                if (o instanceof T.InstancedMesh) o.dispose();

                if (o instanceof T.Mesh) (o.geometry as T.BufferGeometry).dispose();
            });
            materials.forEach((m) => m.dispose());
            boards.dispose();
            tile.dispose();
            sun.shadow.dispose();
        },
    };
}
