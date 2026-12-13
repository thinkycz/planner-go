import { useCallback, useEffect, useRef, useState } from 'react';
import { usePlan, type Plan } from '../planner/model';
import { PlannerWorkspace } from '../pages/Dashboard';
import { createStore, get, set, del } from 'idb-keyval';
import { type Entry, type T, jpeg } from './analysis';
import { type Sample } from './score';

export const store = createStore('planner-local-evaluation', 'sessions');
export function anonymous(s: Sample) {
    const p = structuredClone(s.draft);
    if (p) {
        p.name = '';
        p.rooms = {};
        p.reference!.src = jpeg(s);
    }
    return { hash: s.hash, plan: p };
}
export type Task = ReturnType<typeof anonymous>;
export const sessionKey = (hash: string) => 'review-' + hash;
export function Trial({
    task,
    cs,
    t,
    done,
    exit,
    storageID,
}: {
    storageID: string;
    task: Task;
    cs: boolean;
    t: T;
    done: (v: Entry) => void;
    exit: () => void;
}) {
    const [hydrated, hydrate] = useState(false);
    const [saved, resume] = useState<Entry>(),
        [active, start] = useState(false),
        [paused, pause] = useState(false),
        [failed, fail] = useState(false);
    const [elapsed, time] = useState(0),
        [form, assess] = useState(false);
    const state = useRef<Entry | null>(null),
        last = useRef(0),
        running = useRef(false),
        scale = useRef(false),
        initial = useRef<Plan | null>(null);
    const key = sessionKey(storageID);
    const tick = useCallback(() => {
        const now = performance.now(),
            dt = (now - last.current) / 1000;
        last.current = now;
        if (running.current && state.current) {
            state.current.elapsed += dt;
            if (scale.current) state.current.calibration += dt;
        }
    }, []);
    const calibrating = useCallback(
        (yes: boolean) => {
            tick();
            scale.current = yes;
        },
        [tick],
    );
    const persist = useCallback(() => {
        tick();
        if (state.current) void set(key, structuredClone(state.current), store).catch(() => fail(true));
    }, [tick, key]);
    useEffect(() => {
        void get<Entry>(key, store)
            .then((v) => {
                if (v?.outcome) done(v);
                else if (v) resume(v);
                hydrate(true);
            })
            .catch(() => fail(true));
    }, [key]);
    function begin() {
        const p = saved?.plan ?? task.plan;
        if (!p) return;
        state.current = saved ?? {
            hash: task.hash,
            plan: p,
            elapsed: 0,
            calibration: 0,
            removed: 0,
            changes: 0,
            note: '',
        };
        initial.current = p;
        last.current = performance.now();
        running.current = true;
        start(true);
    }
    function stop(value: boolean) {
        persist();
        running.current = !value;
        pause(value);
    }
    useEffect(() => {
        if (!active) return;
        const timer = setInterval(() => {
            if (running.current) {
                persist();
                time(state.current!.elapsed);
            }
        }, 1000);
        const unsub = usePlan.subscribe(({ plan }, old) => {
            if (!running.current || old.plan === plan || !state.current) return;
            const e = state.current;
            if (
                JSON.stringify([plan.walls, plan.openings, plan.items]) !==
                JSON.stringify([old.plan.walls, old.plan.openings, old.plan.items])
            ) {
                e.changes++;
                e.events ??= [];
                e.events.push({
                    time: e.elapsed,
                    action: old.plan.estimated && !plan.estimated ? 'calibrate' : 'edit',
                    walls: plan.walls.length - old.plan.walls.length,
                    openings: plan.openings.length - old.plan.openings.length,
                    items: plan.items.length - old.plan.items.length,
                });
            }
            e.removed = task.plan!.items.filter((i) => !plan.items.some((v) => v.id === i.id)).length;
            e.plan = plan;
            persist();
        });
        function hidden() {
            if (document.hidden) stop(true);
        }
        window.addEventListener('pagehide', persist);
        document.addEventListener('visibilitychange', hidden);
        return () => {
            clearInterval(timer);
            unsub();
            document.removeEventListener('visibilitychange', hidden);
            window.removeEventListener('pagehide', persist);
        };
    }, [active, persist]);
    async function submit(outcome: Entry['outcome'], note: string) {
        tick();
        const e = state.current;
        if (!e) return;
        const result = { ...e, outcome, note, plan: structuredClone(e.plan) };
        if (result.plan?.reference) result.plan.reference.src = '';
        try {
            await set(key, result, store);
            done(result);
        } catch {
            fail(true);
        }
    }
    const bar = (
        <div className="trialbar">
            <strong>{t('Blind review', 'Slepá kontrola')}</strong>
            <span>
                {Math.floor(elapsed / 60)}m {Math.floor(elapsed % 60)}s
            </span>
            <button onClick={() => stop(true)}>{t('Pause', 'Pozastavit')}</button>
            <button
                className="primary"
                onClick={() => {
                    stop(true);
                    assess(true);
                }}
            >
                {t('Finish review', 'Dokončit hodnocení')}
            </button>
            {failed && <b role="alert">{t('Local save failed', 'Uložení selhalo')}</b>}
        </div>
    );
    if (!active)
        return (
            <main className="lab">
                <section className="intro">
                    <h1>{t('Blind review', 'Slepá kontrola')}</h1>
                    <p>
                        {t(
                            'Check the entire floor, room boundaries and main entrances against the drawing. Calibrate, make the necessary corrections, then submit. The timer starts when the editor opens.',
                            'Porovnejte celé podlaží, místnosti a hlavní vstupy s výkresem. Zkalibrujte měřítko, opravte návrh a odešlete hodnocení. Čas se měří od otevření editoru.',
                        )}
                    </p>
                    {task.plan ? (
                        <button className="solid" disabled={!hydrated} onClick={begin}>
                            {saved ? t('Resume review', 'Pokračovat') : t('Start editing', 'Začít upravovat')}
                        </button>
                    ) : (
                        <button
                            onClick={() =>
                                done({
                                    hash: task.hash,
                                    elapsed: 0,
                                    calibration: 0,
                                    changes: 0,
                                    removed: 0,
                                    plan: null,
                                    note: '',
                                    outcome: 'failed',
                                })
                            }
                        >
                            {t('No draft · record failure', 'Bez návrhu · označit jako selhání')}
                        </button>
                    )}
                    <button onClick={exit}>{t('Back', 'Zpět')}</button>
                    {failed && <p role="alert">{t('Storage unavailable', 'Úložiště není dostupné')}</p>}
                </section>
            </main>
        );
    return (
        <>
            {!paused && <PlannerWorkspace trial={{ plan: initial.current!, cs, bar, calibrating }} />}
            {paused && (
                <main className="lab">
                    <section className="intro">
                        <h1>{form ? t('Review outcome', 'Výsledek hodnocení') : t('Paused', 'Pozastaveno')}</h1>
                        {form && (
                            <form
                                onSubmit={(e) => {
                                    e.preventDefault();
                                    const f = new FormData(e.currentTarget);
                                    void submit(f.get('outcome') as Entry['outcome'], f.get('note') as string);
                                }}
                            >
                                <select required name="outcome" defaultValue="">
                                    <option disabled value="">
                                        {t('Select assessment', 'Vyberte hodnocení')}
                                    </option>
                                    <option value="minor">
                                        {t('Complete with minor edits', 'Dokončeno s drobnými úpravami')}
                                    </option>
                                    <option value="major">
                                        {t('Major reconstruction needed', 'Nutné zásadní úpravy')}
                                    </option>
                                    <option value="failed">{t('Unusable', 'Nepoužitelné')}</option>
                                </select>
                                <textarea name="note" placeholder={t('Reviewer notes', 'Poznámky hodnotitele')} />
                                <button className="solid">{t('Submit assessment', 'Odeslat hodnocení')}</button>
                            </form>
                        )}
                        <button
                            onClick={() => {
                                initial.current = state.current!.plan;
                                assess(false);
                                stop(false);
                            }}
                        >
                            {t('Resume', 'Pokračovat')}
                        </button>
                        <button onClick={exit}>{t('Save and exit', 'Uložit a zavřít')}</button>
                        {failed && <p role="alert">{t('Storage unavailable', 'Úložiště není dostupné')}</p>}
                    </section>
                </main>
            )}
        </>
    );
}
export const clearSession = (hash: string) => del(sessionKey(hash), store);
