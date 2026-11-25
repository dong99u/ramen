// 놀이터 놀이의 몸짓, as the page makes them: the dash, the shouts each part of a game is offered (play/session.js shoutsOf), and what each reader sees of a shout (callNews).
import assert from "node:assert/strict";
import test from "node:test";
import { CALLS } from "../../shared/game.js";
import { KANKERI } from "../../shared/kankeri.js";
import { KEIDORO } from "../../shared/keidoro.js";
import { sendable } from "../../shared/protocol.js";
import { plays } from "../../shared/play.js";
import { kinds } from "../play/index.js";
import { banner, newsOf, shoutsFor } from "../play/playground.js";
import { CALL_WORDS, EFFECTS } from "../play/session.js";
import { readFileSync } from "node:fs";

/** The names of the icons src/icons.js draws: it imports SVGs, which only the bundler reads. */
const drawn = readFileSync(new URL("../icons.js", import.meta.url), "utf8").match(/export const icons = \{([^}]*)\}/)[1].split(",").map((name) => name.trim());

const NOW = 1_000_000;
const names = new Map([["it", "동규"], ["a", "하루"], ["b", "민지"], ["w", "유나"]]);
const games = {
  kankeri: { hunting: { kind: "kankeri", phase: "hunting", players: ["it", "a", "b"], by: "a", it: "it", endsAt: NOW + 90_000, found: [], caught: ["b"] }, counting: { kind: "kankeri", phase: "counting", players: ["it", "a", "b"], by: "a", it: "it", until: NOW + 5000, found: [], caught: [] } },
  daruma: { chant: { kind: "daruma", phase: "chant", players: ["it", "a", "b"], by: "a", it: "it", caught: ["b"], endsAt: NOW + 90_000, since: NOW - 1000, until: NOW + 3000, turnAt: NOW, pace: 625 }, ready: { kind: "daruma", phase: "ready", players: ["it", "a", "b"], by: "a", it: "it", caught: [], until: NOW + 4000 } },
  keidoro: { chase: { kind: "keidoro", phase: "chase", players: ["it", "a", "b"], by: "a", its: ["it"], jailed: ["b"], safe: {}, endsAt: NOW + 90_000 }, counting: { kind: "keidoro", phase: "counting", players: ["it", "a", "b"], by: "a", its: ["it"], jailed: [], safe: {}, until: NOW + 5000 } },
};
const labels = (game, id, where = "play") => shoutsFor(game, id, where).map((one) => one.label);

test("외침의 버튼: 손님의 역할마다 하나나 둘이고 메뉴가 아니다. 달아나는 손님은 메롱, 잡힌 손님은 살려 줘와 저기 있어, 술래에게는 없고, 구경하는 손님은 응원이다", () => {
  assert.deepEqual(["it", "a", "b"].map((id) => labels(games.keidoro.chase, id)), [[], ["메롱"], ["살려 줘", "저기 있어"]], "케이도로: 경찰, 도둑, 갇힌 도둑");
  assert.deepEqual(["it", "a", "b"].map((id) => labels(games.kankeri.hunting, id)), [[], ["여기야"], ["살려 줘", "저기 있어"]], "깡통차기의 숨은 손님은 제 자리를 알리는 여기야");
  assert.deepEqual(["it", "a", "b"].map((id) => labels(games.daruma.chant, id)), [[], ["메롱"], ["살려 줘"]], "다루마상: 술래가 한곳에 서 있으니 저기 있어가 없다");
  assert.deepEqual(labels({ ...games.kankeri.hunting, phase: "racing", found: ["a"] }, "a"), ["여기야"], "들킨 손님도 아직 달리는 쪽이다");
  for (const game of [games.kankeri.counting, games.daruma.ready, games.keidoro.counting]) assert.deepEqual(["it", "a", "b"].map((id) => labels(game, id)), [[], [], []], `${game.kind}: 술래가 세는 동안에는 외침이 없다`);
  for (const kind of Object.keys(games)) {
    const [running] = Object.values(games[kind]);
    assert.deepEqual(labels(running, "w", "near"), ["응원"], `${kind}: 놀이터에 서서 구경하는 손님`);
    assert.deepEqual(labels(running, "w", "far"), [], "방의 다른 곳에서는 없다");
    assert.deepEqual(labels({ ...running, phase: "over", result: { winner: "it", why: "caught" } }, "a"), [], "끝난 판");
    assert.deepEqual(labels({ kind, phase: "gathering", players: ["a"], by: "a", until: NOW + 9000 }, "a"), [], "모으는 판");
    for (const id of ["it", "a", "b"]) assert.ok(shoutsFor(running, id, "play").length <= 2, "많아야 둘");
  }
  assert.deepEqual(shoutsFor(null, "a", "play"), []);
  for (const [what, words] of Object.entries(CALL_WORDS)) {
    assert.ok(Object.hasOwn(CALLS, what) && words.label.length <= 5 && words.shout.endsWith("!") && drawn.includes(words.icon), `${what}: 방의 표에 있는 외침이고 버튼에 들어가는 말과 그림이 있다`);
  }
});

test("띠의 외침: 낀 손님과 구경하는 손님의 띠에 지금 할 수 있는 외침이 실리고, 한 줄 띠에는 없다", () => {
  const how = { now: NOW, names };
  assert.deepEqual(banner(games.keidoro.chase, "b", { ...how, where: "play" }).calls, [{ what: "help", label: "살려 줘", icon: "help" }, { what: "spot", label: "저기 있어", icon: "spot" }]);
  assert.deepEqual(banner(games.keidoro.chase, "a", { ...how, where: "play" }).calls.map((one) => one.what), ["taunt"]);
  assert.deepEqual(banner(games.keidoro.chase, "it", { ...how, where: "play" }).calls, []);
  assert.deepEqual(banner(games.keidoro.chase, "w", { ...how, where: "near" }).calls.map((one) => one.what), ["cheer"]);
  assert.deepEqual(banner(games.keidoro.chase, "w", { ...how, where: "far" }).calls, []);
});

test("잡힌 손님과 구경하는 손님: 띠가 가만히 기다리라고 하지 않고, 지금 누를 수 있는 외침으로 할 일을 말한다", () => {
  const how = { now: NOW, names, where: "play" };
  for (const [kind, game] of [["kankeri", games.kankeri.hunting], ["daruma", games.daruma.chant], ["keidoro", games.keidoro.chase]]) {
    const caught = banner(game, "b", how);
    assert.ok(caught.calls.length >= 1, `${kind}: 잡힌 손님에게 외침이 있다`);
    for (const { label } of caught.calls) assert.ok(caught.hint.includes(label), `${kind}: 띠의 말 "${caught.hint}"이 버튼 "${label}"을 말한다`);
    assert.doesNotMatch(`${caught.step} ${caught.hint}`, /기다려요/, `${kind}: 기다리라고만 하지 않는다`);
    const watching = banner(game, "w", { ...how, where: "near" });
    assert.deepEqual([watching.size, watching.calls.map((one) => one.label), watching.hint], ["watch", ["응원"], "응원으로 힘을 보태요"], `${kind}: 구경하는 손님의 띠`);
  }
  assert.match(banner(games.kankeri.hunting, "b", how).hint, /술래 자리를 알려 줘요/);
  assert.match(banner(games.keidoro.chase, "b", how).hint, /경찰 자리를 알려 줘요/);
  assert.doesNotMatch(banner(games.daruma.chant, "b", how).hint, /저기 있어/, "다루마상에는 없는 외침을 말하지 않는다");
  const gathering = { kind: "keidoro", phase: "gathering", players: ["a"], by: "a", until: NOW + 90_000 };
  assert.deepEqual([banner(gathering, "w", { ...how, where: "near" }).calls, banner(gathering, "w", { ...how, where: "near" }).hint], [[], null], "모으는 동안의 구경하는 띠는 끼는 법을 말할 뿐이다");
});

test("외침이 일어나면: 말은 외친 손님의 머리 위에 뜨고 알림으로는 뜨지 않으며, 무엇이 보이는지는 읽는 손님의 편마다 다르다", () => {
  const told = (game, call, id, reader, where = "play", more = {}) => newsOf({ kind: "game", game: game.kind, what: "call", call, id, t: NOW, at: { x: 12, z: 46 }, until: NOW + CALLS[call].showMs, ...more }, { myId: reader, names, game, where });
  const fx = (news) => news.stage.map((effect) => effect.fx);
  const chase = games.keidoro.chase;
  // 메롱: 모두가 손 흔드는 것을 보고 듣지만, 어디서 났는지의 표시는 경찰만 본다.
  const taunt = { it: told(chase, "taunt", "a", "it"), a: told(chase, "taunt", "a", "a"), b: told(chase, "taunt", "a", "b"), w: told(chase, "taunt", "a", "w", "near") };
  assert.deepEqual([taunt.it.shout, taunt.it.toast, taunt.it.line, taunt.a.line, taunt.it.moment], [{ id: "a", text: "메롱!" }, false, "하루: 메롱!", null, null], "말풍선과 읽어 주는 말: 카드도 알림도 아니다");
  assert.deepEqual([fx(taunt.it), fx(taunt.a), fx(taunt.b), fx(taunt.w)], [["sound", "wave", "mark"], ["sound", "wave"], ["sound", "wave"], ["sound", "wave"]]);
  assert.deepEqual(taunt.it.stage[2], { fx: "mark", at: { x: 12, z: 46 }, side: "alert", seconds: 2, ring: true }, "경찰의 화면에는 2초 동안, 가려져 있어도 보이는 표시");
  assert.deepEqual(taunt.it.stage[0], { fx: "sound", name: "taunt", at: { x: 12, z: 46 }, by: "a" });
  assert.equal(told(games.kankeri.hunting, "taunt", "a", "it").shout.text, "여기야!", "깡통차기의 말");
  // 살려 줘: 감옥이 번쩍이고, 잡히지 않은 같은 편만 감옥 위의 표시를 본다.
  const help = { it: told(chase, "help", "b", "it"), a: told(chase, "help", "b", "a"), b: told(chase, "help", "b", "b") };
  assert.deepEqual([fx(help.it), fx(help.a), fx(help.b)], [["sound", "flash"], ["sound", "flash", "mark"], ["sound", "flash"]]);
  assert.deepEqual([help.a.stage[1], help.a.stage[2].side, help.a.stage[2].seconds], [{ fx: "flash", mark: "jail", side: "alert" }, "alert", 2.5]);
  const { jail } = KEIDORO;
  assert.ok(help.a.stage[2].at.x > jail.minX && help.a.stage[2].at.x < jail.maxX && help.a.stage[2].at.z > jail.minZ && help.a.stage[2].at.z < jail.maxZ, "표시는 감옥 위에 뜬다");
  const pen = told(games.kankeri.hunting, "help", "b", "a").stage[2].at;
  assert.ok(pen.x > KANKERI.pen.minX && pen.x < KANKERI.pen.maxX, "깡통차기에서는 우리 위에");
  // 저기 있어: 가리킨 경찰 위의 화살표는 도둑 쪽만 본다. 경찰은 제가 가리켜진 줄 모른다.
  const spot = (reader) => told(chase, "spot", "b", reader, "play", { mark: "it", markAt: { x: 9, z: 44 } });
  assert.deepEqual([fx(spot("it")), fx(spot("a")), fx(spot("b"))], [["sound"], ["sound", "mark"], ["sound", "mark"]]);
  assert.deepEqual(spot("a").stage[1], { fx: "mark", id: "it", at: { x: 9, z: 44 }, side: "it", seconds: 3 }, "3초 동안 그 경찰을 따라다닌다");
  assert.deepEqual(fx(told(chase, "spot", "b", "a", "play", { mark: null, markAt: null })), ["sound"], "가리킬 경찰이 없으면 말뿐이다");
  // 응원: 구경하는 손님이 박수를 치고, 그 자리에서 소리가 난다. 낀 손님도 구경하는 손님도 본다.
  const cheer = told(chase, "cheer", "w", "a");
  assert.deepEqual([fx(cheer), cheer.shout, cheer.stage[1]], [["sound", "clap"], { id: "w", text: "와아!" }, { fx: "clap", ids: ["w"] }]);
  assert.deepEqual(fx(told(chase, "cheer", "w", "w", "near")), ["sound", "clap"]);
  assert.equal(newsOf({ kind: "game", game: "keidoro", what: "call", call: "taunt", id: "a", t: NOW, at: { x: 1, z: 1 }, until: NOW + 2000 }, { myId: "zz", names, game: chase, where: "far" }), null, "방의 다른 곳에 있는 손님은 아무것도 읽지 않는다");
  for (const news of [taunt.it, help.a, spot("a"), cheer]) for (const effect of news.stage) assert.ok(EFFECTS.includes(effect.fx), effect.fx);
});

test("대시: 방이 받는 종류이고, 놀이가 도는 동안 낀 손님만 할 수 있으며, 쉬는 동안에는 안 된다", () => {
  assert.ok(sendable(plays).includes("dash"));
  assert.deepEqual([kinds.dash.offer, kinds.dash.key, kinds.dash.label], ["stick", "C", "대시"]);
  const me = (id) => ({ id, name: id, x: 12, z: 46, stool: null, visit: { phase: "street" } });
  const view = (id, game, cooling = {}) => ({ now: NOW, me: me(id), cart: { guests: [me(id)], waiting: [], held: [], ...(game ? { game } : null) }, cooling, kinds: sendable(plays) });
  assert.equal(kinds.dash.available(view("a", games.keidoro.chase)), null);
  assert.equal(kinds.dash.available(view("it", games.keidoro.chase)), null, "경찰도 대시한다");
  assert.deepEqual(kinds.dash.available(view("w", games.keidoro.chase)), { reason: "noGame" }, "끼지 않은 손님");
  assert.deepEqual(kinds.dash.available(view("a", null)), { reason: "noGame" });
  assert.deepEqual(kinds.dash.available(view("a", { kind: "keidoro", phase: "gathering", players: ["a"], by: "a", until: NOW + 9000 })), { reason: "noGame" }, "모으는 동안");
  assert.deepEqual(kinds.dash.available(view("a", games.keidoro.chase, { dash: NOW + 1500 })), { reason: "tooSoon", wait: 1500 });
});
