import { useEffect, useState } from 'react';
import { useAccountPage } from '../i18n';
import { Guide, Policies } from '../planner/Welcome';
export default function Help() {
    const { url, app } = useAccountPage();
    const [cs, lang] = useState(app.locale === 'cs');
    useEffect(() => lang((localStorage.getItem('planner-language') ?? navigator.language).startsWith('cs')), []);
    const t = (a: string, b: string) => (cs ? b : a);
    const topic = url.split('?')[0].slice(1);
    return (
        <main
            lang={cs ? 'cs' : 'en'}
            className="mx-auto max-w-3xl px-6 py-12 leading-relaxed text-emerald-950 [&_h2]:my-6 [&_h2]:text-3xl [&_h3]:my-5 [&_h3]:text-xl [&_h3]:font-semibold [&_p]:mb-5"
        >
            <nav className="mb-12 flex flex-wrap items-center gap-5 border-b border-emerald-900/15 pb-5">
                <a href="/" className="mr-auto text-xl font-bold">
                    Planner
                </a>
                <a href="/help">{t('Help', 'Nápověda')}</a>
                <a href="/privacy">{t('Privacy', 'Soukromí')}</a>
                <a href="/terms">{t('Terms', 'Podmínky')}</a>
                <button
                    onClick={() => {
                        localStorage.setItem('planner-language', cs ? 'en' : 'cs');
                        lang(!cs);
                    }}
                >
                    {cs ? 'EN' : 'CS'}
                </button>
            </nav>
            {topic === 'help' ? <Guide t={t} /> : <Policies t={t} topic={topic} />}
        </main>
    );
}
