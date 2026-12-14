import { keys, getMany, get, set, delMany, update } from 'idb-keyval';
import { bounds, rooms, id, type Plan } from './model';
export type FileRow = {
    name: string;
    area?: number;
    updated: string;
    thumbnail?: string;
    favorite?: boolean;
    id: string;
    revision: number;
    token: string;
    document: string;
    requestId?: string;
};
export async function api<T>(url: string, method = 'GET', body?: unknown): Promise<T> {
    const token =
        document.cookie
            .split('; ')
            .find((s) => s.startsWith('XSRF-TOKEN='))
            ?.slice(11) ?? '';
    const res = await fetch(url, {
        method,
        signal: AbortSignal.timeout(25000),
        headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            'X-XSRF-TOKEN': decodeURIComponent(token),
        },
        body: JSON.stringify(body),
    });
    if (res.status === 413 && url !== '/snapshots') window.dispatchEvent(new Event('storage-limit'));
    if (!res.ok) throw new Error(String(res.status));
    return res.json() as Promise<T>;
}
export const parse = (row: FileRow) => JSON.parse(row.document) as Plan;
const prefix = 'planner:';
export async function library(cloud: boolean) {
    if (!cloud) {
        const plans = (await keys<string>()).filter((k) => typeof k === 'string' && k.startsWith(prefix));
        return (await getMany<FileRow>(plans))
            .filter((row): row is FileRow => !!row)
            .map((row) => (row.updated ? row : { ...row, ...summary(parse(row)) }))
            .reverse();
    }
    const rows: FileRow[] = [];
    for (;;) {
        const page = (await api<FileRow[]>('/projects?offset=' + rows.length)) ?? [];
        rows.push(...page);
        if (page.length < 40) return rows;
    }
}
export async function openFile(key: string, cloud: boolean) {
    if (!cloud) return (await get<FileRow>(prefix + key))!;
    const { project, src } = await api<{ project: FileRow; src: string }>('/projects/' + key);
    const p = parse(project);
    if (p.reference) p.reference.src = src;
    return { ...project, document: JSON.stringify(p) };
}
export async function save(
    key: string,
    revision: number,
    plan: Plan,
    cloud: boolean,
    requestId: string = id(),
    sessionId = '',
) {
    if (cloud) {
        const payload = revision && plan.reference ? { ...plan, reference: { ...plan.reference, src: '' } } : plan;
        return (
            await api<{ revision: number }>('/projects/' + key, 'PUT', {
                revision,
                requestId,
                sessionId,
                plan: payload,
                ...summary(plan),
            })
        ).revision;
    }
    let conflict = false;
    await update<FileRow | undefined>(prefix + key, (old) => {
        if (old?.requestId === requestId) return old;
        if ((old?.revision ?? 0) !== revision) {
            conflict = true;
            return old;
        }
        return {
            ...summary(plan),
            requestId,
            id: key,
            revision: revision + 1,
            token: '',
            document: JSON.stringify(plan),
        };
    });
    if (conflict) throw new Error('409');
    await set('last-plan', key);
    return revision + 1;
}
export async function revokeSnapshot(project: string) {
    const storage = 'planner-snapshot:' + project;
    const data = localStorage.getItem(storage);
    if (!data) return;
    const { token, key, expires } = JSON.parse(data);
    if (Date.parse(expires) > Date.now()) await api('/snapshots/' + token, 'DELETE', { key });
    localStorage.removeItem(storage);
}
export async function remove(key: string, cloud: boolean) {
    if (cloud) await api('/projects/' + key, 'DELETE');
    else {
        await revokeSnapshot(key);
        await delMany([prefix + key, 'versions:' + key]);
    }
}
export async function initial(user?: string) {
    const cloud = !!user;
    const handoff = 'planner-handoff-' + user?.toLowerCase();
    if (
        cloud &&
        (sessionStorage.getItem('planner-transfer') === user?.toLowerCase() ||
            Number(localStorage.getItem(handoff)) > Date.now())
    ) {
        for (const row of await library(false)) {
            const key = 'upload:' + user + ':' + row.id + ':' + row.revision;
            type Upload = { id: string; request: string };
            let upload: Upload = { id: id(), request: id() };
            await update<Upload>(key, (current) => {
                upload = current ?? upload;
                return upload;
            });
            await save(upload.id, 0, parse(row), true, upload.request);
            // A second tab may have continued drawing during the upload.
            let transferred = false;
            await update<FileRow | undefined>(prefix + row.id, (current) => {
                if (current?.revision !== row.revision) return current;
                transferred = true;
                return undefined;
            });
            await delMany(transferred ? [key, 'versions:' + row.id] : [key]);
        }
        localStorage.removeItem(handoff);
        sessionStorage.removeItem('planner-transfer');
    }
    if (cloud) return undefined;
    const list = await library(cloud);
    const last = cloud ? '' : await get<string>('last-plan');
    const first = list.find((r) => r.id === last) ?? list[0];
    return first ? openFile(first.id, cloud) : undefined;
}

export function summary(p: Plan) {
    const b = bounds({ ...p, reference: undefined }),
        canvas = document.createElement('canvas');
    canvas.width = 480;
    canvas.height = 300;
    const c = canvas.getContext('2d')!,
        s = Math.min(426 / b.w, 250 / b.h);
    c.fillStyle = '#f0f0eb';
    c.fillRect(0, 0, 480, 300);
    c.translate(240 - (b.x + b.w / 2) * s, 150 - (b.y + b.h / 2) * s);
    c.scale(s, s);
    let area = 0;
    for (const r of rooms(p.walls)) {
        area += r.clear;
        c.beginPath();
        r.points.forEach((a) => c.lineTo(a.x, a.y));
        c.closePath();
        c.fillStyle = p.rooms[r.id]?.floor ?? '#e2d4bf';
        c.fill();
    }
    for (const i of p.items.toSorted((a, b) => a.height - b.height)) {
        c.save();
        c.translate(i.x, i.y);
        c.rotate((i.angle * Math.PI) / 180);
        c.fillStyle = i.color;
        c.fillRect(-i.width / 2, -i.depth / 2, i.width, i.depth);
        c.restore();
    }
    for (const w of p.walls) {
        c.beginPath();
        c.moveTo(w.a.x, w.a.y);
        c.lineTo(w.b.x, w.b.y);
        c.lineWidth = w.width;
        c.strokeStyle = '#354541';
        c.stroke();
    }
    return { thumbnail: canvas.toDataURL('image/jpeg', 0.78), area, name: p.name, updated: new Date().toISOString() };
}
