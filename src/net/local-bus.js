import { state } from '../state.js';

let hostHandler = null;
let clientHandler = null;

export function registerBusHandlers(onHostMessage, onClientMessage) {
  hostHandler = onHostMessage;
  clientHandler = onClientMessage;
}

export function dispatchLocalBusMessage(msg) {
  if (!msg || typeof msg !== 'object') return;
  if (msg.senderId === state.localId) return;
  if (msg.room && msg.room !== state.roomCode) return;

  if (state.isHost && msg.target === 'host' && hostHandler) {
    hostHandler(msg, null, msg.senderId);
  } else if (!state.isHost && msg.target === 'client' && (!msg.targetId || msg.targetId === state.localId) && clientHandler) {
    clientHandler(msg);
  }
}

export function postToLocalBus(msg) {
  const enriched = { ...msg, room: state.roomCode, _ts: Date.now() + Math.random() };
  if (state.bcChannel) {
    try { state.bcChannel.postMessage(enriched); } catch (_) {}
  }
  try {
    localStorage.setItem(`cc_bus_${state.roomCode}`, JSON.stringify(enriched));
  } catch (_) {}
}

export function openBroadcastChannelForRoom(code) {
  if (state.bcChannel) {
    try { state.bcChannel.close(); } catch (_) {}
    state.bcChannel = null;
  }
  if (!code || typeof BroadcastChannel === 'undefined') return;
  try {
    state.bcChannel = new BroadcastChannel(`color_clash_bc_${code}`);
    state.bcChannel.onmessage = (ev) => dispatchLocalBusMessage(ev.data);
  } catch (_) {}
}

export function sendToHost(payload) {
  const msg = { ...payload, senderId: state.localId, target: 'host' };
  if (state.hostConn && state.hostConn.open) {
    try { state.hostConn.send(msg); } catch (_) {}
  }
  postToLocalBus(msg);
}

export function broadcastToClients(payload, specificClientId = null) {
  const msg = { ...payload, senderId: state.localId, target: 'client', targetId: specificClientId };
  state.clientConns.forEach((conn) => {
    if (conn && conn.open) {
      if (!specificClientId || conn._playerId === specificClientId) {
        try { conn.send(msg); } catch (_) {}
      }
    }
  });
  postToLocalBus(msg);
}

export function initLocalBusListener() {
  window.addEventListener('storage', (ev) => {
    if (!ev.key || !ev.newValue) return;
    if (ev.key === `cc_bus_${state.roomCode}`) {
      try {
        const parsed = JSON.parse(ev.newValue);
        dispatchLocalBusMessage(parsed);
      } catch (_) {}
    }
  });
}
