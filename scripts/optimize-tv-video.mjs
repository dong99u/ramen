import { spawnSync } from 'node:child_process';
import { existsSync, realpathSync, statSync } from 'node:fs';
import { resolve } from 'node:path';

const width = 512;
const ffmpeg = process.env.FFMPEG || 'ffmpeg';
const [inputArgument, outputArgument] = process.argv.slice(2);

try {
  if (process.argv.length !== 4 || !inputArgument || !outputArgument) {
    throw new Error('Usage: node optimize-tv-video.mjs <input-video> <output.mp4>');
  }

  const input = realpathSync(inputArgument);
  const output = resolve(outputArgument);
  const samePath = process.platform === 'win32'
    ? input.toLowerCase() === output.toLowerCase()
    : input === output;

  if (samePath) {
    throw new Error('Input and output must be different files.');
  }
  if (existsSync(output)) {
    throw new Error('Output already exists. Choose a new output file.');
  }

  const inputBytes = statSync(input, { bigint: true }).size;
  const result = spawnSync(ffmpeg, [
    '-hide_banner', '-loglevel', 'error', '-nostdin', '-n',
    '-i', input,
    '-map', '0:v:0', '-an',
    '-vf', `scale=w='min(${width},trunc(iw/2)*2)':h=-2:flags=lanczos`,
    '-fpsmax', '24', '-c:v', 'libx264', '-preset', 'slow', '-crf', '24',
    '-pix_fmt', 'yuv420p', '-movflags', '+faststart',
    '-map_metadata', '-1', '-map_metadata:s:v', '-1', '-map_chapters', '-1',
    '-f', 'mp4', output,
  ], { stdio: 'inherit' });

  if (result.error) {
    throw result.error;
  }
  if (result.status !== 0) {
    throw new Error(`FFmpeg exited with ${result.signal || `status ${result.status}`}.`);
  }

  const outputBytes = statSync(output, { bigint: true }).size;
  console.log(`Input: ${inputBytes} bytes`);
  console.log(`Output: ${outputBytes} bytes`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
