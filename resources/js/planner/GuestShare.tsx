import { useState } from 'react';
import { Download, Link2 } from 'lucide-react';
import { api, summary, revokeSnapshot } from './library';
import { id, type Plan } from './model';
import type { Translate } from './Drawing';
import { downloadProject } from './download';

type Published = { token: string; expires: string };
type Snapshot = Published & { key: string };
export default function GuestShare({
    plan,
    project,
    t,
    busy,
    block,
}: {
    plan: Plan;
    project: string;
    t: Translate;
    busy: boolean;
    block: (value: boolean) => void;
}) {
    const storage = 'planner-snapshot:' + project;
    const [link, setLink] = useState<Snapshot | undefined>(() => {
        const data = localStorage.getItem(storage);
        if (!data) return;
        const saved: Snapshot = JSON.parse(data);
        if (Date.parse(saved.expires) > Date.now()) return saved;
    });
    const [message, setMessage] = useState('');
    const url = link ? location.origin + '/s/' + link.token : '';
    async function publish(revoke = false) {
        block(true);
        setMessage('');
        try {
            if (revoke && link) {
                await revokeSnapshot(project);
                setLink(undefined);
                setMessage(t('Link revoked.', 'Odkaz byl zrušen.'));
            } else {
                const key = link?.key ?? id();
                const publicPlan = {
                    ...plan,
                    reference: undefined,
                    diagnostics: undefined,
                    reviewSettings: undefined,
                    clearanceGuides: undefined,
                };
                const result = await api<Published>('/snapshots', 'POST', { key, plan: publicPlan });
                const next = { key, ...result };
                setLink(next);
                localStorage.setItem(storage, JSON.stringify(next));
                setMessage(
                    link ? t('Link updated.', 'Odkaz byl aktualizován.') : t('Link ready.', 'Odkaz je připraven.'),
                );
            }
        } catch (e) {
            setMessage(
                e instanceof Error && e.message === '413'
                    ? t(
                          'Design too large for a link. Save the file instead.',
                          'Návrh je příliš velký pro odkaz. Uložte soubor.',
                      )
                    : t(
                          'Could not manage this link. Check your connection and browser storage, then try again.',
                          'Odkaz se nepodařilo spravovat. Zkontrolujte připojení a úložiště prohlížeče a zkuste to znovu.',
                      ),
            );
        } finally {
            block(false);
        }
    }
    return (
        <>
            <h2>{t('Save & share', 'Uložit a sdílet')}</h2>
            <img className="rounded-xl" src={summary(plan).thumbnail} alt={plan.name} />
            <strong>{plan.name}</strong>
            <button onClick={() => downloadProject(plan)}>
                <Download />
                {t('Save editable file', 'Uložit upravitelný soubor')}
            </button>
            <p>
                {t(
                    'Includes any tracing image. Reopen with New → Open project file.',
                    'Obsahuje i podklad. Otevřete přes Nový → Otevřít soubor projektu.',
                )}
            </p>
            <strong>{t('Read-only snapshot', 'Snímek pouze pro čtení')}</strong>
            <p>
                {t(
                    'Anyone with the link can view and copy this design and its saved views for up to 30 days. Tracing images and review guides stay private. Update the link to publish later edits.',
                    'Kdokoli s odkazem může až 30 dní zobrazit a zkopírovat návrh včetně pohledů. Podklady a kontrolní vodítka zůstanou soukromé. Další změny zveřejníte aktualizací odkazu.',
                )}
            </p>
            {link && (
                <>
                    <input
                        readOnly
                        aria-label={t('Snapshot link', 'Odkaz na snímek')}
                        onFocus={(e) => e.target.select()}
                        value={url}
                    />
                    <div className="row">
                        <button
                            className="primary"
                            onClick={() =>
                                void navigator.clipboard
                                    .writeText(url)
                                    .then(() => setMessage(t('Copied', 'Zkopírováno')))
                                    .catch(() =>
                                        setMessage(
                                            t(
                                                'Select the link and copy it manually.',
                                                'Označte a zkopírujte odkaz ručně.',
                                            ),
                                        ),
                                    )
                            }
                        >
                            {t('Copy link', 'Kopírovat odkaz')}
                        </button>
                        <a href={url} target="_blank" rel="noreferrer">
                            {t('Preview', 'Náhled')}
                        </a>
                    </div>
                    <p>
                        {t('Expires', 'Vyprší')} {new Date(link.expires).toLocaleDateString()}.{' '}
                        {t(
                            'Revoke from this browser before clearing its data.',
                            'Odkaz zrušte v tomto prohlížeči před vymazáním dat.',
                        )}
                    </p>
                </>
            )}
            <div className="row">
                <button disabled={busy} className={link ? '' : 'primary'} onClick={() => void publish()}>
                    <Link2 />
                    {link ? t('Update link', 'Aktualizovat odkaz') : t('Create link', 'Vytvořit odkaz')}
                </button>
                {link && (
                    <button disabled={busy} onClick={() => void publish(true)}>
                        {t('Revoke link', 'Zrušit odkaz')}
                    </button>
                )}
            </div>
            <span role="status">{message}</span>
        </>
    );
}
