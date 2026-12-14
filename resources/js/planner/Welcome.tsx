import { useEffect, useState } from 'react';
import { api } from './library';
import type { Translate } from './Drawing';

export function Guide({ t, compact = false }: { t: Translate; compact?: boolean }) {
    const [step, advance] = useState(0),
        [hidden, dismiss] = useState(false);
    const steps = [
        [
            t('Start with a room', 'Začněte místností'),
            t(
                'Choose New for a blank plan or tracing. Draw two corners with Rectangle or enter exact dimensions.',
                'V nabídce Nový vyberte prázdný plán nebo podklad. Obdélníkem určete dva rohy nebo zadejte přesné rozměry.',
            ),
        ],
        [
            t('Make it yours', 'Zařiďte si interiér'),
            t(
                'Open Objects and choose furniture. Click the plan to place it. Shift-click several pieces to save a set.',
                'Otevřete Vybavení a vyberte nábytek. Kliknutím jej vložte. Pomocí Shift vyberte více kusů a uložte sestavu.',
            ),
        ],
        [
            t('Step inside', 'Vstupte dovnitř'),
            t(
                'Orbit in 3D or choose Walk. Drag to look around and move with WASD or the joystick. Save viewpoints under Graphics and movement.',
                'Otáčejte plánem ve 3D nebo zvolte Procházku. Tažením se rozhlížejte, pohybujte se pomocí WASD nebo joysticku. Pohledy uložíte v nabídce Grafika a pohyb.',
            ),
        ],
    ];
    if (compact) {
        if (hidden || localStorage.getItem('guide-seen')) return null;
        const close = () => {
            localStorage.setItem('guide-seen', '1');
            advance(0);
            dismiss(true);
        };
        return (
            <section className="welcome">
                <button className="close" aria-label={t('Dismiss guide', 'Zavřít průvodce')} onClick={close}>
                    ×
                </button>
                <strong>{steps[step][0]}</strong>
                <p>{steps[step][1]}</p>
                <button onClick={() => (step === 2 ? close() : advance(step + 1))}>
                    {step === 2 ? t('Done', 'Hotovo') : t('Next', 'Další')} · {step + 1}/3
                </button>
            </section>
        );
    }
    return (
        <>
            <h2>{t('Planner guide', 'Průvodce plánovačem')}</h2>
            {steps.map(([title, text]) => (
                <section key={title}>
                    <strong>{title}</strong>
                    <p>{text}</p>
                </section>
            ))}
            <h3>{t('Save & share', 'Uložit a sdílet')}</h3>
            <p>
                {t(
                    'Guest edits save in this browser. Download an editable file for a backup and use New → Open project file to restore a separate copy. A snapshot link only changes when you update it.',
                    'Návrhy hostů se ukládají v tomto prohlížeči. Stáhněte si upravitelný soubor jako zálohu. Přes Nový → Otevřít soubor projektu obnovíte samostatnou kopii. Snímek na odkazu se změní až po aktualizaci.',
                )}
            </p>
            <h3>{t('Shortcuts', 'Zkratky')}</h3>
            <p>
                Esc · {t('Cancel', 'Zrušit')}　⌘/Ctrl Z · {t('Undo', 'Zpět')}　⌘/Ctrl D · {t('Duplicate', 'Duplikovat')}
            </p>
            <Policies t={t} />
        </>
    );
}
export function Policies({ t, topic }: { t: Translate; topic?: string }) {
    return (
        <>
            {topic !== 'terms' && (
                <>
                    {' '}
                    <h3>{t('Privacy', 'Soukromí')}</h3>
                    <p>
                        {t(
                            'Guest designs stay in this browser unless you share a snapshot. Snapshots are stored on the server for up to 30 days. Revoke them from the original browser. Recipients can keep copies. Verified accounts store projects, tracing images and history privately on the server. Anyone with a share link can see the design and named views until you revoke it. Tracing images and private review guides are excluded.',
                            'Místní projekty zůstanou v prohlížeči, dokud nesdílíte snímek. Snímky uchováváme na serveru až 30 dní. Odkaz zrušíte v původním prohlížeči. Příjemci si mohou ponechat kopie. Ověřené účty ukládají projekty, podklady a historii soukromě na serveru. Každý s odkazem vidí návrh a pojmenované pohledy až do zrušení odkazu. Podklady ani soukromé kontroly nesdílíme.',
                        )}
                    </p>
                    <p>
                        {t(
                            'We use your email to verify your account and send recovery links. This browser keeps preferences and temporary recovery drafts. You can export your project data, revoke links and delete cloud projects or your account in Settings. Deleting your account leaves local guest projects on this device.',
                            'E-mail slouží k ověření účtu a obnovení přístupu. Prohlížeč ukládá předvolby a dočasné zálohy. Data můžete exportovat, odvolat odkazy a smazat projekty nebo účet v Nastavení. Místní projekty hosta zůstanou v zařízení.',
                        )}
                    </p>
                </>
            )}
            {topic !== 'privacy' && (
                <>
                    <h3>{t('Terms of use', 'Podmínky použití')}</h3>
                    <p>
                        {t(
                            'Use drawings you have permission to share. Check dimensions on site. Planner is a design aid and does not certify plans for construction. Keep separate backups of important work.',
                            'Používejte výkresy, které smíte sdílet. Rozměry ověřte na místě. Plánovač slouží k návrhu a neověřuje stavební dokumentaci. Důležité projekty si zálohujte.',
                        )}
                    </p>
                </>
            )}
        </>
    );
}
type Limits = { projects: number; sets: number; bytes: number; maxProjects: number; maxSets: number; maxBytes: number };
export function Usage({ t }: { t: Translate }) {
    const [usage, setUsage] = useState<Limits>();
    useEffect(() => {
        void api<Limits>('/storage-usage')
            .then(setUsage)
            .catch(() => {});
    }, []);
    if (!usage) return null;
    const { projects, sets, bytes, maxProjects, maxSets, maxBytes } = usage;
    return (
        <p className="usage">
            {Math.max(projects / maxProjects, sets / maxSets, bytes / maxBytes) >= 0.8 && (
                <strong>{t('Approaching storage limit', 'Blížíte se limitu úložiště')} · </strong>
            )}{' '}
            {projects}/{maxProjects} {t('projects', 'projektů')} · {sets}/{maxSets} {t('sets', 'sestav')} ·{' '}
            {(bytes / 1e6).toFixed(1)}/{maxBytes / 1e6} MB
        </p>
    );
}
