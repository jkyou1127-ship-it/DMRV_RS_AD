'use strict';

const fs = require('fs');
const path = require('path');

/** userData/data/{name}.json 에 저장하는 단순 저장소 */
function createFileStorage(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const file = (name) => path.join(dir, `${name.replace(/[^a-z0-9_-]/gi, '')}.json`);
  return {
    read(name) {
      try {
        return JSON.parse(fs.readFileSync(file(name), 'utf8'));
      } catch {
        return null;
      }
    },
    write(name, data) {
      const target = file(name);
      const tmp = `${target}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(data));
      fs.renameSync(tmp, target);
    },
  };
}

/**
 * V-Archive 토큰 저장. 가능하면 OS 암호화(safeStorage)를 쓴다.
 */
function createSecretStore(dir, safeStorage) {
  const target = path.join(dir, 'secret.bin');
  const canEncrypt = () => {
    try {
      return safeStorage && safeStorage.isEncryptionAvailable();
    } catch {
      return false;
    }
  };
  return {
    get() {
      try {
        const buf = fs.readFileSync(target);
        if (buf[0] === 0x01) return safeStorage.decryptString(buf.subarray(1));
        return buf.subarray(1).toString('utf8');
      } catch {
        return '';
      }
    },
    set(token) {
      if (!token) {
        fs.rmSync(target, { force: true });
        return;
      }
      const enc = canEncrypt();
      const body = enc ? safeStorage.encryptString(token) : Buffer.from(token, 'utf8');
      fs.writeFileSync(target, Buffer.concat([Buffer.from([enc ? 0x01 : 0x00]), body]), { mode: 0o600 });
    },
    encrypted: canEncrypt,
  };
}

module.exports = { createFileStorage, createSecretStore };
