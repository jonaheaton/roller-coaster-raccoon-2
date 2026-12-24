// Just enough of Node for the lab's own type check (the repo doesn't install @types/node).
declare const process: { argv: string[]; execArgv: string[]; exit(n?: number): never; exitCode?: number; send?: (m: unknown) => void; on(e: string, f: (m: never) => void): void; disconnect?: () => void };
declare module "node:fs" { export function mkdirSync(p: string, o?: unknown): void; export function writeFileSync(p: string, s: string): void; export function readFileSync(p: string, e: string): string; export function existsSync(p: string): boolean }
declare module "node:child_process" { export function fork(p: string, a?: string[], o?: unknown): { send(m: unknown): void; on(e: string, f: (m: never) => void): void; kill(): void } }
declare module "node:url" { export function fileURLToPath(u: string): string }
