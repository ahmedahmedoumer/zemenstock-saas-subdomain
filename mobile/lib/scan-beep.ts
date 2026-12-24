import { Platform, Vibration } from "react-native";

/** Short rising beep via Web Audio (Expo web / browsers). */
function playWebBeep() {
  const global = globalThis as typeof globalThis & {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  };
  const Ctx = global.AudioContext ?? global.webkitAudioContext;
  if (!Ctx) return false;

  const ctx = new Ctx();
  const now = ctx.currentTime;
  const master = ctx.createGain();
  master.gain.setValueAtTime(0.0001, now);
  master.gain.exponentialRampToValueAtTime(0.28, now + 0.01);
  master.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
  master.connect(ctx.destination);

  const beep = (freq: number, start: number, duration: number) => {
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, now + start);
    osc.connect(master);
    osc.start(now + start);
    osc.stop(now + start + duration);
  };

  beep(880, 0, 0.07);
  beep(1175, 0.08, 0.1);

  void ctx.resume().catch(() => undefined);
  setTimeout(() => void ctx.close().catch(() => undefined), 400);
  return true;
}

async function playNativeBeep() {
  try {
    const { createAudioPlayer } = await import("expo-audio");
    const player = createAudioPlayer(require("../assets/sounds/scan-success.wav"));
    player.play();
    return true;
  } catch {
    return false;
  }
}

async function playHapticFallback() {
  try {
    const Haptics = await import("expo-haptics");
    await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  } catch {
    // ignore
  }
  if (Platform.OS !== "web") {
    Vibration.vibrate([0, 35, 45, 60]);
  }
}

/** Success feedback when a scanned barcode matches a product. */
export async function playScanSuccessBeep() {
  try {
    if (Platform.OS === "web") {
      if (playWebBeep()) return;
    } else if (await playNativeBeep()) {
      return;
    }
  } catch {
    // keep scanning even if audio fails
  }
  await playHapticFallback();
}
