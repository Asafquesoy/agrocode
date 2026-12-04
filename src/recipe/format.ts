// Textos para el agricultor que usan Inicio y la lista de dispositivos.

// "1 equipo", "2 equipos": la cantidad con la palabra en singular o plural.
export function count(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

export function timeAgo(iso: string): string {
  const then = new Date(iso).getTime();
  if (!Number.isFinite(then) || then <= 0) return "";
  const minutes = Math.round((Date.now() - then) / 60000);
  if (minutes < 1) return "Editado hace un momento";
  if (minutes < 60) return `Editado hace ${count(minutes, "minuto", "minutos")}`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `Editado hace ${count(hours, "hora", "horas")}`;
  const days = Math.round(hours / 24);
  if (days < 30) return `Editado hace ${count(days, "día", "días")}`;
  return `Editado el ${new Date(then).toLocaleDateString("es-MX")}`;
}
