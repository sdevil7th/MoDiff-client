import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// A standalone client can point to a remote worker. Only a paired, installed
// local backend owns a Python environment that npm should help provision.
const backend = fileURLToPath(new URL('../../MoDiff/', import.meta.url));
const python = join(backend, '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
const setup = join(backend, 'scripts', 'sync_source_tracking.py');
if (process.env.MODIFF_CLIENT_ONLY !== '1' && existsSync(python) && existsSync(setup)) {
  const result = spawnSync(python, ['-I', setup], { cwd: backend, stdio: 'inherit' });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
}
