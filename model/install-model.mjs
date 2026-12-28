import { createHash, randomUUID } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { copyFile, mkdir, readFile, rename, stat, unlink } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const manifestPath = join(root, 'model', 'manifest.json');
const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
const partsDirectory = resolve(process.argv[2] || join(root, 'model-parts'));
const modelsDirectory = resolve(process.argv[3] || process.env.OLLAMA_MODELS || join(homedir(), '.ollama', 'models'));
const blobDirectory = join(modelsDirectory, 'blobs');
const manifestDirectory = join(modelsDirectory, 'manifests', 'hf.co', 'unsloth', 'Qwen3.5-9B-GGUF');
const partSize = 1536 * 1024 * 1024;

await mkdir(blobDirectory, { recursive: true });
await mkdir(manifestDirectory, { recursive: true });

async function restoreBlob(descriptor) {
  const expectedHash = descriptor.digest.match(/^sha256:([a-f0-9]{64})$/)?.[1];
  if (!expectedHash) throw new Error('Invalid digest in model manifest.');
  const output = join(blobDirectory, 'sha256-' + expectedHash);
  const hash = createHash('sha256');
  try {
    const existing = await stat(output);
    if (existing.size !== descriptor.size) throw new Error('Existing model blob has an unexpected size: ' + output);
    for await (const chunk of createReadStream(output)) hash.update(chunk);
    if (hash.digest('hex') !== expectedHash) throw new Error('Existing model blob failed verification: ' + output);
    return;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }

  async function* readParts() {
    let remaining = descriptor.size;
    for (let part = 1; remaining > 0; part++) {
      const name = 'model-' + expectedHash.slice(0, 12) + '.part-' + String(part).padStart(2, '0');
      const partPath = join(partsDirectory, name);
      const expectedSize = Math.min(partSize, remaining);
      if ((await stat(partPath)).size !== expectedSize) throw new Error('Unexpected size for ' + name);
      for await (const chunk of createReadStream(partPath)) {
        hash.update(chunk);
        yield chunk;
      }
      remaining -= expectedSize;
    }
  }

  const temporary = output + '.' + randomUUID() + '.tmp';
  try {
    await pipeline(readParts(), createWriteStream(temporary, { flags: 'wx' }));
    if (hash.digest('hex') !== expectedHash) throw new Error('Model blob failed verification: ' + output);
    await rename(temporary, output);
  } finally {
    await unlink(temporary).catch(error => { if (error.code !== 'ENOENT') throw error; });
  }
}

for (const descriptor of [manifest.config, ...manifest.layers]) await restoreBlob(descriptor);
await copyFile(manifestPath, join(manifestDirectory, 'Q3_K_M'));
console.log('Installed hf.co/unsloth/Qwen3.5-9B-GGUF:Q3_K_M into ' + modelsDirectory);
