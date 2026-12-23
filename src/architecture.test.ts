import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

/**
 * The layered architecture, enforced. See docs/architecture.md for why it is shaped this way.
 *
 * Layers, lowest first. A module may import from its own layer and from the layers listed in its
 * `uses`, never upward: game rules never know about rendering, Svelte or the browser.
 */
const LAYERS = {
  /** Pure helpers with no game knowledge: vectors, seeded randomness, noise, caches. */
  core: { paths: ['src/core/'], uses: [], packages: [] },
  /** Game rules: immutable data and pure functions. No Pixi, no DOM, no session state. */
  domain: { paths: ['src/domain/'], uses: ['core'], packages: [] },
  /** One game session: mutable state, the controller's commands and tick, snapshots, saves. */
  app: { paths: ['src/app/'], uses: ['domain', 'core'], packages: [] },
  /** Pixi: draws the session's state each frame and turns gestures into commands. */
  render: { paths: ['src/render/'], uses: ['app', 'domain', 'core'], packages: ['pixi.js'] },
  /** The browser around a session: URL options and localStorage. */
  platform: { paths: ['src/platform/'], uses: ['app', 'core'], packages: [] },
  /** Svelte components: render snapshots, call controller commands. */
  ui: {
    paths: ['src/components/'],
    uses: ['render', 'app', 'domain', 'core'],
    packages: ['svelte']
  },
  /** Composition root: wires everything together. */
  root: {
    paths: ['src/main.ts', 'src/App.svelte', 'src/styles.css'],
    uses: ['ui', 'platform', 'render', 'app', 'domain', 'core'],
    packages: ['svelte']
  }
} as const satisfies Record<string, { paths: string[]; uses: string[]; packages: string[] }>;
type Layer = keyof typeof LAYERS;

/**
 * Slices of the domain, each a folder. A slice may import from itself and from the slices in its
 * list. Economy and ship know nothing of the galaxy; the world is generated from them; trade
 * and travel are rules played out in the world.
 */
const DOMAIN_SLICES: Record<string, string[]> = {
  economy: [],
  ship: ['economy'],
  world: ['economy', 'ship'],
  trade: ['world', 'ship', 'economy'],
  travel: ['world', 'ship', 'economy'],
  career: [],
  politics: ['world', 'economy'],
  crew: []
};

/** Modules private to their folder: the rest of the game uses the folder's public modules. */
const INTERNAL = [
  'src/domain/world/starfield.ts',
  'src/domain/world/systemGeneration.ts',
  'src/domain/world/names.ts',
  'src/domain/world/starColor.ts',
  'src/domain/world/blackHoles.ts'
];

/** Packages any test may import, whatever its layer. */
const TEST_PACKAGES = ['vitest', 'typescript'];

type Edge = { from: string; to: string };

/** Every rule an import breaks, as messages naming the file and the fix. */
function violations(edge: Edge): string[] {
  const { from, to } = edge;
  const source = layerOf(from);
  if (!source) return [`${from} lies outside every layer: add it to LAYERS`];
  const isTest = /\.test\.ts$/.test(from);
  const found: string[] = [];
  if (!to.startsWith('src/')) {
    const allowed: readonly string[] = LAYERS[source].packages;
    const ok =
      allowed.includes(to) || (isTest && (TEST_PACKAGES.includes(to) || to.startsWith('node:')));
    if (!ok) found.push(`${from} (${source}) imports package ${to}`);
    return found;
  }
  const target = layerOf(to);
  if (!target) return [`${to} lies outside every layer: add it to LAYERS`];
  const uses: readonly string[] = LAYERS[source].uses;
  if (target !== source && !uses.includes(target)) {
    found.push(
      `${from} (${source}) imports ${to} (${target}): ${source} may use ${uses.join(', ') || 'nothing'}`
    );
  }
  const fromSlice = sliceOf(from);
  const toSlice = sliceOf(to);
  if (
    fromSlice &&
    toSlice &&
    fromSlice !== toSlice &&
    !DOMAIN_SLICES[fromSlice]?.includes(toSlice)
  ) {
    found.push(`${from} (domain/${fromSlice}) imports ${to} (domain/${toSlice})`);
  }
  if (INTERNAL.includes(to) && path.posix.dirname(to) !== path.posix.dirname(from)) {
    found.push(`${from} imports ${to}, which is internal to ${path.posix.dirname(to)}`);
  }
  return found;
}

function layerOf(file: string): Layer | null {
  for (const [layer, { paths }] of Object.entries(LAYERS)) {
    if (paths.some((p) => (p.endsWith('/') ? file.startsWith(p) : file === p)))
      return layer as Layer;
  }
  // Tests of the architecture itself sit at the root of src.
  return file === 'src/architecture.test.ts' ? 'root' : null;
}

function sliceOf(file: string): string | null {
  const match = /^src\/domain\/([^/]+)\//.exec(file);
  if (!match) return null;
  return match[1]!;
}

/** Import cycles among the given edges (strongly connected components of two or more files). */
function cycles(edges: Edge[]): string[][] {
  const next = new Map<string, string[]>();
  for (const { from, to } of edges) next.set(from, [...(next.get(from) ?? []), to]);
  const index = new Map<string, number>();
  const low = new Map<string, number>();
  const stack: string[] = [];
  const onStack = new Set<string>();
  const found: string[][] = [];
  let counter = 0;
  const visit = (node: string) => {
    index.set(node, counter);
    low.set(node, counter++);
    stack.push(node);
    onStack.add(node);
    for (const to of next.get(node) ?? []) {
      if (!index.has(to)) {
        visit(to);
        low.set(node, Math.min(low.get(node)!, low.get(to)!));
      } else if (onStack.has(to)) {
        low.set(node, Math.min(low.get(node)!, index.get(to)!));
      }
    }
    if (low.get(node) === index.get(node)) {
      const component: string[] = [];
      let member: string;
      do {
        member = stack.pop()!;
        onStack.delete(member);
        component.push(member);
      } while (member !== node);
      if (component.length > 1) found.push(component.sort());
    }
  };
  for (const node of next.keys()) if (!index.has(node)) visit(node);
  return found;
}

const ROOT = path.resolve(import.meta.dirname, '..');

function sourceFiles(dir = 'src'): string[] {
  return readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((entry) => {
    const file = `${dir}/${entry.name}`;
    if (entry.isDirectory()) return sourceFiles(file);
    return /\.(ts|svelte|css)$/.test(entry.name) && !entry.name.endsWith('.d.ts') ? [file] : [];
  });
}

/** What a file imports: repository paths for relative imports, package names otherwise. */
function importsOf(file: string): string[] {
  if (file.endsWith('.css')) return [];
  let text = readFileSync(path.join(ROOT, file), 'utf8');
  if (file.endsWith('.svelte')) {
    text = [...text.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]).join('\n');
  }
  // Static, type-only and dynamic imports alike, and re-exports.
  return ts.preProcessFile(text, true, true).importedFiles.map(({ fileName: spec }) => {
    if (!spec.startsWith('.')) {
      const parts = spec.split('/');
      return spec.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0]!;
    }
    const target = path.posix.normalize(path.posix.join(path.posix.dirname(file), spec));
    // `./x.svelte` may name a component or a rune module, `x.svelte.ts`.
    const isFile = existsSync(path.join(ROOT, target)) && /\.(ts|svelte|css)$/.test(target);
    return isFile ? target : `${target}.ts`;
  });
}

const files = sourceFiles();
const edges = files.flatMap((from) => importsOf(from).map((to) => ({ from, to })));

describe('architecture', () => {
  it('finds the source files and their imports', () => {
    expect(files).toContain('src/domain/world/galaxy.ts');
    expect(edges.length).toBeGreaterThan(100);
  });

  it('resolves every relative import to a file', () => {
    const missing = edges.filter(({ to }) => to.startsWith('src/') && !files.includes(to));
    expect(missing).toEqual([]);
  });

  it('keeps every import within the allowed layers, slices and public modules', () => {
    expect(edges.flatMap(violations)).toEqual([]);
  });

  it('has no import cycles', () => {
    expect(cycles(edges.filter(({ to }) => to.startsWith('src/')))).toEqual([]);
  });

  it('keeps browser globals and Math.random out of core, domain and app', () => {
    const banned = /\b(window|document|localStorage|sessionStorage|navigator)\.|Math\.random\(/;
    const offenders = files
      .filter((f) => f.endsWith('.ts') && ['core', 'domain', 'app'].includes(layerOf(f) ?? ''))
      .filter((f) => banned.test(readFileSync(path.join(ROOT, f), 'utf8')));
    expect(offenders).toEqual([]);
  });
});

describe('architecture rules', () => {
  it('refuse upward imports', () => {
    expect(violations({ from: 'src/domain/ship/ship.ts', to: 'src/app/state.ts' })).toHaveLength(1);
    expect(violations({ from: 'src/core/vector.ts', to: 'src/domain/ship/ship.ts' })).toHaveLength(
      1
    );
    expect(
      violations({ from: 'src/platform/session.ts', to: 'src/render/camera.ts' })
    ).toHaveLength(1);
  });

  it('allow imports from lower layers', () => {
    expect(violations({ from: 'src/app/state.ts', to: 'src/domain/ship/ship.ts' })).toEqual([]);
    expect(violations({ from: 'src/render/camera.ts', to: 'src/app/state.ts' })).toEqual([]);
  });

  it('confine packages to their layer', () => {
    expect(violations({ from: 'src/domain/world/galaxy.ts', to: 'pixi.js' })).toHaveLength(1);
    expect(violations({ from: 'src/app/snapshot.ts', to: 'svelte' })).toHaveLength(1);
    expect(violations({ from: 'src/render/gameRuntime.ts', to: 'pixi.js' })).toEqual([]);
    expect(violations({ from: 'src/domain/world/galaxy.test.ts', to: 'node:crypto' })).toEqual([]);
    expect(violations({ from: 'src/domain/world/galaxy.ts', to: 'node:crypto' })).toHaveLength(1);
  });

  it('order the domain slices', () => {
    expect(
      violations({ from: 'src/domain/ship/ship.ts', to: 'src/domain/world/galaxy.ts' })
    ).toHaveLength(1);
    expect(
      violations({ from: 'src/domain/world/galaxy.ts', to: 'src/domain/trade/market.ts' })
    ).toHaveLength(1);
    expect(
      violations({ from: 'src/domain/trade/market.ts', to: 'src/domain/world/system.ts' })
    ).toEqual([]);
  });

  it('keep internal modules private to their folder', () => {
    expect(
      violations({ from: 'src/render/hitTest.ts', to: 'src/domain/world/starfield.ts' })
    ).toHaveLength(1);
    expect(
      violations({ from: 'src/domain/world/galaxy.ts', to: 'src/domain/world/starfield.ts' })
    ).toEqual([]);
  });

  it('refuse files outside every layer', () => {
    expect(violations({ from: 'src/game/galaxy.ts', to: 'src/core/vector.ts' })).toHaveLength(1);
  });

  it('find cycles', () => {
    const edges = [
      { from: 'a', to: 'b' },
      { from: 'b', to: 'c' },
      { from: 'c', to: 'a' },
      { from: 'c', to: 'd' }
    ];
    expect(cycles(edges)).toEqual([['a', 'b', 'c']]);
  });
});
