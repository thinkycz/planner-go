import { build } from 'vite';
import { readFileSync } from 'node:fs';
const result = await build({
    configFile: false,
    logLevel: 'silent',
    publicDir: false,
    build: {
        write: false,
        target: 'node22',
        lib: { entry: 'resources/js/evaluation/score.ts', formats: ['es'], fileName: 'score' },
    },
});
const code = (Array.isArray(result) ? result[0] : result).output.find((v) => v.type === 'chunk').code;
const { evaluate } = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));
const report = JSON.parse(readFileSync(0, 'utf-8'));
process.stdout.write(JSON.stringify(report.cases.map(evaluate)));
