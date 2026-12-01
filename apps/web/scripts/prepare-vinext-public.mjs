import { createHash } from 'node:crypto';
import { link, mkdir, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { createReadStream, createWriteStream } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pipeline } from 'node:stream/promises';

const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sourceRoot = path.join(appRoot, 'public');
const stagingRoot = path.join(appRoot, '.cloudflare', 'public-assets');
const maxWorkerAssetBytes = 25 * 1024 * 1024;
const pdfChunkBytes = 20 * 1024 * 1024;
const largeFiles = [];
const pdfManifest = {};

function isSupportedLargePdf(relativePath) {
  const normalizedPath = relativePath.replaceAll('\\', '/');
  return (
    normalizedPath === 'resources/simple-spelling-iop.pdf' ||
    /^resources\/curricula\/[^/]+\/juz-amma\.pdf$/.test(normalizedPath)
  );
}

async function splitLargePdf(sourcePath, relativePath, fileSize) {
  const normalizedPath = relativePath.replaceAll('\\', '/');
  const chunkDirectory = path.join(stagingRoot, '__nexus_pdf_chunks');
  const fileId = createHash('sha256').update(normalizedPath).digest('hex').slice(0, 8);
  await mkdir(chunkDirectory, { recursive: true });

  const chunks = [];
  for (let offset = 0, index = 0; offset < fileSize; index += 1) {
    const size = Math.min(pdfChunkBytes, fileSize - offset);
    const chunkName = `${fileId}-${path.basename(relativePath)}.${index.toString().padStart(3, '0')}.part`;
    const destinationPath = path.join(chunkDirectory, chunkName);
    await pipeline(
      createReadStream(sourcePath, { start: offset, end: offset + size - 1 }),
      createWriteStream(destinationPath),
    );

    if (size > maxWorkerAssetBytes) {
      throw new Error(`Generated PDF chunk exceeds the Worker asset-size limit: ${chunkName}`);
    }

    chunks.push({
      path: `/__nexus_pdf_chunks/${chunkName}`,
      offset,
      size,
    });
    offset += size;
  }

  pdfManifest[normalizedPath] = { size: fileSize, chunks };
  largeFiles.push({ path: normalizedPath, size: fileSize, chunks: chunks.length });
}

async function stageDirectory(sourceDirectory, stagingDirectory) {
  await mkdir(stagingDirectory, { recursive: true });

  for (const entry of await readdir(sourceDirectory, { withFileTypes: true })) {
    const sourcePath = path.join(sourceDirectory, entry.name);
    const relativePath = path.relative(sourceRoot, sourcePath);
    const stagingPath = path.join(stagingRoot, relativePath);

    if (entry.isDirectory()) {
      await stageDirectory(sourcePath, stagingPath);
      continue;
    }

    if (!entry.isFile()) continue;

    const fileInfo = await stat(sourcePath);
    if (fileInfo.size > maxWorkerAssetBytes) {
      if (!isSupportedLargePdf(relativePath)) {
        largeFiles.push({ path: relativePath, size: fileInfo.size, unsupported: true });
        continue;
      }

      await splitLargePdf(sourcePath, relativePath, fileInfo.size);
      continue;
    }

    await mkdir(path.dirname(stagingPath), { recursive: true });
    try {
      await link(sourcePath, stagingPath);
    } catch (error) {
      if (error?.code !== 'EXDEV' && error?.code !== 'EPERM' && error?.code !== 'EACCES') {
        throw error;
      }
      const { copyFile } = await import('node:fs/promises');
      await copyFile(sourcePath, stagingPath);
    }
  }
}

await rm(stagingRoot, { recursive: true, force: true });
await stageDirectory(sourceRoot, stagingRoot);

const unsupportedLargeFiles = largeFiles.filter(({ unsupported }) => unsupported);
if (unsupportedLargeFiles.length > 0) {
  throw new Error(
    `Large public files have no chunked Worker route configured: ${unsupportedLargeFiles
      .map(({ path: relativePath }) => relativePath)
      .join(', ')}`,
  );
}

if (Object.keys(pdfManifest).length > 0) {
  await writeFile(
    path.join(stagingRoot, '__nexus_pdf_chunks_manifest.json'),
    JSON.stringify(pdfManifest),
  );
  console.log('Large public PDFs split into Worker static assets:');
  for (const file of largeFiles) {
    console.log(`- ${file.path} (${(file.size / 1024 / 1024).toFixed(2)} MiB, ${file.chunks} chunks)`);
  }
} else {
  console.log('All public files fit within the Worker asset-size limit.');
}
