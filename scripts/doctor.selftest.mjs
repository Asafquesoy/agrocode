// Pruebas del doctor: node --test scripts/doctor.selftest.mjs
// (no se llama *.test.mjs para que vitest no lo recoja como suyo)
import assert from "node:assert/strict";
import net from "node:net";
import { test } from "node:test";
import { isMsvcHost, isNodeSupported, outdatedPackages, probePort } from "./doctor.mjs";

test("versiones de Node aceptadas", () => {
  for (const version of ["v22.12.0", "22.13.1", "24.14.0", "26.13.1"]) {
    assert.equal(isNodeSupported(version), true, version);
  }
  for (const version of ["18.20.0", "20.19.0", "v22.11.9", "", "no es version"]) {
    assert.equal(isNodeSupported(version), false, version);
  }
});

test("Rust debe ser MSVC", () => {
  assert.equal(isMsvcHost("rustc 1.95.0\nhost: x86_64-pc-windows-msvc\n"), true);
  assert.equal(isMsvcHost("rustc 1.95.0\r\nhost: x86_64-pc-windows-msvc\r\n"), true);
  assert.equal(isMsvcHost("rustc 1.95.0\nhost: x86_64-pc-windows-gnu\n"), false);
});

const lock = {
  packages: {
    "": { name: "agrocode-app" },
    "node_modules/vite": { version: "8.2.2" },
    "node_modules/otra-plataforma": { version: "1.0.0", optional: true },
  },
};
const installedOk = { packages: { "node_modules/vite": { version: "8.2.2" } } };
const all = () => true;

test("dependencias al día; un opcional ausente no cuenta", () => {
  assert.deepEqual(outdatedPackages(lock, installedOk, all), []);
});

test("paquete ausente o con otra versión", () => {
  assert.deepEqual(outdatedPackages(lock, { packages: {} }, all), ["vite"]);
  const old = { packages: { "node_modules/vite": { version: "7.0.0" } } };
  assert.deepEqual(outdatedPackages(lock, old, all), ["vite"]);
});

test("carpeta borrada aunque el registro diga que está", () => {
  assert.deepEqual(outdatedPackages(lock, installedOk, () => false), ["vite"]);
});

test("opcional instalado con otra versión sí cuenta", () => {
  const old = { packages: { ...installedOk.packages, "node_modules/otra-plataforma": { version: "0.9.0" } } };
  assert.deepEqual(outdatedPackages(lock, old, all), ["otra-plataforma"]);
});

for (const host of ["127.0.0.1", "::1", "0.0.0.0"]) {
  test(`puerto ocupado en ${host}`, async () => {
    const server = net.createServer();
    await new Promise((resolve) => server.listen(0, host, resolve));
    const { port } = server.address();
    assert.equal(await probePort(port), "busy");
    await new Promise((resolve) => server.close(resolve));
    assert.equal(await probePort(port), "free");
  });
}
