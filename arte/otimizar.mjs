// Otimiza a arte gerada pelo Blender para o navegador e copia para public/modelos.
//   node arte/otimizar.mjs
// - .glb: malhas comprimidas com meshopt e texturas em WebP (gltf-transform)
// - lightmaps: copiados como JPEG
// - lugares.json → lugares.bin (Int16, 5 cm de precisão) + lugares-info.json

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ORIGEM = 'arte/saida';
const DESTINO = 'public/modelos';
fs.mkdirSync(DESTINO, { recursive: true });

const cli = path.join('node_modules', '@gltf-transform', 'cli', 'bin', 'cli.js');
for (const f of fs.readdirSync(ORIGEM).filter((f) => f.endsWith('.glb'))) {
  const de = path.join(ORIGEM, f);
  const para = path.join(DESTINO, f);
  execFileSync(process.execPath, [cli, 'optimize', de, para, '--compress', 'meshopt', '--texture-compress', 'webp', '--simplify', 'false', '--instance', 'false', '--join', 'false', '--flatten', 'false', '--palette', 'false', '--prune-attributes', 'false'], { stdio: 'inherit' });
  console.log(`${f}: ${(fs.statSync(de).size / 1024).toFixed(0)} KB → ${(fs.statSync(para).size / 1024).toFixed(0)} KB`);
}
// Lightmaps em WebP (bem menores que o JPEG do Blender)
const sharp = (await import('sharp')).default;
for (const f of ['estadio_luz', 'campo_sombra']) {
  await sharp(path.join(ORIGEM, f + '.jpg')).webp({ quality: 84 }).toFile(path.join(DESTINO, f + '.webp'));
  console.log(`${f}.webp: ${(fs.statSync(path.join(DESTINO, f + '.webp')).size / 1024).toFixed(0)} KB`);
}

const dados = JSON.parse(fs.readFileSync(path.join(ORIGEM, 'lugares.json'), 'utf8'));
const L = dados.lugares;
const buf = new Int16Array(L.length * 5);
L.forEach(([x, y, z, ry, sombra], i) => {
  buf.set([Math.round(x * 20), Math.round(y * 20), Math.round(z * 20), Math.round(ry * 1000), Math.round(sombra * 1000)], i * 5);
});
fs.writeFileSync(path.join(DESTINO, 'lugares.bin'), Buffer.from(buf.buffer));
fs.writeFileSync(path.join(DESTINO, 'info.json'), JSON.stringify({ luz: dados.luz, chao: dados.chao, sol: dados.sol, campo: dados.campo, lugares: L.length }));
console.log(`lugares: ${L.length} → ${(buf.byteLength / 1024).toFixed(0)} KB`);
