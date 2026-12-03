// Salon pair à pair : le navigateur de l'hôte fait tourner ici exactement la logique du serveur (salons, partie,
// bots). Le fil principal relaie les messages de chaque joueur (canal WebRTC, ou directement pour l'hôte).
import { RoomManager, type Session } from '@shared/rooms';
import type { ClientMsg } from '@shared/protocol';

export type ToWorker =
  | { t: 'code'; code: string }
  | { t: 'open'; cid: string }
  | { t: 'msg'; cid: string; data: string | ArrayBuffer }
  | { t: 'close'; cid: string };

export type FromWorker = { t: 'send'; cid: string; data: string | ArrayBuffer } | { t: 'kick'; cid: string };

const manager = new RoomManager(() => {});
const sessions = new Map<string, Session>();

function post(m: FromWorker) {
  (self as any).postMessage(m);
}

self.onmessage = (ev: MessageEvent<ToWorker>) => {
  const d = ev.data;
  switch (d.t) {
    case 'code':
      manager.fixedCode = d.code;
      return;
    case 'open': {
      const cid = d.cid;
      const s = manager.connect({
        send: (data) => post({ t: 'send', cid, data }),
        close: () => post({ t: 'kick', cid }),
      });
      sessions.set(cid, s);
      return;
    }
    case 'msg': {
      const s = sessions.get(d.cid);
      if (!s) return;
      if (typeof d.data === 'string') {
        let msg: ClientMsg;
        try {
          msg = JSON.parse(d.data);
        } catch {
          return;
        }
        // seul l'hôte (son propre navigateur) peut créer le salon
        if (msg.t === 'host' && d.cid !== 'local') return;
        if (msg.t === 'quick') return;
        manager.handle(s, msg);
      } else manager.handleBinary(s, d.data);
      return;
    }
    case 'close': {
      const s = sessions.get(d.cid);
      if (!s) return;
      sessions.delete(d.cid);
      manager.disconnect(s);
      return;
    }
  }
};
