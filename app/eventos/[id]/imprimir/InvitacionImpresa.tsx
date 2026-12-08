"use client";
// ─── La invitación en papel (el dibujo) ───────────────────────────────────────
//
// Un solo diseño, sobre un lienzo de 100 × 154 unidades (lib/invitacionImpresa).
// Todas las medidas van en `--u`, que vale tantas pulgadas como pida el tamaño
// elegido: la media carta, la carta y la tarjeta son el mismo dibujo, más
// grande o más chico. La vista previa es ese mismo dibujo a tamaño real,
// achicado con una transformación: lo que se ve es lo que sale impreso.
//
// Acá no hay Supabase ni textos: recibe todo armado (datosImpresos).

import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import qrcode from "qrcode-generator";
import { enHojas, LIENZO, unidadDe, type AdornoImpreso, type DatosImpresos, type Formato, type TintaImpresa } from "@/lib/invitacionImpresa";
import { BIRRETE } from "@/lib/ornamentosTarjeta";

/** Una invitación lista para dibujar: sus textos y, si lleva código QR, su enlace. */
export type InvitacionLista = { clave: string; datos: DatosImpresos; enlace: string | null };

type Estilo = { formato: Formato; tinta: TintaImpresa; adorno: AdornoImpreso };

// ── El marco ─────────────────────────────────────────────────────────────────
// Doble filete, como el de una invitación de imprenta: uno firme por fuera y
// uno fino por dentro, con las esquinas mordidas y un punto en cada una.
const n2 = (x: number) => Math.round(x * 100) / 100;

function Marco() {
  const { ancho: W, alto: H } = LIENZO;
  const a = 6, b = 7.7, r = 3.1;
  const [x0, x1, y0, y1] = [b, W - b, b, H - b].map(n2);
  const arco = (x: number, y: number) => `A${r} ${r} 0 0 0 ${n2(x)} ${n2(y)}`;
  const interior = `M${n2(x0 + r)} ${y0}H${n2(x1 - r)}${arco(x1, y0 + r)}V${n2(y1 - r)}${arco(x1 - r, y1)}H${n2(x0 + r)}${arco(x0, y1 - r)}V${n2(y0 + r)}${arco(x0 + r, y0)}Z`;
  const puntos = [[x0 + 0.95, y0 + 0.95], [x1 - 0.95, y0 + 0.95], [x0 + 0.95, y1 - 0.95], [x1 - 0.95, y1 - 0.95]];
  return (
    <svg className="inv-marco" viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
      <rect x={a} y={a} width={W - 2 * a} height={H - 2 * a} fill="none" stroke="var(--acento)" strokeWidth="0.44" />
      <path d={interior} fill="none" stroke="var(--tinta)" strokeWidth="0.16" />
      {puntos.map(([x, y]) => <circle key={`${x}-${y}`} cx={n2(x)} cy={n2(y)} r="0.5" fill="var(--acento)" />)}
    </svg>
  );
}

// ── Los adornos: laurel y olivo (sin cruz) ───────────────────────────────────
// Una hoja, y dos maneras de acomodarla: a lo largo de un tallo curvo (las
// ramas de olivo) o alrededor de un círculo (la corona de laurel). Cada rama
// se dibuja una vez; la del otro lado es la misma en espejo.
type Punto = readonly [number, number];
const HOJA = "M0 0C1.2-1.3 3.1-1.35 4.6 0C3.1 1.35 1.2 1.3 0 0Z";
const grados = (dy: number, dx: number) => (Math.atan2(dy, dx) * 180) / Math.PI;
const hoja = (clave: string, [x, y]: Punto, giro: number, escala: number) => (
  <path key={clave} d={HOJA} transform={`translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${giro.toFixed(1)}) scale(${escala.toFixed(2)})`} />
);

// La rama de olivo: el tallo es una curva y las hojas salen alternadas a sus
// lados, cada vez más chicas hacia la punta.
const TALLO: readonly [Punto, Punto, Punto, Punto] = [[27.6, 14.8], [22, 16.4], [12, 14.6], [3.6, 6.8]];

function enTallo(t: number): Punto {
  const u = 1 - t;
  const en = (i: 0 | 1) => u * u * u * TALLO[0][i] + 3 * u * u * t * TALLO[1][i] + 3 * u * t * t * TALLO[2][i] + t * t * t * TALLO[3][i];
  return [en(0), en(1)];
}

/** Hacia dónde va el tallo en ese punto, en grados. */
function rumbo(t: number): number {
  const u = 1 - t;
  const en = (i: 0 | 1) => 3 * u * u * (TALLO[1][i] - TALLO[0][i]) + 6 * u * t * (TALLO[2][i] - TALLO[1][i]) + 3 * t * t * (TALLO[3][i] - TALLO[2][i]);
  return grados(en(1), en(0));
}

function Rama({ espejo = false }: { espejo?: boolean }) {
  return (
    <g transform={espejo ? "translate(60 0) scale(-1 1)" : undefined}>
      <path d={`M${TALLO[0].join(" ")}C${TALLO[1].join(" ")} ${TALLO[2].join(" ")} ${TALLO[3].join(" ")}`} fill="none" stroke="currentColor" strokeWidth="0.3" strokeLinecap="round" />
      <g fill="currentColor">
        {[0.1, 0.24, 0.38, 0.52, 0.66, 0.8].map((t, i) => hoja(`${t}`, enTallo(t), rumbo(t) + (i % 2 ? -38 : 38), 1 - t * 0.3))}
        {hoja("punta", enTallo(1), rumbo(1), 0.72)}
      </g>
    </g>
  );
}

// La corona de laurel: media corona de cada lado, que se cruzan abajo y dejan
// la corona abierta arriba. En cada nudo sale una hoja hacia afuera y otra
// hacia adentro. Los ángulos van como en el transportador: 270° es abajo.
const RADIO = 9.2;
const enCorona = (angulo: number): Punto => {
  const a = (angulo * Math.PI) / 180;
  return [RADIO * Math.cos(a), -RADIO * Math.sin(a)];
};
/** Hacia dónde sube la media corona izquierda en ese ángulo, en grados. */
const rumboCorona = (angulo: number) => {
  const a = (angulo * Math.PI) / 180;
  return grados(Math.cos(a), Math.sin(a));
};

function MediaCorona({ espejo = false }: { espejo?: boolean }) {
  const [desde, hasta] = [enCorona(284), enCorona(112)];
  const nudos = Array.from({ length: 9 }, (_, i) => 266 - i * 18.5);
  return (
    <g transform={espejo ? "scale(-1 1)" : undefined}>
      <path d={`M${desde[0].toFixed(2)} ${desde[1].toFixed(2)}A${RADIO} ${RADIO} 0 0 1 ${hasta[0].toFixed(2)} ${hasta[1].toFixed(2)}`} fill="none" stroke="currentColor" strokeWidth="0.3" strokeLinecap="round" />
      <g fill="currentColor">
        {nudos.flatMap((angulo, i) => {
          const escala = 0.8 - i * 0.03;
          return [
            hoja(`afuera-${i}`, enCorona(angulo), rumboCorona(angulo) - 34, escala),
            hoja(`adentro-${i}`, enCorona(angulo), rumboCorona(angulo) + 34, escala * 0.9),
          ];
        })}
        {hoja("punta", enCorona(112), rumboCorona(112), 0.5)}
      </g>
    </g>
  );
}

/** El birrete de la tarjeta de WhatsApp (lib/ornamentosTarjeta), en línea fina. */
function Birrete() {
  return (
    <g transform="translate(0 -0.75) scale(0.033)" stroke="var(--tinta)" strokeWidth="9.5" strokeLinejoin="round" strokeLinecap="round" fill="none">
      <path d={BIRRETE.casquete} />
      <path d={BIRRETE.bandaCasquete} />
      {/* el tablero tapa el casquete que queda detrás */}
      <path d={BIRRETE.tablero} fill="#fff" />
      <path d={BIRRETE.canto} />
      <path d={BIRRETE.cordon} stroke="var(--acento)" />
      <path d={BIRRETE.borla + BIRRETE.boton} fill="var(--acento)" stroke="none" />
    </g>
  );
}

function Adorno({ tipo, emblema }: { tipo: AdornoImpreso; emblema: DatosImpresos["emblema"] }) {
  if (tipo === "ninguno") return null;
  if (tipo === "olivo") {
    return (
      <svg className="inv-adorno olivo" viewBox="0 3 60 17" aria-hidden="true">
        <Rama />
        <Rama espejo />
        <path d="M30 11.2L31.4 13.4L30 15.6L28.6 13.4Z" fill="currentColor" />
      </svg>
    );
  }
  return (
    <svg className="inv-adorno laurel" viewBox="-13 -13 26 26" aria-hidden="true">
      <MediaCorona />
      <MediaCorona espejo />
      {emblema.birrete ? <Birrete /> : (
        <text x="0.18" y="2.35" textAnchor="middle" fontSize="7" fontWeight="600" letterSpacing="0.36" fill="var(--tinta)">{emblema.iniciales}</text>
      )}
    </svg>
  );
}

// El filete que separa: dos líneas, un rombo y una hojita de cada lado
const Filete = () => (
  <svg className="inv-filete" viewBox="0 0 44 2" aria-hidden="true">
    <path d="M0 1H15.4M28.6 1H44" fill="none" stroke="var(--acento)" strokeWidth="0.16" />
    <g fill="var(--acento)">
      <path d="M22 0.1L23.5 1L22 1.9L20.5 1Z" />
      <path d={HOJA} transform="translate(19.6 1) rotate(180) scale(0.62)" />
      <path d={HOJA} transform="translate(24.4 1) scale(0.62)" />
    </g>
  </svg>
);

// ── El código QR ─────────────────────────────────────────────────────────────
// Dibujado acá, sin servicios externos: el enlace personal del invitado no sale
// del navegador. Es el mismo que va por WhatsApp, así un familiar confirma por
// él y la puerta lo puede escanear. Cada tramo oscuro de una fila es un solo
// rectángulo, para que el dibujo pese poco aunque haya muchas hojas.
function Qr({ texto }: { texto: string }) {
  const { d, lado } = useMemo(() => {
    const qr = qrcode(0, "M");
    qr.addData(texto);
    qr.make();
    const lado = qr.getModuleCount();
    let d = "";
    for (let f = 0; f < lado; f++) {
      for (let c = 0; c < lado; c++) {
        if (!qr.isDark(f, c)) continue;
        let fin = c;
        while (fin + 1 < lado && qr.isDark(f, fin + 1)) fin++;
        d += `M${c} ${f}h${fin - c + 1}v1h-${fin - c + 1}z`;
        c = fin;
      }
    }
    return { d, lado };
  }, [texto]);
  return (
    <svg viewBox={`0 0 ${lado} ${lado}`} shapeRendering="crispEdges" role="img" aria-label="Código QR para confirmar">
      <path d={d} fill="currentColor" />
    </svg>
  );
}

// ── Que todo entre ───────────────────────────────────────────────────────────
// Los renglones se reparten en el alto del marco. Si un nombre o una dirección
// muy largos hacen que no entren, el contenido se achica entero —como haría una
// imprenta— en vez de pisar el marco o cortarse.
function useAjuste(huella: string) {
  const area = useRef<HTMLDivElement>(null);
  const cuerpo = useRef<HTMLDivElement>(null);
  const [escala, setEscala] = useState(1);
  useLayoutEffect(() => {
    const medir = () => {
      const a = area.current, c = cuerpo.current;
      if (!a || !c || !a.clientHeight) return;
      // Las transformaciones no cambian estas medidas: se puede volver a medir sin que se retroalimente
      setEscala(c.offsetHeight - a.clientHeight > 1 ? Math.max(0.55, a.clientHeight / c.offsetHeight) : 1);
    };
    medir();
    // Con la letra definitiva los renglones miden otra cosa
    const fuentes = document.fonts;
    fuentes?.ready.then(medir).catch(() => {});
    fuentes?.addEventListener?.("loadingdone", medir);
    return () => fuentes?.removeEventListener?.("loadingdone", medir);
  }, [huella]);
  return { area, cuerpo, escala };
}

// ── La invitación ────────────────────────────────────────────────────────────
export function InvitacionImpresa({ datos: d, enlace, formato, tinta, adorno }: Estilo & { datos: DatosImpresos; enlace?: string | null }) {
  const { area, cuerpo, escala } = useAjuste(`${JSON.stringify(d)}|${adorno}|${enlace ? "qr" : ""}|${formato.id}`);
  const variables = { "--u": `${unidadDe(formato.id)}in`, "--tinta": tinta.tinta, "--suave": tinta.suave, "--acento": tinta.acento } as CSSProperties;

  return (
    <article className="inv" style={variables}>
      <Marco />
      <div className="inv-area" ref={area}>
        <div className="inv-cuerpo" ref={cuerpo} style={escala < 1 ? { transform: `scale(${escala})` } : undefined}>
          {(adorno !== "ninguno" || d.versiculo) && (
            <header>
              <Adorno tipo={adorno} emblema={d.emblema} />
              {d.versiculo && (
                <blockquote className={`inv-versiculo ${d.tamanoVersiculo}`}>
                  «{d.versiculo.texto}»
                  <cite>{d.versiculo.cita}</cite>
                </blockquote>
              )}
            </header>
          )}

          <section>
            <p className="inv-script">{d.tituloScript}</p>
            {d.honor && <p className="inv-honor">{d.honor}</p>}
            <h2 className="inv-nombre">{d.nombreLineas.map((linea) => <span key={linea}>{linea}</span>)}</h2>
            {d.carrera && <p className="inv-carrera">{d.carrera}</p>}
            {d.institucion && <p className="inv-institucion">{d.institucion}</p>}
          </section>

          <Filete />

          <section>
            <p className="inv-invita">{d.invita}</p>
            {d.invitado ? <p className="inv-invitado">{d.invitado}</p> : <p className="inv-renglon" />}
            {d.pases && <p className="inv-pases"><span>{d.pases}</span></p>}
          </section>

          <section>
            {d.fecha && (
              <>
                <div className="inv-fecha">
                  <span className="inv-fecha-lado">{d.fecha.semana}</span>
                  <span className="inv-fecha-dia">{d.fecha.dia}</span>
                  <span className="inv-fecha-lado">{d.fecha.mes}</span>
                </div>
                <p className="inv-anio">{d.fecha.anio}</p>
              </>
            )}
            {d.hora && <p className="inv-hora">{d.hora}</p>}
            {d.lugar && <p className="inv-lugar">{d.lugar}</p>}
            {d.direccion && <p className="inv-direccion">{d.direccion}</p>}
            {d.referencia && <p className="inv-referencia">{d.referencia}</p>}
          </section>

          {d.firma && <p className="inv-firma">{d.firma}</p>}

          <footer className={`inv-pie${enlace ? " con-qr" : ""}`}>
            {enlace && (
              <div className="inv-qr">
                <Qr texto={enlace} />
                <span>Escanee para confirmar</span>
              </div>
            )}
            <div className="inv-confirmar">
              <p className="inv-rsvp">{d.confirmar}</p>
              {d.contacto && <p className="inv-contacto">{d.contacto}</p>}
              <p className="inv-logistica">{d.logistica}</p>
            </div>
          </footer>
        </div>
      </div>
    </article>
  );
}

// ── La vista previa ──────────────────────────────────────────────────────────
/** Un papel del tamaño del recorte, a tamaño real y achicado para que entre en la pantalla. */
export function VistaPapel({ formato, children }: { formato: Formato; children: ReactNode }) {
  const marco = useRef<HTMLDivElement>(null);
  const [escala, setEscala] = useState(0);
  useLayoutEffect(() => {
    const el = marco.current;
    if (!el) return;
    const medir = () => setEscala(el.clientWidth / (formato.ancho * 96)); // 1 pulgada son 96 px de CSS
    medir();
    const observador = new ResizeObserver(medir);
    observador.observe(el);
    return () => observador.disconnect();
  }, [formato.ancho]);
  return (
    <div ref={marco} className="im-papel" style={{ aspectRatio: `${formato.ancho} / ${formato.alto}` }}>
      <div className="im-papel-hoja" style={{ width: `${formato.ancho}in`, height: `${formato.alto}in`, transform: `scale(${escala})`, visibility: escala ? "visible" : "hidden" }}>
        {children}
      </div>
    </div>
  );
}

// ── Las hojas ────────────────────────────────────────────────────────────────
/**
 * Lo que va a la impresora: hojas carta con las invitaciones acomodadas (2 por
 * hoja, 1 o 4) y unas marquitas en el borde que dicen por dónde cortar. En la
 * pantalla no se ven —están para medirse y para Ctrl+P—; en papel son lo único.
 */
export function HojasImpresas({ invitaciones, formato, tinta, adorno }: Estilo & { invitaciones: InvitacionLista[] }) {
  const acostada = formato.hoja === "horizontal";
  const hoja: CSSProperties = {
    width: `${acostada ? 11 : 8.5}in`,
    height: `${acostada ? 8.5 : 11}in`,
    gridTemplateColumns: `repeat(${formato.columnas}, ${formato.ancho}in)`,
    gridAutoRows: `${formato.alto}in`,
  };
  return (
    <div className="im-hojas" aria-hidden="true">
      <style>{`@page{size:letter ${acostada ? "landscape" : "portrait"};margin:0}`}</style>
      {enHojas(invitaciones, formato.porHoja).map((grupo) => (
        <section key={grupo[0].clave} className="im-hoja" style={hoja}>
          {grupo.map((inv) => (
            <div key={inv.clave} className="im-celda">
              <InvitacionImpresa datos={inv.datos} enlace={inv.enlace} formato={formato} tinta={tinta} adorno={adorno} />
            </div>
          ))}
          {formato.columnas > 1 && <><i className="im-guia v arriba" /><i className="im-guia v abajo" /></>}
          {formato.porHoja > formato.columnas && <><i className="im-guia h izq" /><i className="im-guia h der" /></>}
        </section>
      ))}
    </div>
  );
}

// ── Estilos ──────────────────────────────────────────────────────────────────
const u = (n: number) => `calc(var(--u)*${n})`;

/** La letra de la invitación (va primera en la hoja de estilos: es un @import). */
export const LETRAS_INVITACION = "@import url('https://fonts.googleapis.com/css2?family=Great+Vibes&family=Cormorant+Garamond:ital,wght@0,500;0,600;0,700;1,500;1,600&family=DM+Sans:opsz,wght@9..40,400;9..40,500;9..40,600;9..40,700&display=swap');";

export const ESTILOS_INVITACION = `
.inv{position:relative;flex:none;overflow:hidden;width:${u(LIENZO.ancho)};height:${u(LIENZO.alto)};background:#fff;color:var(--tinta);font-family:'Cormorant Garamond','EB Garamond',Georgia,'Times New Roman',serif;font-weight:500;font-variant-numeric:lining-nums;text-align:center;-webkit-font-smoothing:auto}
.inv *{margin:0;padding:0;box-sizing:border-box}
.inv-marco{position:absolute;inset:0;width:100%;height:100%}
.inv-area{position:absolute;top:${u(9.7)};bottom:${u(9.5)};left:${u(11)};right:${u(11)}}
.inv-cuerpo{display:flex;flex-direction:column;justify-content:space-between;gap:${u(1.5)};min-height:100%;transform-origin:50% 0}

.inv-adorno{display:block;margin:0 auto;color:var(--acento)}
.inv-adorno.laurel{width:${u(15.6)};height:${u(15.6)};margin-top:${u(-1)}}
.inv-adorno.olivo{width:${u(33)};height:${u(9.35)}}
.inv-versiculo{max-width:${u(74)};margin:${u(1.3)} auto 0;font-style:italic;line-height:1.27;text-wrap:balance}
.inv-versiculo.corto{font-size:${u(3.2)}}
.inv-versiculo.medio{font-size:${u(2.8)}}
.inv-versiculo.largo{font-size:${u(2.45)}}
.inv-versiculo cite{display:block;margin-top:${u(0.9)};font-style:normal;font-weight:700;font-size:${u(1.6)};letter-spacing:${u(0.38)};text-indent:${u(0.38)};text-transform:uppercase;color:var(--acento)}

.inv-script{font-family:'Great Vibes','Snell Roundhand','Apple Chancery',cursive;font-size:${u(7.8)};font-weight:400;line-height:1.08;color:var(--acento)}
.inv-honor{margin-top:${u(0.9)};font-size:${u(1.65)};font-weight:700;letter-spacing:${u(0.6)};text-transform:uppercase;color:var(--suave)}
/* un filete corto a cada lado de la frase */
.inv-honor::before,.inv-honor::after{content:"";display:inline-block;vertical-align:middle;width:${u(6)};height:${u(0.13)};margin-bottom:${u(0.25)};background:var(--acento)}
.inv-honor::before{margin-right:${u(1.5)}}
/* la última letra ya trae su espacio de separación a la derecha */
.inv-honor::after{margin-left:${u(0.9)}}
.inv-nombre{margin-top:${u(0.8)};font-size:${u(6.1)};font-weight:600;line-height:1.05;letter-spacing:.015em}
.inv-nombre span{display:block}
.inv-carrera{margin-top:${u(1.2)};font-size:${u(2.8)};font-style:italic;line-height:1.2;text-wrap:balance}
.inv-institucion{margin-top:${u(0.8)};font-size:${u(1.7)};font-weight:700;letter-spacing:${u(0.34)};text-transform:uppercase;line-height:1.35;color:var(--suave);text-wrap:balance}

.inv-filete{display:block;flex:none;margin:0 auto;width:${u(44)};height:${u(2)}}

.inv-invita{font-size:${u(2.7)};font-style:italic;color:var(--suave)}
.inv-invitado{margin-top:${u(0.5)};font-size:${u(4.5)};font-weight:700;line-height:1.14;text-wrap:balance}
.inv-renglon{width:${u(64)};height:${u(6.4)};margin:0 auto;border-bottom:${u(0.16)} solid var(--suave)}
.inv-pases{margin-top:${u(1.3)};line-height:1}
.inv-pases span{display:inline-block;padding:${u(0.55)} ${u(2.2)} ${u(0.5)} ${u(2.56)};border:${u(0.15)} solid var(--acento);border-radius:${u(9)};font-size:${u(1.55)};font-weight:700;letter-spacing:${u(0.36)};text-transform:uppercase;color:var(--acento)}

.inv-fecha{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;column-gap:${u(3)};max-width:${u(70)};margin:0 auto}
.inv-fecha-lado{padding:${u(0.8)} 0 ${u(0.65)};border-top:${u(0.15)} solid var(--acento);border-bottom:${u(0.15)} solid var(--acento);font-size:${u(1.95)};font-weight:700;letter-spacing:${u(0.5)};text-indent:${u(0.5)};text-transform:uppercase}
.inv-fecha-dia{font-size:${u(8.6)};line-height:.86;font-variant-numeric:lining-nums}
.inv-anio{margin-top:${u(0.6)};font-size:${u(1.9)};font-weight:700;letter-spacing:${u(0.7)};text-indent:${u(0.7)};color:var(--suave);font-variant-numeric:lining-nums}
.inv-hora{margin-top:${u(1.2)};font-size:${u(2.75)};font-style:italic}
.inv-lugar{margin-top:${u(1.5)};font-size:${u(3.15)};font-weight:700;line-height:1.14;text-wrap:balance}
.inv-direccion{margin-top:${u(0.35)};font-size:${u(2.25)};line-height:1.22;color:var(--suave);text-wrap:balance}
.inv-referencia{margin-top:${u(0.2)};font-size:${u(2.1)};font-style:italic;line-height:1.22;color:var(--suave);text-wrap:balance}

.inv-firma{font-family:'Great Vibes','Snell Roundhand','Apple Chancery',cursive;font-size:${u(4.6)};font-weight:400;line-height:1.1;color:var(--acento)}

/* El pie es un recuadro aparte, como el talón de confirmación de una invitación de imprenta */
.inv-pie{display:flex;align-items:center;justify-content:center;gap:${u(3)};padding:${u(1.5)} ${u(2.6)};border:${u(0.14)} solid var(--acento);border-radius:${u(1.5)}}
.inv-pie.con-qr{text-align:left;padding-left:${u(1.8)}}
.inv-qr{flex:none;width:${u(12.6)};text-align:center}
.inv-qr svg{display:block;width:${u(12.6)};height:${u(12.6)};color:var(--tinta)}
.inv-qr span{display:block;margin-top:${u(0.7)};font-family:'DM Sans',system-ui,sans-serif;font-size:${u(1.12)};font-weight:700;letter-spacing:${u(0.12)};text-transform:uppercase;line-height:1.2;color:var(--suave)}
.inv-confirmar{min-width:0}
.inv-rsvp{font-size:${u(2.45)};font-weight:700;line-height:1.2;text-wrap:balance}
.inv-contacto{margin-top:${u(0.3)};font-size:${u(2.45)};font-weight:600;line-height:1.2}
.inv-logistica{margin-top:${u(0.8)};font-size:${u(2.15)};font-style:italic;line-height:1.22;color:var(--suave);text-wrap:balance}

.im-papel{position:relative;width:100%;overflow:hidden;background:#fff;border-radius:3px;box-shadow:0 1px 2px rgba(15,23,42,.14),0 22px 44px -20px rgba(15,23,42,.5)}
.im-papel-hoja{position:absolute;left:0;top:0;display:grid;place-items:center;transform-origin:0 0}
.im-hoja{position:relative;display:grid;overflow:hidden;background:#fff}
.im-celda{display:grid;place-items:center;overflow:hidden}
.im-guia{position:absolute;background:#8A8F98}
.im-guia.v{left:50%;width:.6pt;height:.2in;margin-left:-.3pt}
.im-guia.h{top:50%;height:.6pt;width:.2in;margin-top:-.3pt}
.im-guia.arriba{top:.08in}
.im-guia.abajo{bottom:.08in}
.im-guia.izq{left:.08in}
.im-guia.der{right:.08in}

/* En la pantalla las hojas existen (se miden y están listas para Ctrl+P) pero no ocupan lugar */
@media screen{.im-hojas{position:absolute;left:0;top:0;width:0;height:0;overflow:hidden;visibility:hidden}}

@media print{
  html,body{display:block!important;width:auto!important;height:auto!important;min-height:0!important;margin:0!important;padding:0!important;background:#fff!important}
  /* Solo las hojas: ni la pantalla de opciones ni los avisos flotantes de la app */
  .im-pantalla,.evorix-toast,.fs-sheet,body>[style*="fixed"]{display:none!important}
  .im{display:block!important;min-height:0!important;margin:0!important;padding:0!important;background:#fff!important}
  .im-hoja{break-after:page;page-break-after:always;break-inside:avoid}
  .im-hoja:last-child{break-after:auto;page-break-after:auto}
  .im-hojas,.im-hojas *{-webkit-print-color-adjust:exact;print-color-adjust:exact}
}
`;
