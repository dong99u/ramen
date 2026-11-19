import * as THREE from "three";

export function paintedPorcelain(color) {
  const canvas = document.createElement("canvas");
  canvas.width = 768;
  canvas.height = 256;
  const brush = canvas.getContext("2d");
  brush.fillStyle = "#f3ebd7";
  brush.fillRect(0, 0, canvas.width, canvas.height);
  brush.strokeStyle = color;
  for (const [y, width] of [
    [124, 3],
    [141, 2],
    [180, 3],
    [198, 5],
  ]) {
    brush.lineWidth = width;
    brush.beginPath();
    brush.moveTo(0, y);
    for (let x = 0; x <= canvas.width; x += 6)
      brush.lineTo(x, y + Math.sin((x * Math.PI) / 96) * 1.1);
    brush.stroke();
  }
  brush.lineWidth = 2.5;
  for (let x = -16; x < canvas.width; x += 32) {
    for (let i = 0; i < 3; i++) {
      brush.beginPath();
      brush.arc(x + 16, 176, 5 + 5 * i, Math.PI, 2 * Math.PI);
      brush.stroke();
    }
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  return map;
}
