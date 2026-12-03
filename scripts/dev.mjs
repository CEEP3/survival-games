// Lance le serveur (tsx watch) et le client (Vite) en parallèle.
import { spawn } from 'node:child_process';
const run = (args) => spawn('npx', args, { stdio: 'inherit', shell: process.platform === 'win32' });
const procs = [run(['tsx', 'watch', 'server/index.ts']), run(['vite', '--config', 'client/vite.config.ts'])];
const stop = () => { for (const p of procs) p.kill(); process.exit(0); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
