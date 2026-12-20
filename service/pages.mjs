import {mkdir, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {readPublicSnapshot} from './snapshot.mjs';
import {splitCatalog} from '../skills/hot-pick/scripts/catalog-index.mjs';

const [source, destination] = process.argv.slice(2);
const body = await readPublicSnapshot(source);
const {files} = splitCatalog(JSON.parse(body));
// Require an empty, newly created directory outside the checkout.
await mkdir(destination);
await mkdir(join(destination, 'details'));
await writeFile(join(destination, 'catalog.json'), body);
for (const [key, content] of Object.entries(files)) {
  if (key !== '/index.json' && !/^\/details\/[a-f0-9]{64}\.json$/.test(key))
    throw Error('Unexpected public catalog path');
  await writeFile(join(destination, key.slice(1)), content);
}
