import { link, mkdir, readdir, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sourceRoot = path.join(appRoot, 'public');
const stagingRoot = path.join(appRoot, '.cloudflare', 'public-assets');
const maxWorkerAssetBytes = 25 * 1024 * 1024;
const excluded = [];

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
      excluded.push({ path: relativePath, size: fileInfo.size });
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

if (excluded.length > 0) {
  const unhandled = excluded.filter(({ path: relativePath }) => {
    const normalizedPath = relativePath.replaceAll('\\', '/');
    return (
      normalizedPath !== 'resources/simple-spelling-iop.pdf' &&
      !/^resources\/curricula\/[^/]+\/juz-amma\.pdf$/.test(normalizedPath)
    );
  });

  if (unhandled.length > 0) {
    throw new Error(
      `Large public files have no Cloudflare R2 route configured: ${unhandled
        .map(({ path: relativePath }) => relativePath)
        .join(', ')}`,
    );
  }

  console.log('Large public files excluded from Worker static assets (served from the R2 binding):');
  for (const file of excluded) {
    console.log(`- ${file.path} (${(file.size / 1024 / 1024).toFixed(2)} MiB)`);
  }
} else {
  console.log('All public files fit within the Worker asset-size limit.');
}
