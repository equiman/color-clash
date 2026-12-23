// Tablero cuadrado ampliado: 26 x 26 = 676 bloques de 30x30 px (780x780)
export const BOARD_SIZE = 780;
export const COLS = 26;
export const ROWS = 26;
export const CELL_W = BOARD_SIZE / COLS;
export const CELL_H = BOARD_SIZE / ROWS;
export const MAX_PLAYERS = 8;
export const MAX_BONUSES = 2;
export const SHIELD_MAX_HITS = 2;
export const BOMB_RADIUS_BLOCKS = 5;
export const BOMB_RADIUS_PX = BOMB_RADIUS_BLOCKS * CELL_W;
export const BASE_SHOT_INTERVAL = 0.48; // 1 turno de cadencia 1 = 0.48s
export const POST_MATCH_DISPLAY_SECONDS = 30;
export const STORAGE_KEY_INITIALS = 'color_clash_player_initials';
export const STORAGE_KEY_SOUND = 'color_clash_sound_enabled';

export const PALETTE = [
  '#0ea5e9', // Azul eléctrico
  '#f97316', // Naranja intenso
  '#22c55e', // Verde esmeralda
  '#a855f7', // Púrpura neón
  '#eab308', // Amarillo dorado
  '#ec4899', // Magenta vibrante
  '#14b8a6', // Turquesa
  '#ef4444'  // Rojo coral
];

export const RANDOM_TAGS = ['ZOR', 'KAX', 'NEX', 'VEX', 'RYO', 'LUK', 'TIX', 'MOK', 'DRA', 'SOL'];

// Bonus activos con color único por efecto (5 disparos para activar)
export const FREEZE_TURNS = 6;
export const SLOW_TURNS = 5;
export const CHAOS_TURNS = 6;
export const BURST_SHOTS = 6;
export const CADENCE_BONUS_SHOTS = 5;

export const LASER_DURATION = 2.0;

export const BONUS_EFFECT_META = {
  x2:          { label: 'Cadencia',       icon: 'x2',  color: '#22c55e', desc: 'Duplica cadencia durante 5 tiros. Si ya obtuviste x4 antes en la partida, activa Combo x8.' },
  x4:          { label: 'Cadencia',       icon: 'x4',  color: '#a3e635', desc: 'Cuadruplica cadencia durante 5 tiros. Si ya obtuviste x2 antes en la partida, activa Combo x8.' },
  x8:          { label: 'Combo',          icon: 'x8',  color: '#f59e0b', desc: 'Se desbloquea al obtener x2 y x4 en cualquier momento de la partida: multiplica la cadencia a x8 durante 5 tiros.' },
  burst:       { label: 'Ráfaga',         icon: '+3',  color: '#38bdf8', desc: 'Dispara 3 balas en abanico durante 6 tiros.' },
  shrapnel:    { label: 'Metralla 360°',  icon: '💥',  color: '#ec4899', desc: 'Dispara 8 balas en 360°. Si ya tenías metralla activa o repetida, acumula hasta x2 (2 turnos de 8 balas = 16 balas giradas).' },
  bomb:        { label: 'Bomba en zona',  icon: '💣',  color: '#f97316', desc: 'Pinta un radio de 5 bloques y destruye los escudos de los enemigos.' },
  shield:      { label: 'Escudo (2)',     icon: '🛡️',  color: '#60a5fa', desc: 'Anillo azul grueso (2 golpes) y fino punteado al quedarle 1 golpe; absorbe impactos y efectos negativos.' },
  freeze:      { label: 'Congelar',       icon: '❄️',  color: '#06b6d4', desc: 'Inmoviliza y detiene disparos durante 6 turnos.' },
  slow:        { label: 'Lento (0.5)',    icon: '🐌',  color: '#ef4444', desc: 'Baja la cadencia a 0.5 durante 5 turnos (no acumulable, reinicia al impactar).' },
  chaos:       { label: 'Caos giro',      icon: '😵‍💫', color: '#a855f7', desc: 'Descontrola el apuntado del cañón durante 6 turnos.' },
  annihilator: { label: 'Aniquilador', icon: '⚡', color: '#facc15', desc: 'Rayo láser aniquilador móvil. Positiva: quien lo activa ataca con rayo láser al jugador (o rival de equipo) con mayor % y lo deja congelado sin escudo. Negativa: el de menor % (o del otro equipo) te ataca con rayo láser y activa tu escudo.' },
  stink:       { label: 'Bomba Apestosa', icon: '💩',  color: '#92400e', desc: 'Ítem café móvil; al activarse explota 3x3 alrededor de la torreta con color rival. Si hay escudo, lo rompe sin extenderse.' },
  dice:        { label: 'Aleatorio', icon: '🎲', color: '#38bdf8', desc: 'Ítem aleatorio móvil: se desplaza por el mapa; 50% otorga una ventaja activa al ganador y 50% lanza un sabotaje activo al de menor participación.' }
};

export const POSITIVE_BONUS_TYPES = [
  { kind: 'good', code: 'x2', label: 'CADENCIA x2 (5 tiros)', icon: 'x2', color: BONUS_EFFECT_META.x2.color },
  { kind: 'good', code: 'x4', label: 'CADENCIA x4 (5 tiros)', icon: 'x4', color: BONUS_EFFECT_META.x4.color },
  { kind: 'good', code: 'burst', label: 'RÁFAGA +3 (6 tiros)', icon: '+3', color: BONUS_EFFECT_META.burst.color },
  { kind: 'good', code: 'shrapnel', label: 'METRALLA 360° (8 balas)', icon: '💥', color: BONUS_EFFECT_META.shrapnel.color },
  { kind: 'good', code: 'bomb', label: 'BOMBA EN ZONA', icon: '💣', color: BONUS_EFFECT_META.bomb.color },
  { kind: 'good', code: 'shield', label: 'ESCUDO (2 golpes)', icon: '🛡️', color: BONUS_EFFECT_META.shield.color }
];

export const NEGATIVE_BONUS_TYPES = [
  { kind: 'bad', code: 'freeze', label: 'CONGELAR (6 turnos)', icon: '❄️', color: BONUS_EFFECT_META.freeze.color },
  { kind: 'bad', code: 'slow', label: 'LENTO (5 turnos)', icon: '🐌', color: BONUS_EFFECT_META.slow.color },
  { kind: 'bad', code: 'chaos', label: 'CAOS GIRO (6 turnos)', icon: '😵‍💫', color: BONUS_EFFECT_META.chaos.color },
  { kind: 'bad', code: 'stink', label: 'BOMBA APESTOSA (3x3)', icon: '💩', color: BONUS_EFFECT_META.stink.color }
];

export const LUCK_BONUS_TYPES = [
  { kind: 'luck', code: 'dice', label: 'ALEATORIO', icon: '🎲', color: BONUS_EFFECT_META.dice.color },
  { kind: 'luck', code: 'annihilator', label: 'ANIQUILADOR', icon: '⚡', color: BONUS_EFFECT_META.annihilator.color }
];

export const ALL_TOGGLABLE_EFFECTS = [
  'x2', 'x4', 'x8', 'burst', 'shrapnel', 'bomb', 'shield',
  'freeze', 'slow', 'chaos', 'annihilator', 'stink', 'dice'
];

export const PROBABILITY_PRESETS = {
  balanced: { label: 'Equilibrada (45% / 35% / 20%)', good: 45, bad: 35, luck: 20 },
  chaotic:  { label: 'Caótica (30% / 35% / 35%)',     good: 30, bad: 35, luck: 35 },
  fast:     { label: 'Ofensiva (60% / 25% / 15%)',    good: 60, bad: 25, luck: 15 }
};

export const PEER_CONFIG = {
  host: '0.peerjs.com',
  port: 443,
  path: '/',
  secure: true,
  debug: 0,
  config: {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
      { urls: 'stun:stun2.l.google.com:19302' },
      { urls: 'stun:stun3.l.google.com:19302' },
      { urls: 'stun:stun4.l.google.com:19302' },
      { urls: 'stun:stun.cloudflare.com:3478' },
      {
        urls: 'turn:openrelay.metered.ca:80',
        username: 'openrelayproject',
        credential: 'openrelayproject'
      },
      {
        urls: 'turn:openrelay.metered.ca:443',
        username: 'openrelayproject',
        credential: 'openrelayproject'
      },
      {
        urls: 'turn:openrelay.metered.ca:443?transport=tcp',
        username: 'openrelayproject',
        credential: 'openrelayproject'
      }
    ],
    iceCandidatePoolSize: 4
  }
};
