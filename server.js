import { createServer } from "node:http";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import sirv from "sirv";
import { attachRoom } from "./room.js";

const directory = fileURLToPath(new URL("./dist/", import.meta.url));
if (!existsSync(directory + "/index.html"))
  throw Error("먼저 npm run build를 실행해 주세요.");
const serve = sirv(directory, { etag: true, single: false });
const server = createServer((request, response) =>
  serve(request, response, () => {
    response.writeHead(404);
    response.end("Not found");
  }),
);
attachRoom(server);
const port = Number(process.env.PORT ?? 4173);
server.listen(port, process.env.HOST || "0.0.0.0", () =>
  console.log("밤비 라멘  http://localhost:" + server.address().port),
);
