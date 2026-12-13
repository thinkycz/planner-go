import { useEffect, useState } from 'react';
import { type Plan, rooms } from './model';
import { summary } from './library';
import type { Translate } from './Drawing';
import type { Persistence, Version } from './persistence';
export function Preview({ plan, date, t }: { plan: Plan; date?: string | null; t: Translate }) {
    const s = summary(plan);
    return (
        <figure className="versionPreview">
            <img src={s.thumbnail} alt={plan.name} />
            <figcaption>
                <strong>{plan.name}</strong>
                <br />
                {rooms(plan.walls).length} {t('rooms', 'místností')} · {s.area.toFixed(2)} m²
                <br />
                {date && new Date(date).toLocaleString(document.documentElement.lang)}
            </figcaption>
        </figure>
    );
}
export function History({
    store,
    t,
    plan,
    activate,
    fail,
    block,
}: {
    block: (value: boolean) => void;
    store: Persistence;
    t: Translate;
    plan: Plan;
    activate: (p: Plan, copy: boolean) => void;
    fail: (e: unknown) => void;
}) {
    const [rows, list] = useState<Version[]>([]),
        [label, name] = useState(''),
        [selected, select] = useState<{ v: Version; p: Plan }>(),
        [busy, wait] = useState(false),
        [more, next] = useState(false);
    async function run(task: () => Promise<void>) {
        wait(true);
        block(true);
        try {
            await task();
        } catch (e) {
            if (e instanceof Error && e.message === '409') await store.review().catch(fail);
            else if (!store.inConflict) fail(e);
        } finally {
            wait(false);
            block(false);
        }
    }
    async function refresh(before = 0) {
        const page = await store.versions(before);
        list(before ? [...rows, ...page] : page);
        next(store.cloud && page.length === 40);
    }
    useEffect(() => {
        void run(() => refresh());
    }, [store]);
    const date = (v: Version) =>
        v.createdAt
            ? new Date(v.createdAt).toLocaleDateString(document.documentElement.lang)
            : t('Earlier versions', 'Dřívější verze');
    return (
        <>
            <h2>{t('Version history', 'Historie verzí')}</h2>
            <form
                className="checkpoint"
                onSubmit={(e) => {
                    e.preventDefault();
                    void run(async () => {
                        await store.version(plan, label.trim());
                        name('');
                        select(undefined);
                        await refresh();
                    });
                }}
            >
                <input
                    placeholder={t('Checkpoint name', 'Název verze')}
                    maxLength={80}
                    value={label}
                    onChange={(e) => name(e.target.value)}
                />
                <button className="primary" disabled={!label.trim() || busy}>
                    {t('Save checkpoint', 'Uložit verzi')}
                </button>
            </form>
            <div className="compare">
                <div className="versions">
                    {rows.map((v, i) => {
                        const prev = rows[i - 1];
                        return (
                            <div key={v.revision}>
                                {(!prev || date(prev) !== date(v) || prev.sessionId !== v.sessionId) && (
                                    <small>
                                        {date(v)}{' '}
                                        {v.sessionId && ' · ' + t('Session', 'Relace') + ' ' + v.sessionId.slice(0, 5)}
                                    </small>
                                )}
                                <button
                                    disabled={busy}
                                    className={selected?.v === v ? 'active' : ''}
                                    onClick={() => void run(async () => select({ v, p: await store.preview(v, plan) }))}
                                >
                                    #{v.revision} ·{' '}
                                    {v.label ||
                                        (v.restoredFrom
                                            ? t('Restored', 'Obnoveno') + ' #' + v.restoredFrom
                                            : t('Autosave', 'Automaticky'))}
                                    {v.createdAt && (
                                        <small>
                                            {new Date(v.createdAt).toLocaleTimeString(document.documentElement.lang)}
                                        </small>
                                    )}
                                </button>
                            </div>
                        );
                    })}
                    {more && (
                        <button disabled={busy} onClick={() => void run(() => refresh(rows.at(-1)!.revision))}>
                            {t('Load more', 'Načíst další')}
                        </button>
                    )}
                </div>
                <div className="versionsActions">
                    {selected ? (
                        <>
                            <Preview plan={selected.p} date={selected.v.createdAt} t={t} />
                            <button
                                disabled={busy}
                                className="primary"
                                onClick={() =>
                                    void run(async () => {
                                        if (
                                            !confirm(
                                                t('Restore as the latest version?', 'Obnovit jako nejnovější verzi?'),
                                            )
                                        )
                                            return;
                                        await store.version(selected.p, '', selected.v.revision);
                                        activate(selected.p, false);
                                    })
                                }
                            >
                                {t('Restore version', 'Obnovit verzi')}
                            </button>
                            <button disabled={busy} onClick={() => activate(selected.p, true)}>
                                {t('Open as new project', 'Otevřít jako nový projekt')}
                            </button>
                        </>
                    ) : (
                        <p>{busy ? '…' : t('Choose a version to preview.', 'Vyberte verzi pro náhled.')}</p>
                    )}
                </div>
            </div>
        </>
    );
}
