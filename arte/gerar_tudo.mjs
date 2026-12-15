// Regera toda a arte do jogo no Blender (sem interface) e otimiza para public/modelos.
//   npm run arte
// Precisa do Blender 5.2, do estádio e da bola em arte/terceiros (CC0 / CC-BY-SA, ver README) e dos .fbx do
// Mixamo na pasta indicada por MARCA_FBX (padrão: a pasta Downloads do usuário).

import { execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';

const blender = process.env.BLENDER ?? 'C:/Program Files/Blender Foundation/Blender 5.2/blender.exe';
const saida = path.resolve('arte/saida');
const fbx = process.env.MARCA_FBX ?? path.join(os.homedir(), 'Downloads');
const rodar = (script, ...args) => execFileSync(blender, ['-b', '-P', path.resolve('arte', script), '--', ...args], { stdio: 'inherit' });

rodar('estadio_v2.py', saida, path.resolve('arte/terceiros/estadio/Soccer Arena Large 03.blend'));
rodar('atleta.py', fbx, path.join(saida, 'atleta.glb'));
rodar('bola_v2.py', saida, path.resolve('arte/terceiros/bola/NikeSeitiro.blend'));
rodar('gerar.py', saida, 'torcedor');
execFileSync(process.execPath, ['arte/otimizar.mjs'], { stdio: 'inherit' });
