export const MAX_AUDIO_SECONDS = 45;
export const MAX_AUDIO_BYTES = 44 + 16000 * 2 * MAX_AUDIO_SECONDS;

// Accept only a fixed, inspectable PCM envelope. Duration comes from actual
// samples, not a caller's duration field or compressed-container metadata.
export function inspectHealthWav(bytes: Uint8Array) {
  if (bytes.length < 46 || bytes.length > MAX_AUDIO_BYTES) throw Error("audio_invalid");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (offset: number, text: string) => [...text].every((char, index) => bytes[offset + index] === char.charCodeAt(0));
  if (!tag(0, "RIFF") || !tag(8, "WAVE") || !tag(12, "fmt ") || !tag(36, "data")
    || view.getUint32(4, true) !== bytes.length - 8 || view.getUint32(16, true) !== 16
    || view.getUint16(20, true) !== 1 || view.getUint16(22, true) !== 1
    || view.getUint32(24, true) !== 16000 || view.getUint32(28, true) !== 32000
    || view.getUint16(32, true) !== 2 || view.getUint16(34, true) !== 16
    || view.getUint32(40, true) !== bytes.length - 44 || (bytes.length - 44) % 2) throw Error("audio_invalid");
  const samples = (bytes.length - 44) / 2, seconds = samples / 16000;
  if (seconds < 0.25 || seconds > MAX_AUDIO_SECONDS) throw Error("audio_invalid");
  let power = 0;
  for (let offset = 44; offset < bytes.length; offset += 2) power += (view.getInt16(offset, true) / 32768) ** 2;
  return { seconds, silent: Math.sqrt(power / samples) < 0.003 };
}

export function encodeHealthWav(samples: Float32Array, sourceRate: number): Uint8Array {
  const length = Math.min(Math.floor(samples.length * 16000 / sourceRate), MAX_AUDIO_SECONDS * 16000);
  const bytes = new Uint8Array(44 + length * 2), view = new DataView(bytes.buffer);
  const text = (at: number, value: string) => [...value].forEach((char, index) => { bytes[at + index] = char.charCodeAt(0); });
  text(0, "RIFF"); view.setUint32(4, bytes.length - 8, true); text(8, "WAVE"); text(12, "fmt ");
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, 16000, true); view.setUint32(28, 32000, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  text(36, "data"); view.setUint32(40, length * 2, true);
  for (let index = 0; index < length; index++) {
    const position = index * sourceRate / 16000, left = Math.floor(position), fraction = position - left;
    const value = samples[left] * (1 - fraction) + (samples[Math.min(left + 1, samples.length - 1)] || 0) * fraction;
    view.setInt16(44 + index * 2, Math.round(Math.max(-1, Math.min(1, value)) * 32767), true);
  }
  return bytes;
}
