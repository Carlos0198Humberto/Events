// ─── Alta de invitados que aguanta una base lenta ─────────────────────────────
//
// La base (Supabase, instancia gratuita) a veces se queda sin memoria y tarda
// más de lo que le permiten —8 segundos con la sesión iniciada—: corta la
// consulta con el error 57014 («canceling statement due to statement timeout»)
// y el invitado no se guarda. No es un límite de invitados, y al rato funciona:
// por eso lo pasajero se reintenta solo, en vez de mostrar el error al primero.
//
// Para reintentar sin duplicar, el token lo pone el navegador y no la base. Si
// un intento «falló» pero en realidad se guardó (se cortó la respuesta en el
// camino), el siguiente choca con ese mismo token y así se sabe que ya estaba.
//
// Sin DOM ni Supabase: quien llama pasa la consulta (lib/altaInvitado.test.ts).

export type ErrorBase = { code?: string | null; message?: string | null; details?: string | null } | null | undefined;
export type Respuesta<T> = { data: T | null; error: ErrorBase };

// 57014 consulta cancelada por lenta · 55P03 no consiguió el candado a tiempo
// 53xxx la base sin recursos (memoria, conexiones) · 08xxx se cayó la conexión
// 40001/40P01 choque entre transacciones · PGRST000–003 la API no llegó a la base
const CODIGO_PASAJERO = /^(57014|55P03|53\w{3}|08\w{3}|40001|40P01|PGRST00[0-3])$/;
// Sin código de la base: el pedido no llegó o la respuesta no volvió
const TEXTO_PASAJERO = /failed to fetch|fetch failed|networkerror|network request failed|load failed|timeout|timed out|econnreset/i;

/** ¿Vale la pena reintentar? Sí si la base estaba lenta o saturada, o se cortó la conexión. */
export function esErrorPasajero(error: ErrorBase): boolean {
  if (!error) return false;
  const codigo = (error.code ?? "").trim();
  // Con código, manda el código: un 23505 o un 42501 fallan igual las veces que se intente
  if (codigo) return CODIGO_PASAJERO.test(codigo);
  return TEXTO_PASAJERO.test(error.message ?? "");
}

const PAUSAS = [1500, 4000];
const dormir = (ms: number) => new Promise<void>((listo) => setTimeout(listo, ms));

/**
 * Hace la consulta y, si falla por algo pasajero, espera y la repite (una vez
 * por cada pausa). Devuelve el primer resultado bueno, o el último error.
 * `intentos` dice cuántas veces se hizo: sirve para `yaEstabaGuardado`.
 */
export async function conReintentos<T>(
  intento: (numero: number) => PromiseLike<Respuesta<T>>,
  opciones: { pausas?: number[]; esperar?: (ms: number) => Promise<void>; alReintentar?: (numero: number, error: ErrorBase) => void } = {},
): Promise<Respuesta<T> & { intentos: number }> {
  const { pausas = PAUSAS, esperar = dormir, alReintentar } = opciones;
  for (let n = 1; ; n++) {
    let r: Respuesta<T>;
    try {
      r = await intento(n);
    } catch (e) {
      // supabase-js devuelve el error en vez de lanzarlo, pero sin red puede reventar el fetch
      r = { data: null, error: { message: e instanceof Error ? `${e.name}: ${e.message}` : String(e) } };
    }
    const quedanIntentos = n <= pausas.length;
    if (!r.error || !quedanIntentos || !esErrorPasajero(r.error)) return { data: r.data, error: r.error ?? null, intentos: n };
    alReintentar?.(n + 1, r.error);
    await esperar(pausas[n - 1]);
  }
}

/**
 * En un reintento, «ese token ya existe» no es un error: el intento anterior
 * sí se había guardado. (En el primero sería un choque de verdad, casi imposible.)
 */
export function yaEstabaGuardado(error: ErrorBase, intentos: number): boolean {
  return intentos > 1 && error?.code === "23505" && /token/i.test(`${error.message ?? ""} ${error.details ?? ""}`);
}

/** Lo que se le dice al organizador cuando, aun reintentando, no se pudo guardar. */
export function mensajeErrorAlta(error: ErrorBase): string {
  return esErrorPasajero(error)
    ? "La base de datos tardó demasiado en responder y el invitado no se guardó. No es un límite de invitados: esperá un minuto y probá de nuevo."
    : "No se pudo agregar al invitado. Probá de nuevo.";
}

/** El token del enlace del invitado: un UUID, como el que ponía la base por defecto. */
export function nuevoTokenInvitado(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  // Navegadores viejos (o una página sin https): el mismo formato, armado a mano
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, "0"));
  return [h.slice(0, 4), h.slice(4, 6), h.slice(6, 8), h.slice(8, 10), h.slice(10)].map((p) => p.join("")).join("-");
}
