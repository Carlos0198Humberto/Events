"use client";
// ─── Invitaciones para imprimir ───────────────────────────────────────────────
//
// Para los invitados que no tienen teléfono (o no usan WhatsApp): la misma
// invitación, en papel, con su versículo. Sale por la impresora de casa o se
// guarda en PDF para llevarla a una imprenta. El organizador elige a quién, el
// tamaño, la tinta y el versículo; eso queda guardado en este navegador, por
// evento (no toca la base de datos).
//
// Los textos y las medidas viven en lib/invitacionImpresa (con sus tests) y el
// dibujo en ./InvitacionImpresa. Acá solo se cargan los datos y se elige.

import { useDeferredValue, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { toast } from "@/app/components/Toast";
import { IcoImpresora } from "@/app/components/Iconos";
import { conReintentos, esErrorPasajero } from "@/lib/altaInvitado";
import {
  ADORNOS_IMPRESOS, datosImpresos, formatoDe, FORMATOS_IMPRESION, MAX_CONTACTO, MAX_EN_BLANCO, opcionesImpresion,
  paraImprimirPorDefecto, sinTelefono, TINTAS_IMPRESAS, tintaDe, versiculoImpreso,
  type EventoImpreso, type InvitadoImprimible, type OpcionesImpresion,
} from "@/lib/invitacionImpresa";
import { versiculoDeEvento } from "@/lib/tarjetaInvitacion";
import { versiculosPara, type Versiculo } from "@/lib/versiculos";
import { ESTILOS_INVITACION, HojasImpresas, InvitacionImpresa, LETRAS_INVITACION, VistaPapel, type InvitacionLista } from "./InvitacionImpresa";

type Evento = EventoImpreso & { id: string };
type Invitado = InvitadoImprimible & { id: string; token: string; estado?: string | null };

const claveGuardado = (id: string) => `evorix_impresion_${id}`;
const sinAcentos = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const mismo = (a: Versiculo | null | undefined, b: Versiculo | null | undefined) => !!a && !!b && a.cita === b.cita && a.texto === b.texto;
const cuantas = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

export default function ImprimirInvitaciones() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [evento, setEvento] = useState<Evento | null>(null);
  const [lista, setLista] = useState<Invitado[]>([]);
  const [carga, setCarga] = useState<"cargando" | "lista" | "error">("cargando");
  const [intento, setIntento] = useState(0);
  const [opciones, setOpciones] = useState<OpcionesImpresion | null>(null);
  const [elegidos, setElegidos] = useState<Set<string>>(() => new Set());
  const [busqueda, setBusqueda] = useState("");
  // El versículo que escribe el organizador (null = eligió uno de la lista)
  const [propio, setPropio] = useState<Versiculo | null>(null);
  const [pagina, setPagina] = useState(0);
  const [origen, setOrigen] = useState("");

  useEffect(() => {
    let vivo = true;
    (async () => {
      setCarga("cargando");
      // La sesión se lee del navegador: no le suma una consulta a la base
      const { data: sesion } = await supabase.auth.getSession();
      if (!vivo) return;
      if (!sesion.session) { router.push("/auth/login"); return; }

      // La base a veces tarda de más (lib/altaInvitado): lo pasajero se reintenta solo
      const ev = await conReintentos<Evento>(() => supabase.from("eventos").select("*").eq("id", id).single());
      const base = "id, nombre, token, telefono, num_personas, cupo_elije_invitado, estado";
      const pedir = (columnas: string) => conReintentos<unknown>(() => supabase.from("invitados").select(columnas).eq("evento_id", id).order("nombre"));
      let filas = await pedir(`${base}, a_distancia`);
      // Sin la columna a_distancia (supabase-distancia.sql) la lista carga igual
      if (filas.error && !esErrorPasajero(filas.error)) filas = await pedir(base);
      if (!vivo) return;
      if (ev.error || !ev.data || filas.error) { setCarga("error"); return; }

      const invitados = ((filas.data ?? []) as Invitado[]).filter((i) => i.token);
      let guardado: unknown = null;
      try { guardado = JSON.parse(localStorage.getItem(claveGuardado(id)) ?? "null"); } catch { /* navegador sin almacenamiento: arranca con lo de siempre */ }
      const o = opcionesImpresion(guardado, ev.data);
      const conocidos = [versiculoDeEvento(ev.data), ...versiculosPara(ev.data.tipo)];

      setEvento(ev.data);
      setLista(invitados);
      setOpciones(o);
      setPropio(o.versiculo && !conocidos.some((v) => mismo(v, o.versiculo)) ? o.versiculo : null);
      setElegidos(new Set(paraImprimirPorDefecto(invitados).map((i) => i.id)));
      setOrigen(window.location.origin);
      setCarga("lista");
    })();
    return () => { vivo = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, intento]);

  useEffect(() => {
    if (!opciones) return;
    try { localStorage.setItem(claveGuardado(id), JSON.stringify(opciones)); } catch { /* sin almacenamiento, no se guarda */ }
  }, [id, opciones]);

  // El nombre con que el navegador propone guardar el PDF. Se pone recién al
  // imprimir (también con Ctrl+P): el título de la pestaña lo maneja Next y
  // pisa lo que se le ponga antes.
  useEffect(() => {
    if (!evento) return;
    let antes = document.title;
    const poner = () => { antes = document.title; document.title = `Invitaciones - ${evento.nombre}`; };
    const sacar = () => { document.title = antes; };
    window.addEventListener("beforeprint", poner);
    window.addEventListener("afterprint", sacar);
    return () => { window.removeEventListener("beforeprint", poner); window.removeEventListener("afterprint", sacar); };
  }, [evento]);

  const cambiar = (parcial: Partial<OpcionesImpresion>) => setOpciones((o) => (o ? { ...o, ...parcial } : o));

  // Las invitaciones que salen, en orden: las que llevan nombre y después las en blanco
  const invitaciones = useMemo<InvitacionLista[]>(() => {
    if (!evento || !opciones) return [];
    const conNombre = lista.filter((i) => elegidos.has(i.id)).map((i) => ({
      clave: i.id,
      datos: datosImpresos(evento, i, opciones),
      enlace: opciones.qr && origen ? `${origen}/confirmar/${i.token}` : null,
    }));
    const enBlanco = Array.from({ length: opciones.enBlanco }, (_, n) => ({ clave: `en-blanco-${n}`, datos: datosImpresos(evento, null, opciones), enlace: null }));
    return [...conNombre, ...enBlanco];
  }, [evento, opciones, lista, elegidos, origen]);
  // Las hojas (pueden ser decenas) se redibujan cuando hay un respiro: escribir no se traba
  const paraHojas = useDeferredValue(invitaciones);

  const sugeridos = useMemo(() => {
    if (!evento) return [];
    const delEvento = versiculoDeEvento(evento);
    const delTipo = versiculosPara(evento.tipo);
    return delEvento && !delTipo.some((v) => mismo(v, delEvento)) ? [delEvento, ...delTipo] : delTipo;
  }, [evento]);

  async function imprimir() {
    if (!invitaciones.length) { toast.info("Elegí al menos un invitado o agregá copias en blanco"); return; }
    try { await document.fonts.ready; } catch { /* sale con la letra que haya */ }
    // Un respiro para que las hojas terminen de dibujarse con lo último que se eligió
    await new Promise((listo) => setTimeout(listo, 120));
    window.print();
  }

  const barra = (
    <header className="im-barra">
      <Link href={`/eventos/${id}/invitados`} className="im-volver">← Volver</Link>
      <div className="im-titulos">
        <p className="im-kicker">{evento?.nombre ?? "Invitaciones"}</p>
        <h1>Invitaciones para imprimir</h1>
      </div>
    </header>
  );

  if (carga !== "lista" || !evento || !opciones) {
    return (
      <main className="im">
        <style>{LETRAS_INVITACION + ESTILOS}</style>
        <div className="im-pantalla">
          {barra}
          <div className="im-cuerpo solo">
            {carga === "error" ? (
              <div className="im-aviso">
                <b>No se pudieron cargar los invitados</b>
                La base de datos tardó demasiado en responder. Esperá un minuto y probá de nuevo.
                <button type="button" className="im-btn principal" onClick={() => setIntento((n) => n + 1)}>Reintentar</button>
              </div>
            ) : (
              <div className="im-cargando" aria-label="Cargando" />
            )}
          </div>
        </div>
      </main>
    );
  }

  const formato = formatoDe(opciones.formato);
  const tinta = tintaDe(opciones.tinta);
  const versiculo = versiculoImpreso(evento, opciones.versiculo);
  const sinTel = paraImprimirPorDefecto(lista);
  const filtro = sinAcentos(busqueda.trim());
  const visibles = filtro ? lista.filter((i) => sinAcentos(i.nombre).includes(filtro)) : lista;
  const hojas = Math.ceil(invitaciones.length / formato.porHoja);
  const indice = Math.min(pagina, Math.max(0, invitaciones.length - 1));
  const muestra: InvitacionLista = invitaciones[indice] ?? { clave: "muestra", datos: datosImpresos(evento, null, opciones), enlace: null };

  const elegir = (ids: string[]) => { setElegidos(new Set(ids)); setPagina(0); };
  const alternar = (invitadoId: string) => setElegidos((antes) => {
    const s = new Set(antes);
    if (s.has(invitadoId)) s.delete(invitadoId); else s.add(invitadoId);
    return s;
  });
  const copias = (n: number) => cambiar({ enBlanco: Math.min(MAX_EN_BLANCO, Math.max(0, n)) });
  const escribirPropio = (v: Versiculo) => { setPropio(v); cambiar({ versiculo: v }); };

  return (
    <main className="im">
      <style>{LETRAS_INVITACION + ESTILOS + ESTILOS_INVITACION}</style>

      <div className="im-pantalla">
        {barra}

        <div className="im-cuerpo">
          <aside className="im-muestra">
            <VistaPapel formato={formato}>
              <InvitacionImpresa datos={muestra.datos} enlace={muestra.enlace} formato={formato} tinta={tinta} adorno={opciones.adorno} />
            </VistaPapel>
            {invitaciones.length > 1 ? (
              <div className="im-paginas">
                <button type="button" className="im-flecha" onClick={() => setPagina(Math.max(0, indice - 1))} disabled={indice === 0} aria-label="Invitación anterior">‹</button>
                <span>{muestra.datos.invitado ?? "Copia en blanco"} · {indice + 1} de {invitaciones.length}</span>
                <button type="button" className="im-flecha" onClick={() => setPagina(Math.min(invitaciones.length - 1, indice + 1))} disabled={indice >= invitaciones.length - 1} aria-label="Invitación siguiente">›</button>
              </div>
            ) : (
              <p className="im-pie-muestra">{invitaciones.length ? muestra.datos.invitado ?? "Copia en blanco, para escribir el nombre a mano" : "Así se ve una copia en blanco. Elegí a quién imprimirle."}</p>
            )}
          </aside>

          <div className="im-opciones">
            <p className="im-intro">
              Para quien no tiene teléfono o no usa WhatsApp: la misma invitación, en papel.
              Va de usted, lleva el versículo y dice con quién confirmar.
            </p>

            <section className="im-seccion">
              <h2>¿Para quién?</h2>
              <div className="im-rapidos">
                <button type="button" className="im-btn" onClick={() => elegir(sinTel.map((i) => i.id))}>Sin teléfono ({sinTel.length})</button>
                <button type="button" className="im-btn" onClick={() => elegir(lista.map((i) => i.id))}>Todos ({lista.length})</button>
                <button type="button" className="im-btn" onClick={() => elegir([])}>Ninguno</button>
              </div>
              {!sinTel.length && lista.length > 0 && (
                <p className="im-nota">Todos tus invitados tienen teléfono. Igual podés elegir a quién dársela en papel, o sacar copias en blanco.</p>
              )}
              {lista.length > 8 && (
                <input className="im-campo" type="search" placeholder="Buscar un invitado" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
              )}
              {lista.length ? (
                <ul className="im-lista">
                  {visibles.map((i) => (
                    <li key={i.id}>
                      <label className={`im-fila${elegidos.has(i.id) ? " marcada" : ""}`}>
                        <input type="checkbox" checked={elegidos.has(i.id)} onChange={() => alternar(i.id)} />
                        <span className="im-fila-texto">
                          <b>{i.nombre}</b>
                          <small>{sinTelefono(i) ? "Sin teléfono" : i.telefono}{i.a_distancia ? " · A distancia" : ""}</small>
                        </span>
                        {i.estado === "confirmado" && <span className="im-chip si">Confirmó</span>}
                        {i.estado === "rechazado" && <span className="im-chip no">No va</span>}
                      </label>
                    </li>
                  ))}
                  {!visibles.length && <li className="im-nota">Nadie con ese nombre.</li>}
                </ul>
              ) : (
                <p className="im-nota">Todavía no hay invitados en la lista. Podés sacar copias en blanco y escribir los nombres a mano.</p>
              )}

              <div className="im-copias">
                <div>
                  <b>Copias en blanco</b>
                  <small>Con el renglón del nombre vacío, para escribirlo a mano.</small>
                </div>
                <div className="im-contador">
                  <button type="button" onClick={() => copias(opciones.enBlanco - 1)} disabled={opciones.enBlanco <= 0} aria-label="Una copia menos">−</button>
                  <output>{opciones.enBlanco}</output>
                  <button type="button" onClick={() => copias(opciones.enBlanco + 1)} disabled={opciones.enBlanco >= MAX_EN_BLANCO} aria-label="Una copia más">+</button>
                </div>
              </div>
            </section>

            <section className="im-seccion">
              <h2>Tamaño</h2>
              <div className="im-tarjetas">
                {FORMATOS_IMPRESION.map((f) => (
                  <button key={f.id} type="button" className={`im-tarjeta${f.id === formato.id ? " activa" : ""}`} aria-pressed={f.id === formato.id} onClick={() => cambiar({ formato: f.id })}>
                    <b>{f.nombre}</b>
                    <small>{f.detalle}</small>
                  </button>
                ))}
              </div>
              <p className="im-nota">Siempre en hoja carta. Para personas mayores conviene Media carta o Carta completa: la letra sale más grande.</p>
            </section>

            <section className="im-seccion">
              <h2>Estilo</h2>
              <div className="im-tintas">
                {TINTAS_IMPRESAS.map((t) => (
                  <button key={t.id} type="button" className={`im-tinta${t.id === tinta.id ? " activa" : ""}`} aria-pressed={t.id === tinta.id} onClick={() => cambiar({ tinta: t.id })}>
                    <span className="im-gota" aria-hidden="true" style={{ background: `linear-gradient(135deg, ${t.tinta} 50%, ${t.acento} 50%)` }} />
                    {t.nombre}
                  </button>
                ))}
              </div>
              <div className="im-rapidos">
                {ADORNOS_IMPRESOS.map((a) => (
                  <button key={a.id} type="button" className={`im-btn${a.id === opciones.adorno ? " activo" : ""}`} aria-pressed={a.id === opciones.adorno} onClick={() => cambiar({ adorno: a.id })}>{a.nombre}</button>
                ))}
              </div>
            </section>

            <section className="im-seccion">
              <h2>Versículo</h2>
              <p className="im-nota">Reina-Valera 1960. Va arriba, debajo del adorno.</p>
              <div className="im-versiculos">
                {sugeridos.map((v) => {
                  const activo = !propio && mismo(v, versiculo);
                  return (
                    <button key={v.cita} type="button" className={`im-versiculo${activo ? " activo" : ""}`} aria-pressed={activo} onClick={() => { setPropio(null); cambiar({ versiculo: v }); }}>
                      <span>«{v.texto}»</span>
                      <small>{v.cita}</small>
                    </button>
                  );
                })}
                <button type="button" className={`im-versiculo simple${propio ? " activo" : ""}`} aria-pressed={!!propio} onClick={() => escribirPropio(propio ?? { texto: "", cita: "" })}>Escribir otro versículo</button>
                {propio && (
                  <div className="im-propio">
                    <textarea className="im-campo" rows={3} maxLength={260} placeholder="Texto del versículo" value={propio.texto} onChange={(e) => escribirPropio({ ...propio, texto: e.target.value })} />
                    <input className="im-campo" maxLength={40} placeholder="Cita, por ejemplo: Salmos 23:1" value={propio.cita} onChange={(e) => escribirPropio({ ...propio, cita: e.target.value })} />
                    {!(propio.texto.trim() && propio.cita.trim()) && <p className="im-nota">Mientras falte el texto o la cita, se imprime el versículo del evento.</p>}
                  </div>
                )}
                <button type="button" className={`im-versiculo simple${!propio && !versiculo ? " activo" : ""}`} aria-pressed={!propio && !versiculo} onClick={() => { setPropio(null); cambiar({ versiculo: null }); }}>Sin versículo</button>
              </div>
            </section>

            <section className="im-seccion">
              <h2>Para confirmar</h2>
              <label className="im-rotulo" htmlFor="im-contacto">¿Con quién confirman?</label>
              <input id="im-contacto" className="im-campo" maxLength={MAX_CONTACTO} placeholder="con Carlos, al 7000-0000" value={opciones.contacto} onChange={(e) => cambiar({ contacto: e.target.value })} />
              <p className="im-nota">Se imprime tal cual, debajo de «Favor de confirmar su asistencia». Quien no tiene teléfono necesita saber a quién avisarle.</p>
              <label className="im-interruptor">
                <input type="checkbox" checked={opciones.qr} onChange={(e) => cambiar({ qr: e.target.checked })} />
                <span><b>Código QR</b><small>El enlace personal de cada invitado: un familiar lo escanea y confirma por él, y sirve de entrada.</small></span>
              </label>
              <label className="im-interruptor">
                <input type="checkbox" checked={opciones.pases} onChange={(e) => cambiar({ pases: e.target.checked })} />
                <span><b>Mostrar los pases</b><small>«Pase para 2 personas», según el cupo de cada invitado.</small></span>
              </label>
            </section>

            <section className="im-seccion im-consejos">
              <h2>Para que salga bien</h2>
              <ul>
                <li>En la ventana de impresión: papel <b>Carta</b>, {formato.hoja === "horizontal" ? <>orientación <b>Horizontal</b>, </> : null}márgenes <b>Ninguno</b> y escala <b>100 %</b>.</li>
                <li>En opalina o cartulina blanca (de 120 g en adelante) queda como de imprenta.</li>
                <li>Para llevarla a una imprenta, elegí <b>Guardar como PDF</b> como destino.</li>
                {formato.porHoja > 1 && <li>Las marquitas grises del borde indican por dónde cortar.</li>}
              </ul>
            </section>
          </div>
        </div>

        <div className="im-accion">
          <div className="im-accion-dentro">
            <span>{invitaciones.length ? `${cuantas(invitaciones.length, "invitación", "invitaciones")} · ${cuantas(hojas, "hoja", "hojas")}` : "Nada para imprimir todavía"}</span>
            <button type="button" className="im-btn principal grande" onClick={imprimir} disabled={!invitaciones.length}>
              <IcoImpresora size={17} />Imprimir o guardar PDF
            </button>
          </div>
        </div>
      </div>

      <HojasImpresas invitaciones={paraHojas} formato={formato} tinta={tinta} adorno={opciones.adorno} />
    </main>
  );
}

const ESTILOS = `
.im{position:relative;min-height:100dvh;background:#F6F7FB;color:#0F172A;font-family:'DM Sans',system-ui,sans-serif}
.im-barra{position:sticky;top:0;z-index:5;display:flex;align-items:center;gap:14px;padding:12px 16px;background:#fff;border-bottom:1px solid rgba(15,23,42,.08)}
.im-volver{font-size:14px;font-weight:700;color:#4F46E5;text-decoration:none;white-space:nowrap}
.im-titulos{min-width:0}
.im-kicker{font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#64748B;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.im-barra h1{font-family:'Cormorant Garamond',Georgia,serif;font-size:24px;font-weight:600;line-height:1.1}
.im-cuerpo{display:grid;grid-template-columns:minmax(0,1fr);gap:18px;max-width:1040px;margin:0 auto;padding:16px 16px 28px}
.im-cuerpo.solo{max-width:560px}
.im-opciones{min-width:0}
.im-muestra{width:100%;max-width:340px;margin:0 auto}
@media (min-width:900px){
  .im-cuerpo{grid-template-columns:minmax(0,1fr) 380px;gap:28px;align-items:start}
  .im-cuerpo.solo{grid-template-columns:1fr}
  .im-muestra{order:2;max-width:none;position:sticky;top:78px}
}
.im-paginas{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:12px;font-size:12.5px;font-weight:600;color:#475569;text-align:center}
.im-paginas span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.im-flecha{flex:0 0 auto;width:34px;height:34px;border-radius:50%;border:1.5px solid rgba(15,23,42,.12);background:#fff;font-size:20px;line-height:1;color:#334155;cursor:pointer}
.im-flecha:disabled{opacity:.35;cursor:default}
.im-pie-muestra{margin-top:12px;font-size:12.5px;font-weight:600;color:#64748B;text-align:center;line-height:1.4}
.im-intro{font-size:14px;line-height:1.5;color:#475569;margin-bottom:14px}
.im-seccion{background:#fff;border:1px solid rgba(15,23,42,.08);border-radius:18px;padding:16px;margin-bottom:12px;box-shadow:0 10px 26px -22px rgba(15,23,42,.45)}
.im-seccion h2{font-family:'Cormorant Garamond',Georgia,serif;font-size:21px;font-weight:600;line-height:1.15;margin-bottom:10px}
.im-nota{font-size:12.5px;line-height:1.45;color:#64748B;margin:8px 0}
.im-rapidos{display:flex;flex-wrap:wrap;gap:8px}
.im-btn{display:inline-flex;align-items:center;justify-content:center;gap:7px;padding:9px 12px;border-radius:12px;border:1.5px solid rgba(15,23,42,.12);background:#fff;color:#0F172A;font-size:13px;font-weight:700;cursor:pointer;font-family:inherit}
.im-btn.activo{border-color:#4F46E5;background:rgba(79,70,229,.07);color:#3730A3}
.im-btn.principal{background:#4F46E5;border-color:#4F46E5;color:#fff}
.im-btn.grande{flex:0 0 auto;padding:13px 18px;font-size:14.5px;border-radius:14px;white-space:nowrap}
.im-btn:disabled{opacity:.5;cursor:default}
.im-campo{display:block;width:100%;margin-top:10px;padding:10px 12px;border-radius:12px;border:1.5px solid rgba(15,23,42,.14);background:#fff;color:#0F172A;font-size:14px;font-family:inherit;resize:vertical}
.im-campo:focus{outline:none;border-color:#4F46E5;box-shadow:0 0 0 3px rgba(79,70,229,.15)}
.im-rotulo{display:block;font-size:13px;font-weight:700;color:#334155}
.im-rotulo + .im-campo{margin-top:6px}
.im-lista{list-style:none;margin-top:10px;max-height:330px;overflow-y:auto;display:flex;flex-direction:column;gap:6px;padding-right:2px}
.im-fila{display:flex;align-items:center;gap:11px;padding:9px 12px;border-radius:13px;border:1.5px solid rgba(15,23,42,.07);background:#F8FAFC;cursor:pointer}
.im-fila.marcada{border-color:rgba(79,70,229,.45);background:rgba(79,70,229,.06)}
.im-fila input,.im-interruptor input{flex:0 0 auto;width:19px;height:19px;accent-color:#4F46E5;cursor:pointer}
.im-fila-texto{flex:1;min-width:0}
.im-fila-texto b{display:block;font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.im-fila-texto small{font-size:11.5px;color:#64748B}
.im-chip{flex:0 0 auto;padding:3px 9px;border-radius:999px;font-size:11px;font-weight:800;white-space:nowrap}
.im-chip.si{background:#DCFCE7;color:#166534}
.im-chip.no{background:#FEE2E2;color:#991B1B}
.im-copias{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-top:14px;padding-top:14px;border-top:1px solid rgba(15,23,42,.07)}
.im-copias b{display:block;font-size:14px}
.im-copias small{font-size:12px;color:#64748B;line-height:1.4}
.im-contador{flex:0 0 auto;display:flex;align-items:center;gap:4px}
.im-contador button{width:36px;height:36px;border-radius:11px;border:1.5px solid rgba(15,23,42,.12);background:#fff;font-size:19px;line-height:1;color:#0F172A;cursor:pointer;font-family:inherit}
.im-contador button:disabled{opacity:.35;cursor:default}
.im-contador output{min-width:30px;text-align:center;font-size:16px;font-weight:700}
.im-tarjetas{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
@media (max-width:520px){.im-tarjetas{grid-template-columns:1fr}}
.im-tarjeta{display:flex;flex-direction:column;gap:3px;padding:11px 12px;border-radius:14px;border:1.5px solid rgba(15,23,42,.12);background:#fff;text-align:left;cursor:pointer;font-family:inherit;color:#0F172A}
.im-tarjeta b{font-size:13.5px}
.im-tarjeta small{font-size:11.5px;line-height:1.35;color:#64748B}
.im-tarjeta.activa,.im-tinta.activa,.im-versiculo.activo{border-color:#4F46E5;box-shadow:0 0 0 2px rgba(79,70,229,.18)}
.im-tintas{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-bottom:12px}
.im-tinta{display:flex;align-items:center;gap:9px;padding:8px 10px;border-radius:12px;border:1.5px solid rgba(15,23,42,.12);background:#fff;text-align:left;font-size:12.5px;font-weight:700;color:#0F172A;cursor:pointer;font-family:inherit}
.im-gota{flex:0 0 auto;width:24px;height:24px;border-radius:50%;border:1px solid rgba(15,23,42,.15)}
.im-versiculos{display:flex;flex-direction:column;gap:8px}
.im-versiculo{display:block;width:100%;padding:11px 13px;border-radius:14px;border:1.5px solid rgba(15,23,42,.12);background:#fff;text-align:left;cursor:pointer;font-family:inherit;color:#0F172A}
.im-versiculo span{display:block;font-family:'Cormorant Garamond',Georgia,serif;font-style:italic;font-weight:500;font-size:16.5px;line-height:1.3}
.im-versiculo small{display:block;margin-top:5px;font-size:11px;font-weight:700;letter-spacing:.09em;text-transform:uppercase;color:#8A6A1F}
.im-versiculo.simple{font-size:13.5px;font-weight:700;color:#334155}
.im-propio .im-campo:first-child{margin-top:0}
.im-interruptor{display:flex;align-items:flex-start;gap:11px;margin-top:14px;cursor:pointer}
.im-interruptor input{margin-top:2px}
.im-interruptor b{display:block;font-size:14px}
.im-interruptor small{display:block;font-size:12px;line-height:1.4;color:#64748B}
.im-consejos ul{margin:0;padding-left:18px;display:flex;flex-direction:column;gap:6px;font-size:13px;line-height:1.45;color:#475569}
.im-accion{position:sticky;bottom:0;z-index:5;background:rgba(255,255,255,.96);border-top:1px solid rgba(15,23,42,.08);padding:10px 16px max(10px,env(safe-area-inset-bottom,10px))}
.im-accion-dentro{display:flex;align-items:center;justify-content:space-between;gap:12px;max-width:1008px;margin:0 auto}
.im-accion span{font-size:13px;font-weight:700;color:#475569}
.im-cargando{display:block;width:28px;height:28px;margin:40px auto;border-radius:50%;border:3px solid rgba(79,70,229,.15);border-top-color:#4F46E5;animation:imGira .8s linear infinite}
@keyframes imGira{to{transform:rotate(360deg)}}
.im-aviso{display:flex;flex-direction:column;align-items:flex-start;gap:8px;padding:14px 16px;border-radius:16px;background:#FFFBEB;border:1px solid #FDE68A;color:#78350F;font-size:14px;line-height:1.45}
`;
