import arrow from "lucide-static/icons/arrow-right.svg?raw";
import sound from "lucide-static/icons/volume-2.svg?raw";
import muted from "lucide-static/icons/volume-x.svg?raw";
import message from "lucide-static/icons/message-circle.svg?raw";
import link from "lucide-static/icons/link.svg?raw";
import gauge from "lucide-static/icons/gauge.svg?raw";
import send from "lucide-static/icons/send-horizontal.svg?raw";
import clap from "lucide-static/icons/party-popper.svg?raw";
import bow from "lucide-static/icons/person-standing.svg?raw";
import laugh from "lucide-static/icons/laugh.svg?raw";
import warm from "lucide-static/icons/flame.svg?raw";
import highfive from "lucide-static/icons/hand.svg?raw";
import heckle from "lucide-static/icons/megaphone.svg?raw";
import shake from "lucide-static/icons/vibrate.svg?raw";
import steal from "lucide-static/icons/hand-grab.svg?raw";
import tell from "lucide-static/icons/bell-ring.svg?raw";
import ladle from "lucide-static/icons/chef-hat.svg?raw";
import server from "lucide-static/icons/store.svg?raw";
import tap from "lucide-static/icons/pointer.svg?raw";
import can from "lucide-static/icons/cup-soda.svg?raw";
import drink from "lucide-static/icons/coffee.svg?raw";
import cheers from "lucide-static/icons/beer.svg?raw";
import bench from "lucide-static/icons/armchair.svg?raw";
import cat from "lucide-static/icons/cat.svg?raw";
import camera from "lucide-static/icons/camera.svg?raw";
import note from "lucide-static/icons/sticky-note.svg?raw";
import wish from "lucide-static/icons/scroll-text.svg?raw";
import omikuji from "lucide-static/icons/sparkles.svg?raw";
import takoyaki from "lucide-static/icons/grip.svg?raw";
import bite from "lucide-static/icons/cookie.svg?raw";
import share from "lucide-static/icons/hand-heart.svg?raw";
import fish from "lucide-static/icons/fish.svg?raw";
import target from "lucide-static/icons/target.svg?raw";
import copy from "lucide-static/icons/copy.svg?raw";
import close from "lucide-static/icons/x.svg?raw";
import calm from "lucide-static/icons/shield.svg?raw";
import jump from "lucide-static/icons/arrow-big-up.svg?raw";
import eye from "lucide-static/icons/eye.svg?raw";
import stamp from "lucide-static/icons/stamp.svg?raw";
import book from "lucide-static/icons/book-open.svg?raw";
import demae from "lucide-static/icons/soup.svg?raw";
import compass from "lucide-static/icons/navigation-2.svg?raw";
import dash from "lucide-static/icons/wind.svg?raw";
import taunt from "lucide-static/icons/hand-metal.svg?raw";
import help from "lucide-static/icons/life-buoy.svg?raw";
import spot from "lucide-static/icons/locate-fixed.svg?raw";
import guide from "lucide-static/icons/circle-help.svg?raw";
import run from "lucide-static/icons/footprints.svg?raw";
import flag from "lucide-static/icons/flag.svg?raw";
import team from "lucide-static/icons/users.svg?raw";
import time from "lucide-static/icons/timer.svg?raw";
import lock from "lucide-static/icons/lock.svg?raw";
import unlock from "lucide-static/icons/lock-open.svg?raw";
import hide from "lucide-static/icons/eye-off.svg?raw";
import siren from "lucide-static/icons/siren.svg?raw";
import trophy from "lucide-static/icons/trophy.svg?raw";
import halt from "lucide-static/icons/octagon-x.svg?raw";

export const icons = {
  arrow,
  sound,
  muted,
  message,
  link,
  gauge,
  send,
  clap,
  bow,
  laugh,
  warm,
  highfive,
  heckle,
  shake,
  steal,
  tell,
  ladle,
  server,
  tap,
  can,
  drink,
  cheers,
  bench,
  cat,
  camera,
  note,
  wish,
  omikuji,
  takoyaki,
  bite,
  share,
  fish,
  target,
  copy,
  close,
  calm,
  jump,
  eye,
  stamp,
  book,
  demae,
  compass,
  dash,
  taunt,
  help,
  spot,
  guide,
  run,
  flag,
  team,
  time,
  lock,
  unlock,
  hide,
  siren,
  trophy,
  halt,
};

export const icon = (key) =>
  '<span class="icon" aria-hidden="true">' + icons[key] + "</span>";
