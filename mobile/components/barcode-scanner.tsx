import { BarcodeType, CameraView, useCameraPermissions } from "expo-camera";
import { SymbolView } from "expo-symbols";
import { useEffect, useRef, useState } from "react";
import { Linking, Modal, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { tr } from "@/lib/i18n-text";
import { playScanSuccessBeep } from "@/lib/scan-beep";

const allTypes: BarcodeType[] = ["code128", "ean13", "ean8", "upc_a", "upc_e", "code39", "code93", "itf14", "codabar", "qr"];

export type ScanFeedback = { ok: boolean; text: string };

export function BarcodeScanner({
  visible,
  title = "Scan products",
  formats = "code128",
  onScan,
  onClose,
}: {
  visible: boolean;
  title?: string;
  formats?: "code128" | "all";
  onScan: (code: string) => ScanFeedback;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const [permission, requestPermission] = useCameraPermissions();
  const [anyFormat, setAnyFormat] = useState(formats === "all");
  const [torch, setTorch] = useState(false);
  const [feedback, setFeedback] = useState<ScanFeedback | null>(null);
  const [count, setCount] = useState(0);
  const last = useRef({ code: "", at: 0 });

  useEffect(() => {
    if (visible) setAnyFormat(formats === "all");
  }, [formats, visible]);

  function handle(code: string) {
    const now = Date.now();
    if (now - last.current.at < 1200 || (code === last.current.code && now - last.current.at < 2500)) return;
    last.current = { code, at: now };
    const result = onScan(code.trim());
    setFeedback(result);
    if (result.ok) {
      setCount((value) => value + 1);
      void playScanSuccessBeep();
    }
  }

  function close() {
    setTorch(false);
    setFeedback(null);
    setCount(0);
    onClose();
  }

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={close}>
      <View className="flex-1 bg-black">
        {permission?.granted ? (
          <CameraView
            style={{ flex: 1 }}
            facing="back"
            enableTorch={torch}
            barcodeScannerSettings={{ barcodeTypes: anyFormat ? allTypes : ["code128"] }}
            onBarcodeScanned={visible ? (result) => handle(result.data) : undefined}
          />
        ) : (
          <View className="flex-1 items-center justify-center gap-4 px-8">
            <SymbolView name={{ ios: "camera", android: "photo_camera", web: "photo_camera" }} tintColor="#ffffff" size={40} />
            <Text className="text-center text-lg font-bold text-white">{tr("Camera access is needed to scan barcodes")}</Text>
            <Pressable
              onPress={() => void (permission?.canAskAgain === false ? Linking.openSettings() : requestPermission())}
              className="rounded-full bg-brand px-6 py-3"
            >
              <Text className="text-base font-bold text-white">{permission?.canAskAgain === false ? tr("Open settings to allow") : tr("Allow camera")}</Text>
            </Pressable>
          </View>
        )}

        <View pointerEvents="box-none" className="absolute inset-0">
          <View style={{ paddingTop: insets.top + 8 }} className="flex-row items-center justify-between bg-black/50 px-4 pb-3">
            <IconButton label={tr("Close scanner")} ios="xmark" android="close" onPress={close} />
            <View className="items-center">
              <Text className="text-base font-bold text-white">{title}</Text>
              <Text className="text-xs text-white/70">{count ? tr("{count} scanned", { count }) : anyFormat ? tr("QR and barcodes") : tr("Code 128")}</Text>
            </View>
            <IconButton
              label={torch ? tr("Turn off flashlight") : tr("Turn on flashlight")}
              ios={torch ? "flashlight.on.fill" : "flashlight.off.fill"}
              android={torch ? "flashlight_on" : "flashlight_off"}
              onPress={() => setTorch((value) => !value)}
            />
          </View>

          {permission?.granted ? (
            <View pointerEvents="none" className="flex-1 items-center justify-center">
              <View className="h-40 w-[80%] rounded-3xl border-2 border-white/90" />
              <Text className="mt-4 text-sm font-semibold text-white">{anyFormat ? tr("Line the QR code or barcode up inside the frame") : tr("Line the barcode up inside the frame")}</Text>
            </View>
          ) : (
            <View className="flex-1" />
          )}

          <View style={{ paddingBottom: insets.bottom + 16 }} className="gap-3 bg-black/50 px-4 pt-4">
            {feedback ? (
              <View className={`rounded-2xl px-4 py-3 ${feedback.ok ? "bg-good" : "bg-bad"}`}>
                <Text className="text-sm font-bold text-white">{feedback.text}</Text>
              </View>
            ) : null}
            <View className="flex-row self-center rounded-full bg-white/15 p-1">
              <Chip label={tr("Code 128")} selected={!anyFormat} onPress={() => setAnyFormat(false)} />
              <Chip label={tr("All formats")} selected={anyFormat} onPress={() => setAnyFormat(true)} />
            </View>
            <Pressable onPress={close} className="items-center rounded-2xl bg-brand py-3.5">
              <Text className="text-base font-bold text-white">{tr("Done")}</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

function IconButton({ label, ios, android, onPress }: { label: string; ios: string; android: string; onPress: () => void }) {
  return (
    <Pressable accessibilityLabel={label} onPress={onPress} className="h-11 w-11 items-center justify-center rounded-full bg-white/15">
      <SymbolView name={{ ios: ios as "xmark", android: android as "close", web: android as "close" }} tintColor="#ffffff" size={20} />
    </Pressable>
  );
}

function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} className={`rounded-full px-4 py-2 ${selected ? "bg-card" : ""}`}>
      <Text className={`text-sm font-bold ${selected ? "text-ink" : "text-white"}`}>{label}</Text>
    </Pressable>
  );
}
