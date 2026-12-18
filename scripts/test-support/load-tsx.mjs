import { createRequire } from 'node:module';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const require = createRequire(import.meta.url);
export function load(file, imports = {}) {
  // `fileURLToPath` et non `.pathname` : sous Windows, `.pathname` rend `/D:/...`,
  // et `D:\` + `/D:/...` donnait `D:\D:\...` (ENOENT sur tous les tests qui
  // passent par ce chargeur).
  const absolute = fileURLToPath(new URL(`../../${file}`, import.meta.url));
  const source = readFileSync(absolute, 'utf8');
  const { outputText } = ts.transpileModule(source, { fileName: file, compilerOptions: {
    module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022,
  } });
  const exports = {};
  // Un import relatif est résolu par rapport au fichier chargé (et non au dossier
  // des scripts) : `./storage-paths.mjs` ou `./mail-center` tombent juste depuis
  // `lib/`, comme le veut le code que l'on transpile.
  const local = (id) => {
    if (imports[id]) return imports[id];
    if (id.startsWith('./') || id.startsWith('../')) {
      const target = path.resolve(path.dirname(absolute), id);
      if (existsSync(target)) return require(target);
      if (existsSync(`${target}.ts`)) return require(`${target}.ts`);
    }
    return require(id);
  };
  new Function('require', 'exports', outputText)(local, exports);
  return exports;
}
