import { z } from 'zod';
import { catalog, fits, openings, type Plan } from './model';

const key = z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/);
const color = z.string().regex(/^#[0-9a-f]{6}$/i);
const length = z.number().positive().max(100);
const point = z.object({ x: z.number().min(-2000).max(2000), y: z.number().min(-2000).max(2000) });
const coating = z
    .object({
        material: z.string().max(32).optional(),
        repeat: z.number().min(0).max(20).optional(),
        rotation: z.number().optional(),
        roughness: z.number().min(0).max(1).optional(),
        metal: z.number().min(0).max(1).optional(),
        tint: color.optional(),
    })
    .optional();
const planFile = z.object({
    version: z.union([z.literal(1), z.literal(2)]),
    units: z.literal('m'),
    name: z.string().max(256),
    height: length.max(30).min(1),
    elevation: z.literal(0),
    estimated: z.boolean(),
    ai: z.boolean(),
    unit: z.enum(['m', 'cm', 'mm']).optional(),
    centerlines: z.boolean().optional(),
    hideObjects: z.boolean().optional(),
    hideDims: z.boolean().optional(),
    walls: z
        .array(
            z.object({
                id: key,
                start: key.optional(),
                end: key.optional(),
                a: point,
                b: point,
                width: length.max(10),
                height: length.max(30),
                color,
                left: coating,
                right: coating,
            }),
        )
        .max(500),
    openings: z
        .array(
            z.object({
                id: key,
                wall: key,
                at: z.number(),
                width: length,
                height: length,
                sill: z.number().nonnegative(),
                kind: z.string().refine((k) => Object.hasOwn(openings, k)),
                hinge: z.boolean().optional(),
                swing: z.number().min(-180).max(180).optional(),
            }),
        )
        .max(1000),
    items: z
        .array(
            point.extend({
                id: key,
                kind: z.string().refine((k) => Object.hasOwn(catalog, k)),
                width: length,
                height: length,
                depth: length,
                color,
                angle: z.number(),
                suggested: z.boolean().default(false),
                locked: z.boolean().optional(),
                variant: z.string().max(32).optional(),
                group: key.optional(),
                coating,
            }),
        )
        .max(1000),
    rooms: z.record(
        z.string(),
        z.object({
            name: z.string(),
            floor: color,
            ceiling: color,
            surface: z.enum(['wood', 'tile', 'smooth']).optional(),
            floorFinish: coating,
            ceilingFinish: coating,
        }),
    ),
    views: z
        .array(
            point.extend({
                id: key.optional(),
                name: z.string().optional(),
                yaw: z.number(),
                pitch: z.number().min(-1.6).max(1.6),
            }),
        )
        .max(30)
        .optional(),
    tourStart: key.optional(),
    tourMode: z.enum(['Walk', 'Interior']).optional(),
    reference: z
        .object({
            src: z.string().regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/),
            width: z.number().positive().max(2000),
            height: z.number().positive().max(2000),
            opacity: z.number().min(0).max(1),
        })
        .optional(),
    diagnostics: z
        .array(point.extend({ id: key, kind: z.string(), target: point.optional() }))
        .max(2000)
        .optional(),
    clearanceGuides: z
        .array(
            z.object({
                id: key,
                name: z.string(),
                width: length,
                points: z.array(point).min(2).max(100),
                visible: z.boolean(),
            }),
        )
        .max(100)
        .optional(),
    reviewSettings: z
        .object({ preset: z.enum(['home', 'shop', 'custom']), defaultWidth: length, dismissed: z.array(key).max(1000) })
        .optional(),
});
export async function readProject(file: File): Promise<Plan> {
    if (file.size > 12 * 1024 * 1024) throw Error('size');
    const p = planFile.parse(JSON.parse(await file.text()));
    const parts = [...p.walls, ...p.openings, ...p.items, ...(p.clearanceGuides ?? [])];
    if (
        new Set(parts.map((i) => i.id)).size !== parts.length ||
        p.walls.some((w) => !fits(w, p.openings)) ||
        p.openings.some((o) => !p.walls.some((w) => w.id === o.wall))
    )
        throw Error('geometry');
    if (p.reference) {
        const img = new Image();
        img.src = p.reference.src;
        await img.decode();
        if (img.naturalWidth > 2000 || img.naturalHeight > 2000) throw Error('image');
    }
    return p;
}
