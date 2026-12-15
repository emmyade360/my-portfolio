import InCallManager from "react-native-incall-manager";

// Speaker routing, the in-app ringtone and the proximity sensor come from
// react-native-incall-manager. It is an older native module, so every call is
// guarded: if it misbehaves, the call itself still connects.
const guard = (action) => (...args) => {
  try {
    return action(...args);
  } catch (error) {
    console.warn("In-call audio:", error?.message);
    return undefined;
  }
};

export const callAudio = {
  start: guard(() => {
    InCallManager.start({ media: "audio" });
    InCallManager.setKeepScreenOn(true);
  }),
  stop: guard(() => InCallManager.stop()),
  setSpeaker: guard((on) => InCallManager.setForceSpeakerphoneOn(on)),
  startRinging: guard(() => InCallManager.startRingtone("_DEFAULT_", [0, 800, 400], "", 45)),
  stopRinging: guard(() => InCallManager.stopRingtone()),
};
