import { describe, expect, it } from "vitest";
import {
  ADORNOS_IMPRESOS,
  datosImpresos,
  enHojas,
  FORMATOS_IMPRESION,
  opcionesImpresion,
  paraImprimirPorDefecto,
  sinTelefono,
  TINTAS_IMPRESAS,
  tintaPorDefecto,
  unidadDe,
  versiculoImpreso,
  type EventoImpreso,
} from "@/lib/invitacionImpresa";

// 1 de noviembre de 2026: tres semanas antes de la graduación
const HOY = new Date(2026, 10, 1);

const carlos = (extra: Partial<EventoImpreso> = {}): EventoImpreso => ({
  nombre: "Graduación de Carlos - Ingeniería 2026",
  tipo: "graduacion",
  anfitriones: "Carlos Humberto Chavarría Aparicio",
  fecha: "2026-11-21",
  hora: "15:00:00",
  lugar: "Universidad de El Salvador",
  fecha_limite_confirmacion: "2026-11-10",
  versiculo_texto: "Encomienda a Jehová tus obras, y tus pensamientos serán afirmados.",
  versiculo_cita: "Proverbios 16:3",
  tarjeta: {
    graduando: "Carlos Humberto Chavarría Aparicio",
    carrera: "Ingeniería en Sistemas Informáticos",
    direccion: "Ciudad Universitaria, San Salvador",
    referencia: "Entrada por el portón 3",
  },
  ...extra,
});

const rosa = { id: "1", nombre: "Rosa Pérez, Juan Ramos", token: "tok-rosa", telefono: null, num_personas: 2 };

describe("a quién se le imprime", () => {
  it("sin teléfono es quien no tiene número (vacío o solo espacios)", () => {
    expect(sinTelefono({ telefono: null })).toBe(true);
    expect(sinTelefono({ telefono: "   " })).toBe(true);
    expect(sinTelefono({})).toBe(true);
    // Un prefijo suelto, como el que deja el campo del teléfono, no es un número
    expect(sinTelefono({ telefono: "+503" })).toBe(true);
    expect(sinTelefono({ telefono: "+503 7000 0000" })).toBe(false);
  });

  it("por defecto van quienes no tienen teléfono; quien está lejos no recibe papel", () => {
    const lista = [
      { nombre: "Abuela Marta", telefono: null },
      { nombre: "Tía Rosa", telefono: "+50370000000" },
      { nombre: "Tío Juan (EE. UU.)", telefono: "", a_distancia: true },
      { nombre: "Don Pedro", telefono: "" },
    ];
    expect(paraImprimirPorDefecto(lista).map((i) => i.nombre)).toEqual(["Abuela Marta", "Don Pedro"]);
  });
});

describe("las hojas", () => {
  it("reparte las invitaciones de a tantas por hoja; la última puede quedar incompleta", () => {
    expect(enHojas([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(enHojas([1, 2, 3], 4)).toEqual([[1, 2, 3]]);
    expect(enHojas([], 2)).toEqual([]);
  });

  it("los tres tamaños entran en una hoja carta", () => {
    const de = (id: string) => FORMATOS_IMPRESION.find((f) => f.id === id)!;
    expect([de("media").porHoja, de("carta").porHoja, de("cuarto").porHoja]).toEqual([2, 1, 4]);
    // Dos medias cartas, lado a lado, son una carta acostada
    expect([de("media").ancho * 2, de("media").alto, de("media").hoja]).toEqual([11, 8.5, "horizontal"]);
    expect([de("cuarto").ancho * 2, de("cuarto").alto * 2, de("cuarto").hoja]).toEqual([8.5, 11, "vertical"]);
  });

  it("el diseño se dibuja en media carta y se achica o agranda entero, sin deformarse", () => {
    // 100 unidades de ancho por 154 de alto
    expect(unidadDe("media")).toBeCloseTo(0.055, 4);
    expect(unidadDe("carta")).toBeCloseTo(11 / 154, 4);   // manda el alto
    expect(unidadDe("cuarto")).toBeCloseTo(5.5 / 154, 4);
  });
});

describe("datosImpresos", () => {
  it("arma la invitación formal completa: quién, a quién, cuándo y dónde", () => {
    const d = datosImpresos(carlos(), rosa, {}, HOY);
    expect(d).toMatchObject({
      tituloScript: "Invitación de Graduación",
      honor: "EN HONOR A",
      nombreLineas: ["Carlos Humberto", "Chavarría Aparicio"],
      carrera: "Ingeniería en Sistemas Informáticos",
      invita: "Con gratitud a Dios, es un honor invitar a",
      invitado: "Rosa Pérez y Juan Ramos",
      pases: "Pase para 2 personas",
      fecha: { semana: "SÁBADO", dia: "21", mes: "NOVIEMBRE", anio: "2026" },
      hora: "A las tres de la tarde",
      lugar: "Universidad de El Salvador",
      direccion: "Ciudad Universitaria, San Salvador",
      referencia: "Entrada por el portón 3",
      versiculo: { texto: "Encomienda a Jehová tus obras, y tus pensamientos serán afirmados.", cita: "Proverbios 16:3" },
    });
  });

  it("aunque el evento esté en la etapa de pre-invitación, el papel lleva la hora y el lugar", () => {
    const d = datosImpresos(carlos({ tarjeta: { ...carlos().tarjeta, etapa: "reserva" } }), rosa, {}, HOY);
    expect(d.tituloScript).toBe("Invitación de Graduación");
    expect([d.hora, d.lugar]).toEqual(["A las tres de la tarde", "Universidad de El Salvador"]);
  });

  it("el emblema del laurel: el birrete en una graduación, las iniciales en lo demás", () => {
    expect(datosImpresos(carlos(), rosa, {}, HOY).emblema).toEqual({ birrete: true, iniciales: "CH" });
    expect(datosImpresos(carlos({ tipo: "cumpleaños" }), rosa, {}, HOY).emblema).toEqual({ birrete: false, iniciales: "CH" });
  });

  it("un nombre corto va en un solo renglón", () => {
    expect(datosImpresos(carlos({ tarjeta: { graduando: "Ana Ruiz" } }), rosa, {}, HOY).nombreLineas).toEqual(["Ana Ruiz"]);
  });

  it("los pases: en plural, personal, o nada si el invitado elige cuántos van", () => {
    expect(datosImpresos(carlos(), { nombre: "Ana", num_personas: 1 }, {}, HOY).pases).toBe("Pase personal");
    expect(datosImpresos(carlos(), { nombre: "Ana", num_personas: 3 }, {}, HOY).pases).toBe("Pase para 3 personas");
    expect(datosImpresos(carlos(), { nombre: "Ana", num_personas: 3, cupo_elije_invitado: true }, {}, HOY).pases).toBeNull();
    expect(datosImpresos(carlos(), { nombre: "Ana", num_personas: 3 }, { pases: false }, HOY).pases).toBeNull();
  });

  it("en blanco: sin nombre ni pases, para escribirlo a mano", () => {
    const d = datosImpresos(carlos(), null, {}, HOY);
    expect([d.invitado, d.pases]).toEqual([null, null]);
    expect(d.invita).toBe("Con gratitud a Dios, es un honor invitar a");
  });

  it("pide confirmar con el plazo solo si todavía sirve, y dice con quién", () => {
    expect(datosImpresos(carlos(), rosa, { contacto: "  con Carlos, al 7000-0000 " }, HOY)).toMatchObject({
      confirmar: "Favor de confirmar su asistencia antes del 10 de noviembre",
      contacto: "con Carlos, al 7000-0000",
    });
    // Ya pasó el plazo: no se imprime una fecha vencida
    const tarde = datosImpresos(carlos(), rosa, {}, new Date(2026, 10, 15));
    expect([tarde.confirmar, tarde.contacto]).toEqual(["Favor de confirmar su asistencia", null]);
  });

  it("aclara, de usted, que la confirmación es para la logística", () => {
    expect(datosImpresos(carlos(), rosa, {}, HOY).logistica).toBe("La confirmación es para la logística; se lo agradecería mucho.");
    const familia = carlos({ tarjeta: { ...carlos().tarjeta, familia: "Familia Chavarría Aparicio" } });
    expect(datosImpresos(familia, rosa, {}, HOY).logistica).toBe("La confirmación es para la logística; se lo agradeceríamos mucho.");
  });

  it("firma la familia; si invita el mismo graduado, su nombre ya está arriba y no se repite", () => {
    expect(datosImpresos(carlos(), rosa, {}, HOY).firma).toBeNull();
    const familia = carlos({ tarjeta: { ...carlos().tarjeta, familia: "Familia Chavarría Aparicio" } });
    expect(datosImpresos(familia, rosa, {}, HOY).firma).toBe("Familia Chavarría Aparicio");
  });

  it("sin versículo no nombra a Dios en la frase que invita", () => {
    const d = datosImpresos(carlos(), rosa, { versiculo: null }, HOY);
    expect(d.versiculo).toBeNull();
    expect(d.invita).toBe("Con mucha alegría, es un honor invitar a");
  });

  it("mide el versículo para que la letra entre: corto, medio o largo", () => {
    const con = (texto: string) => datosImpresos(carlos(), rosa, { versiculo: { texto, cita: "Salmos 1:1" } }, HOY).tamanoVersiculo;
    expect(con("Hasta aquí nos ayudó Jehová.")).toBe("corto");
    expect(con("Encomienda a Jehová tus obras, y tus pensamientos serán afirmados.")).toBe("medio");
    expect(con("Porque yo sé los pensamientos que tengo acerca de vosotros, dice Jehová, pensamientos de paz, y no de mal, para daros el fin que esperáis.")).toBe("largo");
  });
});

describe("versiculoImpreso", () => {
  it("sin elegir nada va el del evento; si el evento no tiene, el primero sugerido para su tipo", () => {
    expect(versiculoImpreso(carlos(), undefined)?.cita).toBe("Proverbios 16:3");
    expect(versiculoImpreso(carlos({ versiculo_texto: null, versiculo_cita: null, tipo: "boda" }), undefined)?.cita).toBe("Eclesiastés 4:12");
  });

  it("el elegido manda, y se puede quitar", () => {
    expect(versiculoImpreso(carlos(), { texto: " «Todo lo puedo en Cristo que me fortalece.» ", cita: "Filipenses 4:13" })).toEqual({ texto: "Todo lo puedo en Cristo que me fortalece.", cita: "Filipenses 4:13" });
    expect(versiculoImpreso(carlos(), null)).toBeNull();
    // Uno a medio escribir (sin cita) no se imprime roto: vuelve al del evento
    expect(versiculoImpreso(carlos(), { texto: "Todo lo puedo", cita: "" })?.cita).toBe("Proverbios 16:3");
  });
});

describe("opcionesImpresion", () => {
  it("sin nada guardado: media carta, con laurel, código QR y pases, y la tinta del evento", () => {
    expect(opcionesImpresion(null, carlos())).toEqual({ formato: "media", tinta: "azul", adorno: "laurel", contacto: "", qr: true, pases: true, enBlanco: 0 });
  });

  it("no lleva cruz: ni se ofrece ni vuelve si había quedado guardada", () => {
    expect(ADORNOS_IMPRESOS.map((a) => a.id)).toEqual(["laurel", "olivo", "ninguno"]);
    expect(opcionesImpresion({ adorno: "cruz" }, carlos()).adorno).toBe("laurel");
  });

  it("respeta lo guardado y descarta lo que no entiende", () => {
    const o = opcionesImpresion({ formato: "cuarto", tinta: "vino", adorno: "olivo", contacto: "  al 7000-0000  ", qr: false, pases: false, enBlanco: 3, versiculo: null }, carlos());
    expect(o).toEqual({ formato: "cuarto", tinta: "vino", adorno: "olivo", contacto: "al 7000-0000", qr: false, pases: false, enBlanco: 3, versiculo: null });
    const roto = opcionesImpresion({ formato: "A3", tinta: "fucsia", adorno: 7, contacto: "x".repeat(300), enBlanco: 9999, versiculo: { texto: "", cita: "" } }, carlos());
    expect(roto).toMatchObject({ formato: "media", tinta: "azul", adorno: "laurel", enBlanco: 40 });
    expect(roto.contacto).toHaveLength(90);
    expect(roto.versiculo).toBeUndefined();
  });

  it("la tinta sale de los colores de la tarjeta del evento", () => {
    expect(tintaPorDefecto(carlos())).toBe("azul");
    expect(tintaPorDefecto(carlos({ tipo: "quinceañera" }))).toBe("vino");
    expect(tintaPorDefecto(carlos({ tarjeta: { paleta: "esmeralda" } }))).toBe("esmeralda");
    expect(tintaPorDefecto(carlos({ tipo: "cumpleaños" }))).toBe("negro");
    expect(TINTAS_IMPRESAS.map((t) => t.id)).toEqual(expect.arrayContaining(["azul", "negro", "vino", "esmeralda", "gris"]));
  });
});
