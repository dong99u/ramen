import arrow from "lucide-static/icons/arrow-right.svg?raw";
import sound from "lucide-static/icons/volume-2.svg?raw";
import muted from "lucide-static/icons/volume-x.svg?raw";
import message from "lucide-static/icons/message-circle.svg?raw";
import link from "lucide-static/icons/link.svg?raw";
import gauge from "lucide-static/icons/gauge.svg?raw";
import send from "lucide-static/icons/send-horizontal.svg?raw";

export const icons = { arrow, sound, muted, message, link, gauge, send };

export const icon = (key) =>
  '<span class="icon" aria-hidden="true">' + icons[key] + "</span>";
