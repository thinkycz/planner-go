import { Usage } from './Welcome';
import { useState } from 'react';
import { Star, Trash2, Copy, Pencil, Share2, Plus, Search, LayoutGrid } from 'lucide-react';
import { api, save, openFile, parse, remove, type FileRow } from './library';
import type { Translate } from './Drawing';
import { id } from './model';
export default function Gallery({
    files,
    cloud,
    t,
    open,
    create,
    refresh,
    fail,
    account,
    imports,
}: {
    files: FileRow[];
    cloud: boolean;
    t: Translate;
    open: (id: string, share?: boolean) => void;
    create: () => void;
    refresh: () => Promise<void>;
    fail: (e: unknown) => void;
    account?: string;
    imports?: () => void;
}) {
    const [query, search] = useState(''),
        [star, favorites] = useState(false),
        [sort, order] = useState('time');
    const matches = files
        .filter((r) => (!star || r.favorite) && r.name.toLowerCase().includes(query.toLowerCase()))
        .sort((a, b) =>
            sort === 'name'
                ? a.name.localeCompare(b.name)
                : sort === 'area'
                  ? (b.area ?? 0) - (a.area ?? 0)
                  : b.updated.localeCompare(a.updated),
        );
    async function change(row: FileRow, action: string) {
        if (action === 'favorite') await api('/projects/' + row.id + '/favorite', 'PUT', { favorite: !row.favorite });
        else if (action === 'delete') {
            const linked = !cloud && localStorage.getItem('planner-snapshot:' + row.id);
            if (
                !confirm(
                    linked
                        ? t(
                              'Delete this project and revoke its snapshot link?',
                              'Smazat projekt a zrušit odkaz na snímek?',
                          )
                        : t('Delete this project?', 'Smazat projekt?'),
                )
            )
                return;
            await remove(row.id, cloud);
        } else {
            const file = await openFile(row.id, cloud),
                p = parse(file),
                copy = action === 'copy';
            const name = copy ? p.name + t(' copy', ' kopie') : prompt(t('Rename', 'Přejmenovat'), p.name);
            if (!name?.trim()) return;
            p.name = name.slice(0, 70);
            await save(copy ? id() : row.id, copy ? 0 : file.revision, p, cloud);
        }
        await refresh();
    }
    return (
        <div className="gallery">
            <div className="row">
                <h1>{t('My projects', 'Moje projekty')}</h1>
                {cloud && imports && <button onClick={imports}>{t('AI imports', 'AI importy')}</button>}
                <button className="primary" onClick={create}>
                    <Plus />
                    {t('New project', 'Nový projekt')}
                </button>
            </div>
            {cloud && <Usage key={files.length} t={t} />}
            <div className="row filters">
                <label>
                    <Search />
                    <input
                        placeholder={t('Find a project', 'Hledat projekt')}
                        value={query}
                        onChange={(e) => search(e.target.value)}
                    />
                </label>
                {cloud && (
                    <button className={star ? 'active' : ''} onClick={() => favorites(!star)}>
                        <Star />
                        {t('Favorites', 'Oblíbené')}
                    </button>
                )}
                <select aria-label={t('Sort', 'Řazení')} value={sort} onChange={(e) => order(e.target.value)}>
                    <option value="time">{t('Recently edited', 'Naposledy upravené')}</option>
                    <option value="name">{t('Name', 'Název')}</option>
                    <option value="area">{t('Floor area', 'Plocha')}</option>
                </select>
                {account && (
                    <button
                        onClick={() => {
                            sessionStorage.setItem('planner-transfer', account.toLowerCase());
                            location.reload();
                        }}
                    >
                        {t('Import device projects', 'Přenést místní projekty')}
                    </button>
                )}
            </div>
            {!matches.length && (
                <p>
                    {files.length
                        ? t(
                              'No matching projects. Try a different name or clear the favorites filter.',
                              'Žádné odpovídající projekty. Změňte název nebo zrušte filtr oblíbených.',
                          )
                        : t(
                              'Start with a blank plan, trace a drawing or customize a furnished example.',
                              'Začněte s prázdným plánem, obkreslete výkres nebo upravte zařízený vzor.',
                          )}
                </p>
            )}
            <div className="cards">
                {matches.map((r) => (
                    <article key={r.id}>
                        <button className="cover" onClick={() => open(r.id)}>
                            {r.thumbnail ? <img src={r.thumbnail} alt="" /> : <LayoutGrid />}
                            <strong>{r.name || t('Untitled', 'Bez názvu')}</strong>
                        </button>
                        <small>
                            {r.area != null && r.area.toFixed(2) + ' m²  ·  '}
                            {new Date(r.updated).toLocaleDateString()}
                        </small>
                        <div className="row">
                            {cloud && (
                                <>
                                    <button
                                        title={t('Favorite', 'Oblíbený')}
                                        onClick={() => void change(r, 'favorite').catch(fail)}
                                    >
                                        <Star fill={r.favorite ? 'currentColor' : 'none'} />
                                    </button>
                                </>
                            )}
                            <button title={t('Share', 'Sdílet')} onClick={() => open(r.id, true)}>
                                <Share2 />
                            </button>
                            {(
                                [
                                    ['rename', Pencil, t('Rename', 'Přejmenovat')],
                                    ['copy', Copy, t('Duplicate', 'Kopírovat')],
                                    ['delete', Trash2, t('Delete', 'Smazat')],
                                ] as const
                            ).map(([k, Icon, label]) => (
                                <button key={k} title={label} onClick={() => void change(r, k).catch(fail)}>
                                    <Icon />
                                </button>
                            ))}
                        </div>
                    </article>
                ))}
            </div>
            {!matches.length && (
                <p>
                    {files.length
                        ? t('No matching projects', 'Žádná shoda')
                        : t(
                              'Start with a blank plan, a reference or a furnished example.',
                              'Začněte s prázdným plánem, podkladem nebo zařízeným příkladem.',
                          )}
                </p>
            )}
        </div>
    );
}
