import { createReadStream } from 'node:fs';
import { connect } from 'node:net';
import { config } from './config.js';

/**
 * Malware scanning via clamd's INSTREAM protocol. Enabled with
 * MALWARE_SCANNER=clamav (add a clamav/clamav container); otherwise a no-op.
 */
export async function scanFile(path: string): Promise<{ clean: boolean; signature?: string; scanned: boolean }> {
  if (config.MALWARE_SCANNER !== 'clamav') return { clean: true, scanned: false };
  return new Promise((resolve, reject) => {
    const sock = connect(config.CLAMAV_PORT, config.CLAMAV_HOST);
    let reply = '';
    sock.setTimeout(120_000, () => { sock.destroy(); reject(new Error('ClamAV timeout')); });
    sock.on('data', (d) => (reply += d.toString()));
    sock.on('error', reject);
    sock.on('end', () => {
      const r = reply.replace(/\0/g, '').trim();
      if (r.endsWith('OK')) resolve({ clean: true, scanned: true });
      else if (r.includes('FOUND')) resolve({ clean: false, scanned: true, signature: r.replace(/^stream: /, '').replace(/ FOUND$/, '') });
      else reject(new Error(`ClamAV: ${r}`));
    });
    sock.on('connect', () => {
      sock.write('zINSTREAM\0');
      const stream = createReadStream(path, { highWaterMark: 64 * 1024 });
      stream.on('data', (chunk) => {
        const buf = typeof chunk === 'string' ? Buffer.from(chunk) : chunk;
        const len = Buffer.alloc(4);
        len.writeUInt32BE(buf.length);
        sock.write(Buffer.concat([len, buf]));
      });
      stream.on('end', () => sock.write(Buffer.from([0, 0, 0, 0])));
      stream.on('error', reject);
    });
  });
}
