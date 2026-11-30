import { describe, it, expect } from 'vitest';
import { parseProgram, ParseError } from './parser';
import { LexError } from './lexer';
import { blockingErrors, checkProgram } from './typeChecker';
import { deviceRegistry, emptyDevice } from './device';

// Dispositivo con los aparatos que usan los casos semánticos: el parser acepta
// todo lo que está bien escrito y quien rechaza lo inválido es checkProgram.
const registro = deviceRegistry({
  ...emptyDevice('Pruebas'),
  crop: 'Cana',
  sensors: [
    { id: 'TEMPERATURA', name: 'Temperatura', kind: 'TEMPERATURE', pin: 21 },
    { id: 'HUMEDAD', name: 'Humedad', kind: 'SOIL_MOISTURE', pin: 34 },
  ],
  actuators: [
    { id: 'VENTILADOR', name: 'Ventilador', kind: 'OTHER', pin: 26 },
    { id: 'BOMBA', name: 'Bomba', kind: 'PUMP', pin: 27 },
  ],
});
const reglasRotas = (codigo: string) =>
  blockingErrors(checkProgram(parseProgram(codigo), registro)).map((e) => e.rule);

describe('Suite de Pruebas Exhaustivas - Analizador Agrocode', () => {

  // 1. Camino Feliz Completo (Happy Path)
  it('debe procesar un programa robusto con múltiples reglas y sensores', () => {
    const codigoValido = `
      CULTIVO CANA;
      SENSOR TEMPERATURA;
      SENSOR HUMEDAD;
      ACTUADOR VENTILADOR;
      ACTUADOR BOMBA;
      SI TEMPERATURA > 30 ENCENDER VENTILADOR;
      SI HUMEDAD < 20 ENCENDER BOMBA;
    `;
    expect(() => { parseProgram(codigoValido); }).not.toThrowError();
  });

  // 2. Error de Sintaxis Básico (Falta punto y coma)
  it('debe lanzar ParseError cuando falta un terminador de línea', () => {
    const codigoErroneo = `
      CULTIVO CANA
      SENSOR TEMPERATURA;
    `;
    expect(() => { parseProgram(codigoErroneo); }).toThrowError(ParseError);
  });

  // 3. Caso Extremo: Código completamente vacío
  it('debe rechazar con un error claro un programa vacío o con puros saltos de línea', () => {
    const codigoVacio = `

    `;
    // La gramática exige empezar con CULTIVO.
    expect(() => { parseProgram(codigoVacio); }).toThrowError(ParseError);
    expect(() => { parseProgram(codigoVacio); }).toThrowError('fin de archivo');
  });

  // 4. Error Léxico: Uso de caracteres especiales no permitidos
  it('debe detectar y rechazar caracteres extraños no válidos (@, #, $)', () => {
    const codigoLexico = `
      CULTIVO CANA@;
      SENSOR #TEMPERATURA;
    `;
    expect(() => { parseProgram(codigoLexico); }).toThrowError(LexError);
  });

  // 5. Error Estructural: Regla incompleta
  it('debe rechazar una instrucción condicional incompleta', () => {
    const codigoIncompleto = `
      CULTIVO CANA;
      SI TEMPERATURA >
    `;
    expect(() => { parseProgram(codigoIncompleto); }).toThrowError(ParseError);
  });

  // 6. Sensibilidad de Mayúsculas (Case Sensitivity)
  // El lenguaje no distingue mayúsculas: el lexer pasa cada palabra a mayúsculas.
  it('debe aceptar palabras en minúsculas y leerlas igual que en mayúsculas', () => {
    const codigoMinusculas = `
      cultivo cana;
      sensor temperatura;
    `;
    const programa = parseProgram(codigoMinusculas);
    expect(programa.crop).toBe('CANA');
    expect(programa.declarations).toMatchObject([{ kind: 'SensorDeclaration', id: 'TEMPERATURA' }]);
  });

  // 7. Error Semántico: Uso de componentes no declarados
  it('debe rechazar el uso de un sensor o actuador que no fue declarado previamente', () => {
    const codigoSinDeclarar = `
      CULTIVO CANA;
      SI HUMEDAD < 20 ENCENDER BOMBA;
    `;
    // Falla porque nunca declaramos "SENSOR HUMEDAD;" ni "ACTUADOR BOMBA;"
    expect(reglasRotas(codigoSinDeclarar)).toEqual(['I1', 'I1']);
  });

  // 8. Error Semántico: Declaraciones duplicadas
  it('debe lanzar error si se declara el mismo componente dos veces', () => {
    const codigoDuplicado = `
      CULTIVO CANA;
      SENSOR TEMPERATURA;
      SENSOR TEMPERATURA;
    `;
    expect(reglasRotas(codigoDuplicado)).toEqual(['I2']);
  });

  // 9. Error de Sintaxis: Operadores relacionales inexistentes
  it('debe detectar operadores relacionales mal escritos (ej. => en lugar de >=)', () => {
    const codigoOperadorMalo = `
      CULTIVO CANA;
      SENSOR TEMPERATURA;
      ACTUADOR VENTILADOR;
      SI TEMPERATURA => 30 ENCENDER VENTILADOR;
    `;
    expect(() => { parseProgram(codigoOperadorMalo); }).toThrowError(ParseError);
  });

  // 10. Error Lógico: Condiciones sin acción
  it('debe rechazar una condición que no tiene una instrucción de acción', () => {
    const codigoSinAccion = `
      CULTIVO CANA;
      SENSOR TEMPERATURA;
      SI TEMPERATURA > 30;
    `;
    expect(() => { parseProgram(codigoSinAccion); }).toThrowError(ParseError);
  });

  // 11. Error de Tipos: Comparar con valores inválidos
  it('debe rechazar la comparación de un sensor con texto en lugar de números', () => {
    const codigoTipoInvalido = `
      CULTIVO CANA;
      SENSOR TEMPERATURA;
      ACTUADOR VENTILADOR;
      SI TEMPERATURA > MUCHO ENCENDER VENTILADOR;
    `;
    expect(reglasRotas(codigoTipoInvalido)).not.toEqual([]);
  });

});