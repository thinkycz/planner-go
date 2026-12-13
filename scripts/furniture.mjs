import { writeFile } from 'node:fs/promises';
import * as T from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import catalog from '../models/catalog.json' with { type: 'json' };
globalThis.FileReader = class {
    async readAsArrayBuffer(blob) {
        this.result = await blob.arrayBuffer();
        this.onloadend();
    }
};
for (const [kind, [, w, d, h, , , shape, fixed]] of Object.entries(catalog)) {
    if (!fixed) continue;
    const group = new T.Group(),
        materials = {};
    function part(geometry, x, y, z, color = 'fabric', rx = 0, rz = 0) {
        if (!materials[color]) {
            const m = new T.MeshStandardMaterial({
                color: color === 'fabric' ? '#ffffff' : color,
                metalness: color === '#566068' ? 0.77 : 0.04,
                roughness: 0.48,
            });
            m.name = color;
            materials[color] = m;
        }
        const mesh = new T.Mesh(geometry, materials[color]);
        mesh.position.set(x * w, y * h, z * d);
        mesh.rotation.set(rx, 0, rz);
        group.add(mesh);
        return mesh;
    }
    function box(x, y, z, a, b, c, color, rx = 0) {
        return part(new RoundedBoxGeometry(a * w, b * h, c * d, 2, 0.025), x, y, z, color, rx);
    }
    function cylinder(x, y, z, r, b, color, r2 = r, rx = 0) {
        return part(new T.CylinderGeometry(r * w, r2 * w, b * h, 24), x, y, z, color, rx);
    }
    const wood = '#a27a55',
        steel = '#566068',
        black = '#242932',
        ivory = '#fff4dc';
    if (shape === 'Chair') {
        const bar = kind === 'BarStool',
            office = kind === 'OfficeChair',
            level = bar ? 0.93 : office ? 0.4 : 0.51;
        if (office) {
            cylinder(0, 0.22, 0, 0.043, 0.4, steel);
            for (let j = 0; j < 5; j++) {
                const a = (j * 2 * Math.PI) / 5;
                box(Math.sin(a) * 0.21, 0.06, Math.cos(a) * 0.21, 0.06, 0.035, 0.43, steel).rotation.y = a;
                cylinder(Math.sin(a) * 0.39, 0.03, Math.cos(a) * 0.39, 0.045, 0.055, black);
            }
        } else
            for (const x of [-0.39, 0.39])
                for (const z of [-0.38, 0.38]) {
                    const leg = cylinder(x, level / 2, z, 0.046, level, kind === 'CafeChair' ? black : wood, 0.028);
                    leg.rotation.set(-z * 0.21, 0, x * 0.21);
                }
        if (bar) {
            cylinder(0, 0.94, 0, 0.5, 0.12, 'fabric');
            part(new T.TorusGeometry(w * 0.38, 0.012, 8, 32), 0, 0.32, 0, steel, Math.PI / 2);
        } else {
            box(0, level, 0, 0.98, 0.11, 0.95, 'fabric');
            for (const x of [-0.37, 0.37])
                box(x, (level + 0.94) / 2, -0.4, 0.065, 0.94 - level, 0.07, office ? steel : wood, -0.14);
            box(0, office ? 0.74 : 0.87, -0.415, 0.96, office ? 0.5 : 0.23, 0.12, 'fabric', -0.11);
            if (office)
                for (const x of [-0.46, 0.46]) {
                    box(x, 0.5, 0, 0.06, 0.22, 0.07, black);
                    box(x, 0.61, 0, 0.08, 0.04, 0.5, black);
                }
        }
    } else if (shape === 'Lamp') {
        const pendant = kind === 'Pendant';
        if (!pendant) cylinder(0, 0.025, 0, 0.4, 0.05, steel);
        cylinder(0, 0.48, 0, 0.026, 0.92, steel);
        cylinder(0, pendant ? 0.33 : 0.855, 0, 0.27, pendant ? 0.62 : 0.28, 'fabric', 0.5);
        cylinder(0, pendant ? 0.024 : 0.717, 0, 0.46, 0.012, ivory);
    } else if (shape === 'Plant') {
        cylinder(0, 0.15, 0, 0.265, 0.3, '#cfbca6', 0.18);
        cylinder(0, 0.3, 0, 0.234, 0.02, '#5b4633');
        for (let j = 0; j < 19; j++) {
            const a = j * 2.4,
                r = 0.1 + (0.29 * (j % 5)) / 4;
            const l = part(
                new T.SphereGeometry(1, 10, 8),
                Math.sin(a) * r,
                0.48 + 0.34 * (1 - r / 0.5),
                Math.cos(a) * r,
                j % 3 ? 'fabric' : '#427d45',
            );
            l.scale.set(0.088 * w, 0.24 * h, 0.036 * d);
            l.rotation.set(0.54 * Math.cos(a), a, -Math.sin(a) * 0.6);
            cylinder((Math.sin(a) * r) / 2, 0.45, (Math.cos(a) * r) / 2, 0.01, 0.46, '#478151').rotation.set(
                r * Math.cos(a),
                0,
                -r * Math.sin(a),
            );
        }
    } else if (shape === 'Toilet') {
        box(0, 0.5, -0.35, 0.9, 1, 0.3, 'fabric');
        cylinder(0, 0.2, 0.04, 0.38, 0.4, 'fabric', 0.29);
        const bowl = part(new T.SphereGeometry(1, 24, 16), 0, 0.43, 0.09, 'fabric');
        bowl.scale.set(w * 0.5, h * 0.19, d * 0.41);
        box(0, 0.615, 0.1, 0.96, 0.05, 0.79, ivory);
        cylinder(0, 1, -0.35, 0.09, 0.01, steel);
    } else if (kind === 'EspressoMachine') {
        box(0, 0.51, -0.22, 1, 0.98, 0.54, 'fabric');
        box(0, 0.85, 0.15, 1, 0.29, 0.61, steel);
        box(0, 0.06, 0.21, 0.97, 0.12, 0.58, black);
        for (const x of [-0.25, 0.25]) {
            cylinder(x, 0.63, 0.24, 0.1, 0.14, steel);
            box(x, 0.56, 0.37, 0.045, 0.055, 0.25, black);
            box(x, 0.86, 0.46, 0.31, 0.12, 0.04, black);
        }
    } else {
        box(0, 0.5, -0.045, 1, 1, 0.91, 'fabric');
        if (kind === 'Fridge')
            for (const [y, height] of [
                [0.33, 0.63],
                [0.825, 0.32],
            ]) {
                box(0, y, 0.43, 0.97, height, 0.08, 'fabric');
                box(0.37, y, 0.485, 0.035, height * 0.49, 0.04, steel);
            }
        else {
            box(0, 0.85, 0.43, 0.98, 0.19, 0.09, steel);
            for (const x of [-0.35, -0.18, 0.18, 0.35]) cylinder(x, 0.85, 0.48, 0.046, 0.04, black, 0.046, Math.PI / 2);
            if (kind === 'LaundryUnit') {
                cylinder(0, 0.43, 0.44, 0.34, 0.1, steel, 0.34, Math.PI / 2);
                cylinder(0, 0.43, 0.5, 0.27, 0.03, black, 0.27, Math.PI / 2);
            } else {
                box(0, 0.41, 0.42, 0.95, 0.66, 0.08, kind === 'Stove' ? black : 'fabric');
                box(0, 0.66, 0.48, 0.76, 0.035, 0.04, steel);
            }
            if (kind === 'Stove')
                for (const x of [-0.24, 0.24]) for (const z of [-0.23, 0.23]) cylinder(x, 1, z, 0.17, 0.017, black);
        }
    }
    const file = await new GLTFExporter().parseAsync(group, { binary: true });
    await writeFile('public/catalog/v2/' + kind + '.glb', new Uint8Array(file));
}
