import { Container } from 'pixi.js';
import type { Scene } from '../app';
import type { Transport } from '../net/transport';
import type { ServerMsg } from '@shared/protocol';

export class GameSession implements Scene {
  root = new Container();
  constructor(_t: Transport, _s: Extract<ServerMsg, { t: 'start' }>, _cb: { onExit: () => void; onReplay: () => void }) {}
  update() {}
  resize() {}
  destroy() {}
}
