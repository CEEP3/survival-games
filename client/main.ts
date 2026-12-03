import { Application, Text } from 'pixi.js';

const app = new Application();
await app.init({ width: 480, height: 270, background: 0x1a1030, antialias: false });
document.getElementById('stage')!.appendChild(app.canvas);
app.stage.addChild(new Text({ text: 'SURVIVAL GAMES', style: { fill: 0xf2c14e, fontSize: 24 } }));
