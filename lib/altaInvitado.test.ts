import { describe, expect, it, vi } from "vitest";
import { conReintentos, esErrorPasajero, mensajeErrorAlta, nuevoTokenInvitado, yaEstabaGuardado } from "@/lib/altaInvitado";

const TIMEOUT = { code: "57014", message: "canceling statement due to statement timeout" };
const SIN_PERMISO = { code: "42501", message: "new row violates row-level security policy for table \"invitados\"" };
const sinEsperar = () => Promise.resolve();

describe("esErrorPasajero", () => {
  it("la base cortó la consulta por lenta, o estaba saturada", () => {
    expect(esErrorPasajero(TIMEOUT)).toBe(true);
    expect(esErrorPasajero({ code: "55P03", message: "canceling statement due to lock timeout" })).toBe(true);
    expect(esErrorPasajero({ code: "53300", message: "sorry, too many clients already" })).toBe(true);
    expect(esErrorPasajero({ code: "08006", message: "connection failure" })).toBe(true);
    expect(esErrorPasajero({ code: "PGRST003", message: "Timed out acquiring connection from connection pool." })).toBe(true);
  });

  it("no hubo respuesta: se cortó la conexión o el pedido", () => {
    expect(esErrorPasajero({ message: "TypeError: Failed to fetch" })).toBe(true);
    expect(esErrorPasajero({ message: "TypeError: NetworkError when attempting to fetch resource." })).toBe(true);
    expect(esErrorPasajero({ message: "TypeError: Load failed" })).toBe(true);
    expect(esErrorPasajero({ code: "", message: "upstream request timeout" })).toBe(true);
  });

  it("lo que va a fallar igual no se reintenta: permisos, una columna que falta, datos que no pasan", () => {
    expect(esErrorPasajero(SIN_PERMISO)).toBe(false);
    expect(esErrorPasajero({ code: "PGRST204", message: "Could not find the 'a_distancia' column of 'invitados' in the schema cache" })).toBe(false);
    expect(esErrorPasajero({ code: "23514", message: "violates check constraint \"invitados_vinculo_check\"" })).toBe(false);
    expect(esErrorPasajero({ code: "23505", message: "duplicate key value violates unique constraint \"invitados_token_key\"" })).toBe(false);
    expect(esErrorPasajero(null)).toBe(false);
  });
});

describe("conReintentos", () => {
  it("si sale a la primera, no reintenta ni espera", async () => {
    const esperar = vi.fn(sinEsperar);
    const intento = vi.fn(async () => ({ data: { id: "1" }, error: null }));
    const r = await conReintentos(intento, { esperar });
    expect(r).toEqual({ data: { id: "1" }, error: null, intentos: 1 });
    expect(intento).toHaveBeenCalledTimes(1);
    expect(esperar).not.toHaveBeenCalled();
  });

  it("reintenta lo pasajero, con una pausa cada vez más larga, hasta que sale", async () => {
    const pausas: number[] = [];
    const esperar = async (ms: number) => { pausas.push(ms); };
    const intento = vi.fn()
      .mockResolvedValueOnce({ data: null, error: TIMEOUT })
      .mockResolvedValueOnce({ data: null, error: TIMEOUT })
      .mockResolvedValueOnce({ data: { id: "1" }, error: null });
    const r = await conReintentos(intento, { esperar, pausas: [1000, 3000] });
    expect(r).toEqual({ data: { id: "1" }, error: null, intentos: 3 });
    expect(pausas).toEqual([1000, 3000]);
    // Cada intento sabe cuál es (1, 2, 3)
    expect(intento.mock.calls.map((c) => c[0])).toEqual([1, 2, 3]);
  });

  it("un error definitivo vuelve enseguida, sin reintentar", async () => {
    const intento = vi.fn(async () => ({ data: null, error: SIN_PERMISO }));
    const r = await conReintentos(intento, { esperar: sinEsperar });
    expect(r).toMatchObject({ data: null, error: SIN_PERMISO, intentos: 1 });
    expect(intento).toHaveBeenCalledTimes(1);
  });

  it("se rinde cuando se acaban las pausas y devuelve el último error", async () => {
    const intento = vi.fn(async () => ({ data: null, error: TIMEOUT }));
    const r = await conReintentos(intento, { esperar: sinEsperar, pausas: [10, 20] });
    expect(r).toMatchObject({ data: null, error: TIMEOUT, intentos: 3 });
    expect(intento).toHaveBeenCalledTimes(3);
  });

  it("avisa antes de cada reintento, para poder contarle al usuario", async () => {
    const avisos: number[] = [];
    const intento = vi.fn()
      .mockResolvedValueOnce({ data: null, error: TIMEOUT })
      .mockResolvedValueOnce({ data: { id: "1" }, error: null });
    await conReintentos(intento, { esperar: sinEsperar, alReintentar: (n) => avisos.push(n) });
    expect(avisos).toEqual([2]);
  });

  it("un pedido que revienta (sin red) cuenta como error pasajero", async () => {
    const intento = vi.fn()
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce({ data: { id: "1" }, error: null });
    const r = await conReintentos(intento, { esperar: sinEsperar });
    expect(r).toEqual({ data: { id: "1" }, error: null, intentos: 2 });
  });
});

describe("yaEstabaGuardado", () => {
  const DUPLICADO = { code: "23505", message: "duplicate key value violates unique constraint \"invitados_token_key\"" };

  it("en un reintento, el token repetido quiere decir que el intento anterior sí se guardó", () => {
    expect(yaEstabaGuardado(DUPLICADO, 2)).toBe(true);
    expect(yaEstabaGuardado(DUPLICADO, 3)).toBe(true);
  });

  it("en el primer intento, o con otro error, no", () => {
    expect(yaEstabaGuardado(DUPLICADO, 1)).toBe(false);
    expect(yaEstabaGuardado(TIMEOUT, 2)).toBe(false);
    expect(yaEstabaGuardado({ code: "23505", message: "duplicate key value violates unique constraint \"otra_cosa_key\"" }, 2)).toBe(false);
    expect(yaEstabaGuardado(null, 2)).toBe(false);
  });
});

describe("mensajeErrorAlta", () => {
  it("si la base tardó, lo dice claro: no es un límite de invitados", () => {
    const m = mensajeErrorAlta(TIMEOUT);
    expect(m).toMatch(/tard[oó]/);
    expect(m).toMatch(/no es un límite/i);
  });

  it("para lo demás, el aviso de siempre", () => {
    expect(mensajeErrorAlta(SIN_PERMISO)).toBe("No se pudo agregar al invitado. Probá de nuevo.");
  });
});

describe("nuevoTokenInvitado", () => {
  it("tiene la forma de siempre (un UUID, como el que ponía la base) y no se repite", () => {
    const a = nuevoTokenInvitado();
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(new Set(Array.from({ length: 50 }, nuevoTokenInvitado)).size).toBe(50);
  });
});
