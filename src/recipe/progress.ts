import { deviceRegistry, deviceToProgram, type Device } from "../compiler/device";
import { blockingErrors, checkProgram } from "../compiler/typeChecker";
import { wiringStatus } from "../compiler/wiring";

// Las tres pantallas de un dispositivo, en el orden en que el agricultor las recorre.
export type DeviceStep = "SETUP" | "CONNECT" | "RULES";

// Qué tan avanzado va un dispositivo, para decírselo al agricultor con pasos
// numerados (barra lateral) y con una etiqueta en su tarjeta (lista).
export interface DeviceProgress {
  setup: boolean; // cultivo, al menos un sensor y al menos un equipo
  connect: boolean; // "Cómo conectar" completo (con algo que conectar)
  rules: boolean; // al menos una regla y ninguna con error
  ready: boolean; // los tres: ya se puede subir a la placa
  next: DeviceStep; // la primera pantalla con algo pendiente
}

export function deviceProgress(device: Device): DeviceProgress {
  const setup = device.crop.trim() !== "" && device.sensors.length > 0 && device.actuators.length > 0;
  const wiring = wiringStatus(device);
  const connect = wiring.steps.length > 0 && wiring.complete;
  let rules = false;
  if (device.rules.length > 0) {
    try {
      rules = blockingErrors(checkProgram(deviceToProgram(device), deviceRegistry(device))).length === 0;
    } catch {
      rules = false;
    }
  }
  const next: DeviceStep = !setup ? "SETUP" : !connect ? "CONNECT" : "RULES";
  return { setup, connect, rules, ready: setup && connect && rules, next };
}

// Lo que falta, en palabras del agricultor (etiqueta de la tarjeta en la lista).
export function progressLabel(p: DeviceProgress): string {
  if (p.ready) return "Listo para subir";
  if (!p.setup) return "Faltan sensores y equipos";
  if (!p.connect) return "Falta conectar";
  return "Faltan reglas";
}
