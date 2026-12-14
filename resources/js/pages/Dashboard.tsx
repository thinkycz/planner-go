import GuestShare from '../planner/GuestShare';
import { useLayout, LayoutPanel } from '../planner/LayoutTools';
import { selectedItems, translate, unitsOf } from '../planner/arrange';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import {
    Box,
    MousePointer2,
    Footprints,
    House,
    Armchair,
    Scan,
    Layers,
    Undo2,
    Redo2,
    Hand,
    Slash,
    DoorOpen,
    Columns2,
    Store,
    BetweenVerticalStart,
    Ruler,
    Route,
    ClipboardCheck,
    Plus,
    Minus,
    Maximize2,
    Share2,
    FolderOpen,
    Sun,
    Moon,
    Monitor,
    RectangleHorizontal,
    Pentagon,
    DoorClosed,
    PanelRight,
    Expand,
    Shrink,
    CircleHelp,
    X,
    Sparkles,
    FileImage,
    Settings2,
    Check,
    Download,
    History as HistoryIcon,
    Globe,
    Square,
    LayoutGrid,
} from 'lucide-react';
import { useAccountPage } from '../i18n';
import { usePlan, blank, type Item, type Coating, catalog, openings, id, type Plan } from '../planner/model';
import { api, initial, library, openFile, parse, save, type FileRow } from '../planner/library';
import { Sets } from '../planner/Sets';
import { Guide, Usage } from '../planner/Welcome';
import { summary } from '../planner/library';
import { sample, shop, cafe, office, house } from '../planner/sample';
import type { Translate } from '../planner/Drawing';
import Inspector from '../planner/Inspector';
import { Imports, Corrections } from '../planner/Imports';
import Import from '../planner/Import';
import '../../css/planner.css';
const Drawing = lazy(() => import('../planner/Drawing')),
    View = lazy(() => import('../planner/View'));
type Credits = {
    reserved?: number;
    ai?: boolean;
    checkout?: boolean;
    balance: number;
    history: { amount: number; reason: string; date: string }[];
};
import Gallery from '../planner/Gallery';
import SelectionBar from '../planner/SelectionBar';
import { LibraryPanel } from '../planner/LibraryPanel';
import { migrate } from '../planner/precision';
import { Persistence, recoverable, type Draft } from '../planner/persistence';
import { History, Preview } from '../planner/History';
const Exports = lazy(() => import('../planner/Exports'));
type PageProps = { snapshot?: boolean; shared?: string; projectID?: string };
export default function Dashboard(props: PageProps) {
    const { user, url, features } = useAccountPage();
    return <PlannerWorkspace {...props} features={features} user={user} url={url} />;
}
type Trial = { plan: Plan; cs: boolean; bar: React.ReactNode; calibrating: (active: boolean) => void };
export function PlannerWorkspace({
    shared,
    snapshot,
    projectID,
    user = null,
    url = '',
    trial,
    features,
}: PageProps & {
    features?: { accounts: boolean; ai: boolean; billing: boolean };
    user?: ReturnType<typeof useAccountPage>['user'];
    url?: string;
    trial?: Trial;
}) {
    const [copied, copiedSet] = useState(false);
    const [kit, setKit] = useState<Item[]>([]);
    const cloud = !!user?.email_verified_at,
        readonly = !!shared;
    const [reviewID, review] = useState('');
    function imports(key = '') {
        review(key);
        refresh();
        show('imports');
    }
    const [gallery, setGallery] = useState(false),
        [tab, setTab] = useState('build'),
        [collapsed, collapse] = useState(false),
        [inspecting, inspect] = useState(true),
        [paint, setPaint] = useState<Coating>({}),
        [grid, toggleGrid] = useState(true),
        [snap, toggleSnap] = useState(true),
        [full, present] = useState(false),
        [theme, setTheme] = useState('system'),
        [context, menu] = useState<{ x: number; y: number }>();
    const clipboard = useRef<Item[]>([]);
    const [cs, lang] = useState(user?.locale === 'cs'),
        [ready, readySet] = useState(false),
        [mode, view] = useState('Plan'),
        [tool, choose] = useState('Select'),
        [panel, show] = useState(''),
        [sel, select] = useState<string[]>([]),
        [zoom, zoomSet] = useState(1),
        [reset, bump] = useState(0),
        [objects, furnish] = useState(true),
        [dims, measure] = useState(true),
        [files, list] = useState<FileRow[]>([]),
        [token, link] = useState(''),
        [status, mark] = useState(''),
        [credits, balance] = useState<Credits>({ balance: 0, history: [] }),
        [error, report] = useState('');
    const { plan: p, load, edit, past, future, step } = usePlan();
    const layout = useLayout(p, ready && !readonly && !gallery && mode === 'Plan' && !full);
    function openLayout(k: string) {
        layout.open(k);
        layout.highlight(undefined);
        menu(undefined);
        choose('Select');
        if (k === 'review') {
            select([]);
        }
        if (innerWidth < 1200) collapse(true);
    }
    function chooseLayout(ids: string[]) {
        const items = selectedItems(p, ids);
        select(items.length ? items.map((i) => i.id) : ids);
        inspect(true);
        furnish(true);
    }
    const current = useRef({ key: '', revision: 0 }),
        controller = useRef<Persistence | null>(null),
        recovery = useRef<Draft | undefined>(undefined),
        capture = useRef<((size: number) => Promise<Blob>) | null>(null);
    const [working, block] = useState(false);
    const [conflict, compare] = useState<FileRow>(),
        [drafts, setDrafts] = useState<Draft[]>([]);
    const t: Translate = (a, b) => (cs ? b : a);
    const fail = (e: unknown) =>
        report(
            e instanceof Error && e.message === '413'
                ? t(
                      'Cloud limit reached. Download a copy or free space in Projects.',
                      'Cloud je plný. Stáhněte kopii nebo uvolněte místo v projektech.',
                  )
                : e instanceof Error && e.message === '409'
                  ? t(
                        'Another tab saved changes. Duplicate this draft to keep your edits.',
                        'Jiná karta uložila změny. Vytvořte kopii návrhu.',
                    )
                  : t(
                        'Request failed. Check your connection or service configuration.',
                        'Požadavek selhal. Zkontrolujte připojení nebo nastavení služby.',
                    ),
        );
    function fit() {
        zoomSet(1);
        bump((n) => n + 1);
    }
    function switchMode(m: string) {
        layout.open('');
        layout.highlight(undefined);
        view(m);
        select([]);
        choose('Select');
        show('');
    }
    function activate(plan: Plan, row?: Pick<FileRow, 'id' | 'revision' | 'token'>, draft?: Draft) {
        controller.current?.stop();
        controller.current = null;
        recovery.current = draft;
        compare(undefined);
        current.current = draft ? { ...draft.file } : { key: row?.id ?? id(), revision: row?.revision ?? 0 };
        link(row?.token ?? '');
        setGallery(false);
        load(migrate(plan));
        measure(!plan.hideDims);
        furnish(!plan.hideObjects);
        if (cloud && !readonly) history.replaceState(history.state, '', row ? '/editor/' + row.id : '/editor');

        readySet(true);
        mark(row && !draft ? 'saved' : 'saving');
        switchMode(shared && plan.views?.length ? (plan.tourMode ?? 'Interior') : 'Plan');
        fit();
        report('');
    }
    function refresh() {
        if (features?.billing && cloud && !readonly) void api<Credits>('/credits').then(balance).catch(fail);
    }
    useEffect(() => {
        if (trial) {
            lang(trial.cs);
            collapse(innerWidth < 950);
            activate(trial.plan);
            mark('saved');
            return;
        }
        let alive = true;
        const c = (localStorage.getItem('planner-language') ?? user?.locale ?? navigator.language).startsWith('cs');
        lang(c);
        collapse(innerWidth < 950);
        setTheme(localStorage.getItem('planner-theme') ?? 'system');
        const openShare = projectID && new URLSearchParams(location.search).get('share') === '1';

        if (shared) {
            const a = JSON.parse(shared) as Plan;
            delete a.reference;
            activate(a);
        } else {
            refresh();
            if (user && !cloud && sessionStorage.getItem('planner-transfer') === user.email.toLowerCase()) {
                localStorage.setItem('planner-handoff-' + user.email.toLowerCase(), String(Date.now() + 86400000));
                sessionStorage.removeItem('planner-transfer');
            }
            if (cloud && !projectID && url.startsWith('/dashboard')) {
                void initial(cloud ? user?.email : undefined)
                    .catch(fail)
                    .then(() => library(true))
                    .then((rows) => {
                        if (alive) {
                            list(rows);
                            void recoverable(cloud ? user?.id : undefined)
                                .then(setDrafts)
                                .catch(fail);
                            setGallery(true);
                            readySet(true);
                        }
                    })
                    .catch((e) => {
                        readySet(true);
                        setGallery(true);
                        fail(e);
                    });
            } else
                void Promise.all([
                    projectID ? openFile(projectID, true) : initial(cloud ? user?.email : undefined),
                    recoverable(cloud ? user?.id : undefined, projectID).catch(() => []),
                ])
                    .then(([row, available]) => {
                        if (!alive) return;
                        const draft = available[0];
                        if (draft) {
                            activate(draft.latest.plan, row?.id === draft.file.key ? row : undefined, draft);
                            setDrafts(available.slice(1));
                            return;
                        }
                        activate(row ? parse(row) : sample(c), row);
                        if (openShare && row) show('share');
                    })
                    .catch((e) => {
                        if (alive) {
                            setGallery(true);
                            readySet(true);
                            fail(e);
                            void recoverable(cloud ? user?.id : undefined)
                                .then(setDrafts)
                                .catch(fail);
                        }
                    });
        }
        return () => {
            alive = false;
        };
    }, [shared, user?.id, cloud]);
    useEffect(() => {
        document.documentElement.lang = cs ? 'cs' : 'en';
        document.title = p.name + ' · Planner';
    }, [cs, p.name]);
    useEffect(() => {
        if (trial || !ready || readonly || gallery) return;
        const file = current.current;
        const store = new Persistence(
            file,
            cloud ? user?.id : undefined,
            (value) => {
                if (current.current !== file) return;
                if (value === 'saved' && cloud) history.replaceState(history.state, '', '/editor/' + file.key);
                mark(value);
            },
            (row) => {
                compare(row);
                show('conflict');
            },
            recovery.current,
        );
        controller.current = store;
        if (!file.revision && !recovery.current) store.change(usePlan.getState().plan);
        recovery.current = undefined;
        const unsub = usePlan.subscribe((next, old) => {
            if (current.current === file && next.plan !== old.plan) store.change(next.plan);
        });
        return () => {
            unsub();
            store.stop();
            if (controller.current === store) controller.current = null;
        };
    }, [ready, readonly, cloud, gallery, current.current]);
    useEffect(() => {
        function warn(e: BeforeUnloadEvent) {
            if (!readonly && !gallery && status !== 'saved') e.preventDefault();
        }
        window.addEventListener('beforeunload', warn);
        return () => window.removeEventListener('beforeunload', warn);
    }, [status, readonly, gallery]);
    function historyPanel() {
        if (status === 'conflict') show('conflict');
        else if (status === 'offline' || status === 'error') show('retry');
        else if (controller.current)
            void controller.current
                .drain()
                .then((ok) => {
                    if (ok) show('history');
                })
                .catch(fail);
    }
    async function resolve(action: string) {
        if (working) return;
        block(true);
        try {
            await resolveChoice(action);
        } finally {
            block(false);
        }
    }
    async function resolveChoice(action: string) {
        const store = controller.current;
        if (!store || !conflict) return;
        if (action === 'keep') {
            store.keep(conflict.revision, p);
            compare(undefined);
            show('');
            return;
        }
        if (action === 'open') {
            if (!confirm(t('Discard local changes?', 'Zahodit místní změny?'))) return;
            await store.discard();
            activate(parse(conflict), conflict);
        } else {
            const copy = { ...p, name: (p.name + t(' copy', ' kopie')).slice(0, 70) };
            const key = id();
            await save(key, 0, copy, cloud);
            const row = await openFile(key, cloud);
            await store.discard();
            activate(copy, row);
        }
    }
    function erase() {
        controller.current?.beforeDelete(p);
        edit((d) => {
            d.items = d.items.filter((i) => i.locked || !sel.includes(i.id));
            d.clearanceGuides = d.clearanceGuides?.filter((g) => !sel.includes(g.id));
            d.walls = d.walls.filter((i) => !sel.includes(i.id));
            d.openings = d.openings.filter((o) => !sel.includes(o.id) && !sel.includes(o.wall));
        });
        select([]);
    }
    function duplicate(source?: Item[]) {
        const groups = new Map<string, string>();
        const copies = (source ?? selectedItems(p, sel))
            .filter((i) => !i.locked)
            .map((i) => {
                if (i.group && !groups.has(i.group)) groups.set(i.group, id());
                return {
                    ...structuredClone(i),
                    group: i.group ? groups.get(i.group) : undefined,
                    x: i.x + 0.32,
                    y: i.y + 0.32,
                    id: id(),
                };
            });
        if (!copies.length) return;
        edit((d) => d.items.push(...copies));
        select(copies.map((i) => i.id));
    }
    useEffect(() => {
        function key(e: KeyboardEvent) {
            if (working) return;
            if (e.key === 'Escape' && layout.pane && !panel) {
                layout.open('');
                layout.highlight(undefined);
                return;
            }
            if (e.key === 'Escape') {
                if (full) {
                    present(false);
                    return;
                }
                menu(undefined);
                if (panel) show('');
                else if (mode !== 'Plan') switchMode('3D');
                else {
                    choose('Select');
                    select([]);
                }
                return;
            }
            if (
                readonly ||
                gallery ||
                full ||
                panel ||
                layout.pane ||
                mode !== 'Plan' ||
                (e.target instanceof HTMLElement && ['INPUT', 'SELECT'].includes(e.target.tagName))
            )
                return;
            if (e.key.startsWith('Arrow') && sel.length) {
                e.preventDefault();
                const n = e.shiftKey ? 0.1 : 0.01;
                edit((d) => {
                    for (const group of unitsOf(selectedItems(d, sel)))
                        translate(group, {
                            x: e.key === 'ArrowRight' ? n : e.key === 'ArrowLeft' ? -n : 0,
                            y: e.key === 'ArrowDown' ? n : e.key === 'ArrowUp' ? -n : 0,
                        });
                });
            }
            if (e.ctrlKey || e.metaKey) {
                if (e.key === 'c') {
                    clipboard.current = p.items.filter((i) => sel.includes(i.id));
                }
                if (e.key === 'v' && clipboard.current.length) {
                    e.preventDefault();
                    duplicate(clipboard.current);
                }

                if (e.key.toLowerCase() === 'z') {
                    e.preventDefault();
                    step(e.shiftKey);
                }
                if (e.key.toLowerCase() === 'd') {
                    e.preventDefault();
                    duplicate();
                }
            } else if (['Backspace', 'Delete'].includes(e.key) && sel.length) erase();
            else if (e.key === 'w') choose('Wall');
            else if (e.key === 'v') choose('Select');
        }
        window.addEventListener('keydown', key);
        return () => window.removeEventListener('keydown', key);
    });
    const fileInput = useRef<HTMLInputElement>(null);
    async function restoreFile(file: File) {
        block(true);
        try {
            const { readProject } = await import('../planner/projectFile');
            const plan = await readProject(file);
            if (controller.current && !(await controller.current.drain())) {
                historyPanel();
                return;
            }
            activate(plan);
        } catch {
            report(
                t(
                    'Cannot open this file. Choose a valid Planner JSON project up to 12 MB.',
                    'Soubor nelze otevřít. Vyberte platný projekt Planner ve formátu JSON do 12 MB.',
                ),
            );
        } finally {
            block(false);
        }
    }
    async function saveSnapshotCopy() {
        block(true);
        try {
            const key = id();
            await save(key, 0, { ...p, name: (p.name + t(' copy', ' kopie')).slice(0, 70) }, cloud);
            location.assign(cloud ? '/editor/' + key : '/editor');
        } catch (e) {
            fail(e);
            block(false);
        }
    }
    async function browse() {
        if (controller.current && !(await controller.current.drain())) {
            historyPanel();
            return;
        }
        if (cloud) {
            location.assign('/dashboard');
            return;
        }
        list(await library(false));
        setDrafts(await recoverable());
        setGallery(true);
    }
    async function open(key: string, copy = false) {
        const row = await openFile(key, cloud);
        activate(parse(row), copy ? undefined : row);
        refresh();
    }
    function toolSet(k: string) {
        layout.open('');
        layout.highlight(undefined);
        inspect(true);
        choose(k);
        select([]);
        show('');
    }
    function auth(action: string) {
        if (user && !cloud) {
            location.assign('/verify-email');
            return;
        }
        if (action === 'credits' || action === 'ai') refresh();
        show(cloud ? (action === 'ai' && (!credits.ai || credits.balance < 1) ? 'credits' : action) : 'login');
    }
    const modes = [
        ['Plan', t('Plan', 'Plán'), Layers],
        ['3D', '3D', Box],
        ['Interior', t('Interior', 'Interiér'), Armchair],
        ['Exterior', t('Exterior', 'Exteriér'), House],
        ['Walk', t('Walk', 'Chůze'), Footprints],
    ] as const;
    const tools = [
        ['Select', t('Select', 'Vybrat'), MousePointer2],
        ['Pan', t('Pan', 'Posun'), Hand],
        ['Wall', t('Wall', 'Stěna'), Slash],
        ['Rectangle', t('Rectangle', 'Obdélník'), RectangleHorizontal],
        ['Polygon', t('Polygon', 'Polygon'), Pentagon],
        ['Double', t('Double door', 'Dvojité dveře'), DoorClosed],
        ['Sliding', t('Sliding door', 'Posuvné dveře'), Columns2],
        ['Door', t('Door', 'Dveře'), DoorOpen],
        ['Window', t('Window', 'Okno'), Columns2],
        ['Glazing', t('Glazing', 'Výloha'), Store],
        ['Passage', t('Passage', 'Průchod'), BetweenVerticalStart],
        ['Column', t('Column', 'Sloup'), Square],
        ['Clearance', t('Clearance', 'Průchodnost'), Route],
        ['Measure', t('Measure', 'Měřit'), Ruler],
        ['catalog', t('Objects', 'Vybavení'), Armchair],
    ] as const;
    const saving = !gallery && status !== 'saved',
        editing = mode === 'Plan' && !readonly && !full;
    const label =
        tool === 'Set'
            ? t('Furniture set', 'Sestava')
            : (tools.find((a) => a[0] === tool)?.[1] ??
              (tool === 'Scale' ? t('Calibrate', 'Kalibrace') : t(tool, catalog[tool]?.[0])));
    const hint =
        tool === 'Clearance'
            ? t('Mark a route · Enter to finish', 'Vyznačte trasu · Enter pro dokončení')
            : tool === 'Polygon'
              ? t('Click the first point to close', 'Kliknutím na první bod uzavřete')
              : tool === 'Rectangle'
                ? t('Click two corners or enter dimensions', 'Vyberte dva rohy nebo zadejte rozměry')
                : tool === 'Wall'
                  ? t('Click to connect walls · Esc to finish', 'Kliknutím spojíte stěny · Esc ukončí kreslení')
                  : Object.hasOwn(openings, tool)
                    ? t('Click on a wall', 'Klikněte na stěnu')
                    : ['Scale', 'Measure'].includes(tool)
                      ? t('Choose two points', 'Vyberte dva body')
                      : t('Click to place', 'Kliknutím umístěte');
    useEffect(() => {
        const invalid = () =>
            report(
                t(
                    'Check wall length, opening positions and project limits.',
                    'Zkontrolujte délku stěny, polohu otvorů a limity projektu.',
                ),
            );
        const quota = () =>
            report(
                t(
                    'Cloud limit reached. Download a copy or free space in Projects.',
                    'Cloud je plný. Stáhněte kopii nebo uvolněte místo v projektech.',
                ),
            );
        window.addEventListener('storage-limit', quota);
        window.addEventListener('invalid-plan', invalid);
        return () => {
            window.removeEventListener('storage-limit', quota);
            window.removeEventListener('invalid-plan', invalid);
        };
    }, [cs]);
    function toggleObjects() {
        furnish(!objects);
        if (!readonly) edit((d) => (d.hideObjects = objects));
    }
    function toggleDims() {
        measure(!dims);
        if (!readonly) edit((d) => (d.hideDims = dims));
    }
    useEffect(() => {
        trial?.calibrating(tool === 'Scale');
    }, [tool, trial?.calibrating]);
    useEffect(() => {
        const exit = () => {
            if (!document.fullscreenElement) present(false);
        };
        document.addEventListener('fullscreenchange', exit);
        return () => document.removeEventListener('fullscreenchange', exit);
    }, []);
    if (!ready) return <div className="p-8">Planner …</div>;
    return (
        <main
            className={'planner ' + theme + (full ? ' presentation' : '') + (gallery ? ' galleryMode' : '')}
            onPointerDown={(e) => {
                if (!(e.target as HTMLElement).closest('.selection')) menu(undefined);
            }}
        >
            <header>
                {trial ? (
                    trial.bar
                ) : (
                    <>
                        <div className="row">
                            <div className="brand">
                                <Box />
                                Planner
                            </div>
                            {!readonly && !gallery && (
                                <button
                                    title={t('Projects', 'Projekty')}
                                    disabled={saving}
                                    onClick={() => void browse().catch(fail)}
                                >
                                    <FolderOpen />
                                </button>
                            )}
                            <input
                                hidden={gallery}
                                className="title"
                                aria-label={t('Project name', 'Název projektu')}
                                readOnly={readonly}
                                value={p.name}
                                maxLength={70}
                                onChange={(e) => edit((d) => (d.name = e.target.value))}
                            />
                            {!readonly && !gallery && (
                                <button
                                    className="saveStatus"
                                    title={t('Version history', 'Historie verzí')}
                                    onClick={historyPanel}
                                >
                                    {status === 'saved' ? <Check /> : <HistoryIcon />}
                                    <small role="status">
                                        {status === 'saved'
                                            ? cloud
                                                ? t('Saved', 'Uloženo')
                                                : t('On device', 'V zařízení')
                                            : status === 'offline'
                                              ? t('Offline · Saved locally', 'Offline · Uloženo místně')
                                              : status === 'error'
                                                ? t('Recovery needed', 'Nutné obnovení')
                                                : status === 'conflict'
                                                  ? t('Conflict detected', 'Konflikt verzí')
                                                  : t('Saving…', 'Ukládám…')}
                                    </small>
                                </button>
                            )}
                        </div>
                        <div className="row">
                            <button
                                title={t('Theme', 'Motiv') + ' · ' + theme}
                                onClick={() => {
                                    const v = theme === 'system' ? 'dark' : theme === 'dark' ? 'light' : 'system';
                                    setTheme(v);
                                    localStorage.setItem('planner-theme', v);
                                }}
                            >
                                {theme === 'system' ? <Monitor /> : theme === 'dark' ? <Moon /> : <Sun />}
                            </button>
                            <button
                                onClick={() => {
                                    localStorage.setItem('planner-language', cs ? 'en' : 'cs');
                                    lang(!cs);
                                }}
                            >
                                <Globe />
                                {cs ? 'EN' : 'CS'}
                            </button>
                            {snapshot && readonly && (
                                <button className="primary" disabled={working} onClick={() => void saveSnapshotCopy()}>
                                    <FolderOpen />
                                    {t('Save a copy', 'Uložit kopii')}
                                </button>
                            )}
                            {!readonly && (
                                <>
                                    {!cloud && !gallery && (
                                        <button
                                            className="primary"
                                            title={t('Save & share', 'Uložit a sdílet')}
                                            onClick={() => show('guest-share')}
                                        >
                                            <Share2 />
                                            <span>{t('Save & share', 'Uložit a sdílet')}</span>
                                        </button>
                                    )}
                                    {!gallery && (
                                        <button className="exportBtn" onClick={() => show('export')}>
                                            <Download />
                                            <span>{t('Export', 'Exportovat')}</span>
                                        </button>
                                    )}
                                    <button title={t('Help', 'Nápověda')} onClick={() => show('help')}>
                                        <CircleHelp />
                                    </button>
                                    {user && !cloud && <a href="/verify-email">{t('Verify email', 'Ověřit e-mail')}</a>}
                                    {features?.accounts !== false && (
                                        <>
                                            {features?.billing && (
                                                <button className="credits" onClick={() => auth('credits')}>
                                                    <Sparkles />
                                                    {cloud ? credits.balance : 'AI'}
                                                </button>
                                            )}
                                            <button
                                                style={{ display: gallery || !cloud ? 'none' : undefined }}
                                                disabled={saving}
                                                onClick={() => auth('share')}
                                            >
                                                <Share2 />
                                                <span>{t('Share', 'Sdílet')}</span>
                                            </button>
                                            {user ? (
                                                <a href="/settings" title={t('Settings', 'Nastavení')}>
                                                    <Settings2 />
                                                </a>
                                            ) : (
                                                <button
                                                    className="primary"
                                                    disabled={saving}
                                                    onClick={() => show('login')}
                                                >
                                                    {t('Sign in', 'Přihlásit')}
                                                </button>
                                            )}
                                        </>
                                    )}
                                </>
                            )}
                        </div>
                    </>
                )}
            </header>
            {gallery &&
                drafts.map((d) => (
                    <button
                        className="active"
                        key={d.slot}
                        onClick={() => {
                            activate(
                                d.latest.plan,
                                files.find((f) => f.id === d.file.key),
                                d,
                            );
                            setDrafts(drafts.filter((v) => v !== d));
                        }}
                    >
                        {t('Recover draft', 'Obnovit návrh')} · {d.latest.plan.name} ·{' '}
                        {new Date(d.updated).toLocaleString()}
                    </button>
                ))}
            {gallery ? (
                <Gallery
                    imports={features?.ai ? () => imports() : undefined}
                    {...{ files, cloud, t, fail }}
                    account={cloud ? user?.email : undefined}
                    create={() => show('new')}
                    refresh={async () => list(await library(cloud))}
                    open={(k, share) => {
                        if (cloud) location.assign('/editor/' + k + (share ? '?share=1' : ''));
                        else
                            void open(k)
                                .then(() => {
                                    if (share) show('guest-share');
                                })
                                .catch(fail);
                    }}
                />
            ) : (
                <section
                    className={
                        'stage ' +
                        (editing ? 'editing ' : '') +
                        (collapsed ? 'reduced ' : '') +
                        (layout.pane || (sel.length && inspecting) ? 'inspecting' : '')
                    }
                >
                    {editing && (
                        <LibraryPanel
                            guide={!trial && !panel && !layout.pane && tool === 'Select' && !sel.length}
                            {...{
                                t,
                                tools,
                                tool,
                                tab,
                                setTab,
                                show: trial ? undefined : show,
                                collapsed,
                                collapse,
                                paint,
                                setPaint,
                            }}
                            selected={sel[0]}
                            choose={(k) => {
                                layout.open('');
                                layout.highlight(undefined);
                                if (k === 'floor') {
                                    select(['floor']);
                                    inspect(true);
                                    return;
                                }
                                if (k === 'Select') {
                                    choose(k);
                                    return;
                                }
                                if (catalog[k]) furnish(true);
                                if (innerWidth < 950) collapse(true);
                                toolSet(k);
                            }}
                        />
                    )}
                    <button
                        className="present strip"
                        title={t('Presentation', 'Prezentace')}
                        onClick={() => {
                            if (!full)
                                void document
                                    .querySelector('main.planner')
                                    ?.requestFullscreen?.()
                                    .catch(() => {});
                            else if (document.fullscreenElement) void document.exitFullscreen();
                            present(!full);
                        }}
                    >
                        {full ? <Shrink /> : <Expand />}
                    </button>
                    <Suspense fallback={<div className="p-6">…</div>}>
                        {mode === 'Plan' ? (
                            <Drawing
                                kit={kit}
                                layout={layout}
                                key={current.current.key + reset}
                                {...{
                                    tool,
                                    choose,
                                    dims,
                                    objects,
                                    readonly: readonly || full,
                                    zoom,
                                    sel,
                                    select,
                                    t,
                                    reset,
                                    grid,
                                    snap,
                                    menu,
                                }}
                                setZoom={(n) => zoomSet(Math.min(12, Math.max(0.15, n)))}
                            />
                        ) : (
                            <View {...{ mode, t, objects, reset, readonly, capture }} />
                        )}
                    </Suspense>
                    <nav className="strip">
                        {modes.map(([k, s, Icon]) => (
                            <button
                                key={k}
                                className={mode === k ? 'active' : ''}
                                onClick={() => switchMode(k)}
                                title={s}
                            >
                                <Icon />
                                {s}
                            </button>
                        ))}
                    </nav>
                    {editing && (
                        <>
                            <div className="toggles strip">
                                {[
                                    [t('Grid', 'Mřížka'), grid, () => toggleGrid(!grid)],
                                    [t('Snap', 'Přichytit'), snap, () => toggleSnap(!snap)],
                                    [t('Dimensions', 'Kóty'), dims, toggleDims],
                                    [t('Furniture', 'Nábytek'), objects, toggleObjects],
                                ].map((row) => {
                                    const [text, checked, fn] = row as [string, boolean, () => void];
                                    return (
                                        <button key={text} className={checked ? 'active' : ''} onClick={fn}>
                                            {text}
                                        </button>
                                    );
                                })}
                            </div>
                            <div className="actions strip">
                                {!trial && (
                                    <button className="primary" disabled={saving} onClick={() => show('new')}>
                                        <Plus />
                                        {t('New', 'Nový')}
                                    </button>
                                )}
                                <button disabled={!past.length} title={t('Undo', 'Zpět')} onClick={() => step(false)}>
                                    <Undo2 />
                                </button>
                                <button disabled={!future.length} title={t('Redo', 'Znovu')} onClick={() => step(true)}>
                                    <Redo2 />
                                </button>
                            </div>
                            {layout.pane && (
                                <LayoutPanel
                                    layout={layout}
                                    sel={sel}
                                    select={chooseLayout}
                                    t={t}
                                    draw={() => toolSet('Clearance')}
                                />
                            )}
                            {!layout.pane && sel.length > 0 && (
                                <>
                                    <button
                                        className="inspectToggle strip"
                                        title={t('Properties', 'Vlastnosti')}
                                        onClick={() => inspect(!inspecting)}
                                    >
                                        <PanelRight />
                                    </button>
                                    {inspecting && (
                                        <Inspector {...{ sel, select, t, erase }} duplicate={() => duplicate()} />
                                    )}
                                    <SelectionBar
                                        open={openLayout}
                                        {...{ select, sel, t, erase, context }}
                                        focus={() => window.dispatchEvent(new Event('focus-selection'))}
                                        duplicate={() => duplicate()}
                                    />
                                </>
                            )}
                            {tool !== 'Select' && tool !== 'Pan' && (
                                <button className="hint" onClick={() => toolSet('Select')}>
                                    {label} · {hint} <X />
                                </button>
                            )}
                            {p.estimated && tool === 'Select' && (
                                <button className="hint" onClick={() => toolSet('Scale')}>
                                    {t('Estimated scale · Calibrate', 'Odhad měřítka · Kalibrovat')}
                                </button>
                            )}
                        </>
                    )}
                    <div className="options strip">
                        {editing && features?.ai && p.ai && (
                            <button onClick={() => show('corrections')}>
                                {t('Import review', 'Kontrola importu')}
                            </button>
                        )}
                        {editing && (
                            <button
                                className={layout.pane === 'review' ? 'active' : ''}
                                aria-label={t('Review', 'Kontrola')}
                                title={t('Review', 'Kontrola')}
                                onClick={() => openLayout(layout.pane === 'review' ? '' : 'review')}
                            >
                                <ClipboardCheck />
                                <span className="reviewLabel">{t('Review', 'Kontrola')}</span>
                                <b className={layout.count ? 'issueCount' : ''}>{layout.error ? '!' : layout.count}</b>
                            </button>
                        )}
                        <button onClick={() => show('options')}>
                            <Settings2 />
                            {t('View', 'Zobrazení')}
                        </button>
                    </div>
                    <div className="zoom strip">
                        {mode === 'Plan' && (
                            <>
                                <button
                                    aria-label={t('Zoom out', 'Oddálit')}
                                    onClick={() => zoomSet(Math.max(0.15, zoom / 1.25))}
                                >
                                    <Minus />
                                </button>
                                <button onClick={fit}>{Math.round(zoom * 100)}%</button>
                                <button
                                    aria-label={t('Zoom in', 'Přiblížit')}
                                    onClick={() => zoomSet(Math.min(12, zoom * 1.25))}
                                >
                                    <Plus />
                                </button>
                            </>
                        )}
                        <button title={t('Reset view', 'Obnovit zobrazení')} onClick={fit}>
                            <Scan />
                        </button>
                    </div>
                </section>
            )}
            {error && (
                <div className="error" role="alert">
                    {error}

                    <button onClick={() => report('')}>
                        <X />
                    </button>
                </div>
            )}
            {panel && (
                <div
                    className="shade"
                    onMouseDown={(e) => {
                        if (!working && e.target === e.currentTarget) show('');
                    }}
                >
                    <section
                        className={
                            ['sets', 'new', 'help', 'history', 'export', 'conflict', 'trace', 'ai', 'imports'].includes(
                                panel,
                            )
                                ? 'sheet wideSheet'
                                : 'sheet'
                        }
                        role="dialog"
                        aria-modal="true"
                    >
                        <button
                            disabled={working}
                            className="close"
                            title={t('Close', 'Zavřít')}
                            onClick={() => show('')}
                        >
                            <X />
                        </button>
                        {!readonly && panel === 'retry' && (
                            <>
                                <h2>{t('Unsynced changes', 'Nesynchronizované změny')}</h2>
                                <p>
                                    {t(
                                        'Keep this tab open until saving succeeds. You can still export your design.',
                                        'Nechte kartu otevřenou do dokončení ukládání. Návrh můžete exportovat.',
                                    )}
                                </p>
                                <button
                                    onClick={() => {
                                        show('');
                                        controller.current?.flush();
                                    }}
                                >
                                    {t('Retry', 'Zkusit znovu')}
                                </button>
                                <button onClick={() => show('export')}>{t('Export', 'Exportovat')}</button>
                            </>
                        )}
                        {!readonly && panel === 'history' && controller.current && (
                            <History
                                block={block}
                                store={controller.current}
                                plan={p}
                                t={t}
                                fail={fail}
                                activate={(plan, copy) =>
                                    activate(
                                        plan,
                                        copy
                                            ? undefined
                                            : {
                                                  id: current.current.key,
                                                  revision: current.current.revision,
                                                  token,
                                              },
                                    )
                                }
                            />
                        )}
                        {!readonly && panel === 'conflict' && conflict && (
                            <>
                                <h2>{t('Conflict detected', 'Konflikt verzí')}</h2>
                                <div className="compare">
                                    <div>
                                        {t('My changes', 'Moje změny')}
                                        <Preview t={t} plan={p} date={controller.current?.updated} />
                                    </div>
                                    <div>
                                        {cloud ? t('Cloud version', 'Cloudová verze') : t('Other tab', 'Jiná karta')}
                                        <Preview t={t} plan={parse(conflict)} date={conflict.updated} />
                                    </div>
                                </div>
                                <button className="primary" onClick={() => void resolve('copy').catch(fail)}>
                                    {t('Save my changes as a copy', 'Uložit moje změny jako kopii')}
                                </button>
                                <button onClick={() => void resolve('open').catch(fail)}>
                                    {cloud
                                        ? t('Open cloud version', 'Otevřít cloudovou verzi')
                                        : t('Open saved version', 'Otevřít uloženou verzi')}
                                </button>
                                <button onClick={() => void resolve('keep').catch(fail)}>
                                    {t('Keep my version', 'Ponechat moji verzi')}
                                </button>
                            </>
                        )}
                        {!readonly && panel === 'export' && (
                            <Suspense fallback="…">
                                <Exports
                                    {...{ mode, cs, t, capture, objects, dims }}
                                    plan={p}
                                    calibrate={() => {
                                        switchMode('Plan');
                                        toolSet('Scale');
                                    }}
                                />
                            </Suspense>
                        )}
                        {panel === 'login' && (
                            <>
                                <h2>{t('Save to your account', 'Uložit do účtu')}</h2>
                                <p>
                                    {t(
                                        'Sign in to sync projects, share and use AI.',
                                        'Přihlaste se pro synchronizaci, sdílení a AI.',
                                    )}
                                </p>
                                <a className="primary" href="/login">
                                    {t('Sign in', 'Přihlásit')}
                                </a>
                                <a href="/register?transfer=1">
                                    {t('Register and transfer local projects', 'Registrovat a přenést místní projekty')}
                                </a>
                            </>
                        )}
                        {panel === 'help' && (
                            <>
                                <Guide t={t} />
                                {cloud && <Usage t={t} />}
                            </>
                        )}
                        {panel === 'sets' && editing && (
                            <Sets
                                {...{ cloud, t, fail }}
                                selection={selectedItems(p, sel)}
                                place={(items) => {
                                    setKit(items);
                                    show('');
                                    toolSet('Set');
                                }}
                            />
                        )}
                        {panel === 'new' && (
                            <>
                                <h2>{t('New project', 'Nový projekt')}</h2>
                                <button onClick={() => activate(blank(t('Untitled', 'Bez názvu')))}>
                                    <LayoutGrid />
                                    {t('Start from scratch', 'Začít od nuly')}
                                </button>
                                <input
                                    ref={fileInput}
                                    hidden
                                    type="file"
                                    accept=".json,application/json"
                                    onChange={(e) => {
                                        const file = e.target.files?.[0];
                                        e.target.value = '';
                                        if (file) void restoreFile(file);
                                    }}
                                />
                                <button disabled={working} onClick={() => fileInput.current?.click()}>
                                    <FolderOpen />
                                    {t('Open project file', 'Otevřít soubor projektu')}
                                </button>
                                <button onClick={() => show('trace')}>
                                    <FileImage />
                                    {t('Trace a plan', 'Obkreslit plán')}
                                </button>
                                {features?.ai && (
                                    <button onClick={() => auth('ai')}>
                                        <Sparkles />
                                        {t('Generate with AI', 'Generovat pomocí AI')}
                                    </button>
                                )}
                                <div className="templates">
                                    {[sample, house, shop, cafe, office].map((make, i) => {
                                        const plan = make(cs);
                                        return (
                                            <button key={i} onClick={() => activate(plan)}>
                                                <img alt="" src={summary(plan).thumbnail} />
                                                {
                                                    [
                                                        t('Example apartment', 'Ukázkový byt'),
                                                        t('Garden house', 'Rodinný dům'),
                                                        t('Example grocery store', 'Ukázková prodejna potravin'),
                                                        t('Modern café', 'Moderní kavárna'),
                                                        t('Design studio', 'Ateliér'),
                                                    ][i]
                                                }
                                            </button>
                                        );
                                    })}
                                </div>
                            </>
                        )}
                        {['ai', 'trace'].includes(panel) && (
                            <Import ai={panel === 'ai'} t={t} create={activate} generated={imports} />
                        )}
                        {panel === 'imports' && cloud && !readonly && (
                            <Imports
                                initial={reviewID}
                                t={t}
                                close={() => {
                                    show('');
                                    refresh();
                                }}
                                refresh={refresh}
                                open={(key) => void open(key).catch(fail)}
                            />
                        )}
                        {panel === 'corrections' && editing && (
                            <Corrections
                                t={t}
                                calibrate={() => {
                                    show('');
                                    toolSet('Scale');
                                }}
                                focus={(key) => {
                                    show('');
                                    toolSet('Select');
                                    select([key]);
                                    requestAnimationFrame(() => window.dispatchEvent(new Event('focus-selection')));
                                }}
                            />
                        )}
                        {panel === 'options' && (
                            <>
                                <h2>{t('View', 'Zobrazení')}</h2>
                                {!readonly && !trial && (
                                    <>
                                        <button onClick={() => show('export')}>{t('Export', 'Exportovat')}</button>
                                        <button onClick={historyPanel}>{t('Version history', 'Historie verzí')}</button>
                                    </>
                                )}
                                <label>
                                    <input type="checkbox" checked={objects} onChange={toggleObjects} />
                                    {t('Furniture', 'Vybavení')}
                                </label>
                                <label>
                                    <input type="checkbox" checked={dims} onChange={toggleDims} />
                                    {t('Plan dimensions', 'Kóty plánu')}
                                </label>
                                {editing && (
                                    <>
                                        <button
                                            onClick={() => {
                                                select(['floor']);
                                                show('');
                                            }}
                                        >
                                            <Maximize2 />
                                            {t('Ceiling height', 'Výška stropu')}
                                        </button>
                                        {p.reference && (
                                            <>
                                                <label>
                                                    {t('Reference opacity', 'Krytí podkladu')}
                                                    <input
                                                        type="range"
                                                        value={p.reference.opacity * 100}
                                                        onChange={(e) =>
                                                            edit((d) => (d.reference!.opacity = +e.target.value / 100))
                                                        }
                                                    />
                                                </label>
                                                <button onClick={() => toolSet('Scale')}>
                                                    {t('Calibrate', 'Kalibrovat')}
                                                </button>
                                            </>
                                        )}
                                        {p.items.some((i) => i.suggested) && (
                                            <button
                                                onClick={() => {
                                                    controller.current?.beforeDelete(p);
                                                    edit((d) => (d.items = d.items.filter((i) => !i.suggested)));
                                                    show('');
                                                }}
                                            >
                                                {t('Remove AI furnishings', 'Odebrat vybavení AI')}
                                            </button>
                                        )}
                                    </>
                                )}
                            </>
                        )}
                        {panel === 'guest-share' && !readonly && !cloud && (
                            <GuestShare plan={p} project={current.current.key} t={t} busy={working} block={block} />
                        )}
                        {panel === 'share' && (
                            <>
                                <h2>{t('Read-only link', 'Odkaz pouze pro čtení')}</h2>
                                <img className="rounded-xl" alt={p.name} src={summary(p).thumbnail} />
                                <strong>
                                    {p.name} · {p.views?.length ?? 0} {t('saved views', 'uložených pohledů')}
                                </strong>
                                <p>
                                    {t(
                                        'Anyone with the link sees your latest saved design and named views. Tracing images and review guides stay private.',
                                        'Každý s odkazem uvidí poslední uložený návrh a pojmenované pohledy. Podklady a kontrolní vodítka zůstanou soukromé.',
                                    )}
                                </p>
                                {token && (
                                    <div className="row">
                                        <button
                                            onClick={() =>
                                                void navigator.clipboard
                                                    .writeText(location.origin + '/view/' + token)
                                                    .then(() => copiedSet(true))
                                                    .catch(fail)
                                            }
                                        >
                                            {copied ? t('Copied', 'Zkopírováno') : t('Copy link', 'Kopírovat odkaz')}
                                        </button>
                                        <a href={'/view/' + token} target="_blank" rel="noreferrer">
                                            {t('Preview', 'Náhled')}
                                        </a>
                                    </div>
                                )}
                                {token && (
                                    <input
                                        readOnly
                                        onFocus={(e) => e.target.select()}
                                        value={location.origin + '/view/' + token}
                                    />
                                )}
                                <button
                                    onClick={() =>
                                        void api<{ token: string }>(
                                            '/projects/' + current.current.key + '/share',
                                            token ? 'DELETE' : 'POST',
                                        )
                                            .then((v) => {
                                                copiedSet(false);
                                                link(v.token);
                                            })
                                            .catch(fail)
                                    }
                                >
                                    {token ? t('Revoke link', 'Zrušit odkaz') : t('Create link', 'Vytvořit odkaz')}
                                </button>
                            </>
                        )}
                        {panel === 'credits' && (
                            <>
                                <h2>
                                    {t('AI credits', 'Kredity AI')} · {credits.balance} {t('available', 'k dispozici')}{' '}
                                    · {credits.reserved ?? 0} {t('reserved', 'rezervováno')}
                                </h2>
                                <button onClick={() => imports()}>{t('AI imports', 'AI importy')}</button>
                                {!credits.ai && (
                                    <p>
                                        {t(
                                            'AI import is not configured. You can trace a plan for free.',
                                            'Import AI není nastaven. Plán můžete obkreslit zdarma.',
                                        )}
                                    </p>
                                )}
                                <button disabled={!credits.ai || credits.balance < 1} onClick={() => show('ai')}>
                                    <Sparkles />
                                    {t('Generate with AI', 'Generovat pomocí AI')}
                                </button>
                                {!credits.checkout && (
                                    <p>
                                        {t(
                                            'Stripe test checkout is not configured.',
                                            'Testovací platby Stripe nejsou nastaveny.',
                                        )}
                                    </p>
                                )}
                                {credits.checkout &&
                                    [1, 5].map((quantity) => (
                                        <button
                                            key={quantity}
                                            onClick={() =>
                                                void api<{ url: string }>('/purchases', 'POST', { quantity })
                                                    .then((v) => location.assign(v.url))
                                                    .catch(fail)
                                            }
                                        >
                                            Stripe Test · {quantity} {t('credits', 'kreditů')}
                                        </button>
                                    ))}
                                {credits.history?.map((h, i) => (
                                    <div className="row" key={i}>
                                        {h.date} ·{' '}
                                        {h.reason === 'purchase'
                                            ? t('Purchase', 'Nákup')
                                            : h.reason === 'refund'
                                              ? t('Refund', 'Vrácení')
                                              : h.reason === 'accepted'
                                                ? t('Accepted', 'Přijato')
                                                : t('Reservation', 'Rezervace')}{' '}
                                        · {h.amount}
                                    </div>
                                ))}
                            </>
                        )}
                    </section>
                </div>
            )}
        </main>
    );
}
