import { SymbolView } from "expo-symbols";
import { useMemo, useRef, useState } from "react";
import { ActivityIndicator, Platform, Text, View } from "react-native";
import Svg, { Rect, Text as SvgText } from "react-native-svg";
import { PressableScale } from "@/components/motion";
import { shadow } from "@/components/ui";
import { encode128 } from "@/lib/code128";
import { tr } from "@/lib/i18n-text";
import { savePng } from "@/lib/table-file";

const barHeight = 92;
const labelHeight = 26;
const padding = 10;
const pictureHeight = padding + barHeight + labelHeight + padding;
/** Each module is this many whole pixels wide in the saved picture, so bars stay sharp when printed. */
const exportModule = 4;

/** The product code as a Code 128 barcode. Tap it to save it as a picture. */
export function ProductBarcode({ code, name }: { code: string; name: string }) {
  const [space, setSpace] = useState(0);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const picture = useRef<Svg>(null);
  const encoded = useMemo(() => encode128(code.trim()), [code]);
  const moduleWidth = encoded && space ? fitModule(space / encoded.modules) : 0;
  const width = encoded ? Math.round(encoded.modules * moduleWidth) : 0;
  const exportScale = moduleWidth ? exportModule / moduleWidth : 1;
  const exportWidth = encoded ? encoded.modules * exportModule : 0;
  const exportHeight = Math.ceil(pictureHeight * exportScale);
  const fileName = `${slug(name) || "product"}-${slug(code) || "barcode"}.png`;

  async function download() {
    if (!encoded || !width || saving) return;
    setSaving(true);
    setNotice(null);
    try {
      const base64 = Platform.OS === "web" ? drawInBrowser() : await capture();
      const saved = await savePng(fileName, base64);
      if (saved) setNotice({ ok: true, text: saved });
    } catch (error) {
      setNotice({ ok: false, text: error instanceof Error ? error.message : tr("Could not save the barcode.") });
    } finally {
      setSaving(false);
    }
  }

  function capture() {
    return new Promise<string>((resolve, reject) => {
      const svg = picture.current;
      if (!svg) {
        reject(new Error("The barcode is not ready yet."));
        return;
      }
      const timer = setTimeout(() => reject(new Error("Could not draw the barcode picture.")), 8000);
      svg.toDataURL(
        (data) => {
          clearTimeout(timer);
          if (data) resolve(data);
          else reject(new Error("Could not draw the barcode picture."));
        },
        { width: exportWidth, height: exportHeight },
      );
    });
  }

  function drawInBrowser() {
    if (!encoded) throw new Error("The barcode is not ready yet.");
    const canvas = document.createElement("canvas");
    canvas.width = exportWidth;
    canvas.height = exportHeight;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("This browser cannot draw the barcode picture.");
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, exportWidth, exportHeight);
    context.scale(exportScale, exportScale);
    context.fillStyle = "#000000";
    for (const bar of encoded.bars) context.fillRect(bar.x * moduleWidth, padding, bar.width * moduleWidth, barHeight);
    context.font = "600 15px monospace";
    context.textAlign = "center";
    context.fillText(code.trim(), width / 2, padding + barHeight + 19);
    return canvas.toDataURL("image/png");
  }

  return (
    <View style={shadow} className="rounded-3xl bg-card p-4">
      <View className="flex-row items-center justify-between">
        <Text className="text-lg font-bold text-ink">{tr("Barcode")}</Text>
        <View className="rounded-full bg-brand/10 px-2.5 py-1">
          <Text className="text-xs font-semibold text-brand">{tr("Code 128")}</Text>
        </View>
      </View>
      {encoded ? (
        <>
          <PressableScale
            accessibilityLabel={tr("Download barcode as an image")}
            onPress={() => void download()}
            disabled={saving}
            scaleTo={0.98}
            style={{ marginTop: 12 }}
            className="items-center rounded-2xl border border-line bg-card py-2"
          >
            <View onLayout={(event) => setSpace(event.nativeEvent.layout.width)} style={{ minHeight: pictureHeight }} className="w-full items-center px-2">
              {width ? (
                <Svg ref={picture} width={width} height={pictureHeight} viewBox={`0 0 ${width} ${pictureHeight}`}>
                  <Rect x={0} y={0} width={width} height={pictureHeight} fill="#ffffff" />
                  {encoded.bars.map((bar) => (
                    <Rect key={bar.x} x={bar.x * moduleWidth} y={padding} width={bar.width * moduleWidth} height={barHeight} fill="#000000" />
                  ))}
                  <SvgText x={width / 2} y={padding + barHeight + 19} fontSize={15} fontWeight="600" fill="#000000" textAnchor="middle">
                    {code.trim()}
                  </SvgText>
                </Svg>
              ) : null}
            </View>
          </PressableScale>
          <PressableScale
            accessibilityLabel={tr("Download barcode image")}
            onPress={() => void download()}
            disabled={saving}
            style={{ marginTop: 12 }}
            className="flex-row items-center justify-center gap-2 rounded-xl bg-brand px-4 py-3"
          >
            {saving ? (
              <ActivityIndicator color="#ffffff" size="small" />
            ) : (
              <SymbolView name={{ ios: "square.and.arrow.down", android: "download", web: "download" }} tintColor="#ffffff" size={18} />
            )}
            <Text className="text-base font-semibold text-white">{saving ? tr("Saving…") : tr("Download as image")}</Text>
          </PressableScale>
          {notice ? (
            <Text className={`mt-2 text-center text-[13px] ${notice.ok ? "text-good" : "text-bad"}`}>{notice.text}</Text>
          ) : (
            <Text className="mt-2 text-center text-[13px] text-muted">{tr("Tap the barcode or the button to save it as a picture.")}</Text>
          )}
        </>
      ) : (
        <Text className="mt-3 text-sm text-muted">
          {code.trim()
            ? tr("This product code has characters or a length that Code 128 cannot draw. Use up to 48 plain letters, numbers, and symbols.")
            : tr("Give this product a code to get its barcode.")}
        </Text>
      )}
    </View>
  );
}

/** The widest module that fits, in quarter points down to one point; below that it just fits. */
function fitModule(available: number) {
  if (available >= 1) return Math.min(3, Math.floor(available * 4) / 4);
  return Math.floor(available * 100) / 100;
}

function slug(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);
}
