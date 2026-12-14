import type { Plan } from './model';
export function download(data: Blob, name: string) {
    const url = URL.createObjectURL(data),
        a = document.createElement('a');
    a.href = url;
    a.download = name.replace(/[\\/:*?"<>|]/g, '-');
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
}
export function downloadProject(plan: Plan) {
    download(new Blob([JSON.stringify(plan)], { type: 'application/json' }), plan.name + '.json');
}
