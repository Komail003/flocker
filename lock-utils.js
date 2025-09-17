const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
function deriveKey(password, saltHex) {
  const salt = Buffer.from(saltHex, "hex");
  return crypto.scryptSync(password, salt, 32);
}
async function walkFolder(folder, visitor) {
  const entries = await fs.promises.readdir(folder, { withFileTypes: true });
  for (const ent of entries) {
    const full = path.join(folder, ent.name);
    if (ent.isDirectory()) {
      if (ent.name === "node_modules") continue;
      await walkFolder(full, visitor);
    } else {
      await visitor(full);
    }
  }
}
function encryptFile(filePath, key) {
  return new Promise((resolve, reject) => {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
    const input = fs.createReadStream(filePath);
    const outPath = filePath + ".flock";
    const output = fs.createWriteStream(outPath);
    // write IV first
    output.write(iv);
    input.pipe(cipher).pipe(output);
    output.on("finish", async () => {
      try {
        const tag = cipher.getAuthTag();
        fs.appendFileSync(outPath, tag);
        await fs.promises.unlink(filePath); // remove original
        resolve();
      } catch (e) {
        reject(e);
      }
    });
    output.on("error", reject);
    input.on("error", reject);
  });
}
async function decryptToTemp(encPath, key) {
  const stat = await fs.promises.stat(encPath);
  if (stat.size < 12 + 16)
    throw new Error("Invalid encrypted file: " + encPath);
  // read IV and tag
  const fd = await fs.promises.open(encPath, "r");
  const ivBuf = Buffer.alloc(12);
  await fd.read(ivBuf, 0, 12, 0);
  const tagBuf = Buffer.alloc(16);
  7;
  const tagPos = stat.size - 16;
  await fd.read(tagBuf, 0, 16, tagPos);
  await fd.close();
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, ivBuf);
  decipher.setAuthTag(tagBuf);
  const tmpPath = encPath.replace(/\.flock$/, ".tmp");
  await new Promise((resolve, reject) => {
    const inStream = fs.createReadStream(encPath, {
      start: 12,
      end: tagPos - 1,
    });
    const outStream = fs.createWriteStream(tmpPath);
    inStream.pipe(decipher).pipe(outStream);
    outStream.on("finish", resolve);
    outStream.on("error", reject);
    inStream.on("error", reject);
  });
  return tmpPath;
}
async function lockFolder(folderPath, password) {
  const metaPath = path.join(folderPath, ".flocker_meta.json");
  if (fs.existsSync(metaPath))
    throw new Error("Folder already appears to be locked.");
  const salt = crypto.randomBytes(16).toString("hex");
  const key = deriveKey(password, salt);
  // gather file list
  const files = [];
  await walkFolder(folderPath, async (file) => {
    if (file === metaPath) return;
    if (file.endsWith(".flock")) return;
    files.push(file);
  });
  // encrypt sequentially (safer for memory and disk)
  for (const f of files) {
    await encryptFile(f, key);
  }
  // write meta (salt only)
  await fs.promises.writeFile(metaPath, JSON.stringify({ salt }));
}
async function unlockFolder(folderPath, password) {
  const metaPath = path.join(folderPath, ".flocker_meta.json");
  8;
  if (!fs.existsSync(metaPath))
    throw new Error("Folder does not appear to belocked (missing meta).");
  const meta = JSON.parse(await fs.promises.readFile(metaPath, "utf8"));
  if (!meta.salt) throw new Error("Missing salt in meta file");
  const key = deriveKey(password, meta.salt);
  // collect encrypted files
  const encFiles = [];
  await walkFolder(folderPath, async (file) => {
    if (file === metaPath) return;
    if (file.endsWith(".flock")) encFiles.push(file);
  });
  // decrypt to temp files first (so password validation happens before replacing originals)
  const tmpPairs = [];
  try {
    for (const enc of encFiles) {
      const tmp = await decryptToTemp(enc, key); // will throw if auth fails
      tmpPairs.push({ enc, tmp });
    }
  } catch (err) {
    // cleanup any temp files created
    for (const p of tmpPairs) {
      try {
        await fs.promises.unlink(p.tmp);
      } catch (e) {}
    }
    throw new Error(
      "Decryption failed (wrong password or corrupted file): " + err.message
    );
  }
  // All decrypted successfully. Move temps to originals and remove enc files
  for (const { enc, tmp } of tmpPairs) {
    const orig = enc.replace(/\.flock$/, "");
    await fs.promises.rename(tmp, orig);
    await fs.promises.unlink(enc);
  }
  // remove meta file
  await fs.promises.unlink(metaPath);
}
module.exports = { lockFolder, unlockFolder };
