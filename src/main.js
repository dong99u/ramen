import "./style.css";
import { icon } from "./icons.js";
import { advance, freshVisit, fullBowl, menu } from "./visit.js";
import { joinRoom } from "./room-client.js";
import { createAudio } from "./audio.js";

const $ = (id) => document.getElementById(id);
const game = $("game");
const audio = createAudio();
const dialog = $("dialog");
let spawn = { x: 0, z: 7 };
let visit = freshVisit(),
  world,
  room,
  guests = [],
  online = false;
let timer,
  cooldown,
  toastTimer,
  biteLocked = false,
  startedAudio = false;
let muted = false;
try {
  muted = localStorage.getItem("ramen-muted") === "yes";
} catch {}
if (muted) audio.setMuted(true);

document
  .querySelectorAll("[data-i]")
  .forEach((el) => (el.outerHTML = icon(el.dataset.i)));
function renderSound() {
  const on = startedAudio && !muted;
  const label = on ? "소리 끄기" : "소리 켜기";
  $("audio").innerHTML = icon(on ? "sound" : "muted");
  $("audio").title = label;
  $("audio").setAttribute("aria-label", label);
  $("audio").setAttribute("aria-pressed", String(on));
}
function unlock() {
  if (!startedAudio) {
    startedAudio = true;
    if (!muted)
      audio.unlock().then((ok) => {
        if (!ok) {
          startedAudio = false;
          renderSound();
          toast("소리를 켜려면 스피커 버튼을 눌러 주세요.");
        }
      });
    renderSound();
  }
}
$("audio").onclick = () => {
  muted = startedAudio && !muted;
  startedAudio = !muted;
  audio.setMuted(muted).then((ok) => {
    if (!ok) {
      startedAudio = false;
      toast("소리를 재생할 수 없어요. 다시 눌러 주세요.");
    }
    renderSound();
  });
  renderSound();
  try {
    localStorage.setItem("ramen-muted", muted ? "yes" : "no");
  } catch {}
};
$("expand").onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await game.requestFullscreen();
  } catch {
    toast("이 브라우저에서는 전체 화면을 열 수 없어요.");
  }
};
document.addEventListener("fullscreenchange", () => {
  const full = Boolean(document.fullscreenElement);
  $("expand").innerHTML = icon(full ? "shrink" : "fullscreen");
  $("expand").title = full ? "전체 화면 닫기" : "전체 화면";
  $("expand").setAttribute("aria-label", $("expand").title);
});
function toast(message) {
  $("toast").textContent = message;
  $("toast").classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $("toast").classList.remove("show"), 2700);
}
function showDialog(title, body) {
  $("dialog-content").innerHTML =
    '<div class="dialog-head"><h2 id="dialog-title">' +
    title +
    '</h2><button class="round" id="close" aria-label="닫기">' +
    icon("close") +
    "</button></div>" +
    body;
  dialog.setAttribute("aria-labelledby", "dialog-title");
  $("close").onclick = () => dialog.close();
  dialog.showModal();
}
dialog.onclick = (event) => {
  if (event.target !== dialog) return;
  const box = dialog.getBoundingClientRect();
  if (
    event.clientX < box.left ||
    event.clientX > box.right ||
    event.clientY < box.top ||
    event.clientY > box.bottom
  )
    dialog.close();
};
$("help").onclick = () =>
  showDialog(
    "조작법",
    '<dl class="controls"><dt>골목 걷기</dt><dd>W A S D · 방향키</dd><dt>주변 둘러보기</dt><dd>화면 드래그</dd><dt>입장 · 주문 · 먹기</dt><dd>화면 버튼</dd><dt>다른 손님에게 인사</dt><dd>왼쪽 아래 손님 수</dd><dt>안내 닫기</dt><dd>Esc</dd></dl>',
  );
$("social").onclick = () => {
  const info = !online
    ? "지금은 골목 서버에 연결하는 중이에요. 혼자서도 식사를 즐길 수 있어요."
    : guests.length
      ? "함께 있는 손님에게 짧은 인사를 건네 보세요."
      : "지금은 첫 손님이에요. 같은 주소로 들어온 손님과 이 골목을 함께 써요.";
  showDialog(
    "골목 손님",
    "<p>" +
      info +
      "</p>" +
      (online
        ? '<div class="chat-actions">' +
          ["안녕하세요!", "맛있게 드세요!", "따뜻하네요."]
            .map(
              (phrase, i) =>
                '<button class="secondary" data-greet="' +
                i +
                '">' +
                phrase +
                "</button>",
            )
            .join("") +
          "</div>"
        : ""),
  );
  dialog.querySelectorAll("[data-greet]").forEach(
    (button) =>
      (button.onclick = () => {
        room.greet(Number(button.dataset.greet));
        dialog.close();
      }),
  );
};
function countGuests() {
  $("visitors").textContent = online
    ? "골목 손님 " + (guests.length + 1) + "명"
    : "골목 연결 중";
  $("social").classList.toggle("offline", !online);
}
function menuCards() {
  const shelf = $("dishes");
  for (const item of menu) {
    const button = document.createElement("button");
    button.className = "dish";
    button.dataset.dish = item.id;
    button.innerHTML =
      '<img src="/art/' +
      item.id +
      '.webp" alt=""><span class="dish-copy"><strong>' +
      item.name +
      "</strong><small>" +
      item.note +
      "</small></span>" +
      icon("northeast");
    button.onclick = () =>
      act(visit.phase === "street" ? "enter" : "choose", item.id);
    shelf.append(button);
  }
}
const owner =
  '<div class="owner"><img src="/art/owner.webp" class="portrait" alt=""><span>포장마차 주인</span></div>';
const button = (action, title, symbol, secondary = false) =>
  '<button data-act="' +
  action +
  '" class="' +
  (secondary ? "secondary" : "primary") +
  '">' +
  title +
  (symbol ? icon(symbol) : "") +
  "</button>";
function render() {
  const item = menu.find((dish) => dish.id === visit.dish);
  const { phase, remaining } = visit;
  game.dataset.phase = phase;
  const counter = $("counter");
  counter.hidden = phase === "street";
  let content = "";
  if (phase === "menu") {
    content =
      owner +
      '<div class="eyebrow">어서 오세요. 비 오는데 춥죠? 여기 앉아요.</div><h1>' +
      item.name +
      "</h1><p>" +
      item.description +
      '</p><div class="actions">' +
      button("order", "이 라멘 주문하기", "arrow") +
      button("leave", "골목으로", "", true) +
      "</div>";
  } else if (phase === "cooking") {
    content =
      owner +
      '<div class="eyebrow">' +
      item.name +
      '</div><h1>면을 삶는 중</h1><p>국물을 데우고 고명을 얹고 있어요.<br>잠시만 기다려 주세요.</p><div class="cooking-bar"></div>';
  } else if (phase === "served") {
    content =
      owner +
      '<div class="eyebrow">뜨거울 때 드세요.</div><h1>' +
      item.name +
      "</h1><p>" +
      item.broth +
      '. 젓가락으로 면을 들어 보세요.</p><div class="bite-track" aria-label="남은 식사 ' +
      remaining +
      '입">' +
      Array.from(
        { length: fullBowl },
        (_, i) =>
          '<i class="bite-dot' + (i < remaining ? "" : " empty") + '"></i>',
      ).join("") +
      "<small>남은 " +
      remaining +
      '입</small></div><div class="actions">' +
      button("eat", "한입 먹기", "bowl") +
      "</div>";
  } else if (phase === "finished") {
    content =
      owner +
      '<div class="eyebrow">' +
      item.name +
      ' 한 그릇 비움</div><h1>잘 먹었어요.</h1><p>“속이 좀 따뜻해졌나요?<br>비 오는 날엔 또 들러요.”</p><div class="actions">' +
      button("leave", "골목으로 나가기", "arrow") +
      button("again", "한 그릇 더", "", true) +
      "</div>";
  }
  counter.innerHTML = content;
  counter.querySelectorAll("[data-act]").forEach((b) => {
    b.onclick = () => act(b.dataset.act);
    if (b.dataset.act === "eat") {
      b.disabled = biteLocked;
      if (biteLocked) b.textContent = "면을 맛보는 중…";
    }
  });
  for (const b of $("dishes").children) {
    const selected = phase === "menu" && b.dataset.dish === visit.dish;
    b.classList.toggle("selected", selected);
    b.setAttribute(
      "aria-label",
      menu.find((d) => d.id === b.dataset.dish).name + " 선택",
    );
    if (phase === "menu") b.setAttribute("aria-pressed", String(selected));
    else b.removeAttribute("aria-pressed");
  }
  const fallback = document.querySelector(".fallback-bowl");
  if (fallback) {
    fallback.src = "/art/" + item.id + ".webp";
    fallback.hidden = !["menu", "served", "cooking"].includes(phase);
  }
}
function act(action, dish) {
  if (action === "eat" && biteLocked) return;
  const previous = visit;
  const next = advance(previous, action, dish);
  if (previous === next) return;
  unlock();
  if (action === "eat") {
    biteLocked = true;
    world?.bite(next.remaining / fullBowl);
    render();
    audio.bite().then((duration) => {
      cooldown = setTimeout(
        () => {
          biteLocked = false;
          transition(previous, next, action);
        },
        Math.max(1650, Number(duration) || 0),
      );
    });
    return;
  }
  transition(previous, next, action);
}
function transition(previous, next, action) {
  visit = next;
  if (previous.dish !== visit.dish || action === "again" || action === "enter")
    world?.setDish(visit.dish);
  if (previous.phase !== visit.phase) {
    world?.setPhase(visit.phase);
    audio.setPhase(visit.phase);
    room.update({ phase: visit.phase });
    clearTimeout(timer);
    if (visit.phase === "cooking") timer = setTimeout(() => act("serve"), 2650);
  }
  if (action === "leave" || action === "again") {
    clearTimeout(cooldown);
    biteLocked = false;
  }
  render();
  $("announce").textContent =
    visit.phase === "street" ? "골목 입구" : $("counter").textContent;
  if (previous.phase !== visit.phase) {
    const focus =
      visit.phase === "street"
        ? $("enter")
        : $("counter").querySelector("button");
    focus?.focus({ preventScroll: true });
  }
}
$("enter").onclick = $("hotspot").onclick = () => act("enter");
menuCards();
renderSound();
render();
room = joinRoom({
  onSpawn(pos) {
    spawn = pos;
    world?.setSpawn(pos);
  },
  onConnection(value) {
    online = value;
    countGuests();
  },
  onGuests(value) {
    guests = value;
    world?.setGuests(value);
    countGuests();
  },
  onGreeting(name, phrase) {
    toast(name + " · " + phrase);
  },
});
const moveKeys = new Set([
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "w",
  "a",
  "s",
  "d",
]);
window.addEventListener(
  "keydown",
  (event) => {
    if (!moveKeys.has(event.key)) return;
    if (dialog.open) event.stopImmediatePropagation();
    else unlock();
  },
  true,
);
$("world").addEventListener("pointerdown", unlock);
try {
  const { createWorld } = await import("./world/index.js");
  world = createWorld($("world"), {
    backgroundUrl: "/art/alley.webp",
    counterUrl: "/art/counter.webp",
    onEnter() {
      if (!dialog.open) act("enter");
    },
    onMove(pos) {
      room.update(pos);
    },
  });
  world.setSpawn(spawn);
  world.setDish(visit.dish);
  world.setPhase(visit.phase);
  world.setGuests(guests);
  game.dataset.renderer = "webgl";
} catch (error) {
  console.warn("3D 화면을 열 수 없어 일러스트 모드로 전환합니다.", error);
  game.classList.add("flat");
  game.dataset.renderer = "illustration";
  const img = document.createElement("img");
  img.className = "fallback-bowl";
  img.alt = "주문한 라멘";
  game.append(img);
  render();
  toast("이 기기에서는 일러스트 모드로 입장해요.");
}
