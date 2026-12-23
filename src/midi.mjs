function fail(code, message) {
  const error = new TypeError(message);
  error.code = code;
  throw error;
}

function encodeVlq(value) {
  if (!Number.isInteger(value) || value < 0 || value > 0x0fffffff) {
    fail('INVALID_MIDI_DELTA', 'MIDI delta must be an integer in 0..0x0fffffff');
  }
  let buffer = value & 0x7f;
  const bytes = [];
  while ((value >>= 7) > 0) {
    buffer <<= 8;
    buffer |= ((value & 0x7f) | 0x80);
  }
  while (true) {
    bytes.push(buffer & 0xff);
    if (buffer & 0x80) buffer >>= 8;
    else break;
  }
  return Uint8Array.from(bytes);
}

function u16(value) {
  return Uint8Array.of(value >>> 8, value);
}

function u32(value) {
  return Uint8Array.of(value >>> 24, value >>> 16, value >>> 8, value);
}

function concat(parts) {
  const result = new Uint8Array(parts.reduce((length, part) => length + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    result.set(part, offset);
    offset += part.length;
  }
  return result;
}

const ascii = (text) => Uint8Array.from(text, (char) => char.charCodeAt(0));

function validatePerformance(performance) {
  if (performance?.schema !== 'haunted-phonograph/resolved-performance/v1') {
    fail('INVALID_PERFORMANCE', 'MIDI exporter requires ResolvedPerformance v1');
  }
  if (!Number.isInteger(performance.ppq) || performance.ppq <= 0 || performance.ppq > 0x7fff) {
    fail('INVALID_PERFORMANCE', 'ppq must be a positive metrical division');
  }
  const mpqn = Math.round(60_000_000 / performance.tempoBpm);
  if (!Number.isInteger(mpqn) || mpqn <= 0 || mpqn > 0xffffff) {
    fail('INVALID_PERFORMANCE', 'tempo cannot be represented as MIDI tempo meta event');
  }

  return mpqn;
}

function trackBytes(performance, mpqn, name) {
  const timeline = mpqn===null?[]:[{
    tick: 0,
    priority: 0,
    bytes: Uint8Array.of(0xff, 0x51, 0x03, (mpqn >> 16) & 0xff, (mpqn >> 8) & 0xff, mpqn & 0xff),
  }];
  if (name) {
    const label = ascii(name);
    timeline.unshift({tick:0,priority:0,bytes:concat([Uint8Array.of(0xff,0x03),encodeVlq(label.length),label])});
  }
  for (const event of performance.events) {
    const { tick, durationTicks, note, velocity, channel } = event;
    if (![tick, durationTicks, note, velocity, channel].every(Number.isInteger)
      || tick < 0 || durationTicks <= 0 || note < 0 || note > 127
      || velocity < 1 || velocity > 127 || channel < 0 || channel > 15) {
      fail('INVALID_PERFORMANCE_EVENT', 'resolved note event is not MIDI-projectable');
    }
    timeline.push({ tick, priority: 2, bytes: Uint8Array.of(0x90 | channel, note, velocity) });
    timeline.push({ tick: tick + durationTicks, priority: 1, bytes: Uint8Array.of(0x80 | channel, note, 0) });
  }
  timeline.sort((a, b) => a.tick - b.tick || a.priority - b.priority);

  let previousTick = 0;
  const trackParts = [];
  for (const event of timeline) {
    trackParts.push(encodeVlq(event.tick - previousTick), event.bytes);
    previousTick = event.tick;
  }
  const endTick = performance.endTick ?? previousTick;
  if (!Number.isInteger(endTick) || endTick < previousTick) {
    fail('INVALID_PERFORMANCE', 'endTick cannot precede the final MIDI event');
  }
  trackParts.push(encodeVlq(endTick - previousTick), Uint8Array.of(0xff, 0x2f, 0x00));
  const track = concat(trackParts);
  return concat([ascii('MTrk'), u32(track.length), track]);
}

function midiHeader(ppq, format, count) {
  return concat([
    ascii('MThd'),
    u32(6),
    u16(format),
    u16(count),
    u16(ppq),
  ]);
}

export function encodeMidiBytes(performance) {
  const mpqn = validatePerformance(performance);
  return concat([midiHeader(performance.ppq,0,1),trackBytes(performance,mpqn)]);
}

// Synchronous musical tracks share a clock; only track 1 writes tempo.
export function encodeMidiTracks(parts) {
  if(!Array.isArray(parts)||parts.length<2||parts.length>0xffff)
    fail('INVALID_PERFORMANCE','Multitrack MIDI requires at least two tracks');
  const clock=parts[0].performance;
  const tracks=parts.map(({performance,name},i)=>{
    const mpqn=validatePerformance(performance);
    if(performance.ppq!==clock.ppq || performance.tempoBpm!==clock.tempoBpm)
      fail('INVALID_PERFORMANCE', 'MIDI tracks must share the same clock');
    return trackBytes(performance,i===0?mpqn:null,name);
  });
  return concat([midiHeader(clock.ppq,1,tracks.length),...tracks]);
}

export function encodeMidiDuet(lead,answer) {
  return encodeMidiTracks([{name:'Original',performance:lead},{name:'Answer',performance:answer}]);
}

// Preserve the original Node API (including its Buffer return type).
export function encodeMidi(performance) {
  return Buffer.from(encodeMidiBytes(performance));
}
