import { median, type Report, type Sample, evaluate } from './score';
import type { Plan } from '../planner/model';

export type Entry = {
    blind?: boolean;
    events?: { time: number; action: string; walls: number; openings: number; items: number }[];
    hash: string;
    plan: Plan | null;
    elapsed: number;
    calibration: number;
    changes: number;
    removed: number;
    outcome?: 'minor' | 'major' | 'failed';
    note: string;
};
export type Reviews = Record<string, Entry>;
export type T = (en: string, cs: string) => string;
export const defaults = {
    architecture: 0.05,
    furniture: 0.025,
    completion: 90,
    retry: 10,
    furnish: 50,
    hosting: 0.01,
    storage: 0.01,
    fee: 3,
    fixed: 0.3,
    czk: 22,
    eur: 0.9,
    date: new Date().toISOString().slice(0, 10),
    accept: 70,
    expire: 10,
};
export type Prices = typeof defaults;
export function price(v: Prices, rate: number, quantity: number) {
    const expire = Math.min(v.expire, 100 - rate);
    const completed = v.completion / 100,
        accepted = (completed * rate) / 100;
    if (accepted <= 0 || v.fee >= 25) return null;
    const perAttempt =
        v.architecture * (1 + v.retry / 100) +
        ((v.furniture * v.furnish) / 100) * completed +
        v.hosting +
        v.storage * completed;
    const cost = perAttempt / accepted;
    const floor = (cost + v.fixed / quantity) / (0.25 - v.fee / 100);
    return {
        cost,
        perAttempt,
        preview: perAttempt / completed,
        usd: floor,
        czk: Math.ceil(floor * v.czk * 100) / 100,
        eur: Math.ceil(floor * v.eur * 100) / 100,
        rejected:
            (((v.architecture + (v.furniture * v.furnish) / 100 + v.hosting + v.storage) * (100 - rate - expire)) /
                100) *
            completed,
        expired:
            (((v.architecture + (v.furniture * v.furnish) / 100 + v.hosting + v.storage) * expire) / 100) * completed,
    };
}
export const mean = (values: number[]) => values.reduce((n, x) => n + x, 0) / (values.length || 1);
export function observed(rows: Sample[]) {
    const requests = rows.flatMap((s) => s.requests);
    const architecture = requests.filter((r) => r.stage === 'architecture'),
        furniture = requests.filter((r) => r.stage === 'furniture');
    const drafts = rows.filter((s) => s.draft).length;
    const cost = requests.reduce((sum, r) => sum + r.usd, 0);
    return {
        cost,
        attempts: rows.length,
        previews: drafts,
        perAttempt: rows.length ? cost / rows.length : null,
        perPreview: drafts ? cost / drafts : null,
        requests: requests.length,
        tokens: requests.reduce((n, r) => n + r.input + r.output, 0),
        failed: requests.filter((r) => r.status !== 'ok').length,
        architecture: mean(architecture.map((r) => r.usd)),
        furniture: furniture.length ? mean(furniture.map((r) => r.usd)) : null,
        retry: (100 * architecture.filter((r) => r.attempt > 1).length) / (rows.length || 1),
        completion: (100 * drafts) / (rows.length || 1),
    };
}
export function summary(rows: Sample[]) {
    const metrics = rows.map((s) => s.metrics);
    const valid = rows.filter((s) => s.draft);
    const furnished = rows.filter((s) => s.furnish);
    return {
        n: rows.length,
        usable: mean(metrics.map((m) => +m.usable)),
        rooms: mean(metrics.map((m) => +m.rooms)),
        entrances: mean(metrics.map((m) => +m.entrances)),
        wall: mean(metrics.map((m) => m.wallF1)),
        opening: mean(metrics.map((m) => m.openingF1)),
        footprint: mean(metrics.map((m) => m.footprint)),
        adjacency: mean(metrics.map((m) => +m.adjacency)),
        initial: median(valid.map((s) => s.metrics.initialError)),
        calibrated: median(valid.map((s) => s.metrics.dimensionError)),
        seconds: median(rows.map((s) => s.seconds)),
        furnished: furnished.length ? mean(furnished.map((s) => +s.metrics.furnished)) : null,
    };
}
export function decision(report: Report, reviews: Reviews) {
    const real = report.cases.filter((s) => s.group === 'real');
    const held = report.cases.filter((s) => s.group === 'held-out');
    const submitted = real.map((s) => reviews[s.hash]).filter((r) => r?.blind && !!r.outcome);
    if (
        report.mode !== 'live' ||
        !report.complete ||
        report.stopped ||
        new Set(held.map((s) => s.hash)).size !== 10 ||
        new Set(real.map((s) => s.hash)).size !== 10 ||
        real.filter((s) => s.purpose === 'Shop').length !== 5 ||
        submitted.length !== 10
    )
        return 'insufficient';
    const pass = (rows: Sample[]) => {
        const s = summary(rows);
        return (
            s.usable >= 0.9 &&
            s.rooms >= 0.9 &&
            s.entrances === 1 &&
            s.wall >= 0.95 &&
            s.opening >= 0.85 &&
            s.footprint >= 0.95 &&
            s.calibrated <= 0.03 &&
            s.seconds <= 45
        );
    };
    return pass(held) &&
        pass(real) &&
        real.filter((s) => reviews[s.hash].outcome === 'minor' && reviews[s.hash].elapsed <= 300 && s.metrics.usable)
            .length >= 9
        ? 'ready'
        : 'improve';
}
export function recommendations(rows: Sample[], t: T) {
    return [
        [t('Recover missing entrances', 'Doplnit chybějící vchody'), rows.filter((s) => !s.metrics.entrances).length],
        [
            t('Restore room boundaries and connections', 'Obnovit hranice a propojení místností'),
            rows.filter((s) => !s.metrics.adjacency || s.metrics.footprint < 0.95).length,
        ],
        [
            t('Align door and window positions', 'Zpřesnit polohy dveří a oken'),
            rows.filter((s) => s.metrics.openingF1 < 0.85).length,
        ],
        [
            t('Improve scale recognition', 'Zpřesnit rozpoznání měřítka'),
            rows.filter((s) => s.metrics.initialError > 0.03).length,
        ],
        [
            t('Correct furniture placement', 'Upravit umístění nábytku'),
            rows.filter((s) => s.furnish && !s.metrics.furnished).length,
        ],
        [t('Reduce processing delays', 'Zkrátit dobu zpracování'), rows.filter((s) => s.seconds > 45).length],
    ]
        .filter((a) => a[1])
        .sort((a, b) => Number(b[1]) - Number(a[1]));
}
export function prepare(report: Report) {
    if (report.version !== 2 || !['simulated', 'live'].includes(report.mode) || !report.cases.length) throw Error();
    const unique = new Set<string>();
    for (const s of report.cases) {
        if (
            !/^[a-f0-9]{64}$/.test(s.hash) ||
            unique.has(s.hash) ||
            !s.entrances.length ||
            !s.polygons.length ||
            !s.source.startsWith('/9j/') ||
            s.dimensions.length !== s.truth.walls.length ||
            !s.truth.reference?.width ||
            (s.draft && !s.draft.reference?.width)
        )
            throw Error();
        unique.add(s.hash);
        if (s.group === 'real') {
            const flags = s as Sample & { approved?: boolean; anonymized?: boolean; externalApproved?: boolean };
            if (
                !flags.approved ||
                !flags.anonymized ||
                !flags.externalApproved ||
                report.mode !== 'live' ||
                !['Apartment', 'Shop'].includes(s.purpose)
            )
                throw Error();
        }
        s.metrics = evaluate(s);
    }
    return report;
}
export function download(name: string, data: unknown) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
    a.download = name + '.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
export function jpeg(s: Sample) {
    return 'data:image/jpeg;base64,' + s.source;
}
