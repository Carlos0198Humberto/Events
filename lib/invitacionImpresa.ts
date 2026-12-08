// ─── Invitación impresa: los textos y las medidas ─────────────────────────────
//
// Para quien no tiene teléfono (o no usa WhatsApp): la misma invitación, en
// papel. Se imprime en hoja carta desde el navegador —o se guarda como PDF para
// llevarla a una imprenta— sobre papel blanco: tinta oscura y un solo acento,
// para que salga bien en cualquier impresora y no gaste tinta en fondos.
//
// Va de usted y lleva lo que el enlace resuelve solo en el teléfono: la
// referencia para llegar, con quién confirmar y hasta cuándo.
//
// Acá no hay DOM (igual que lib/tarjetaInvitacion): la dibuja
// app/eventos/[id]/imprimir, y los textos se prueban en invitacionImpresa.test.ts.

import { armarDatosTarjeta, extrasDe, nombreEnPartes, paletaDe, protagonistaDe, versiculoDeEvento } from "@/lib/tarjetaInvitacion";
import { fraseLogistica, plazoConfirmacion, type EventoMensaje } from "@/lib/mensajeInvitacion";
import { versiculoDe, versiculosPara, type Versiculo } from "@/lib/versiculos";

export type EventoImpreso = EventoMensaje;

/** Lo que hace falta de cada invitado de la lista. */
export type InvitadoImprimible = {
  id?: string;
  nombre: string;
  token?: string;
  telefono?: string | null;
  num_personas?: number | null;
  cupo_elije_invitado?: boolean | null;
  a_distancia?: boolean | null;
};

// ── Tamaños ──────────────────────────────────────────────────────────────────
// Siempre en hoja carta (la que hay en Centroamérica). Medidas en pulgadas.
export type FormatoImpresion = "media" | "carta" | "cuarto";
export type Formato = {
  id: FormatoImpresion;
  nombre: string;
  detalle: string;
  porHoja: number;
  columnas: number;
  ancho: number;
  alto: number;
  hoja: "vertical" | "horizontal";
};
export const FORMATOS_IMPRESION: Formato[] = [
  { id: "media", nombre: "Media carta", detalle: "2 por hoja · se corta por la mitad", porHoja: 2, columnas: 2, ancho: 5.5, alto: 8.5, hoja: "horizontal" },
  { id: "carta", nombre: "Carta completa", detalle: "1 por hoja · la más grande", porHoja: 1, columnas: 1, ancho: 8.5, alto: 11, hoja: "vertical" },
  { id: "cuarto", nombre: "Tarjeta", detalle: "4 por hoja · para repartir en mano", porHoja: 4, columnas: 2, ancho: 4.25, alto: 5.5, hoja: "vertical" },
];
export const formatoDe = (id: FormatoImpresion): Formato => FORMATOS_IMPRESION.find((f) => f.id === id) ?? FORMATOS_IMPRESION[0];

/**
 * El diseño se dibuja una sola vez, en un lienzo de 100 × 154 unidades (la
 * proporción de la media carta), y cada tamaño lo agranda o achica entero.
 * Así los renglones caen igual en los tres y nada se deforma.
 */
export const LIENZO = { ancho: 100, alto: 154 };

/** Cuántas pulgadas mide una unidad del lienzo en ese tamaño (manda el lado que aprieta). */
export function unidadDe(formato: FormatoImpresion): number {
  const f = formatoDe(formato);
  return Math.min(f.ancho / LIENZO.ancho, f.alto / LIENZO.alto);
}

/** Las invitaciones repartidas en hojas; la última puede quedar incompleta. */
export function enHojas<T>(items: T[], porHoja: number): T[][] {
  const hojas: T[][] = [];
  for (let i = 0; i < items.length; i += Math.max(1, porHoja)) hojas.push(items.slice(i, i + Math.max(1, porHoja)));
  return hojas;
}

// ── Tintas ───────────────────────────────────────────────────────────────────
// Sobre papel blanco: `tinta` para lo que se lee, `suave` para lo secundario y
// `acento` para los filetes y adornos. El dorado es oscuro a propósito: el
// dorado claro de la tarjeta de WhatsApp, impreso sobre blanco, no se lee.
export type TintaImpresa = { id: string; nombre: string; tinta: string; suave: string; acento: string };
export const TINTAS_IMPRESAS: TintaImpresa[] = [
  { id: "azul", nombre: "Azul marino y oro", tinta: "#16223F", suave: "#4A5571", acento: "#9A7327" },
  { id: "negro", nombre: "Negro y oro", tinta: "#1B1B1D", suave: "#55555B", acento: "#9A7327" },
  { id: "vino", nombre: "Vino y oro rosa", tinta: "#4E1530", suave: "#7A5363", acento: "#A8695A" },
  { id: "esmeralda", nombre: "Esmeralda y oro", tinta: "#0E3B2D", suave: "#4B6A5F", acento: "#9A7327" },
  // Para impresoras de un solo color (o fotocopias): nada depende del color
  { id: "gris", nombre: "Blanco y negro", tinta: "#111111", suave: "#4A4A4A", acento: "#333333" },
];
export const tintaDe = (id: string): TintaImpresa => TINTAS_IMPRESAS.find((t) => t.id === id) ?? TINTAS_IMPRESAS[0];

// La paleta de la tarjeta del evento (lib/tarjetaInvitacion) → su tinta en papel
const TINTA_POR_PALETA: Record<string, string> = { azul: "azul", marfil: "azul", negro: "negro", rosa: "vino", esmeralda: "esmeralda" };

/** La tinta que combina con la tarjeta que el evento ya manda por WhatsApp. */
export function tintaPorDefecto(evento: Pick<EventoImpreso, "tipo" | "tarjeta">): string {
  return TINTA_POR_PALETA[paletaDe(evento).id] ?? "azul";
}

// ── Opciones (se guardan por evento, en el navegador) ────────────────────────
// Sin cruz, a pedido: lo de iglesia lo dice el versículo. El laurel lleva al
// centro el birrete (graduación) o las iniciales del festejado (lo demás).
export type AdornoImpreso = "laurel" | "olivo" | "ninguno";
export const ADORNOS_IMPRESOS: { id: AdornoImpreso; nombre: string }[] = [
  { id: "laurel", nombre: "Corona de laurel" },
  { id: "olivo", nombre: "Ramas de olivo" },
  { id: "ninguno", nombre: "Sin adorno" },
];

export type OpcionesImpresion = {
  formato: FormatoImpresion;
  tinta: string;
  adorno: AdornoImpreso;
  /** Con quién se confirma, tal cual se imprime: «con Carlos, al 7000-0000» */
  contacto: string;
  /** El código QR con el enlace del invitado (sirve de entrada y para que un familiar confirme por él) */
  qr: boolean;
  pases: boolean;
  /** Copias sin nombre, para escribirlo a mano */
  enBlanco: number;
  /** undefined = el del evento (o uno sugerido); null = sin versículo */
  versiculo?: Versiculo | null;
};

export const MAX_CONTACTO = 90;
export const MAX_EN_BLANCO = 40;
const limpio = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");

/** Lo guardado, saneado: lo que falta o no se entiende vuelve a su valor por defecto. */
export function opcionesImpresion(guardado: unknown, evento: Pick<EventoImpreso, "tipo" | "tarjeta">): OpcionesImpresion {
  const o = (guardado && typeof guardado === "object" ? guardado : {}) as Record<string, unknown>;
  const copias = typeof o.enBlanco === "number" && Number.isFinite(o.enBlanco) ? Math.round(o.enBlanco) : 0;
  const opciones: OpcionesImpresion = {
    formato: FORMATOS_IMPRESION.some((f) => f.id === o.formato) ? (o.formato as FormatoImpresion) : "media",
    tinta: TINTAS_IMPRESAS.some((t) => t.id === o.tinta) ? (o.tinta as string) : tintaPorDefecto(evento),
    adorno: ADORNOS_IMPRESOS.some((a) => a.id === o.adorno) ? (o.adorno as AdornoImpreso) : "laurel",
    contacto: limpio(o.contacto, MAX_CONTACTO),
    qr: o.qr !== false,
    pases: o.pases !== false,
    enBlanco: Math.min(MAX_EN_BLANCO, Math.max(0, copias)),
  };
  if (o.versiculo === null) opciones.versiculo = null;
  else if (o.versiculo && typeof o.versiculo === "object") {
    const v = o.versiculo as Record<string, unknown>;
    const propio = versiculoDe(limpio(v.texto, 400), limpio(v.cita, 60));
    if (propio) opciones.versiculo = propio;
  }
  return opciones;
}

// ── A quién ──────────────────────────────────────────────────────────────────
/** Sin número al que escribirle (un prefijo suelto, como «+503», no es un número). */
export function sinTelefono(inv: Pick<InvitadoImprimible, "telefono">): boolean {
  return (inv.telefono ?? "").replace(/\D/g, "").length < 7;
}

/** Los que van en papel si el organizador no elige: quienes no tienen teléfono. Quien está lejos recibe su carta, no un papel. */
export function paraImprimirPorDefecto<T extends InvitadoImprimible>(lista: T[]): T[] {
  return lista.filter((i) => sinTelefono(i) && !i.a_distancia);
}

// ── El versículo ─────────────────────────────────────────────────────────────
/**
 * El texto bíblico del papel: el que se eligió al imprimir; si no se eligió,
 * el del evento; y si el evento no tiene, el primero sugerido para su tipo
 * (una invitación impresa «de iglesia» lleva su texto). `null` lo quita.
 */
export function versiculoImpreso(evento: Pick<EventoImpreso, "tipo" | "versiculo_texto" | "versiculo_cita" | "tarjeta">, elegido: Versiculo | null | undefined): Versiculo | null {
  if (elegido === null) return null;
  // Uno a medio escribir (sin cita) no se imprime roto
  const propio = elegido ? versiculoDe(elegido.texto, elegido.cita) : null;
  return propio ?? versiculoDeEvento(evento) ?? versiculosPara(evento.tipo)[0] ?? null;
}

// ── Los textos de una invitación ─────────────────────────────────────────────
export type DatosImpresos = {
  emblema: { birrete: boolean; iniciales: string }; // lo que va dentro de la corona de laurel
  tituloScript: string;          // "Invitación de Graduación" (en caligrafía)
  honor: string | null;          // "EN HONOR A"
  nombreLineas: string[];        // ["Carlos Humberto", "Chavarría Aparicio"]: nombres y apellidos, un renglón cada uno
  carrera: string | null;
  institucion: string | null;
  versiculo: Versiculo | null;
  tamanoVersiculo: "corto" | "medio" | "largo"; // para elegir el cuerpo de letra
  invita: string;                // "Con gratitud a Dios, es un honor invitar a"
  invitado: string | null;       // "Rosa Pérez y Juan Ramos"; null = en blanco, se escribe a mano
  pases: string | null;          // "Pase para 2 personas"
  fecha: { semana: string; dia: string; mes: string; anio: string } | null;
  hora: string | null;           // "A las tres de la tarde"
  lugar: string | null;
  direccion: string | null;
  referencia: string | null;     // en el teléfono lo resuelve el mapa; en papel hay que decirlo
  confirmar: string;             // "Favor de confirmar su asistencia antes del 10 de noviembre"
  contacto: string | null;       // "con Carlos, al 7000-0000"
  logistica: string;             // "La confirmación es para la logística; se lo agradecería mucho."
  firma: string | null;          // "Familia Castillo Pérez" (null si invita el mismo festejado: su nombre ya está arriba)
};

/**
 * Los textos de la invitación en papel para un invitado (o `null`: una copia
 * en blanco, con el renglón del nombre vacío para escribirlo a mano).
 */
export function datosImpresos(evento: EventoImpreso, invitado: InvitadoImprimible | null, opciones: Partial<OpcionesImpresion> = {}, hoy = new Date()): DatosImpresos {
  // El papel es siempre la invitación formal, con hora y lugar, esté el evento
  // en la etapa que esté (la pre-invitación y el agradecimiento son de WhatsApp)
  const extras = extrasDe(evento);
  const formal: EventoImpreso = { ...evento, tarjeta: { ...extras, etapa: null } };
  const d = armarDatosTarjeta(formal, invitado?.nombre ?? "");
  const versiculo = versiculoImpreso(formal, opciones.versiculo);

  // Un nombre largo se parte en nombres y apellidos; dos personas (una boda) o un nombre corto, en un renglón
  const partible = protagonistaDe(formal).esPersona && d.protagonista.length > 18 && !/&|\sy\s|\se\s/i.test(d.protagonista);
  const partes = partible ? nombreEnPartes(d.protagonista) : null;

  const lugares = invitado?.num_personas && invitado.num_personas > 1 ? invitado.num_personas : 1;
  const largo = versiculo?.texto.length ?? 0;

  return {
    emblema: { birrete: d.esGraduacion, iniciales: d.iniciales },
    tituloScript: d.tituloScript,
    honor: d.honor,
    nombreLineas: partes?.apellidos ? [partes.nombres, partes.apellidos] : [d.protagonista],
    carrera: d.carrera,
    institucion: d.institucion,
    versiculo,
    tamanoVersiculo: largo <= 45 ? "corto" : largo <= 100 ? "medio" : "largo",
    // Sin sujeto («es un honor»): vale igual si invita uno, los papás o la familia
    invita: `${versiculo ? "Con gratitud a Dios" : "Con mucha alegría"}, es un honor invitar a`,
    invitado: invitado && d.invitado ? d.invitado : null,
    // Si el invitado elige cuántos van, no se le imprime un número
    pases: !invitado || opciones.pases === false || invitado.cupo_elije_invitado ? null
      : lugares > 1 ? `Pase para ${lugares} personas` : "Pase personal",
    fecha: d.fechaPartes,
    hora: d.hora,
    lugar: d.lugar,
    direccion: d.direccion,
    referencia: extras.referencia ?? null,
    confirmar: `Favor de confirmar su asistencia${plazoConfirmacion(formal, hoy)}`,
    contacto: limpio(opciones.contacto, MAX_CONTACTO) || null,
    logistica: fraseLogistica(formal, "neutro", true),
    firma: d.familia,
  };
}
