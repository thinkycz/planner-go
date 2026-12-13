import { review, type Widths } from './review';
import type { Plan } from './model';
self.onmessage = ({ data }: { data: { seq: number; plan: Plan } }) => {
    try {
        const widths: Widths = Object.create(null);
        self.postMessage({ seq: data.seq, issues: review(data.plan, widths), widths });
    } catch {
        self.postMessage({ seq: data.seq, error: true });
    }
};
