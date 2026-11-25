import * as THREE from "three";

const point = new THREE.Vector3();

/**
 * window.__game: what the browser tests and a curious developer read.
 * It reports the room snapshot and what the presentation made of it, and it
 * can act for the guest. It holds no state of its own.
 */
export function installDebug({ engine, getGame, quality, audio, boot }) {
  const handle = {
    boot,
    engine,
    /** Holds the frame loop still so a screenshot can catch one instant. */
    paused: false,
    get game() {
      return getGame();
    },
    get ready() {
      return Boolean(getGame());
    },
    get state() {
      const game = getGame();
      if (!game) return null;
      const snapshot = game.snapshot;
      return {
        started: game.started,
        status: game.status,
        id: game.client?.id ?? null,
        room: snapshot?.room ?? null,
        me: game.me,
        guests: snapshot?.guests ?? [],
        stools: snapshot?.stools ?? [],
        owner: snapshot?.owner ?? null,
        queue: snapshot?.queue ?? [],
        waiting: snapshot?.waiting ?? [],
        held: snapshot?.held ?? [],
        alley: game.client?.alley ?? null,
        camera: game.mode,
        blending: game.director.blending,
        glance: game.local.glance,
        regular: game.regular,
        lastTap: game.local.lastTap ?? null,
        pose: { ...game.loco.pose },
        walking: game.loco.routing,
        menu: game.board.state,
        bowls: game.bowls.describe(),
        ownerView: { ...game.owner.view },
        actors: [...game.actors].map(([id, actor]) => ({
          id,
          base: actor.animator.state.base,
          shot: actor.animator.state.shot,
          layer: actor.animator.state.layer,
          speed: Math.round(actor.speed * 100) / 100,
          yaw: Math.round(actor.rig.object.rotation.y * 1000) / 1000,
          hand: actor.handPosition(point).toArray().map((v) => Math.round(v * 1000) / 1000),
          eating: actor.eating,
          biteTime: Math.round(actor.biteTime * 100) / 100,
          seat: Math.round(actor.seatBlend * 100) / 100,
          hold: actor.animator.state.hold,
          settled: actor.settledIn,
          badge: actor.badge,
          mark: actor.mark,
          seal: actor.seal,
          position: actor.rig.object.position.toArray().map((v) => Math.round(v * 100) / 100),
          /** Whether the body is drawn: not while it stands in a district this page has not read. */
          shown: actor.rig.object.visible,
          airborne: actor.airborne,
        })),
        adScreen: game.world.adScreen.state,
        festival: game.festival.describe(),
        /** 데마에: this guest's delivery as the page has it: the bowl, the strip, the card and the board (src/demae/index.js). */
        demae: game.demae.describe(),
        /** 고슈인: this guest's book as the page has it, and whether it is open (src/rally/index.js). */
        rally: game.rally?.describe() ?? null,
        fireworks: game.fireworks.describe(),
        bubbles: game.labels.bubbleCount,
        /** 구역: each district of the wider map as this page has it, "out", "reading" or "in" (world/districts.js). */
        districts: game.districts.describe(),
        /** 놀이터 놀이: the game on the field as the room has it, or null. */
        game: snapshot?.game ?? null,
        /** 놀이터 놀이: the stage as this page plays it: the bodies effects have, what is in the air, and every effect so far (vfx/gamefx.js). */
        stage: game.gamefx.describe(),
        /** 놀이터 놀이: the game's chalk as it is lit on the ground now: each mark's id, colour and how much of it is there (vfx/gamemarks.js). */
        marks: game.gamemarks.describe(),
        /** 빈 캔: the loose cans by the vending machine as this page has them, and whose each is (world/litter.js). */
        litter: game.litter.describe(),
        focus: game.focus,
        play: {
          focus: game.playing.focus,
          picked: game.playing.picked,
          request: game.playing.request,
          offer: game.playing.offer,
          asking: game.playing.asking,
          staged: game.playing.staged,
          splashes: game.splashes.count,
          splash: game.splashes.last,
          props: game.props.loaded,
          ...game.parts,
        },
        audio: { running: audio.running, muted: audio.muted, loaded: audio.loaded },
      };
    },
    get events() {
      return getGame()?.events ?? [];
    },
    act(action, payload) {
      return getGame()?.act(action, payload) ?? false;
    },
    say(index) {
      getGame()?.say(index);
    },
    teleport(x, z, yaw) {
      const game = getGame();
      if (!game) return;
      game.loco.place({ x, z, yaw: yaw ?? game.loco.pose.yaw });
    },
    walkTo(x, z) {
      getGame()?.loco.walkTo([{ x, z }]);
    },
    get quality() {
      return { choice: quality.choice, tier: engine.tier, report: quality.report };
    },
    setQuality(choice) {
      quality.set(choice);
    },
    stats() {
      return { ...engine.stats(), fps: quality.fps(), lights: getGame()?.world.lights.active ?? [] };
    },
    screenshot(type = "image/jpeg", jpegQuality = 0.9) {
      return engine.screenshot(performance.now() / 1000, type, jpegQuality);
    },
    /** Screen position in CSS pixels of a named thing, for pointer tests. */
    locate(kind, id) {
      const game = getGame();
      if (!game) return null;
      if (kind === "menu") return game.board.screenPoint(id);
      const rect = engine.canvas.getBoundingClientRect();
      if (kind === "stool") point.copy(game.world.seats[id].position);
      else if (kind === "ground") point.set(id.x, 0, id.z);
      else if (kind === "head" && game.actors.has(id)) game.actors.get(id).headPosition(point);
      else if (kind === "body" && game.actors.has(id)) {
        game.actors.get(id).headPosition(point);
        point.y = (point.y + game.actors.get(id).rig.object.position.y) / 2 + 0.2;
      } else if (kind === "tag" && game.actors.has(id)) {
        const box = game.actors.get(id).tagBox;
        if (!box) return null;
        const x = rect.left + (box.left + box.right) / 2;
        const y = rect.top + (box.top + box.bottom) / 2;
        return { x, y, visible: true, onScreen: x > 0 && x < rect.right && y > 0 && y < rect.bottom };
      }
      else if (kind === "bowl" && game.bowls.get(id)) game.bowls.get(id).object.getWorldPosition(point);
      else if (kind === "point") point.fromArray(id);
      else if (kind === "place") {
        // A thing of the alley by its play kind and, where it has several spots, the pick: { kind, pick }.
        const spot = game.places().find((item) => item.kind === id.kind && (item.pick ?? null) === (id.pick ?? null));
        if (!spot) return null;
        point.fromArray(spot.at);
      }
      else return null;
      point.project(engine.camera);
      return {
        x: rect.left + ((point.x + 1) / 2) * rect.width,
        y: rect.top + ((1 - point.y) / 2) * rect.height,
        visible: point.z < 1,
        onScreen: point.z < 1 && Math.abs(point.x) < 1 && Math.abs(point.y) < 1,
      };
    },
  };
  window.__game = handle;
  return handle;
}
