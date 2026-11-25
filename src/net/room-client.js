import {
  clampGaze,
  createRoom,
  emptyState,
  reduce,
  snapshot,
} from "../../shared/room-core.js";
import {
  closeCodes,
  createClockGap,
  firstPlayKinds,
  inputFor,
  limits,
  parseServerMessage,
  phrases,
  poseTime,
  publicRules,
  randomText,
  readClientMessage,
  roomCodeFor,
  roomUrl,
  sendable,
  socketUrl,
  tickHz,
  toServer,
} from "../../shared/protocol.js";
import { readFloor } from "../../shared/jump.js";
import { carriedBy, judge as judgeDemae } from "../../shared/demae.js";

export { phrases };

/**
 * A room's rules as the page reads them, with the kinds the room takes beside
 * them as `kinds`. The room says those apart from its rules, as `plays` in the
 * welcome; one that says none (the first play round) leaves `kinds` out.
 */
const rulesOf = (rules, kinds) => (Array.isArray(kinds) ? { ...rules, kinds } : rules);

export const defaultTuning = Object.freeze({
  delayMs: 120,
  moveMs: 1000 / tickHz,
  gazeMs: 250,
  trailMs: 30,
  offlineAfterMs: 3500,
  retryMinMs: 500,
  retryMaxMs: 8000,
  strangerFactor: 4,
  pingMs: 4000,
  silenceMs: 9000,
  lateMs: 200,
  holdMs: 250,
  coastMs: 100,
  keepMs: 1500,
  slew: 0.05,
  snapMs: 400,
});

const mix = (a, b, k) => a + (b - a) * k;
const turn = (from, to, k) =>
  from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * k;
/** A pose as the page holds it. The room says `run` only for a guest who runs, and `floor` only for one up on something. */
const poseOf = ({ x, z, yaw, moving, run, running = run === true, floor = 0 }) => ({
  x,
  z,
  yaw,
  moving,
  running,
  ...(floor ? { floor } : null),
});
const samePose = (a, b) =>
  Boolean(a && b) &&
  a.x === b.x &&
  a.z === b.z &&
  a.yaw === b.yaw &&
  a.moving === b.moving &&
  a.running === b.running &&
  a.floor === b.floor;
const sameGaze = (a, b) => a.yaw === b.yaw && a.pitch === b.pitch;
const gazeOf = (guest) => clampGaze(guest?.gaze?.[0], guest?.gaze?.[1]);

function endpoint(url, room) {
  const page = globalThis.location?.href;
  if (url) return socketUrl(new URL(url, page), room);
  return page ? roomUrl(page, room) : null;
}

export function connectRoom(options = {}) {
  const tuning = { ...defaultTuning, ...options.tuning };
  const Socket = options.WebSocket ?? globalThis.WebSocket;
  const clock = options.clock ?? (() => performance.now());
  const wallClock = options.now ?? Date.now;
  const profile = {
    name:
      typeof options.name === "string"
        ? options.name.slice(0, limits.rawNameLength)
        : "",
    look:
      options.look && typeof options.look === "object" ? options.look : undefined,
    token: randomText(24),
    id: randomText(10),
    aff: options.aff ?? undefined,
    // 고슈인: the stands this guest's book already has, by id (src/rally/book.js).
    seals: Array.isArray(options.seals) ? [...options.seals] : [],
  };

  const listeners = {
    state: new Set(),
    event: new Set(),
    status: new Set(),
    alley: new Set(),
    note: new Set(),
    unnote: new Set(),
    firework: new Set(),
    board: new Set(),
  };
  const tracks = new Map();
  /** 굴러다니는 것: where the room had each loose thing lately, as `tracks` has the guests. */
  const looseTracks = new Map();
  /** The loose things the room keeps: it names them in its welcome. A server of the build before them names none. */
  let looseKept = new Set();

  let wantedRoom = roomCodeFor(options.room);
  let status = "connecting";
  let state = emptyState();
  let alley = null;
  let ownId = null;
  const unopened = createRoom();
  let rules = rulesOf(publicRules(unopened.rules), sendable(unopened.plays));
  let link = null;
  let local = null;
  let closed = false;
  let attempt = 0;
  let everOnline = false;
  let retryTimer = null;
  let offlineTimer = null;
  let pingTimer = null;
  let pose = null;
  let posedAt = 0;
  let sentPose = null;
  let movedAt = -Infinity;
  let moveTimer = null;
  let wantedGaze = null;
  let sentGaze = gazeOf(null);
  let gazedAt = -Infinity;
  let gazeTimer = null;
  let seatedAt;
  let stampOffset = null;
  let stampGap = createClockGap();
  let serverSkew = wallClock() - clock();
  let renderBasis = null;
  let playOffset = null;
  let playedAt = 0;
  let playedAlone = false;
  let carried = null;
  let calm = options.calm === true;
  let refusedFull = false;

  /**
   * Whether the room knows the play round. A server of the build before it
   * says nothing of `askMs` in its welcome and answers `play`, `answer` and
   * `calm` with an error nobody sees, so those are not sent to it.
   */
  const hasPlay = () => Number.isFinite(rules.askMs);
  /**
   * Whether the room knows this kind. A room names the kinds a guest can send
   * in its welcome (`rules.kinds` here); the first build of the play round
   * named none and knew `firstPlayKinds`. A kind it does not know would come
   * back as that same error.
   */
  const takes = (kind) => hasPlay() && (rules.kinds ?? firstPlayKinds).includes(kind);

  function emit(type, payload) {
    for (const listener of [...listeners[type]]) {
      try {
        listener(payload);
      } catch (error) {
        console.error(error);
      }
    }
  }

  function setStatus(next) {
    if (status === next) return;
    status = next;
    emit("status", status);
  }

  const self = () => state.guests.find((guest) => guest.id === ownId) ?? null;

  function record(next) {
    stampOffset = stampGap(clock() - next.serverTime);
    const present = new Set();
    for (const guest of next.guests) {
      present.add(guest.id);
      const track = tracks.get(guest.id) ?? [];
      tracks.set(guest.id, track);
      const last = track.at(-1);
      const sample = { ...poseOf(guest), t: guest.t };
      if (last && samePose(last, sample)) continue;
      if (last && sample.t <= last.t) {
        Object.assign(last, poseOf(guest));
        continue;
      }
      if (last && !last.moving && sample.t - last.t > tuning.holdMs)
        track.push({ ...last, t: sample.t - tuning.moveMs });
      track.push(sample);
      while (track.length > 2 && track[1].t < sample.t - tuning.keepMs)
        track.shift();
    }
    for (const id of tracks.keys()) if (!present.has(id)) tracks.delete(id);
    const moved = next.loose ?? {};
    for (const [id, { at, rot, t }] of Object.entries(moved)) {
      const track = looseTracks.get(id) ?? [];
      looseTracks.set(id, track);
      const last = track.at(-1);
      if (last && t <= last.t) continue;
      // It lay still until just before this: it does not creep there over all the time it lay.
      if (last && t - last.t > tuning.holdMs) track.push({ ...last, t: t - tuning.moveMs });
      track.push({ at, rot, t });
      while (track.length > 2 && track[1].t < t - tuning.keepMs) track.shift();
    }
    for (const id of looseTracks.keys()) if (!Object.hasOwn(moved, id)) looseTracks.delete(id);
  }

  function applyState(next) {
    state = next;
    const me = self();
    // On a stool or the bench the guest is where the room put them, not where the page last walked.
    if (me?.stool != null || me?.bench != null) pose = sentPose = null;
    // The room forgets a look when the guest sits down or stands up, and a
    // room just joined may hold an older one: what it says is what was sent.
    if (seatedAt !== (me?.stool ?? null)) {
      seatedAt = me?.stool ?? null;
      sentGaze = gazeOf(me);
    }
    record(next);
    emit("state", state);
  }

  function applyAlley(next) {
    if (alley === next) return;
    alley = next;
    emit("alley", alley);
  }

  function announce(event) {
    const echo =
      event.carried &&
      event.id === ownId &&
      (event.kind === "joined" || event.stool === carried?.stool);
    if (!echo) emit("event", event);
  }

  function carryOver() {
    const me = self();
    if (!me) return {};
    const at = me.stool === null && pose ? pose : me;
    return {
      at: { x: at.x, z: at.z, yaw: at.yaw },
      carry:
        me.visit.phase === "street"
          ? undefined
          : { stool: me.stool, visit: me.visit },
    };
  }

  function hello() {
    const mine = carryOver();
    carried = mine.carry ?? null;
    return toServer.hello({
      name: profile.name,
      look: profile.look,
      token: profile.token,
      id: ownId ?? profile.id,
      adopt: playedAlone,
      calm,
      aff: profile.aff,
      seals: profile.seals,
      ...mine,
    });
  }

  function startLocal() {
    const room = createRoom({ code: wantedRoom, rules: options.rules });
    const outbox = [];
    const gapOf = createClockGap();
    let sentRev = room.rev;
    let scheduled = false;
    const mine = { receive, timer: null };

    function deliver(task) {
      outbox.push(task);
      if (scheduled) return;
      scheduled = true;
      queueMicrotask(() => {
        scheduled = false;
        const tasks = outbox.splice(0);
        if (local === mine) for (const run of tasks) run();
      });
    }

    function publish(events, force = false) {
      const fresh = force || room.rev !== sentRev ? snapshot(room) : null;
      sentRev = room.rev;
      if (!fresh && events.length === 0) return;
      deliver(() => {
        if (fresh) applyState(fresh);
        for (const event of events) announce(event);
      });
    }

    function receive(message) {
      const parsed = readClientMessage(message);
      if (!parsed.ok || !Object.hasOwn(inputFor, parsed.msg.type)) return true;
      const now = wallClock();
      const at =
        parsed.msg.type === "move" ? poseTime(parsed.msg, now, gapOf) : undefined;
      const events = reduce(
        room,
        inputFor[parsed.msg.type](parsed.msg, ownId, at),
        now,
      );
      if (events.length > 0 || parsed.msg.type === "hello") publish(events, true);
      return true;
    }

    /**
     * 데마에: alone, this page is the room and judges its own bowl as the
     * server would (room.js `demae`). There is no board to count it for.
     */
    mine.demae = (soup) => {
      const guest = room.guests.get(ownId);
      const now = wallClock();
      const judged = judgeDemae({ soup, carried: carriedBy(guest), pose: guest ?? { x: 0, z: 0 }, now, rules: room.rules });
      if (judged.reason) refused("demae", judged.reason);
      if (guest?.demae == null || judged.reason === "far") return;
      const done = { type: "play", id: ownId, kind: "demae_done", judged: true };
      publish(reduce(room, judged.reason ? { ...done, why: judged.reason } : { ...done, ...judged, rank: null }, now), true);
    };

    ownId ??= profile.id;
    rules = rulesOf(publicRules(room.rules), sendable(room.plays));
    looseKept = new Set(Object.keys(room.loose));
    serverSkew = wallClock() - clock();
    stampGap = createClockGap();
    stampOffset = playOffset = null;
    tracks.clear();
    looseTracks.clear();
    seatedAt = undefined;
    local = mine;
    applyAlley(null);
    receive(hello());
    playedAlone = true;
    mine.timer = setInterval(
      () => publish(reduce(room, { type: "tick" }, wallClock())),
      1000 / tickHz,
    );
    mine.timer.unref?.();
  }

  function stopLocal() {
    if (!local) return;
    clearInterval(local.timer);
    local = null;
  }

  function post(message) {
    if (local) return local.receive(message);
    if (!link?.live) return false;
    link.socket.send(JSON.stringify(message));
    return true;
  }

  function flushMove() {
    clearTimeout(moveTimer);
    moveTimer = null;
    if (!pose || samePose(pose, sentPose)) return;
    if (!post(toServer.move({ ...pose, t: Math.round(posedAt) }))) return;
    sentPose = pose;
    movedAt = clock();
  }

  function flushGaze() {
    clearTimeout(gazeTimer);
    gazeTimer = null;
    if (!wantedGaze || sameGaze(wantedGaze, sentGaze) || self()?.stool == null)
      return;
    if (!post(toServer.gaze(wantedGaze))) return;
    sentGaze = wantedGaze;
    gazedAt = clock();
  }

  function goOffline() {
    clearTimeout(offlineTimer);
    offlineTimer = null;
    if (closed || local || status === "online") return;
    startLocal();
    setStatus("offline");
  }

  function armOffline() {
    if (local || offlineTimer) return;
    offlineTimer = setTimeout(goOffline, tuning.offlineAfterMs);
    offlineTimer.unref?.();
  }

  function retryLater() {
    const span = Math.min(
      tuning.retryMaxMs * (everOnline ? 1 : tuning.strangerFactor),
      tuning.retryMinMs * 2 ** Math.min(attempt, 10),
    );
    attempt += 1;
    retryTimer = setTimeout(dial, span * (0.75 + Math.random() * 0.5));
    retryTimer.unref?.();
  }

  function unlink() {
    const old = link;
    link = null;
    clearInterval(pingTimer);
    if (!old) return;
    old.socket.onopen = old.socket.onmessage = old.socket.onclose = null;
    old.socket.onerror = null;
    try {
      old.socket.close();
    } catch {}
  }

  function lost() {
    const wasLive = Boolean(link?.live);
    unlink();
    if (closed) return;
    if (wasLive) setStatus("connecting");
    if (!everOnline && !wasLive) goOffline();
    else armOffline();
    retryLater();
  }

  function watch(mine) {
    clearInterval(pingTimer);
    pingTimer = setInterval(() => {
      if (link !== mine) return;
      if (mine.askedAt !== null && clock() - mine.askedAt > tuning.silenceMs)
        return lost();
      mine.askedAt ??= clock();
      post(toServer.ping(clock()));
    }, tuning.pingMs);
    pingTimer.unref?.();
  }

  const fromServer = {
    welcome(message, mine) {
      clearTimeout(offlineTimer);
      offlineTimer = null;
      stopLocal();
      mine.live = true;
      attempt = 0;
      everOnline = true;
      playedAlone = false;
      ownId = message.id;
      const asked = wantedRoom;
      const cameFrom = alley?.cart ?? null;
      // The guest stands where the new cart put them, not where they stood in the old one.
      if (message.went) pose = null;
      wantedRoom = message.room;
      rules = rulesOf(message.rules, message.plays);
      looseKept = new Set(Array.isArray(message.loose) ? message.loose : []);
      serverSkew = message.serverTime - clock();
      stampGap = createClockGap();
      stampOffset = playOffset = null;
      tracks.clear();
      looseTracks.clear();
      sentPose = null;
      seatedAt = undefined;
      setStatus("online");
      applyAlley(message.alley ?? null);
      applyState(message.state);
      if (message.moved)
        announce({
          kind: "moved",
          id: ownId,
          t: message.serverTime,
          from: asked,
          room: message.room,
          cart: message.alley?.cart ?? null,
        });
      if (message.went)
        announce({
          kind: "went",
          id: ownId,
          t: message.serverTime,
          from: cameFrom,
          cart: message.alley?.cart ?? null,
        });
      watch(mine);
      flushMove();
      flushGaze();
      // A guest who is taken up where they were keeps what the room had, so a switch flipped meanwhile is sent again.
      if (hasPlay() && Boolean(self()?.calm) !== calm) post(toServer.calm(calm));
    },
    state: (message) => applyState(message.state),
    alley: (message) => applyAlley(message.alley ?? null),
    event: (message) => announce(message.event),
    /** 후기 판과 소원 판: a note put up anywhere in the alley, or taken down. */
    note: (message) => emit("note", message.note),
    unnote: (message) => emit("unnote", message.id),
    /** 불꽃놀이: a guest's firework anywhere in the alley, with its show's tally. */
    firework: (message) => emit("firework", { launch: message.launch, rows: message.rows }),
    /** 반 순위: a festival game's standings tonight, { game, standings }. */
    board: (message) => emit("board", message),
    /**
     * The clock is set from the answers that came back about as fast as this link
     * can. One that sat in a stalled link or a busy page for `lateMs` longer says
     * nothing about the server's clock: taken at its word it would move the sky
     * and the radio by half its delay until the next answer.
     */
    pong(message, mine) {
      const latency = clock() - message.t;
      mine.quickest = Math.min(mine.quickest, latency);
      if (latency > mine.quickest + tuning.lateMs) return;
      serverSkew = message.serverTime + latency / 2 - clock();
    },
    /** The cart is full: the guest is not let in, and nothing is tried again. */
    error(message) {
      if (message.code !== "full") return;
      refusedFull = true;
    },
  };

  function dial() {
    clearTimeout(retryTimer);
    retryTimer = null;
    if (closed) return;
    const address = Socket ? endpoint(options.url, wantedRoom) : null;
    if (!address) return goOffline();
    let socket;
    try {
      socket = new Socket(address);
    } catch {
      return lost();
    }
    const mine = { socket, live: false, askedAt: null, quickest: Infinity };
    link = mine;
    socket.onopen = () => socket.send(JSON.stringify(hello()));
    socket.onmessage = ({ data }) => {
      if (link !== mine) return;
      mine.askedAt = null;
      const message = parseServerMessage(data);
      if (message && Object.hasOwn(fromServer, message.type))
        fromServer[message.type](message, mine);
    };
    socket.onerror = () => {};
    socket.onclose = ({ code } = {}) => {
      if (link !== mine) return;
      if (refusedFull || code === closeCodes.full) return turnedAway();
      lost();
    };
  }

  /** A full cart refused the guest at the door: no room of their own, no retry, until they pick again. */
  function turnedAway() {
    unlink();
    clearTimeout(offlineTimer);
    clearTimeout(retryTimer);
    offlineTimer = retryTimer = null;
    closed = true;
    globalThis.removeEventListener?.("pagehide", sayGoodbye);
    setStatus("full");
  }

  function sayGoodbye() {
    if (link?.live) post(toServer.bye());
  }

  function toClock(renderTime) {
    const gap = clock() - renderTime;
    if (renderBasis === null || Math.abs(gap - renderBasis) > 1000)
      renderBasis = Math.abs(gap) < 250 ? 0 : gap;
    return renderTime + renderBasis;
  }

  function playhead(renderTime) {
    const local = toClock(renderTime);
    const drift = stampOffset - (playOffset ?? stampOffset);
    const reach = Math.max(0, local - playedAt) * tuning.slew;
    playOffset =
      Math.abs(drift) > tuning.snapMs
        ? stampOffset
        : stampOffset - drift + Math.max(-reach, Math.min(reach, drift));
    playedAt = local;
    return local - playOffset - tuning.delayMs;
  }

  function sample(id, renderTime = clock()) {
    const guest = state.guests.find((entry) => entry.id === id);
    if (!guest) return null;
    if (id === ownId && pose && guest.stool === null) return { ...pose };
    const track = tracks.get(id);
    if (!track?.length) return poseOf(guest);
    const at = playhead(renderTime);
    let index = track.length - 1;
    while (index > 0 && track[index].t > at) index -= 1;
    const from = track[index];
    const to = track[index + 1];
    if (to && at > from.t) {
      const k = (at - from.t) / (to.t - from.t);
      return {
        x: mix(from.x, to.x, k),
        z: mix(from.z, to.z, k),
        yaw: turn(from.yaw, to.yaw, k),
        moving: from.moving || to.moving,
        running: from.running || to.running,
        // A floor does not slide from one height to the next: the guest is on one or the other.
        ...((k < 0.5 ? from : to).floor ? { floor: (k < 0.5 ? from : to).floor } : null),
      };
    }
    const before = track[index - 1];
    const late = at - from.t;
    if (!before || !from.moving || late <= 0) return poseOf(from);
    const k = Math.min(late, tuning.coastMs) / (from.t - before.t);
    return {
      x: from.x + (from.x - before.x) * k,
      z: from.z + (from.z - before.z) * k,
      yaw: from.yaw,
      moving: late < tuning.holdMs,
      running: from.running && late < tuning.holdMs,
      ...(from.floor ? { floor: from.floor } : null),
    };
  }

  /** 굴러다니는 것: where and how a loose thing another guest moves is drawn now, { at, rot }, a moment behind the room as the guests are. Null for one the room has not moved. */
  function sampleLoose(id, renderTime = clock()) {
    const track = looseTracks.get(id);
    if (!track?.length) return null;
    const at = playhead(renderTime);
    let index = track.length - 1;
    while (index > 0 && track[index].t > at) index -= 1;
    const from = track[index];
    const to = track[index + 1];
    if (!to || at <= from.t) return { at: from.at, rot: from.rot };
    const k = (at - from.t) / (to.t - from.t);
    // The short way round: a quaternion and its negative are the same turn.
    const side = from.rot.reduce((sum, part, n) => sum + part * to.rot[n], 0) < 0 ? -1 : 1;
    const rot = from.rot.map((part, n) => mix(part, side * to.rot[n], k));
    const length = Math.hypot(...rot) || 1;
    return { at: from.at.map((part, n) => mix(part, to.at[n], k)), rot: rot.map((part) => part / length) };
  }

  const refused = (action, reason, detail) =>
    emit("event", {
      kind: "refused",
      id: ownId,
      only: ownId,
      t: wallClock(),
      action,
      reason,
      ...detail,
    });

  globalThis.addEventListener?.("pagehide", sayGoodbye);
  armOffline();
  dial();

  return {
    get id() {
      return ownId;
    },
    get state() {
      return state;
    },
    get status() {
      return status;
    },
    get alley() {
      return alley;
    },
    get room() {
      return status === "online" ? state.room : null;
    },
    get rules() {
      return rules;
    },
    phrases,
    serverNow: () => (local ? wallClock() : clock() + serverSkew),
    on(type, listener) {
      listeners[type].add(listener);
      return () => listeners[type].delete(listener);
    },
    /** The guest's own pose on the street, { x, z, yaw, moving, running, floor }: sent at most `tickHz` times a second. */
    move(next) {
      const { x, z, yaw } = next;
      if (![x, z, yaw].every(Number.isFinite)) return;
      const moving = Boolean(next.moving);
      const floor = readFloor(next.floor ?? 0) ?? 0;
      pose = { x, z, yaw, moving, running: moving && Boolean(next.running), ...(floor ? { floor } : null) };
      posedAt = clock();
      const wait = movedAt + tuning.moveMs - clock();
      if (wait <= 0) return flushMove();
      moveTimer ??= setTimeout(flushMove, wait + tuning.trailMs);
    },
    /**
     * 시선: where the seated guest looks, in the room's steps. It is sent when
     * it changes and at most once every `gazeMs`; the last one always arrives.
     */
    gaze(next) {
      wantedGaze = clampGaze(next.yaw, next.pitch);
      if (sameGaze(wantedGaze, sentGaze)) return;
      const wait = gazedAt + tuning.gazeMs - clock();
      if (wait <= 0) return flushGaze();
      gazeTimer ??= setTimeout(flushGaze, wait);
      gazeTimer.unref?.();
    },
    act(action, payload) {
      flushMove();
      if (!post(toServer.act(action, payload))) refused(action, "connecting");
    },
    /**
     * Ask for another cart of this chain: `{ cart: 2 }` by its number in the alley
     * view, or `{ open: true }` for one with a stool to sit on. The answer comes as
     * an event: `went` once the guest stands in that cart, or `refused`. Playing
     * alone there is no other cart.
     */
    go(choice) {
      if (local) return refused("go", "offline");
      if (!post(toServer.go(choice))) refused("go", "connecting");
    },
    /**
     * 놀이: something from the play table (`shared/play.js`), for example
     * `play("clap")` or `play("highfive", { target: id })`. What comes of it
     * arrives as an event: `played` to everyone at the cart, `requested` to the
     * two of a request, or `refused` with the kind in `play`: `connecting`
     * with no room yet, `noPlay` in a room that does not know the play round
     * or this kind of it (an older server: `rules.kinds` lists what it takes).
     */
    play(kind, detail) {
      if (!takes(kind)) return refused("play", "noPlay", { play: kind });
      flushMove();
      if (!post(toServer.play(kind, detail)))
        refused("play", "connecting", { play: kind });
    },
    /** Yes or no to request `n`, from the guest who was asked. False when it could not be sent. */
    answer(n, yes) {
      return hasPlay() && post(toServer.answer(n, Boolean(yes)));
    },
    /** This guest's secret choice in request `n`, once both are in it. */
    pick(n, choice) {
      return hasPlay() && post(toServer.answer(n, choice));
    },
    /**
     * 장난 받지 않기. It is kept through a reconnect and a move to another cart,
     * and through a room that does not know the play round: nothing can be
     * played at the guest there, and the next room that knows is told.
     */
    calm(on) {
      calm = Boolean(on);
      if (hasPlay()) post(toServer.calm(calm));
    },
    /**
     * 후기와 소원: a note for the alley's `board` ("review" or "ema"). The room
     * answers this guest with `noted` or `refused` (action "note"); the note
     * itself comes to everyone as a `note`. Playing alone there is no board.
     */
    note(board, text, tint = 0) {
      if (local) return refused("note", "offline", { board });
      if (!post(toServer.note(board, text, tint))) refused("note", "connecting", { board });
    },
    /**
     * 불꽃놀이: one firework of `preset` in the show that is on. The room
     * answers `launched` or `refused` (action "firework"); the firework
     * itself comes to everyone as a `firework`. Alone there is no show to join.
     */
    firework(preset) {
      if (local) return refused("firework", "offline");
      if (!post(toServer.firework(preset))) refused("firework", "connecting");
    },
    /**
     * 금붕어 뜨기: the catch of the round this guest began at the tub, by kind,
     * and how long it lasted. The room answers this guest with `scooped` or
     * `refused` (action "goldfish"). Playing alone nothing is counted.
     */
    goldfish(caught, ms) {
      if (local) return refused("goldfish", "offline");
      if (!post(toServer.goldfish(caught, ms))) refused("goldfish", "connecting");
    },
    /**
     * 데마에: the soup left in the bowl this guest hands over at the address
     * (shared/demae.js). The room answers with `delivered` to this guest
     * and the `played` everyone hears, or `refused` (action "demae").
     */
    demae(soup) {
      flushMove();
      if (local) return local.demae(soup);
      if (!post(toServer.demae(soup))) refused("demae", "connecting");
    },
    /**
     * 사격: the corks of the round this guest began at the counter (shared/
     * shooting.js `readShots`). The room answers this guest with
     * `shot_scored` or `refused` (action "shooting"). Playing alone nothing is counted.
     */
    shooting(shots) {
      if (local) return refused("shooting", "offline");
      if (!post(toServer.shooting(shots))) refused("shooting", "connecting");
    },
    /**
     * 단골 도장: the stamp card filled. The look keeps the ★ for a reconnect and
     * the next hello; the room is told now. A room of an older build answers
     * with an error nobody sees.
     */
    star() {
      profile.look = { ...(profile.look ?? {}), star: true };
      post(toServer.star());
    },
    /**
     * 고슈인: the guest's book as the page keeps it now, after the room took a
     * press: the stands it has and whether its guest wears the mark of a full
     * one. Nothing is sent: the room knows already, and the next hello (a
     * reconnect, a room this page plays alone) says it again.
     */
    book({ seals, worn }) {
      profile.seals = [...seals];
      if (worn) profile.look = { ...(profile.look ?? {}), seal: true };
    },
    /**
     * 놀이터 놀이: this guest leaves the game on the field. The room answers
     * everyone with the game's `leave` event, and with what the leaving did
     * to the game. False when it could not be sent. A room of an older build
     * answers with an error nobody sees.
     */
    leaveGame() {
      return post(toServer.leaveGame());
    },
    /** 놀이터 놀이: the host of the gathering starts it, and the room answers everyone with `starting`. From anyone else it is nothing. False when it could not be sent. */
    startGame() {
      return post(toServer.startGame());
    },
    /** 놀이터 놀이: the host calls the game that runs, or its result, back to the gathering (`regather`). From anyone else it is nothing. False when it could not be sent. */
    regatherGame() {
      return post(toServer.regatherGame());
    },
    /** 놀이터 놀이: this guest shouts `what` across the field (shared/game.js `CALLS`). The room tells everyone of one it takes, and this guest of one it does not. False when it could not be sent. */
    callGame(what) {
      return post(toServer.callGame(what));
    },
    /** A greeting by number or a typed line. False when there is nobody to hear it yet. */
    say(said) {
      return post(toServer.say(said));
    },
    sample,
    /** 굴러다니는 것: whether the room keeps loose thing `id`. One it does not keep is the page's own, and the room is told nothing of it. */
    keepsLoose: (id) => looseKept.has(id),
    /**
     * Where this page has loose thing `id`, which it is moving: `{ at, rot }`,
     * and `rest: true` once it lies still. The room says nothing back; what it
     * took shows in `state.loose` (shared/loose.js `looseIn`). False when it
     * could not be sent.
     */
    loose(id, place) {
      return looseKept.has(id) && post(toServer.loose(id, place));
    },
    sampleLoose,
    close() {
      if (closed) return;
      sayGoodbye();
      closed = true;
      globalThis.removeEventListener?.("pagehide", sayGoodbye);
      for (const timer of [retryTimer, offlineTimer, moveTimer, gazeTimer])
        clearTimeout(timer);
      unlink();
      stopLocal();
    },
  };
}
