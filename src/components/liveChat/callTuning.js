// Voice settings shared by both ends of a call (a copy lives in mobile/src/callTuning.js).
//
// Opus reads these from the SDP the *other* side sends, so each side writes them into
// the description it shares, never into its own local one:
//   - 24 kbps mono keeps speech clear while using a fraction of a video call's data
//   - in-band FEC rebuilds lost packets, the main cause of choppy audio on mobile data
//   - DTX sends almost nothing during silence
const OPUS_PARAMS = {
  stereo: "0",
  "sprop-stereo": "0",
  useinbandfec: "1",
  usedtx: "1",
  maxaveragebitrate: "24000",
};
export const MAX_AUDIO_BITRATE = 32000;

// Processing for the microphone: removes echo from the other side's voice, background
// noise, and evens out loud and quiet speakers.
export const VOICE_CONSTRAINTS = {
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
  channelCount: 1,
};

export function tuneOpus(sdp) {
  const rtpmap = sdp.match(/a=rtpmap:(\d+) opus\/48000[^\r\n]*/i);
  if (!rtpmap) return sdp;
  const pt = rtpmap[1];
  const fmtpPattern = new RegExp(`a=fmtp:${pt} ([^\\r\\n]*)`);
  const existing = sdp.match(fmtpPattern);
  const params = new Map(
    (existing ? existing[1].split(";") : [])
      .map((item) => item.trim())
      .filter(Boolean)
      .map((item) => {
        const index = item.indexOf("=");
        return index < 0 ? [item, ""] : [item.slice(0, index), item.slice(index + 1)];
      }),
  );
  Object.entries(OPUS_PARAMS).forEach(([key, value]) => params.set(key, value));
  const line = `a=fmtp:${pt} ${[...params].map(([key, value]) => (value === "" ? key : `${key}=${value}`)).join(";")}`;
  return existing ? sdp.replace(fmtpPattern, line) : sdp.replace(rtpmap[0], `${rtpmap[0]}\r\n${line}`);
}

// Caps the send rate and marks voice packets high priority on networks that honour it.
export async function tuneAudioSenders(pc) {
  await Promise.all(pc.getSenders().map(async (sender) => {
    if (sender.track?.kind !== "audio") return;
    try {
      const parameters = sender.getParameters();
      if (!parameters.encodings?.length) return;
      parameters.encodings.forEach((encoding) => {
        encoding.maxBitrate = MAX_AUDIO_BITRATE;
        encoding.priority = "high";
        encoding.networkPriority = "high";
      });
      await sender.setParameters(parameters);
    } catch {
      // Older WebRTC builds reject some fields; the SDP settings still apply.
    }
  }));
}
