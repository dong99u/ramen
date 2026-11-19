export function joinRoom({ onGuests, onGreeting, onConnection, onSpawn }) {
  let socket,
    self,
    retry,
    timer,
    stopped = false;
  let visit = { phase: "street", x: 0, z: 7 };
  function send(data) {
    if (socket?.readyState === WebSocket.OPEN)
      socket.send(JSON.stringify(data));
  }
  function sendVisit() {
    timer = undefined;
    send({ type: "visit", ...visit });
  }
  function connect() {
    socket = new WebSocket(
      (location.protocol === "https:" ? "wss://" : "ws://") +
        location.host +
        "/room",
    );
    socket.addEventListener("message", ({ data }) => {
      const msg = JSON.parse(data);
      if (msg.type === "welcome") {
        if (!self && visit.phase === "street") {
          Object.assign(visit, msg.spawn);
          onSpawn(msg.spawn);
        }
        self = msg.id;
        onConnection(true);
        sendVisit();
      }
      if (msg.type === "visitors")
        onGuests(msg.guests.filter((guest) => guest.id !== self));
      if (msg.type === "greeting")
        onGreeting(msg.id === self ? "나" : msg.name, msg.phrase);
    });
    socket.addEventListener("close", () => {
      onGuests([]);
      onConnection(false);
      if (!stopped) retry = setTimeout(connect, 2000);
    });
  }
  connect();
  return {
    update(change) {
      visit = { ...visit, ...change };
      if (!timer) timer = setTimeout(sendVisit, 90);
    },
    greet(phrase) {
      send({ type: "greet", phrase });
    },
    close() {
      stopped = true;
      clearTimeout(retry);
      clearTimeout(timer);
      socket.close();
    },
  };
}
