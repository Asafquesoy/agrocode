// Sistema de tipos del lenguaje, según Actividad 5:
// "Reglas de tipos de datos en el código del proyecto".
//
// Tipos fundamentales del lenguaje.
export type DataType =
  | "ENTERO"
  | "DECIMAL"
  | "BOOLEANO"
  | "SENSOR"
  | "ACTUADOR"
  | "ACCION_ESTADO"
  | "ACCION_TIEMPO";

export type RelationalOperator = "<" | ">" | "=" | "<=" | ">=";
export type LogicalOperator = "Y" | "O";

// --- Tipos de aparato ---
//
// Esto NO es el catálogo de lo que tiene el agricultor: sus sensores y equipos
// concretos los registra él (ver device.ts). Aquí solo viven las *clases* de
// aparato que el sistema sabe leer o accionar, y de ellas salen el modo de
// lectura, la unidad y el rango. El pin nunca viene de aquí: lo asigna pins.ts.

export type SensorKindId = "SOIL_MOISTURE" | "RAIN" | "TEMPERATURE" | "AIR_HUMIDITY";
export type ActuatorKindId = "PUMP" | "VALVE" | "ALARM" | "OTHER";

export interface SensorKind {
  id: SensorKindId;
  label: string;
  unit: string;
  min: number;
  max: number;
  mode: "ANALOG" | "I2C";
}

export interface ActuatorKind {
  id: ActuatorKindId;
  label: string;
}

export const SENSOR_KINDS: SensorKind[] = [
  { id: "SOIL_MOISTURE", label: "Humedad del suelo", unit: "%", min: 0, max: 100, mode: "ANALOG" },
  { id: "RAIN", label: "Sensor de lluvia", unit: "", min: 0, max: 100, mode: "ANALOG" },
  { id: "TEMPERATURE", label: "Temperatura", unit: "°C", min: -10, max: 60, mode: "I2C" },
  { id: "AIR_HUMIDITY", label: "Humedad del aire", unit: "%", min: 0, max: 100, mode: "I2C" },
];

export const ACTUATOR_KINDS: ActuatorKind[] = [
  { id: "PUMP", label: "Bomba de riego" },
  { id: "VALVE", label: "Válvula" },
  { id: "ALARM", label: "Alarma / notificación" },
  { id: "OTHER", label: "Otro equipo" },
];

// --- Variantes de sensor de suelo y de lluvia ---
//
// Estos sensores solo mandan un voltaje: no dicen qué modelo son, así que se le
// pregunta al agricultor cuál se parece al suyo. Cada variante trae la lectura
// cruda típica del ESP32 (ADC de 12 bits, 0 a ADC_MAX, a 3.3 V) en seco y en
// mojado; con ellas se calcula el porcentaje. En los tres modelos comunes la
// lectura BAJA al mojarse.

export const ADC_MAX = 4095;

export type SensorVariantId = "PUNTAS" | "PALETA" | "PLACA" | "NO_SE";

export interface SensorVariant {
  id: SensorVariantId;
  label: string;
  description: string; // en palabras del agricultor, para reconocerlo
  dry: number; // lectura cruda en seco
  wet: number; // lectura cruda en mojado
  approximate: boolean; // true = no se sabe el modelo; el porcentaje puede no ser exacto
}

export const SENSOR_VARIANTS: SensorVariant[] = [
  {
    id: "PUNTAS",
    label: "Dos puntas de metal",
    description: "Dos patas de metal que se entierran, unidas a una plaquita.",
    dry: ADC_MAX,
    wet: 1500,
    approximate: false,
  },
  {
    id: "PALETA",
    label: "Paleta plana",
    description: "Una sola paleta lisa, casi siempre negra, sin metal a la vista.",
    dry: 3000,
    wet: 1200,
    approximate: false,
  },
  {
    id: "PLACA",
    label: "Placa con líneas",
    description: "Una placa con muchas líneas de metal, como un peine.",
    dry: ADC_MAX,
    wet: 1500,
    approximate: false,
  },
  {
    // El caso más común (seco = lectura alta), con los valores de las puntas.
    id: "NO_SE",
    label: "No sé cuál es",
    description: "Usamos los valores más comunes; la lectura puede no ser exacta.",
    dry: ADC_MAX,
    wet: 1500,
    approximate: true,
  },
];

// Valores que se usan mientras el agricultor no dice qué sensor tiene.
export const DEFAULT_SENSOR_VARIANT: SensorVariantId = "NO_SE";

// Tipos de sensor que necesitan saber la variante: los analógicos de agua.
export function kindHasVariants(kindId: string): boolean {
  return kindId === "SOIL_MOISTURE" || kindId === "RAIN";
}

export function findSensorVariant(id: string): SensorVariant | undefined {
  return SENSOR_VARIANTS.find((v) => v.id === id);
}

export function findSensorKind(id: string): SensorKind | undefined {
  return SENSOR_KINDS.find((k) => k.id === id);
}

export function findActuatorKind(id: string): ActuatorKind | undefined {
  return ACTUATOR_KINDS.find((k) => k.id === id);
}
