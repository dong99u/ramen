import arrow from "lucide-static/icons/arrow-right.svg?raw";
import northeast from "lucide-static/icons/arrow-up-right.svg?raw";
import rain from "lucide-static/icons/cloud-rain.svg?raw";
import sound from "lucide-static/icons/volume-2.svg?raw";
import muted from "lucide-static/icons/volume-x.svg?raw";
import fullscreen from "lucide-static/icons/expand.svg?raw";
import shrink from "lucide-static/icons/shrink.svg?raw";
import bowl from "lucide-static/icons/soup.svg?raw";
import keyboard from "lucide-static/icons/keyboard.svg?raw";
import mouse from "lucide-static/icons/mouse.svg?raw";
import help from "lucide-static/icons/circle-help.svg?raw";
import close from "lucide-static/icons/x.svg?raw";
import location from "lucide-static/icons/map-pin.svg?raw";
import message from "lucide-static/icons/message-circle.svg?raw";
import door from "lucide-static/icons/door-open.svg?raw";
export const icons = {
  arrow,
  northeast,
  rain,
  sound,
  muted,
  fullscreen,
  shrink,
  bowl,
  keyboard,
  mouse,
  help,
  close,
  location,
  message,
  door,
};
export const icon = (key) =>
  '<span class="icon" aria-hidden="true">' + icons[key] + "</span>";
