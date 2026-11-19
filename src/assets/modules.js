import * as net from "../net/room-client.js";
import * as materials from "../materials/index.js";
import * as weather from "../vfx/weather.js";
import * as steam from "../vfx/steam.js";
import * as bowl from "../ramen/bowl.js";
import * as eating from "../ramen/eating.js";

/** The sibling modules the game is assembled from, by the name game.js uses. */
export const modules = { net, materials, weather, steam, bowl, eating };
