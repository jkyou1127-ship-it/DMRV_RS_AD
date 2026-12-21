'use strict';

/**
 * 결과 화면 캡처 + OCR.
 * 캡처 이미지는 인식에만 쓰고 바로 지운다 (임시 파일은 finally 에서 삭제).
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { desktopCapturer, screen } = require('electron');

let workerPromise = null;

/** 번들된 한국어/영어 학습 데이터를 한 폴더에 모은다 (tesseract.js 는 langPath 하나만 받음) */
function prepareLangDir(baseDir) {
  const dir = path.join(baseDir, 'tessdata');
  fs.mkdirSync(dir, { recursive: true });
  for (const lang of ['kor', 'eng']) {
    const dest = path.join(dir, `${lang}.traineddata.gz`);
    if (fs.existsSync(dest)) continue;
    const pkg = path.dirname(require.resolve(`@tesseract.js-data/${lang}/package.json`));
    fs.copyFileSync(path.join(pkg, '4.0.0_best_int', `${lang}.traineddata.gz`), dest);
  }
  return dir;
}

function getWorker(baseDir) {
  if (!workerPromise) {
    const { createWorker } = require('tesseract.js');
    const langPath = prepareLangDir(baseDir);
    workerPromise = createWorker(['kor', 'eng'], 1, { langPath, cachePath: langPath, gzip: true }).catch((e) => {
      workerPromise = null;
      throw e;
    });
  }
  return workerPromise;
}

/** 마우스가 있는 화면(=게임 화면)을 원본 해상도로 캡처 */
async function captureDisplay() {
  const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const sf = display.scaleFactor || 1;
  const size = { width: Math.round(display.size.width * sf), height: Math.round(display.size.height * sf) };
  const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: size });
  const src = sources.find((s) => s.display_id === String(display.id)) || sources[0];
  if (!src || src.thumbnail.isEmpty()) throw new Error('화면을 캡처하지 못했습니다');
  return src.thumbnail;
}

/**
 * 캡처 → 임시 파일 → OCR → 임시 파일 삭제
 * @param {string} baseDir 학습 데이터를 둘 폴더 (userData)
 * @param {{image?: Electron.NativeImage, onCaptured?: Function}} [opts] image: 테스트용 이미지, onCaptured: 캡처 직후 호출
 * @returns {Promise<string>} 인식된 텍스트
 */
async function captureAndRecognize(baseDir, { image, onCaptured } = {}) {
  const img = image || (await captureDisplay());
  if (onCaptured) onCaptured();
  // 너무 크면 OCR 이 느려진다: 가로 1920 으로 맞춤
  const { width } = img.getSize();
  const scaled = width > 1920 ? img.resize({ width: 1920, quality: 'best' }) : img;
  const file = path.join(os.tmpdir(), `advicemax-capture-${process.pid}-${Date.now()}.png`);
  try {
    fs.writeFileSync(file, scaled.toPNG());
    const worker = await getWorker(baseDir);
    const { data } = await worker.recognize(file);
    return data.text || '';
  } finally {
    fs.rmSync(file, { force: true });
  }
}

async function shutdown() {
  if (!workerPromise) return;
  try {
    (await workerPromise).terminate();
  } catch {
    /* 무시 */
  }
  workerPromise = null;
}

module.exports = { captureAndRecognize, shutdown };
