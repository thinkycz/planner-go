import { del, get, keys, set, update } from 'idb-keyval';
import { api, openFile, parse, save, summary, type FileRow } from './library';
import { id, type Plan } from './model';

export type Version = {
    revision: number;
    createdAt: string | null;
    sessionId: string;
    kind: string;
    label: string;
    restoredFrom?: number;
    plan?: Plan;
};
type File = { key: string; revision: number };
type Write = { plan: Plan; requestId: string };
export type Draft = { slot: string; file: File; updated: string; latest: Write; flight?: Write };
export const draftPrefix = (owner?: number) => 'recovery:' + (owner ?? 'guest') + ':';
export async function recoverable(owner?: number, key?: string) {
    const locks = await navigator.locks?.query();
    const slots = (await keys<string>()).filter(
        (k) => String(k).startsWith(draftPrefix(owner)) && !locks?.held?.some((l) => l.name === k),
    );
    const rows = await Promise.all(slots.map((k) => get<Draft>(k)));
    return rows
        .filter((d): d is Draft => !!d && (!key || d.file.key === key))
        .sort((a, b) => b.updated.localeCompare(a.updated));
}
export function localVersions(key: string) {
    return get<Version[]>('versions:' + key).then((rows) => rows ?? []);
}
function snapshot(file: File, plan: Plan, sessionId: string, label = '', force = false) {
    return update<Version[]>('versions:' + file.key, (rows = []) => {
        const auto = rows.find((v) => !v.label);
        if (!force && !label && auto?.createdAt && Date.now() - Date.parse(auto.createdAt) < 300000) return rows;
        const entry: Version = {
            revision: (rows[0]?.revision ?? 0) + 1,
            createdAt: new Date().toISOString(),
            kind: label ? 'checkpoint' : 'auto',
            label,
            sessionId,
            plan: plan.reference ? { ...plan, reference: { ...plan.reference, src: '' } } : plan,
        };
        let named = 0,
            automatic = 0;
        return [entry, ...rows].filter((v) => (v.label ? ++named <= 10 : ++automatic <= 20));
    });
}
export class Persistence {
    readonly session = id();
    readonly slot: string;
    readonly cloud: boolean;
    private latest?: Write;
    private flight?: Write;
    private timer?: ReturnType<typeof setTimeout>;
    private busy?: Promise<void>;
    private journal = Promise.resolve();
    private delay = 1000;
    private stopped = false;
    private conflicted = false;
    get inConflict() {
        return this.conflicted;
    }
    async review() {
        const row = await openFile(this.file.key, this.cloud);
        if (!row) throw Error('missing');
        this.conflicted = true;
        this.status('conflict');
        if (!this.stopped) this.conflict(row);
    }
    private unlock = () => {};
    updated = new Date().toISOString();
    constructor(
        readonly file: File,
        owner: number | undefined,
        private mark: (s: string) => void,
        private conflict: (row: FileRow) => void,
        draft?: Draft,
    ) {
        this.cloud = owner !== undefined;
        this.slot = draft?.slot ?? draftPrefix(owner) + file.key + ':' + this.session;
        const held = new Promise<void>((resolve) => {
            this.unlock = resolve;
        });
        void navigator.locks?.request(this.slot, () => held);
        window.addEventListener('online', this.flush);
        document.addEventListener('visibilitychange', this.hide);
        if (draft) {
            this.latest = draft.latest;
            this.flight = draft.flight?.requestId === draft.latest.requestId ? draft.latest : draft.flight;
            this.updated = draft.updated;
            this.flush();
        }
    }
    private hide = () => {
        if (document.hidden) this.flush();
    };
    private status(s: string) {
        if (!this.stopped) this.mark(s);
    }
    private persist() {
        const data: Draft | undefined = this.latest
            ? {
                  file: { ...this.file },
                  updated: this.updated,
                  slot: this.slot,
                  latest: this.latest,
                  flight: this.flight,
              }
            : undefined;
        this.journal = this.journal.catch(() => {}).then(() => (data ? set(this.slot, data) : del(this.slot)));
        void this.journal.catch(() => this.status('error'));
        return this.journal;
    }
    change(plan: Plan) {
        this.latest = { requestId: id(), plan };
        this.updated = new Date().toISOString();
        this.status(this.conflicted ? 'conflict' : 'saving');
        void this.persist();
        if (!this.conflicted) {
            clearTimeout(this.timer);
            this.timer = setTimeout(this.flush, 300);
        }
    }
    flush = () => {
        clearTimeout(this.timer);
        if (this.busy || this.stopped || this.conflicted) return;
        if (!this.latest) return;
        this.busy = this.write().finally(() => {
            this.busy = undefined;
        });
    };
    private async write() {
        try {
            while (this.latest && !this.stopped) {
                this.status('saving');
                const task = (this.flight ??= this.latest);
                await this.persist();
                if (this.stopped) return;
                if (this.cloud && !navigator.onLine) throw new TypeError('offline');
                this.file.revision = await save(
                    this.file.key,
                    this.file.revision,
                    task.plan,
                    this.cloud,
                    task.requestId,
                    this.session,
                );
                this.flight = undefined;
                this.delay = 1000;
                if (this.latest === task) this.latest = undefined;
                try {
                    await this.persist();
                    if (!this.cloud) await snapshot(this.file, task.plan, this.session);
                } catch (e) {
                    if (!this.latest) this.latest = { plan: task.plan, requestId: id() };
                    throw e;
                }
            }
            this.status('saved');
        } catch (e) {
            const message = e instanceof Error ? e.message : '';
            if (message === '409') {
                try {
                    await this.review();
                    return;
                } catch {
                    this.status('error');
                }
            } else if (
                this.cloud &&
                (e instanceof TypeError ||
                    ['TimeoutError', 'AbortError'].includes((e as Error).name) ||
                    /^(408|429|5\d\d)$/.test(message))
            ) {
                this.status('offline');
            } else {
                this.status('error');
                return;
            }
            if (!this.stopped) {
                this.timer = setTimeout(this.flush, this.delay);
                this.delay = Math.min(30000, this.delay * 2);
            }
        }
    }
    async drain() {
        this.flush();
        await this.busy;
        await this.journal;
        return !this.latest;
    }
    async discard() {
        this.stopped = true;
        clearTimeout(this.timer);
        await this.journal.catch(() => {});
        await del(this.slot);
    }
    keep(rev: number, plan: Plan) {
        this.file.revision = rev;
        this.flight = undefined;
        this.conflicted = false;
        this.change(plan);
        this.flush();
    }
    stop() {
        this.stopped = true;
        clearTimeout(this.timer);
        this.unlock();
        window.removeEventListener('online', this.flush);
        document.removeEventListener('visibilitychange', this.hide);
    }
    beforeDelete(plan: Plan) {
        if (!this.cloud) void snapshot(this.file, plan, this.session, '', true).catch(() => this.status('error'));
    }
    async versions(before = 0) {
        if (!this.cloud) return localVersions(this.file.key);
        return (await api<Version[]>('/projects/' + this.file.key + '/revisions?before=' + before)) ?? [];
    }
    async preview(v: Version, current: Plan) {
        const plan =
            v.plan ??
            (JSON.parse(
                (await api<{ document: string }>('/projects/' + this.file.key + '/revisions/' + v.revision)).document,
            ) as Plan);
        return plan.reference ? { ...plan, reference: { ...plan.reference, src: current.reference?.src ?? '' } } : plan;
    }
    async version(plan: Plan, label: string, from?: number) {
        if (!(await this.drain())) throw Error('unsaved');
        if (!this.cloud) {
            if (from) await snapshot(this.file, parse(await openFile(this.file.key, false)), this.session, '', true);
            else await snapshot(this.file, plan, this.session, label, true);
            if (from) {
                this.change(plan);
                if (!(await this.drain())) throw Error('unsaved');
            }
            return;
        }
        const body = {
            revision: this.file.revision,
            sessionId: this.session,
            requestId: id(),
            label,
            from,
            ...(from ? summary(plan) : {}),
        };
        const send = () =>
            api<{ revision: number }>(
                '/projects/' + this.file.key + (from ? '/restorations' : '/checkpoints'),
                'POST',
                body,
            );
        const result = await send().catch((e) => {
            if (e instanceof TypeError || e.name === 'TimeoutError' || /^5\d\d$/.test(e.message)) return send();
            throw e;
        });
        this.file.revision = result.revision;
    }
}
