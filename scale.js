/**
 * USB digital scale integration via Web Serial API with manual / simulated fallback.
 * Parses standard ASCII weight streams (e.g. "ST,GS,+00452.0g", "1.25 kg", "450g")
 * to back-calculate real packaging weight = totalScaleGrams - goodsNetGrams.
 */

export function parseScaleReading(line) {
  if (typeof line !== "string") return null;
  const match = line.match(/([+-]?\d+(?:\.\d+)?)\s*(kg|g)\b/i);
  if (!match) return null;
  const value = parseFloat(match[1]);
  if (!Number.isFinite(value) || value < 0) return null;
  const unit = match[2].toLowerCase();
  return Math.round(unit === "kg" ? value * 1000 : value);
}

export function initScale(onReading) {
  let port = null;
  let reader = null;
  let reading = false;
  let manualGrams = null;

  const supported = typeof navigator !== "undefined" && "serial" in navigator;

  async function connect() {
    if (!supported) {
      throw new Error("此瀏覽器不支援 Web Serial API，請使用 Chrome/Edge 或手動輸入秤重。");
    }
    port = await navigator.serial.requestPort();
    await port.open({ baudRate: 9600 });
    reading = true;
    const decoder = new TextDecoderStream();
    port.readable.pipeTo(decoder.writable).catch(() => {});
    reader = decoder.readable.getReader();
    let buffer = "";
    (async () => {
      try {
        while (reading) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += value;
          const lines = buffer.split(/\r?\n/);
          buffer = lines.pop() || "";
          for (const line of lines) {
            const grams = parseScaleReading(line);
            if (grams != null) {
              manualGrams = grams;
              onReading(grams, "usb");
            }
          }
        }
      } catch {
        // Ignore disconnect errors during shutdown
      }
    })();
    return true;
  }

  async function disconnect() {
    reading = false;
    try {
      await reader?.cancel();
    } catch {}
    try {
      await port?.close();
    } catch {}
    reader = null;
    port = null;
  }

  function setManual(grams) {
    const val = Number(grams);
    if (!Number.isFinite(val) || val < 0) {
      manualGrams = null;
      onReading(null, "manual");
      return;
    }
    manualGrams = Math.round(val);
    onReading(manualGrams, "manual");
  }

  return {
    supported,
    connect,
    disconnect,
    setManual,
    get grams() {
      return manualGrams;
    },
    get connected() {
      return !!port;
    },
  };
}
