import React, { useEffect, useMemo, useState } from "react";
import { createWorker } from "tesseract.js";
import { Capacitor } from "@capacitor/core";
import { Directory, Filesystem } from "@capacitor/filesystem";
import { Script, TextRecognition } from "@capacitor-mlkit/text-recognition";

const gt={
"d6a96a0f-df5b-48b2-9866-8b0395d30432":{name:["muzeum zabawek w karpaczu","muzeum zabawek karpacz"]},
"81155d68-c765-4213-ac7f-ea805802c854":{name:["hotel palac alexandrinum","hotel palac alexancrinum"]},
"5eaeb30e-dad8-4e1d-9184-4af27ff33a30":{name:["kajaki piaseczno jacek andrzejak"],address:["aleja brzoz 39"]},
"47d21345-cfb9-4621-80d0-381c013add75":{name:["hotel warszawa","otel warszawa"],address:["powstancow warszawy 9"]},
"c1c5d884-c14d-4dbd-8a1d-46cb2661c1c8":{name:["zamek ksiazecy w niemodlinie"]},
"4de6c28c-5dc1-4649-9227-feab7dc122c3":{name:["projekt riese","gory sowie"]},
"86d11501-ec01-400c-9c4f-456f43197175":{name:["kosciol sw dominika","kosciol swietego dominika"],address:["dominika 2"]},
"40d67797-bb1d-4a67-ba39-9e166174baa6":{name:["rollza","rollza pizza"],address:["cybernetyki 3a"]},
"cd22f451-f9bc-44db-a47e-b41acc421b32":{name:["marina diana"]},
"01cf8ba6-53d8-48bd-9a92-d0f86b9cecf2":{name:["villa brzozowy gaj"]},
"2aee474b-d20d-482f-90e0-f6f6c0c3ce81":{name:["alpaki warszawa dobre miejsce","farma alpak ursynow"]},
"99adba2a-3fe3-41e9-b8f0-870963eeb4e8":{name:["skit w odrynkach"]},
"020b1f27-b181-407c-9f2f-d4baee8f34ab":{name:["fit cake"],address:["powazkowska 40 u4"]},
"2a619bff-68ef-43e8-a8f5-750187baf70f":{name:["morskie oko"],address:["dolina rybiego potoku","34 500 zakopane"]},
"64a81353-7d86-40bf-8163-e6d227ce739c":{name:["czarny staw pod rysami","czarny staw under rysy"],address:["53rf 4f","34 500 zakopane"]},
"400cdd83-0084-4713-a90e-345b08c7115f":{name:["emigration museum gdynia","muzeum emigracji w gdyni"]},
"efef9df2-8c2d-4025-a4df-bfa2e3881659":{name:["aldi"],address:["zygmunta hubnera 1"]},
"e4db4afd-c9e1-47c2-b53f-ae741fe73407":{name:["rost kebab"],address:["powazkowska 40 11"]},
"0522abe7-9cec-4082-bc92-1d19d53bc916":{name:["lidl"],address:["ludwika rydygiera 6"]}
}

function normalize(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9а-яё]+/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function hit(text, targets) {
  const found = normalize(text);
  return Boolean(targets && targets.some((target) => {
    const expected = normalize(target);
    if (!expected) return false;
    if (found.includes(expected)) return true;
    const tokens = expected.split(" ").filter((token) => token.length > 1);
    const actualTokens = found.split(" ");
    return tokens.length > 0 && tokens.every((token) =>
      actualTokens.some((actual) => actual === token ||
        (token.length >= 6 && (actual.startsWith(token) || token.startsWith(actual)))),
    );
  }));
}

async function prepareImage(file) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1300 / bitmap.width);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext("2d");
  context.filter = "contrast(1.15) saturate(.35)";
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve, reject) => canvas.toBlob((blob) =>
    blob ? resolve(blob) : reject(new Error("Не удалось подготовить изображение")),
    "image/jpeg",
    0.88,
  ));
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Не удалось прочитать изображение"));
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.readAsDataURL(blob);
  });
}

function benchmarkId(filename) {
  return Object.keys(gt).find((id) => filename.includes(id));
}

export default function AndroidOcrLab() {
  const [files, setFiles] = useState([]);
  const [rows, setRows] = useState([]);
  const [status, setStatus] = useState("Выбери 19 исходных скриншотов.");
  const [progress, setProgress] = useState(0);
  const [busy, setBusy] = useState(false);
  const [init, setInit] = useState({ tesseract: null, mlkitFirst: null });
  const targets = useMemo(() => rows.filter((row) => row.gt), [rows]);
  const nameHits = (engine) => targets.filter((row) => hit(row[engine]?.text, row.gt.name)).length;
  const addressTargets = targets.filter((row) => row.gt.address);
  const addressHits = (engine) => addressTargets.filter((row) => hit(row[engine]?.text, row.gt.address)).length;
  const average = (engine) => {
    const values = targets.map((row) => row[engine]?.ms).filter(Number.isFinite);
    return values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) : 0;
  };

  const start = async (inputFiles = files) => {
    if (!Capacitor.isNativePlatform()) {
      setStatus("Эта проверка доступна только в Android-прототипе.");
      return;
    }
    if (!inputFiles.length) {
      setStatus("Сначала выбери скриншоты.");
      return;
    }
    setBusy(true);
    setRows([]);
    setProgress(0);
    setInit({ tesseract: null, mlkitFirst: null });
    let worker;
    try {
      setStatus("Запускаю Tesseract…");
      const initStart = performance.now();
      worker = await createWorker(["eng", "pol", "rus"]);
      setInit((previous) => ({ ...previous, tesseract: Math.round(performance.now() - initStart) }));
      const collectedRows = [];
      for (let index = 0; index < inputFiles.length; index += 1) {
        const file = inputFiles[index];
        const id = benchmarkId(file.name);
        const row = { file: file.name, gt: gt[id], errors: {} };
        try {
          const prepStart = performance.now();
          const prepared = await prepareImage(file);
          row.preprocessMs = Math.round(performance.now() - prepStart);

          const tessStart = performance.now();
          const tess = await worker.recognize(prepared, {}, { text: true, tsv: true });
          row.tesseract = { text: String(tess.data?.text || "").trim(), ms: Math.round(performance.now() - tessStart) };

          let tempPath = "follow-scope-ocr-" + index + ".jpg";
          try {
            const writeStart = performance.now();
            const saved = await Filesystem.writeFile({
              path: tempPath,
              directory: Directory.Cache,
              data: await blobToBase64(prepared),
            });
            const mlkit = await TextRecognition.processImage({ path: saved.uri, script: Script.Latin });
            row.mlkit = {
              text: String(mlkit.text || "").trim(),
              ms: Math.round(performance.now() - writeStart),
            };
            if (index === 0) setInit((previous) => ({ ...previous, mlkitFirst: row.mlkit.ms }));
          } catch (error) {
            row.errors.mlkit = error?.message || String(error);
          } finally {
            await Filesystem.deleteFile({ path: tempPath, directory: Directory.Cache }).catch(() => {});
          }
        } catch (error) {
          row.errors.image = error?.message || String(error);
        }
        collectedRows.push(row);
        setRows((previous) => [...previous, row]);
        setProgress(index + 1);
        setStatus("Обработано " + (index + 1) + " из " + inputFiles.length + ".");
      }
      const summary = Object.fromEntries(["tesseract", "mlkit"].map((engine) => [engine, { names: collectedRows.filter((row) => row.gt && hit(row[engine]?.text, row.gt.name)).length, addresses: collectedRows.filter((row) => row.gt?.address && hit(row[engine]?.text, row.gt.address)).length, avgMs: Math.round(collectedRows.reduce((sum, row) => sum + (row[engine]?.ms || 0), 0) / Math.max(1, collectedRows.filter((row) => row[engine]?.ms).length)) }]));
      console.log("OCR_BENCHMARK_SUMMARY=" + JSON.stringify(summary));
      collectedRows.forEach((row) => console.log("OCR_BENCHMARK_ROW=" + JSON.stringify({ file: row.file, expectedName: row.gt?.name?.[0], expectedAddress: row.gt?.address || [], tesseract: row.tesseract, mlkit: row.mlkit, errors: row.errors })));
      setStatus("Готово: " + inputFiles.length + " изображений. Карта не проверялась.");
    } catch (error) {
      setStatus("Ошибка запуска OCR: " + (error?.message || String(error)));
    } finally {
      await worker?.terminate().catch(() => {});
      setBusy(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const bundled = await Promise.all(Object.keys(gt).map(async (id) => {
        const filename = "codex-clipboard-" + id + ".png";
        const response = await fetch("./benchmark-images/" + filename);
        if (!response.ok) throw new Error("Не найден файл теста: " + filename);
        return new File([await response.blob()], filename, { type: "image/png" });
      }));
      if (!cancelled) {
        setFiles(bundled);
        await start(bundled);
      }
    })().catch((error) => {
      if (!cancelled) setStatus("Автотест не запустился: " + (error?.message || String(error)));
    });
    return () => { cancelled = true; };
  }, []);

  return (
    <main style={{ maxWidth: 1050, margin: "0 auto", padding: 18, fontFamily: "system-ui,sans-serif", color: "#182033" }}>
      <h1>FollowScope — Android OCR-тест</h1>
      <p style={{ background: "#eef2f8", borderRadius: 10, padding: 12 }}>
        Изолированный тест: Tesseract из текущего приложения против ML Kit Latin на Android.
        Обработка OCR выполняется на телефоне. Результат поиска на карте здесь не измеряется.
      </p>
      <label style={{ display: "block", margin: "12px 0" }}>
        Выбрать скриншоты:
        <input type="file" accept="image/*" multiple onChange={(event) => setFiles(Array.from(event.target.files || []))} />
      </label>
      <button disabled={busy || !files.length} onClick={start} style={{ padding: "10px 16px" }}>
        {busy ? "Распознаю…" : "Сравнить OCR"}
      </button>
      <p role="status">{status} {progress ? "(" + progress + "/" + files.length + ")" : ""}</p>
      {rows.length > 0 && (
        <>
          <h2>Только распознавание текста</h2>
          <p>
            Названия: Tesseract {nameHits("tesseract")}/{targets.length} · ML Kit {nameHits("mlkit")}/{targets.length}
            {" | Адреса: Tesseract " + addressHits("tesseract") + "/" + addressTargets.length}
            {" · ML Kit " + addressHits("mlkit") + "/" + addressTargets.length}
          </p>
          <p>
            Среднее на изображение: Tesseract {average("tesseract")} мс · ML Kit (с записью файла) {average("mlkit")} мс.
            {" Время запуска Tesseract: " + (init.tesseract ?? "…") + " мс."}
            {" Первый вызов ML Kit: " + (init.mlkitFirst ?? "…") + " мс."}
          </p>
          <div style={{ overflowX: "auto" }}>
            <table style={{ borderCollapse: "collapse", width: "100%" }}>
              <thead><tr>
                <th style={{ textAlign: "left", borderBottom: "1px solid #ccd1dc", padding: 8 }}>Скриншот / эталон</th>
                <th style={{ textAlign: "left", borderBottom: "1px solid #ccd1dc", padding: 8 }}>Tesseract</th>
                <th style={{ textAlign: "left", borderBottom: "1px solid #ccd1dc", padding: 8 }}>ML Kit Latin</th>
              </tr></thead>
              <tbody>{rows.map((row) => (
                <tr key={row.file}>
                  <td style={{ borderBottom: "1px solid #ccd1dc", padding: 8 }}>
                    {row.file}<br />{row.gt?.name?.[0] || "Нет эталона"}
                  </td>
                  {[row.tesseract, row.mlkit].map((engine, index) => (
                    <td key={index} style={{ borderBottom: "1px solid #ccd1dc", padding: 8, verticalAlign: "top" }}>
                      <b>{engine ? (hit(engine.text, row.gt?.name) ? "Название ✓" : "Название ✗") : "—"}</b>
                      {" / "}<b>{engine && row.gt?.address ? (hit(engine.text, row.gt.address) ? "Адрес ✓" : "Адрес ✗") : row.gt?.address ? "Адрес ✗" : "Адрес не проверяется"}</b>
                      <small style={{ display: "block" }}>{engine ? engine.ms + " мс" : row.errors.mlkit || row.errors.image || ""}</small>
                      <pre style={{ whiteSpace: "pre-wrap", maxWidth: 330, maxHeight: 140, overflow: "auto", fontSize: 11 }}>{engine?.text || row.errors.mlkit || "—"}</pre>
                    </td>
                  ))}
                </tr>
              ))}</tbody>
            </table>
          </div>
        </>
      )}
    </main>
  );
}
